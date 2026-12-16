-- Test only: two households, loaded as the database owner at the start of
-- every test file (scripts/test-db.mjs wraps each file in a transaction that
-- is rolled back).
--
-- Household A (Ana's): admin Ana, a second adult Ben, a child Ivy, one trip
-- with a stop, a bag, two lines, a memory, a Scout card and an invite.
-- Household B (Cleo's): admin Cleo, one trip with a stop, a bag and a line.
-- And a guest: an anonymous session with no household.
--
-- Ids by their first block (sign-in id = adult id):
--   a1 Ana, a2 Ben, b1 Cleo, 99 the guest
--   aa / bb households; ca1 ca2 ca3 / cb1 crew; ea / eb trips; fa / fb stops
--   ba / bd bags; da1 da2 / db1 lines; e1 memory; c0 Scout card; e2 invite

insert into auth.users (id, email, is_anonymous) values
  ('a1000000-0000-4000-8000-000000000000', 'ana@example.com', false),
  ('a2000000-0000-4000-8000-000000000000', 'ben@example.com', false),
  ('b1000000-0000-4000-8000-000000000000', 'cleo@example.com', false),
  ('99000000-0000-4000-8000-000000000000', null, true);

insert into public.households (id, admin_adult_id) values
  ('aa000000-0000-4000-8000-000000000000', 'a1000000-0000-4000-8000-000000000000'),
  ('bb000000-0000-4000-8000-000000000000', 'b1000000-0000-4000-8000-000000000000');

insert into public.persons (id, household_id, kind, first_name, color, age_years, age_months, age_set_on) values
  ('ca100000-0000-4000-8000-000000000000', 'aa000000-0000-4000-8000-000000000000', 'adult', 'Ana', 'blue', null, null, null),
  ('ca200000-0000-4000-8000-000000000000', 'aa000000-0000-4000-8000-000000000000', 'adult', 'Ben', 'mint', null, null, null),
  ('ca300000-0000-4000-8000-000000000000', 'aa000000-0000-4000-8000-000000000000', 'child', 'Ivy', 'yellow', 1, 18, '2026-12-01'),
  ('cb100000-0000-4000-8000-000000000000', 'bb000000-0000-4000-8000-000000000000', 'adult', 'Cleo', 'pink', null, null, null);

insert into public.adults (id, household_id, first_name, email, crew_person_id) values
  ('a1000000-0000-4000-8000-000000000000', 'aa000000-0000-4000-8000-000000000000', 'Ana', 'ana@example.com', 'ca100000-0000-4000-8000-000000000000'),
  ('a2000000-0000-4000-8000-000000000000', 'aa000000-0000-4000-8000-000000000000', 'Ben', 'ben@example.com', 'ca200000-0000-4000-8000-000000000000'),
  ('b1000000-0000-4000-8000-000000000000', 'bb000000-0000-4000-8000-000000000000', 'Cleo', 'cleo@example.com', 'cb100000-0000-4000-8000-000000000000');

insert into public.trips (id, household_id, name, name_source, status, created_by, people) values
  ('ea000000-0000-4000-8000-000000000000', 'aa000000-0000-4000-8000-000000000000', 'Italy', 'user', 'ready',
    'a1000000-0000-4000-8000-000000000000',
    array['ca100000-0000-4000-8000-000000000000', 'ca200000-0000-4000-8000-000000000000', 'ca300000-0000-4000-8000-000000000000']::uuid[]),
  ('eb000000-0000-4000-8000-000000000000', 'bb000000-0000-4000-8000-000000000000', 'Maine', 'user', 'ready',
    'b1000000-0000-4000-8000-000000000000', array['cb100000-0000-4000-8000-000000000000']::uuid[]);

insert into public.stops (id, household_id, trip_id, position, place_text, start_date, end_date) values
  ('fa000000-0000-4000-8000-000000000000', 'aa000000-0000-4000-8000-000000000000', 'ea000000-0000-4000-8000-000000000000', 1, 'Rome', '2027-04-01', '2027-04-08'),
  ('fb000000-0000-4000-8000-000000000000', 'bb000000-0000-4000-8000-000000000000', 'eb000000-0000-4000-8000-000000000000', 1, 'Portland, Maine', '2027-07-01', '2027-07-05');

insert into public.bags (id, household_id, trip_id, name, type, position) values
  ('ba000000-0000-4000-8000-000000000000', 'aa000000-0000-4000-8000-000000000000', 'ea000000-0000-4000-8000-000000000000', 'Big suitcase', 'checked', 1),
  ('bd000000-0000-4000-8000-000000000000', 'bb000000-0000-4000-8000-000000000000', 'eb000000-0000-4000-8000-000000000000', 'Duffel', 'carry_on', 1);

insert into public.item_lines (id, household_id, trip_id, owner_person_id, catalog_item_id, name, category, need, packed, bag_id, source) values
  ('da100000-0000-4000-8000-000000000000', 'aa000000-0000-4000-8000-000000000000', 'ea000000-0000-4000-8000-000000000000',
    'ca300000-0000-4000-8000-000000000000', 'socks', 'Socks', 'clothing', 5, 3, 'ba000000-0000-4000-8000-000000000000', 'rule'),
  ('da200000-0000-4000-8000-000000000000', 'aa000000-0000-4000-8000-000000000000', 'ea000000-0000-4000-8000-000000000000',
    null, 'sunscreen', 'Sunscreen', 'toiletries', 1, 0, null, 'rule'),
  ('db100000-0000-4000-8000-000000000000', 'bb000000-0000-4000-8000-000000000000', 'eb000000-0000-4000-8000-000000000000',
    'cb100000-0000-4000-8000-000000000000', 'socks', 'Socks', 'clothing', 4, 0, 'bd000000-0000-4000-8000-000000000000', 'rule');

insert into public.memories (id, household_id, person_id, kind, text, status, source) values
  ('e1000000-0000-4000-8000-000000000000', 'aa000000-0000-4000-8000-000000000000', 'ca300000-0000-4000-8000-000000000000',
    'travels_with', 'Ivy travels with her bunny.', 'confirmed', 's09b_typed');

insert into public.scout_cards (id, household_id, trip_id, title, body, position) values
  ('c0000000-0000-4000-8000-000000000000', 'aa000000-0000-4000-8000-000000000000', 'ea000000-0000-4000-8000-000000000000',
    'Rain in Rome', 'April in Rome is often wet. Add rain jackets?', 1);

insert into public.invites (id, household_id, crew_person_id, email, created_by) values
  ('e2000000-0000-4000-8000-000000000000', 'aa000000-0000-4000-8000-000000000000', 'ca200000-0000-4000-8000-000000000000',
    'ben@example.com', 'a1000000-0000-4000-8000-000000000000');

insert into public.scout_runs (id, household_id, trip_id, job, prompt_version, model, effort, started_at, latency_ms,
    input_tokens, output_tokens, cached_tokens, cost_usd, outcome, reason, lines_proposed, lines_dropped) values
  ('5c000000-0000-4000-8000-000000000000', 'aa000000-0000-4000-8000-000000000000', 'ea000000-0000-4000-8000-000000000000',
    'build', 'build.v1', 'claude-sonnet-5-5', 'medium', now(), 4200, 3000, 800, 2500, 0.012, 'ok', null, 12, 0);

insert into public.usage_counts (household_id, adult_id, period_start, list_builds) values
  ('aa000000-0000-4000-8000-000000000000', 'a1000000-0000-4000-8000-000000000000', '2026-12-01', 1);
