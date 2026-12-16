-- Test only, never applied to a Supabase project: the small part of
-- Supabase that the migrations rely on, so they can run on a plain local
-- Postgres (scripts/test-db.mjs).
--
-- - The roles anon, authenticated and service_role (service_role bypasses
--   row-level security, as on Supabase).
-- - auth.users, auth.uid() and auth.jwt(), read from the request.jwt.claims
--   setting the way Supabase's own functions read them.
-- - Supabase's default grants on new tables in public.

create role anon nologin noinherit;
create role authenticated nologin noinherit;
create role service_role nologin noinherit bypassrls;

create schema auth;
grant usage on schema auth to anon, authenticated, service_role;

create table auth.users (
  id uuid primary key,
  email text,
  is_anonymous boolean not null default false
);

create function auth.jwt() returns jsonb
language sql stable
as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb
$$;

create function auth.uid() returns uuid
language sql stable
as $$
  select nullif(auth.jwt() ->> 'sub', '')::uuid
$$;

grant execute on function auth.jwt() to anon, authenticated, service_role;
grant execute on function auth.uid() to anon, authenticated, service_role;

grant usage on schema public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
