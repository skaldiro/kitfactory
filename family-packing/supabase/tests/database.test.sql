-- Database rules: the product rules the tables enforce on their own, whoever
-- writes. Runs as the database owner on the seed in setup/seed.sql.

-- Children and adults (decision 13) ---------------------------------------

select test.fails($$insert into public.persons (id, household_id, kind, first_name, color, age_years, age_set_on)
  values (gen_random_uuid(), 'aa000000-0000-4000-8000-000000000000', 'adult', 'Dan', 'blue', 40, '2026-12-01')$$,
  'Adults have no age', 'persons_adults_have_no_age');
select test.fails($$insert into public.persons (id, household_id, kind, first_name, color)
  values (gen_random_uuid(), 'aa000000-0000-4000-8000-000000000000', 'child', 'Leo', 'peach')$$,
  'A child needs an age and the date it was set', 'persons_child_age');
select test.fails($$insert into public.persons (id, household_id, kind, first_name, color, age_years, age_set_on)
  values (gen_random_uuid(), 'aa000000-0000-4000-8000-000000000000', 'child', 'Leo', 'peach', 1, '2026-12-01')$$,
  'A child under 2 needs months', 'persons_child_age');
select test.fails($$insert into public.persons (id, household_id, kind, first_name, color, age_years, age_months, age_set_on)
  values (gen_random_uuid(), 'aa000000-0000-4000-8000-000000000000', 'child', 'Leo', 'peach', 0, 18, '2026-12-01')$$,
  'Months must agree with years', 'persons_child_age');
select test.fails($$insert into public.persons (id, household_id, kind, first_name, color, age_years, age_set_on)
  values (gen_random_uuid(), 'aa000000-0000-4000-8000-000000000000', 'child', 'Leo', 'peach', 18, '2026-12-01')$$,
  'A child is 17 or younger (decision 38)', 'age_years');
select test.fails($$insert into public.persons (id, household_id, kind, first_name, color)
  values (gen_random_uuid(), 'aa000000-0000-4000-8000-000000000000', 'adult', 'Dan', 'orange')$$,
  'Only the six crew colors', 'color');
select test.fails($$insert into public.persons (id, household_id, kind, first_name, color)
  values (gen_random_uuid(), 'aa000000-0000-4000-8000-000000000000', 'adult', '  Dan', 'blue')$$,
  'First names are stored trimmed', 'first_name');
select test.ok(not exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and column_name ~ '(health|allerg|medic|condition|diagnos|gender|photo|birth_date|birthday|last_name|surname)'
  ), 'No column for health details, gender, photos, full birth dates or last names (decisions 13, 39)');

-- Item lines (R4, R5) -----------------------------------------------------

select test.fails($$update public.item_lines set packed = 6 where id = 'da100000-0000-4000-8000-000000000000'$$,
  'Packed never exceeds need', 'item_lines_packed_within_need');
select test.fails($$update public.item_lines set need = 0 where id = 'da100000-0000-4000-8000-000000000000'$$,
  'Need is at least 1', 'need');
select test.fails($$update public.item_lines set need = 100, packed = 0 where id = 'da100000-0000-4000-8000-000000000000'$$,
  'Need is at most 99', 'need');
select test.fails($$update public.item_lines set reason = 'Rain expected' where id = 'da100000-0000-4000-8000-000000000000'$$,
  'Only Scout lines carry a reason', 'item_lines_reason_scout_only');
select test.changes($$update public.item_lines set shopping = 'bought', packed = 0 where id = 'da100000-0000-4000-8000-000000000000'$$,
  1, 'Shopping and packing are independent: bought but unpacked is allowed');

-- No row can point into another household ---------------------------------

select test.fails($$insert into public.stops (id, household_id, trip_id, position, place_text, start_date, end_date)
  values (gen_random_uuid(), 'aa000000-0000-4000-8000-000000000000', 'eb000000-0000-4000-8000-000000000000', 2, 'Boston', '2027-07-05', '2027-07-06')$$,
  'A stop cannot join another household''s trip', 'foreign key');
select test.fails($$update public.item_lines set owner_person_id = 'cb100000-0000-4000-8000-000000000000' where id = 'da100000-0000-4000-8000-000000000000'$$,
  'A line cannot belong to another household''s person', 'foreign key');
select test.fails($$update public.item_lines set bag_id = 'bd000000-0000-4000-8000-000000000000' where id = 'da100000-0000-4000-8000-000000000000'$$,
  'A line cannot go in another household''s bag', 'foreign key');
select test.fails($$update public.households set admin_adult_id = 'b1000000-0000-4000-8000-000000000000' where id = 'aa000000-0000-4000-8000-000000000000';
  set constraints all immediate$$,
  'The admin is an adult of the same household', 'foreign key');

-- Stops -------------------------------------------------------------------

select test.fails($$insert into public.stops (id, household_id, trip_id, position, place_text, start_date, end_date)
  values (gen_random_uuid(), 'aa000000-0000-4000-8000-000000000000', 'ea000000-0000-4000-8000-000000000000', 2, 'Florence', '2027-04-10', '2027-04-09')$$,
  'A stop ends on or after it starts', 'stops_dates_in_order');
select test.fails($$update public.stops set arrive_by = 'flying' where id = 'fa000000-0000-4000-8000-000000000000'$$,
  'The first stop has no leg before it', 'stops_first_has_no_leg');

-- Deletes -----------------------------------------------------------------

-- Removing a bag leaves its items in "No bag yet" (S10b).
delete from public.bags where id = 'ba000000-0000-4000-8000-000000000000';
select test.rows($$select * from public.item_lines where id = 'da100000-0000-4000-8000-000000000000' and bag_id is null$$, 1,
  'Removing a bag keeps its items, with no bag');

-- An adult's own crew profile goes only with the account.
select test.fails($$delete from public.persons where id = 'ca200000-0000-4000-8000-000000000000'$$,
  'An account''s crew profile cannot be deleted on its own', 'foreign key');

-- Deleting a trip removes its stops, bags, lines and Scout cards, and keeps
-- the crew and memories (spec 4.4.6).
delete from public.trips where id = 'ea000000-0000-4000-8000-000000000000';
select test.rows($$select * from public.stops where trip_id = 'ea000000-0000-4000-8000-000000000000'$$, 0, 'Trip delete removes its stops');
select test.rows($$select * from public.item_lines where trip_id = 'ea000000-0000-4000-8000-000000000000'$$, 0, 'Trip delete removes its lines');
select test.rows($$select * from public.scout_cards where trip_id = 'ea000000-0000-4000-8000-000000000000'$$, 0, 'Trip delete removes its Scout cards');
select test.rows($$select * from public.persons where household_id = 'aa000000-0000-4000-8000-000000000000'$$, 3, 'Trip delete keeps the crew');
select test.rows($$select * from public.memories where household_id = 'aa000000-0000-4000-8000-000000000000'$$, 1, 'Trip delete keeps memories');

-- Deleting a household removes everything it owns, and nothing of B's.
delete from public.households where id = 'aa000000-0000-4000-8000-000000000000';
select test.rows($$select * from public.persons where household_id = 'aa000000-0000-4000-8000-000000000000'$$, 0, 'Household delete removes the crew');
select test.rows($$select * from public.adults where household_id = 'aa000000-0000-4000-8000-000000000000'$$, 0, 'Household delete removes its accounts');
select test.rows($$select * from public.memories where household_id = 'aa000000-0000-4000-8000-000000000000'$$, 0, 'Household delete removes memories');
select test.rows($$select * from public.invites where household_id = 'aa000000-0000-4000-8000-000000000000'$$, 0, 'Household delete removes invites');
select test.rows('select * from public.trips', 1, 'Household delete leaves the other household''s trip');

-- Scout log outcome rules (architecture.md) -------------------------------

select test.fails($$insert into public.scout_runs (id, household_id, job, prompt_version, model, effort, started_at, latency_ms,
    input_tokens, output_tokens, cached_tokens, cost_usd, outcome, reason, lines_proposed, lines_dropped)
  values (gen_random_uuid(), gen_random_uuid(), 'build', 'build.v1', 'm', 'low', now(), 1, 1, 1, 0, 0, 'fallback', null, 0, 0)$$,
  'A fallback always names its reason', 'scout_runs_fallback_names_reason');
select test.fails($$insert into public.scout_runs (id, household_id, job, prompt_version, model, effort, started_at, latency_ms,
    input_tokens, output_tokens, cached_tokens, cost_usd, outcome, reason, lines_proposed, lines_dropped)
  values (gen_random_uuid(), gen_random_uuid(), 'build', 'build.v1', 'm', 'low', now(), 1, 1, 1, 0, 0, 'ok', null, 10, 2)$$,
  'An ok run dropped nothing', 'scout_runs_ok_dropped_nothing');
select test.fails($$insert into public.scout_runs (id, household_id, job, prompt_version, model, effort, started_at, latency_ms,
    input_tokens, output_tokens, cached_tokens, cost_usd, outcome, reason, lines_proposed, lines_dropped)
  values (gen_random_uuid(), gen_random_uuid(), 'build', 'build.v1', 'm', 'low', now(), 1, 1, 1, 0, 0, 'partial', null, 10, 0)$$,
  'A partial run dropped something', 'scout_runs_partial_dropped_some');

-- Usage counts and settings -----------------------------------------------

select test.fails($$insert into public.usage_counts (household_id, adult_id, period_start)
  values ('aa000000-0000-4000-8000-000000000000', 'a1000000-0000-4000-8000-000000000000', '2026-12-01')$$,
  'One usage row per household, account and period', 'usage_counts_one_per_period');
insert into public.usage_counts (household_id, adult_id, period_start) values ('99000000-0000-4000-8000-000000000000', null, '2026-12-01');
select test.fails($$insert into public.usage_counts (household_id, adult_id, period_start)
  values ('99000000-0000-4000-8000-000000000000', null, '2026-12-01')$$,
  'One usage row per guest session and period', 'usage_counts_one_per_period');
select test.fails($$insert into public.app_settings (id, settings) values (false, '{}')$$, 'App settings is one row', 'app_settings');
select test.rows($$select * from public.app_settings where settings -> 'fallback_drop_share' = '0.2'::jsonb$$, 1,
  'App settings start with the decision 32 drop share');

-- Every public table has row-level security on ----------------------------

select test.ok(not exists (
    select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity
  ), 'Every table in public has row-level security on');
