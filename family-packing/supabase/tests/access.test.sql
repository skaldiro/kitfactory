-- Access rules: a household sees and changes only its own rows; guests and
-- the anon key see nothing; server-only records are the server's alone.
-- Runs on the seed in setup/seed.sql (scripts/test-db.mjs).

-- Ana (admin of A) --------------------------------------------------------

select test.sign_in('a1000000-0000-4000-8000-000000000000');

select test.rows('select * from public.households', 1, 'Ana sees one household');
select test.rows($$select * from public.households where id = 'aa000000-0000-4000-8000-000000000000'$$, 1, 'Ana sees her own household');
select test.rows('select * from public.adults', 2, 'Ana sees the two adults of her household, not Cleo');
select test.rows('select * from public.persons', 3, 'Ana sees her crew of three');
select test.rows('select * from public.trips', 1, 'Ana sees only her household''s trip');
select test.rows($$select * from public.trips where id = 'eb000000-0000-4000-8000-000000000000'$$, 0, 'Ana cannot read Cleo''s trip by id');
select test.rows('select * from public.stops', 1, 'Ana sees only her stops');
select test.rows('select * from public.bags', 1, 'Ana sees only her bags');
select test.rows('select * from public.item_lines', 2, 'Ana sees only her item lines');
select test.rows('select * from public.memories', 1, 'Ana sees her household''s memory');
select test.rows('select * from public.scout_cards', 1, 'Ana sees her Scout card');
select test.rows('select * from public.invites', 1, 'Ana sees her household''s invite');

-- Writes inside her household.
select test.changes($$update public.item_lines set packed = 5 where id = 'da100000-0000-4000-8000-000000000000'$$, 1, 'Ana packs a line');
select test.changes($$insert into public.trips (id, household_id, name, name_source, status, people)
  values ('ec000000-0000-4000-8000-000000000000', 'aa000000-0000-4000-8000-000000000000', 'Tahoe', 'user', 'draft',
  array['ca100000-0000-4000-8000-000000000000']::uuid[])$$, 1, 'Ana creates a trip in her household');
select test.changes($$delete from public.trips where id = 'ec000000-0000-4000-8000-000000000000'$$, 1, 'Ana deletes a trip');
select test.changes($$update public.households set home_country = 'US' where id = 'aa000000-0000-4000-8000-000000000000'$$, 1, 'Ana, the admin, changes her household');
select test.changes($$update public.adults set first_name = 'Anna' where id = 'a1000000-0000-4000-8000-000000000000'$$, 1, 'Ana changes her own name');
select test.changes($$delete from public.bags where id = 'ba000000-0000-4000-8000-000000000000'$$, 1, 'Ana removes a bag');
select test.rows($$select * from public.item_lines where id = 'da100000-0000-4000-8000-000000000000' and bag_id is null$$, 1,
  'The bag''s items stay on Ana''s list with no bag (S10b)');

-- Writes into household B: hidden (0 rows) or refused.
select test.changes($$update public.item_lines set packed = 4 where id = 'db100000-0000-4000-8000-000000000000'$$, 0, 'Ana cannot pack Cleo''s line');
select test.changes($$delete from public.trips where id = 'eb000000-0000-4000-8000-000000000000'$$, 0, 'Ana cannot delete Cleo''s trip');
select test.changes($$update public.persons set first_name = 'X' where household_id = 'bb000000-0000-4000-8000-000000000000'$$, 0, 'Ana cannot rename Cleo''s crew');
select test.changes($$delete from public.households where id = 'bb000000-0000-4000-8000-000000000000'$$, 0, 'Ana cannot delete Cleo''s household');
select test.fails($$insert into public.trips (id, household_id, name, name_source, status, people)
  values ('ed000000-0000-4000-8000-000000000000', 'bb000000-0000-4000-8000-000000000000', 'Sneaky', 'user', 'draft',
  array['cb100000-0000-4000-8000-000000000000']::uuid[])$$, 'Ana cannot create a trip in Cleo''s household', 'row-level security');
select test.fails($$update public.trips set household_id = 'bb000000-0000-4000-8000-000000000000' where id = 'ea000000-0000-4000-8000-000000000000'$$,
  'Ana cannot move her trip into Cleo''s household', 'row-level security');
select test.fails($$insert into public.item_lines (id, household_id, trip_id, name, category, need, source)
  values ('dc000000-0000-4000-8000-000000000000', 'bb000000-0000-4000-8000-000000000000', 'eb000000-0000-4000-8000-000000000000', 'Hat', 'clothing', 1, 'user')$$,
  'Ana cannot add a line to Cleo''s trip', 'row-level security');

-- Fields the app never sets.
select test.fails($$update public.households set plan = 'free'$$, 'The app cannot change a household''s plan', 'permission denied');
select test.fails($$update public.adults set email = 'x@example.com' where id = 'a1000000-0000-4000-8000-000000000000'$$, 'The app cannot change a sign-in email', 'permission denied');
select test.fails($$update public.adults set household_id = 'bb000000-0000-4000-8000-000000000000' where id = 'a1000000-0000-4000-8000-000000000000'$$,
  'An adult cannot move themselves to another household', 'permission denied');
select test.fails($$insert into public.households (id) values ('ab000000-0000-4000-8000-000000000000')$$, 'The app cannot make a household (the server does, W9-02)', 'permission denied');
select test.fails($$insert into public.adults (id, household_id, first_name, email, crew_person_id)
  values ('b1000000-0000-4000-8000-000000000000', 'aa000000-0000-4000-8000-000000000000', 'Cleo', 'cleo@example.com', 'ca300000-0000-4000-8000-000000000000')$$,
  'The app cannot add an account to a household', 'permission denied');
select test.fails($$update public.households set admin_adult_id = null where id = 'aa000000-0000-4000-8000-000000000000'$$,
  'A household cannot be left without an admin', 'row-level security');

-- Server-only records.
select test.fails('select * from public.scout_runs', 'The app cannot read the Scout log', 'permission denied');
select test.fails('select * from public.scout_run_outputs', 'The app cannot read Scout''s saved answers', 'permission denied');
select test.fails('select * from public.usage_counts', 'The app cannot read usage counts', 'permission denied');
select test.fails('select * from public.app_settings', 'The app cannot read app settings', 'permission denied');
select test.fails($$insert into public.usage_counts (household_id, period_start) values ('aa000000-0000-4000-8000-000000000000', '2026-12-01')$$,
  'The app cannot write usage counts', 'permission denied');

select test.sign_out();

-- Ben (second adult of A, not the admin) ----------------------------------

select test.sign_in('a2000000-0000-4000-8000-000000000000');

select test.rows('select * from public.trips', 1, 'Ben sees the shared household trip');
select test.changes($$update public.item_lines set shopping = 'to_buy' where id = 'da200000-0000-4000-8000-000000000000'$$, 1, 'Ben edits a shared line (decision 37)');
select test.changes($$update public.persons set first_name = 'Ivy' where id = 'ca300000-0000-4000-8000-000000000000'$$, 1, 'Ben edits the crew (decision 37)');
select test.changes($$update public.adults set first_name = 'Ann' where id = 'a1000000-0000-4000-8000-000000000000'$$, 0, 'Ben cannot rename Ana''s account');
select test.changes($$update public.households set home_country = 'CA' where id = 'aa000000-0000-4000-8000-000000000000'$$, 0, 'Ben, not the admin, cannot change the household');
select test.changes($$delete from public.households where id = 'aa000000-0000-4000-8000-000000000000'$$, 0, 'Ben, not the admin, cannot delete the household');
select test.fails($$insert into public.invites (household_id, crew_person_id, email, created_by)
  values ('aa000000-0000-4000-8000-000000000000', 'ca300000-0000-4000-8000-000000000000', 'x@example.com', 'a2000000-0000-4000-8000-000000000000')$$,
  'Ben, not the admin, cannot invite', 'row-level security');
select test.changes($$delete from public.invites where id = 'e2000000-0000-4000-8000-000000000000'$$, 0, 'Ben, not the admin, cannot withdraw an invite');

select test.sign_out();

-- Ana invites, as herself only --------------------------------------------

select test.sign_in('a1000000-0000-4000-8000-000000000000');
select test.changes($$insert into public.invites (household_id, crew_person_id, email, created_by)
  values ('aa000000-0000-4000-8000-000000000000', 'ca300000-0000-4000-8000-000000000000', null, 'a1000000-0000-4000-8000-000000000000')$$,
  1, 'Ana, the admin, makes a link invite');
select test.fails($$insert into public.invites (household_id, crew_person_id, email, created_by)
  values ('aa000000-0000-4000-8000-000000000000', 'ca300000-0000-4000-8000-000000000000', null, 'a2000000-0000-4000-8000-000000000000')$$,
  'An invite is always made in the admin''s own name', 'row-level security');
select test.sign_out();

-- Cleo (admin of B) -------------------------------------------------------

select test.sign_in('b1000000-0000-4000-8000-000000000000');
select test.rows('select * from public.trips', 1, 'Cleo sees only her trip');
select test.rows($$select * from public.item_lines where household_id = 'aa000000-0000-4000-8000-000000000000'$$, 0, 'Cleo sees none of Ana''s lines');
select test.rows('select * from public.memories', 0, 'Cleo sees none of Ana''s memories');
select test.rows('select * from public.invites', 0, 'Cleo sees none of Ana''s invites');
select test.rows('select * from public.adults', 1, 'Cleo sees only her own account');
select test.sign_out();

-- A guest (anonymous session, Q21) ----------------------------------------

select test.sign_in('99000000-0000-4000-8000-000000000000', true);
select test.rows('select * from public.households', 0, 'A guest sees no household');
select test.rows('select * from public.trips', 0, 'A guest sees no trips');
select test.rows('select * from public.item_lines', 0, 'A guest sees no lines');
select test.fails($$insert into public.trips (id, household_id, name, name_source, status, people)
  values ('ee000000-0000-4000-8000-000000000000', 'aa000000-0000-4000-8000-000000000000', 'Guest', 'user', 'draft',
  array['ca100000-0000-4000-8000-000000000000']::uuid[])$$, 'A guest cannot write into a household', 'row-level security');
select test.sign_out();

-- An anonymous session can't borrow an adult's id either: the rules read the
-- is_anonymous claim, not just the id.
select test.sign_in('a1000000-0000-4000-8000-000000000000', true);
select test.rows('select * from public.trips', 0, 'An anonymous session sees nothing, whatever its id');
select test.sign_out();

-- The anon key alone ------------------------------------------------------

select test.anon_key();
select test.fails('select * from public.trips', 'The anon key cannot read trips', 'permission denied');
select test.fails('select * from public.households', 'The anon key cannot read households', 'permission denied');
select test.fails('select * from public.adults', 'The anon key cannot read accounts', 'permission denied');
select test.sign_out();

-- The service role (Edge Functions) ---------------------------------------

select test.service_role();
select test.rows('select * from public.scout_runs', 1, 'The service role reads the Scout log');
select test.rows('select * from public.app_settings', 1, 'The service role reads the app settings');
select test.rows('select * from public.usage_counts', 1, 'The service role reads usage counts');
select test.sign_out();

-- What the app's roles can reach at all ----------------------------------

select test.ok(not has_schema_privilege('anon', 'private', 'usage'), 'The anon key cannot use the private helpers');
select test.ok(not exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prosecdef
      and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute'))
  ), 'No security definer function in the API schema is callable by the app');
select test.ok(not exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and has_function_privilege('anon', p.oid, 'execute')
  ), 'The anon key can call no function in the API schema');
select test.ok(not exists (
    select 1 from information_schema.role_table_grants
    where table_schema = 'public' and grantee = 'anon'
  ), 'The anon key holds no right on any table');

-- A table made by a later migration starts with no rights for the app.
create table public.zz_later (id int primary key);
select test.ok(not has_table_privilege('anon', 'public.zz_later', 'select'), 'A new table gives the anon key nothing by default');
select test.ok(not has_table_privilege('authenticated', 'public.zz_later', 'select'), 'A new table gives signed-in users nothing by default');
select test.ok(has_table_privilege('service_role', 'public.zz_later', 'select'), 'A new table is still the service role''s');

-- Server-only tables stay closed even if someone grants the app a right by
-- mistake: their rules refuse every row.
grant select, insert on public.scout_runs, public.app_settings to authenticated;
select test.sign_in('a1000000-0000-4000-8000-000000000000');
select test.rows('select * from public.scout_runs', 0, 'A mistaken grant still shows no Scout log row');
select test.rows('select * from public.app_settings', 0, 'A mistaken grant still shows no settings');
select test.fails($$insert into public.app_settings (id, settings) values (true, '{}')$$,
  'A mistaken grant still lets the app write no settings', 'row-level security');
select test.sign_out();
