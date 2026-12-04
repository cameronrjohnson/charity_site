-- Charity suggestions (users propose charities missing from the directory)
-- and a private donation tracker (users log how much they have given).
begin;

create table public.charity_suggestions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  charity_name text not null check (char_length(btrim(charity_name, E' \t\n\r')) between 1 and 200),
  website text check (website is null or char_length(btrim(website, E' \t\n\r')) between 1 and 200),
  details text check (details is null or char_length(btrim(details, E' \t\n\r')) between 1 and 1000),
  created_at timestamptz not null default now()
);

create index charity_suggestions_user_idx
  on public.charity_suggestions (user_id, created_at desc);

create table public.donations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  charity_name text not null check (char_length(btrim(charity_name, E' \t\n\r')) between 1 and 200),
  amount numeric(12,2) not null check (amount > 0 and amount <= 1000000),
  donated_on date not null default current_date,
  created_at timestamptz not null default now()
);

create index donations_user_idx
  on public.donations (user_id, donated_on desc, created_at desc);

alter table public.charity_suggestions enable row level security;
alter table public.donations enable row level security;

revoke all on public.charity_suggestions, public.donations from anon, authenticated;
grant select, delete on public.charity_suggestions, public.donations to authenticated;
grant insert (charity_name, website, details) on public.charity_suggestions to authenticated;
grant insert (charity_name, amount, donated_on) on public.donations to authenticated;

create policy suggestions_read_own on public.charity_suggestions
  for select to authenticated using ((select auth.uid()) = user_id);
create policy suggestions_insert_own on public.charity_suggestions
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy suggestions_delete_own on public.charity_suggestions
  for delete to authenticated using ((select auth.uid()) = user_id);

create policy donations_read_own on public.donations
  for select to authenticated using ((select auth.uid()) = user_id);
create policy donations_insert_own on public.donations
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy donations_delete_own on public.donations
  for delete to authenticated using ((select auth.uid()) = user_id);

commit;
