begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select no_plan();

select set_config('test.user_a', gen_random_uuid()::text, true);
select set_config('test.user_b', gen_random_uuid()::text, true);
insert into auth.users (id) values
  (current_setting('test.user_a')::uuid),
  (current_setting('test.user_b')::uuid);

select ok((select relrowsecurity from pg_class where oid = 'public.charity_suggestions'::regclass), 'Suggestions use RLS');
select ok((select relrowsecurity from pg_class where oid = 'public.donations'::regclass), 'Donations use RLS');

set local role authenticated;
select set_config('request.jwt.claim.sub', current_setting('test.user_a'), true);

select lives_ok($$insert into public.charity_suggestions (charity_name, website, details) values ('Local Food Bank', 'https://example.org', 'Helps nearby families')$$, 'User can submit a full suggestion');
select lives_ok($$insert into public.charity_suggestions (charity_name) values ('Another Charity')$$, 'Optional suggestion fields may be omitted');
select is((select user_id::text from public.charity_suggestions where charity_name = 'Local Food Bank'), current_setting('test.user_a'), 'Suggestion author defaults to current user');
select throws_ok($$insert into public.charity_suggestions (charity_name) values (E' \t\n')$$, '23514', null, 'Whitespace-only suggestion names are rejected');
select throws_ok($$insert into public.charity_suggestions (charity_name) values (repeat('x', 201))$$, '23514', null, 'Overlong suggestion names are rejected');
select throws_ok($$insert into public.charity_suggestions (charity_name, website) values ('Charity', ' ')$$, '23514', null, 'Whitespace-only websites are rejected');
select throws_ok($$insert into public.charity_suggestions (charity_name, details) values ('Charity', repeat('x', 1001))$$, '23514', null, 'Overlong suggestion details are rejected');
select throws_ok($$insert into public.charity_suggestions (charity_name, user_id) values ('Forged', current_setting('test.user_b')::uuid)$$, '42501', null, 'Cannot forge a suggestion author');
select throws_ok($$update public.charity_suggestions set charity_name = 'Changed'$$, '42501', null, 'Suggestion updates are not granted');

select lives_ok($$insert into public.donations (charity_name, amount, donated_on) values ('Direct Relief', 25.50, '2026-11-20')$$, 'User can log a donation');
select is((select user_id::text from public.donations where charity_name = 'Direct Relief'), current_setting('test.user_a'), 'Donation owner defaults to current user');
select throws_ok($$insert into public.donations (charity_name, amount) values (' ', 10)$$, '23514', null, 'Whitespace-only donation charity names are rejected');
select throws_ok($$insert into public.donations (charity_name, amount) values ('Charity', 0)$$, '23514', null, 'Zero donations are rejected');
select throws_ok($$insert into public.donations (charity_name, amount) values ('Charity', -5)$$, '23514', null, 'Negative donations are rejected');
select throws_ok($$insert into public.donations (charity_name, amount) values ('Charity', 1000000.01)$$, '23514', null, 'Donations above the cap are rejected');
select throws_ok($$insert into public.donations (charity_name, amount, user_id) values ('Forged', 10, current_setting('test.user_b')::uuid)$$, '42501', null, 'Cannot forge a donation owner');
select throws_ok($$update public.donations set amount = 999$$, '42501', null, 'Donation updates are not granted');

select set_config('request.jwt.claim.sub', current_setting('test.user_b'), true);
select is((select count(*) from public.charity_suggestions), 0::bigint, 'Another user cannot read private suggestions');
select is((select count(*) from public.donations), 0::bigint, 'Another user cannot read private donations');
select lives_ok($$delete from public.charity_suggestions$$, 'Deleting invisible suggestions affects no rows');
select lives_ok($$delete from public.donations$$, 'Deleting invisible donations affects no rows');

select set_config('request.jwt.claim.sub', current_setting('test.user_a'), true);
select is((select count(*) from public.charity_suggestions), 2::bigint, 'Own suggestions survived another user delete attempt');
select is((select count(*) from public.donations), 1::bigint, 'Own donations survived another user delete attempt');
select lives_ok($$delete from public.charity_suggestions where charity_name = 'Another Charity'$$, 'User can remove an own suggestion');
select is((select count(*) from public.charity_suggestions), 1::bigint, 'Removed suggestion is gone');
select lives_ok($$delete from public.donations where charity_name = 'Direct Relief'$$, 'User can remove an own donation');
select is((select count(*) from public.donations), 0::bigint, 'Removed donation is gone');

reset role;
set local role anon;
select set_config('request.jwt.claim.sub', '', true);
select throws_ok($$select * from public.charity_suggestions$$, '42501', null, 'Signed-out visitors cannot read suggestions');
select throws_ok($$select * from public.donations$$, '42501', null, 'Signed-out visitors cannot read donations');
select throws_ok($$insert into public.charity_suggestions (charity_name) values ('Anonymous')$$, '42501', null, 'Signed-out visitors cannot suggest');
select throws_ok($$insert into public.donations (charity_name, amount) values ('Anonymous', 10)$$, '42501', null, 'Signed-out visitors cannot log donations');

reset role;
insert into public.charity_suggestions (user_id, charity_name) values (current_setting('test.user_a')::uuid, 'Cascade Charity');
insert into public.donations (user_id, charity_name, amount) values (current_setting('test.user_a')::uuid, 'Cascade Charity', 10);
delete from auth.users where id = current_setting('test.user_a')::uuid;
select is((select count(*) from public.charity_suggestions where user_id = current_setting('test.user_a')::uuid), 0::bigint, 'Deleting a user removes their suggestions');
select is((select count(*) from public.donations where user_id = current_setting('test.user_a')::uuid), 0::bigint, 'Deleting a user removes their donations');

select * from finish();
rollback;
