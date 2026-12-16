-- Test only: assertions and sign-in switches for the database tests.
-- Each passing check prints "ok - ..."; the first failing one stops the run
-- with "not ok - ...".

create schema test;
grant usage on schema test to anon, authenticated, service_role;

-- Act as a signed-in adult (or an anonymous guest session) for the rest of
-- the transaction.
create function test.sign_in(user_id uuid, anonymous boolean default false) returns void
language plpgsql
as $$
begin
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', user_id, 'role', 'authenticated', 'is_anonymous', anonymous)::text, true);
  execute 'set local role authenticated';
end;
$$;

-- Act as the app with only the public anon key.
create function test.anon_key() returns void
language plpgsql
as $$
begin
  perform set_config('request.jwt.claims', '{"role": "anon"}', true);
  execute 'set local role anon';
end;
$$;

-- Act as an Edge Function with the service role.
create function test.service_role() returns void
language plpgsql
as $$
begin
  perform set_config('request.jwt.claims', '{"role": "service_role"}', true);
  execute 'set local role service_role';
end;
$$;

create function test.sign_out() returns void
language plpgsql
as $$
begin
  perform set_config('request.jwt.claims', '', true);
  execute 'reset role';
end;
$$;

create function test.ok(passed boolean, what text) returns void
language plpgsql
as $$
begin
  if passed is not true then
    raise exception 'not ok - %', what;
  end if;
  raise notice 'ok - %', what;
end;
$$;

-- The number of rows a query returns, as the current role sees them.
create function test.count(query text) returns bigint
language plpgsql
as $$
declare
  n bigint;
begin
  execute format('select count(*) from (%s) q', query) into n;
  return n;
end;
$$;

create function test.rows(query text, expected bigint, what text) returns void
language plpgsql
as $$
declare
  n bigint := test.count(query);
begin
  if n <> expected then
    raise exception 'not ok - % (saw % rows, expected %)', what, n, expected;
  end if;
  raise notice 'ok - %', what;
end;
$$;

-- A statement changes exactly `expected` rows (row-level security turns an
-- update or delete of someone else's rows into 0 rows, not an error).
create function test.changes(statement text, expected bigint, what text) returns void
language plpgsql
as $$
declare
  n bigint;
begin
  execute statement;
  get diagnostics n = row_count;
  if n <> expected then
    raise exception 'not ok - % (changed % rows, expected %)', what, n, expected;
  end if;
  raise notice 'ok - %', what;
end;
$$;

-- A statement fails, with an error message containing `message_part` when
-- given. Run in a subtransaction, so the test continues.
create function test.fails(statement text, what text, message_part text default null) returns void
language plpgsql
as $$
begin
  begin
    execute statement;
  exception when others then
    if message_part is not null and position(message_part in sqlerrm) = 0 then
      raise exception 'not ok - % (failed with "%", expected "%")', what, sqlerrm, message_part;
    end if;
    raise notice 'ok - %', what;
    return;
  end;
  raise exception 'not ok - % (it succeeded)', what;
end;
$$;

grant execute on all functions in schema test to anon, authenticated, service_role;
