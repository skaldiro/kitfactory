-- W5-02: household access rules (row-level security).
--
-- One rule everywhere: a signed-in adult reads and writes only rows of their
-- own household. Guests (Supabase anonymous sessions, Q21) and the anon key
-- see nothing: guest trips stay on the phone until sign-up (R1). Server-only
-- tables have no rule at all, so only the service role (Edge Functions)
-- reaches them.
--
-- Decision 37: every adult creates, edits and deletes trips, packs and edits
-- the crew; only the admin changes the household, deletes it and invites.
-- Households and adults are made by the server at sign-in (W9-02), never by
-- the app.

-- Helpers -------------------------------------------------------------------

-- `private` (made in the first migration) is not in an exposed API schema,
-- so the app can't call these directly.
grant usage on schema private to authenticated;

-- The signed-in adult's household, or null for a guest, an anonymous session
-- or an account with no household. Security definer so it can read adults
-- without going through adults' own rule.
create function private.my_household_id() returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select a.household_id
  from public.adults a
  where a.id = (select auth.uid())
    and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false
$$;

-- True when the signed-in adult is the admin of their own household.
create function private.i_am_admin() returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.households h
    where h.id = (select private.my_household_id())
      and h.admin_adult_id = (select auth.uid())
  )
$$;

revoke all on function private.my_household_id() from public;
revoke all on function private.i_am_admin() from public;
grant execute on function private.my_household_id() to authenticated;
grant execute on function private.i_am_admin() to authenticated;

revoke all on function private.bags_release_items() from public;

-- Every table: rules on, and nothing for the anon key ------------------------

alter table public.households enable row level security;
alter table public.adults enable row level security;
alter table public.persons enable row level security;
alter table public.trips enable row level security;
alter table public.stops enable row level security;
alter table public.bags enable row level security;
alter table public.item_lines enable row level security;
alter table public.memories enable row level security;
alter table public.scout_cards enable row level security;
alter table public.invites enable row level security;
alter table public.usage_counts enable row level security;
alter table public.scout_runs enable row level security;
alter table public.scout_run_outputs enable row level security;
alter table public.app_settings enable row level security;

revoke all on
  public.households, public.adults, public.persons, public.trips, public.stops, public.bags,
  public.item_lines, public.memories, public.scout_cards, public.invites,
  public.usage_counts, public.scout_runs, public.scout_run_outputs, public.app_settings
from anon, authenticated;

-- The service role (Edge Functions only) bypasses row-level security and
-- reaches every table. Granted here rather than left to Supabase's defaults.
-- Server-only tables get no grants and no rules for the app.
grant all on
  public.households, public.adults, public.persons, public.trips, public.stops, public.bags,
  public.item_lines, public.memories, public.scout_cards, public.invites,
  public.usage_counts, public.scout_runs, public.scout_run_outputs, public.app_settings
to service_role;

-- Household -----------------------------------------------------------------

-- Read: your own household. Change: the admin only, and only the home
-- country and who the admin is (the plan is the server's, decision 6).
-- Delete: the admin only (decision 37).
grant select, delete on public.households to authenticated;
grant update (home_country, admin_adult_id) on public.households to authenticated;

create policy households_read on public.households
  for select to authenticated
  using (id = (select private.my_household_id()));

create policy households_admin_updates on public.households
  for update to authenticated
  using (id = (select private.my_household_id()) and (select private.i_am_admin()))
  -- A household always keeps an admin; the foreign key keeps them in it.
  with check (id = (select private.my_household_id()) and admin_adult_id is not null);

create policy households_admin_deletes on public.households
  for delete to authenticated
  using (id = (select private.my_household_id()) and (select private.i_am_admin()));

-- Adults --------------------------------------------------------------------

-- Read: the adults of your household. Change: your own name and settings.
-- Made and deleted by the server (sign-in, delete account).
grant select on public.adults to authenticated;
grant update (first_name, settings) on public.adults to authenticated;

create policy adults_read on public.adults
  for select to authenticated
  using (household_id = (select private.my_household_id()));

create policy adults_update_self on public.adults
  for update to authenticated
  using (id = (select auth.uid()) and household_id = (select private.my_household_id()))
  with check (id = (select auth.uid()) and household_id = (select private.my_household_id()));

-- Household-owned records: any adult of the household, every action ----------

grant select, insert, update, delete on
  public.persons, public.trips, public.stops, public.bags, public.item_lines, public.memories, public.scout_cards
to authenticated;

create policy persons_household on public.persons
  for all to authenticated
  using (household_id = (select private.my_household_id()))
  with check (household_id = (select private.my_household_id()));

create policy trips_household on public.trips
  for all to authenticated
  using (household_id = (select private.my_household_id()))
  with check (household_id = (select private.my_household_id()));

create policy stops_household on public.stops
  for all to authenticated
  using (household_id = (select private.my_household_id()))
  with check (household_id = (select private.my_household_id()));

create policy bags_household on public.bags
  for all to authenticated
  using (household_id = (select private.my_household_id()))
  with check (household_id = (select private.my_household_id()));

create policy item_lines_household on public.item_lines
  for all to authenticated
  using (household_id = (select private.my_household_id()))
  with check (household_id = (select private.my_household_id()));

create policy memories_household on public.memories
  for all to authenticated
  using (household_id = (select private.my_household_id()))
  with check (household_id = (select private.my_household_id()));

create policy scout_cards_household on public.scout_cards
  for all to authenticated
  using (household_id = (select private.my_household_id()))
  with check (household_id = (select private.my_household_id()));

-- Invites -------------------------------------------------------------------

-- Read: the adults of the household (spec 4.4.1). Create and withdraw: the
-- admin, as themselves (decision 37). Accepting is the server's (W11).
grant select, insert, delete on public.invites to authenticated;

create policy invites_read on public.invites
  for select to authenticated
  using (household_id = (select private.my_household_id()));

create policy invites_admin_creates on public.invites
  for insert to authenticated
  with check (
    household_id = (select private.my_household_id())
    and (select private.i_am_admin())
    and created_by = (select auth.uid())
    and accepted_by is null
  );

create policy invites_admin_withdraws on public.invites
  for delete to authenticated
  using (household_id = (select private.my_household_id()) and (select private.i_am_admin()));

-- Secure by default from here on --------------------------------------------

-- Supabase grants the anon key and signed-in users every right on each new
-- table and function in public, leaving row-level security as the only
-- guard. Stop that for objects our migrations make: from now on each
-- migration grants exactly what the app needs, and the tests catch a
-- missing grant. The service role keeps its defaults.
alter default privileges for role postgres in schema public revoke all on tables from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on sequences from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on functions from anon, authenticated, public;

-- Supabase's own "enable RLS on new tables" event trigger function. It only
-- works as an event trigger, but anyone could call it through the API; the
-- security advisor flags that. Event triggers don't check this right, so
-- RLS still turns on for new tables.
do $$
begin
  if to_regprocedure('public.rls_auto_enable()') is not null then
    revoke all on function public.rls_auto_enable() from public, anon, authenticated;
  end if;
end;
$$;
