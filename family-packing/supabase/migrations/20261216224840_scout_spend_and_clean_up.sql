-- W6-02: what the scout Edge Function needs from the database beyond the
-- W5-02 tables. Both functions are for the service role only (decision 45):
-- the app gets no right to run them.

-- The daily spend stop (spec 4.2.5) ------------------------------------------

-- Scout's cost since a moment (the function passes midnight UTC). One sum in
-- the database instead of every row over the wire.
create function public.scout_spend_since(since timestamptz) returns numeric
  language sql
  stable
  set search_path = ''
as $$
  select coalesce(sum(cost_usd), 0) from public.scout_runs where started_at >= since;
$$;

revoke all on function public.scout_spend_since(timestamptz) from public, anon, authenticated;
grant execute on function public.scout_spend_since(timestamptz) to service_role;

-- Retention (spec 4.2.6, 4.4.6) ----------------------------------------------

-- Saved Scout answers (names already replaced by role tokens) are kept 30
-- days for debugging (Q26); the run log and usage counts 13 months.
-- Returns how many rows each part removed.
create function public.scout_clean_up(now_at timestamptz default now())
  returns table (outputs bigint, runs bigint, usage bigint)
  language plpgsql
  set search_path = ''
as $$
declare
  removed_outputs bigint;
  removed_runs bigint;
  removed_usage bigint;
begin
  delete from public.scout_run_outputs where created_at < now_at - interval '30 days';
  get diagnostics removed_outputs = row_count;
  delete from public.scout_runs where started_at < now_at - interval '13 months';
  get diagnostics removed_runs = row_count;
  delete from public.usage_counts where period_start < (now_at - interval '13 months')::date;
  get diagnostics removed_usage = row_count;
  return query select removed_outputs, removed_runs, removed_usage;
end;
$$;

revoke all on function public.scout_clean_up(timestamptz) from public, anon, authenticated;
grant execute on function public.scout_clean_up(timestamptz) to service_role;

-- Run the clean-up every night at 03:17 UTC with pg_cron, where the database
-- has it (every Supabase project does; the local test database does not, and
-- its tests call the function directly).
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('scout-clean-up', '17 3 * * *', 'select public.scout_clean_up()');
  end if;
end;
$$;
