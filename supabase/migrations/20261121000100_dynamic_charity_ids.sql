-- Replace the temporary three-value charity_id enum with validated text so
-- comments and favorites work for any Every.org charity (slug or EIN).
begin;

drop function public.get_charity_comments(public.charity_id, integer);

alter table public.comments
  alter column charity_id type text using charity_id::text;
alter table public.favorites
  alter column charity_id type text using charity_id::text;

drop type public.charity_id;

-- Every.org identifiers: lowercase letters, digits, and hyphens (slug or EIN).
alter table public.comments
  add constraint comments_charity_id_format
  check (charity_id ~ '^[a-z0-9][a-z0-9-]{0,119}$');
alter table public.favorites
  add constraint favorites_charity_id_format
  check (charity_id ~ '^[a-z0-9][a-z0-9-]{0,119}$');

-- Display name captured at save time so the saved list needs no API lookups.
alter table public.favorites
  add column charity_name text
  check (charity_name is null or char_length(btrim(charity_name)) between 1 and 200);

grant insert (charity_id, charity_name) on public.favorites to authenticated;

-- Public discussion reads omit user IDs and expose only aggregate like counts.
create function public.get_charity_comments(
  p_charity text,
  p_offset integer default 0
)
returns table (
  id uuid,
  body text,
  created_at timestamptz,
  like_count bigint,
  liked_by_me boolean,
  is_mine boolean,
  author_username text
)
language sql stable security definer
set search_path = ''
as $$
  select c.id, c.body, c.created_at,
    (select count(*) from public.comment_likes l where l.comment_id = c.id),
    exists (
      select 1 from public.comment_likes l
      where l.comment_id = c.id and l.user_id = auth.uid()
    ),
    coalesce(c.user_id = auth.uid(), false),
    p.username
  from public.comments c
  join public.profiles p on p.user_id = c.user_id
  where c.charity_id = p_charity
  order by c.created_at desc, c.id desc
  limit 20 offset greatest(p_offset, 0);
$$;

revoke all on function public.get_charity_comments(text, integer) from public;
grant execute on function public.get_charity_comments(text, integer) to anon, authenticated;

commit;
