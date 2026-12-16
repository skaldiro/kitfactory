-- W5-02: fixes from Supabase's security and performance advisors after the
-- first three migrations.

-- Server-only tables: say "the app gets nothing" in a rule as well as in the
-- grants, so a grant added by mistake later still exposes no row. The
-- service role bypasses row-level security and is unaffected.
create policy usage_counts_server_only on public.usage_counts
  as restrictive for all to anon, authenticated using (false) with check (false);
create policy scout_runs_server_only on public.scout_runs
  as restrictive for all to anon, authenticated using (false) with check (false);
create policy scout_run_outputs_server_only on public.scout_run_outputs
  as restrictive for all to anon, authenticated using (false) with check (false);
create policy app_settings_server_only on public.app_settings
  as restrictive for all to anon, authenticated using (false) with check (false);

-- The household foreign key on Scout cards had no index of its own.
create index scout_cards_household_id on public.scout_cards (household_id);
