-- The scout function's database helpers (W6-02): the daily spend sum and the
-- clean-up job. Service role only (decision 45).

-- The app can run neither ----------------------------------------------------

select test.sign_in('a1000000-0000-4000-8000-000000000000');
select test.fails($$select public.scout_spend_since(now() - interval '1 day')$$,
  'A signed-in adult cannot read Scout''s spend', 'permission denied');
select test.fails('select * from public.scout_clean_up()', 'A signed-in adult cannot run the clean-up', 'permission denied');
select test.sign_out();

select test.sign_in('c0000000-0000-4000-8000-000000000000', true);
select test.fails($$select public.scout_spend_since(now() - interval '1 day')$$,
  'A guest session cannot read Scout''s spend', 'permission denied');
select test.sign_out();

select test.anon_key();
select test.fails('select * from public.scout_clean_up()', 'The anon key cannot run the clean-up', 'permission denied');
select test.sign_out();

-- The spend sum ----------------------------------------------------------------

select test.service_role();
insert into public.scout_runs (id, household_id, trip_id, job, prompt_version, model, effort, started_at, latency_ms,
    input_tokens, output_tokens, cached_tokens, cost_usd, outcome, reason, lines_proposed, lines_dropped) values
  ('5c100000-0000-4000-8000-000000000000', 'c0000000-0000-4000-8000-000000000000', null,
    'read', 'read.v1', 'claude-haiku-5-5', 'low', now(), 900, 1200, 80, 1500, 0.000215, 'ok', null, 2, 0),
  ('5c200000-0000-4000-8000-000000000000', 'c0000000-0000-4000-8000-000000000000', null,
    'ask', 'ask.v1', 'claude-haiku-5-5', 'low', now() - interval '2 days', 1800, 2000, 300, 1500, 0.0004, 'ok', null, 5, 0);
select test.ok(public.scout_spend_since(now() - interval '1 day') = 0.012215,
  'Spend since a moment sums only the runs after it');
select test.ok(public.scout_spend_since(now() + interval '1 day') = 0, 'No runs since a later moment sums to zero');

-- The clean-up -----------------------------------------------------------------

insert into public.scout_run_outputs (run_id, output, created_at) values
  ('5c100000-0000-4000-8000-000000000000', '{"facts": []}', now() - interval '31 days'),
  ('5c200000-0000-4000-8000-000000000000', '{"questions": []}', now() - interval '29 days');
insert into public.scout_runs (id, household_id, trip_id, job, prompt_version, model, effort, started_at, latency_ms,
    input_tokens, output_tokens, cached_tokens, cost_usd, outcome, reason, lines_proposed, lines_dropped) values
  ('5c300000-0000-4000-8000-000000000000', 'c0000000-0000-4000-8000-000000000000', null,
    'read', 'read.v1', 'claude-haiku-5-5', 'low', now() - interval '14 months', 900, 1200, 80, 0, 0.0002, 'fallback', 'timeout', 0, 0);
insert into public.usage_counts (household_id, adult_id, period_start, list_builds) values
  ('aa000000-0000-4000-8000-000000000000', null, (now() - interval '14 months')::date, 3);

select test.ok((select outputs = 1 and runs = 1 and usage = 1 from public.scout_clean_up()),
  'The clean-up removes one answer over 30 days old, one run and one usage count over 13 months old');
select test.rows('select * from public.scout_run_outputs', 1, 'An answer 29 days old is kept');
select test.rows($$select * from public.scout_runs where id = '5c100000-0000-4000-8000-000000000000'$$, 1,
  'The run behind a removed answer is kept');
select test.rows('select * from public.usage_counts', 1, 'This period''s usage count is kept');
select test.ok((select outputs = 0 and runs = 0 and usage = 0 from public.scout_clean_up()),
  'A second clean-up removes nothing');
select test.sign_out();
