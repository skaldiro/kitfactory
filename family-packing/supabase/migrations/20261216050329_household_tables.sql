-- W5-02: the shared-household tables (spec 4.1.5, 4.3.2).
--
-- The shapes mirror src/features/model/entities.ts, which is the source of
-- truth; every fixed list of values mirrors src/features/model/vocab.ts, and
-- src/features/model/sql.test.ts fails when the two drift apart.
--
-- - Every row carries household_id. The access rules (next migration) check
--   it on every read and write.
-- - IDs are UUIDs made on the phone, so a guest household moves to the server
--   at sign-in without renumbering (R1). No id defaults here on purpose.
-- - Children are crew profiles, never accounts (decision 38). No table has a
--   column for health details, photos, gender or full birth dates
--   (decisions 13 and 39).
-- - Child rows point at their parent with (id, household_id) pairs, so a row
--   can never point at another household's trip, person or bag.
-- - created_by and updated_by are adult ids kept as plain values, not foreign
--   keys: when an adult deletes their account and others remain, the trips
--   they made stay (spec 4.4.6).

-- Helpers live in `private`, a schema the Data API never exposes.
create schema if not exists private;
revoke all on schema private from public;

-- Household -----------------------------------------------------------------

create table public.households (
  id uuid primary key,
  created_at timestamptz not null default now(),
  -- The creator, who is the admin (decision 37). Null while it was a guest's.
  admin_adult_id uuid,
  -- US at launch (decision 10). ISO 3166-1 alpha-2.
  home_country text not null default 'US' check (home_country ~ '^[A-Z]{2}$'),
  -- Read by the access check (decision 6). Only free exists at launch.
  plan text not null default 'free' check (plan in ('free'))
);

-- Person (crew profile) -----------------------------------------------------

create table public.persons (
  id uuid primary key,
  household_id uuid not null references public.households (id) on delete cascade,
  kind text not null check (kind in ('adult', 'child')),
  first_name text not null check (char_length(first_name) between 1 and 30 and first_name = btrim(first_name)),
  color text not null check (color in ('blue', 'mint', 'yellow', 'pink', 'lavender', 'peach')),
  -- Set when removed from the crew; the name stays on past trips.
  removed_at timestamptz,
  -- Children only (decision 13).
  age_years integer check (age_years between 0 and 17),
  age_months integer check (age_months between 0 and 23),
  age_set_on date,
  birth_month integer check (birth_month between 1 and 12),
  birth_year integer check (birth_year between 1990 and 2200),
  unique (id, household_id),
  constraint persons_adults_have_no_age check (
    kind = 'child'
    or (age_years is null and age_months is null and age_set_on is null and birth_month is null and birth_year is null)
  ),
  constraint persons_child_age check (
    kind = 'adult'
    or (
      age_years is not null
      and age_set_on is not null
      and (
        (age_months is null and age_years >= 2)
        or (age_months is not null and age_years = age_months / 12)
      )
    )
  )
);

-- Adult account -------------------------------------------------------------

-- An account: an adult 18 and over (decision 38). The id is the sign-in id.
-- Rows are made by the server at sign-in (W9-02), never by the app.
create table public.adults (
  id uuid primary key references auth.users (id) on delete cascade,
  household_id uuid not null references public.households (id) on delete cascade,
  first_name text not null check (char_length(first_name) between 1 and 30 and first_name = btrim(first_name)),
  -- Sign-in only.
  email text not null check (char_length(email) between 3 and 254 and email ~ '^[^[:space:]@]+@[^[:space:]@]+$'),
  joined_at timestamptz not null default now(),
  settings jsonb not null default '{"temp_unit": "F", "default_style": null, "suggest_memories": true, "email_on_join": true}'
    check (
      jsonb_typeof(settings) = 'object'
      and settings ->> 'temp_unit' in ('F', 'C')
      and (settings -> 'default_style' = 'null'::jsonb or settings ->> 'default_style' in ('light', 'balanced', 'ready'))
      and jsonb_typeof(settings -> 'suggest_memories') = 'boolean'
      and jsonb_typeof(settings -> 'email_on_join') = 'boolean'
    ),
  -- The adult's own crew profile.
  crew_person_id uuid not null unique,
  unique (id, household_id),
  foreign key (crew_person_id, household_id) references public.persons (id, household_id)
);

-- The admin belongs to the household. Deferred, so a household and its first
-- adult can be made in one transaction. Deleting the admin's account first
-- needs a new admin or the household's deletion (decision 37).
alter table public.households
  add constraint households_admin_in_household
  foreign key (admin_adult_id, id) references public.adults (id, household_id)
  deferrable initially deferred;

-- Trip ----------------------------------------------------------------------

create table public.trips (
  id uuid primary key,
  household_id uuid not null references public.households (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 40 and name = btrim(name)),
  name_source text not null check (name_source in ('scout', 'user')),
  status text not null check (status in ('draft', 'building', 'ready', 'archived')),
  -- Adult id, or null for a guest.
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  getting_there text[] not null default '{}'
    check (getting_there <@ array['flying', 'driving', 'train', 'ferry']),
  staying_in text[] not null default '{}'
    check (staying_in <@ array['hotel', 'rental', 'family_friends', 'camping', 'cruise']),
  activities text[] not null default '{}'
    check (activities <@ array['sightseeing', 'museums', 'hiking', 'beach', 'swimming', 'skiing', 'theme_park', 'nice_dinners', 'event']),
  -- Stored as typed; never read as health data (decision 39).
  note text not null default '' check (char_length(note) <= 2000),
  style text check (style in ('light', 'balanced', 'ready')),
  facts jsonb not null default '[]' check (jsonb_typeof(facts) = 'array'),
  answers jsonb not null default '[]' check (jsonb_typeof(answers) = 'array' and jsonb_array_length(answers) <= 6),
  -- Person ids on this trip.
  people uuid[] not null check (cardinality(people) >= 1),
  -- The past trip this one was made from (S12). A plain value: deleting
  -- that trip leaves this one alone.
  from_trip_id uuid,
  digest jsonb check (digest is null or jsonb_typeof(digest) = 'object'),
  d1_shown_on date,
  unique (id, household_id)
);

-- Stop ----------------------------------------------------------------------

create table public.stops (
  id uuid primary key,
  household_id uuid not null references public.households (id) on delete cascade,
  trip_id uuid not null,
  position integer not null check (position between 1 and 20),
  place_text text not null check (char_length(place_text) between 1 and 120 and place_text = btrim(place_text)),
  place jsonb check (place is null or jsonb_typeof(place) = 'object'),
  start_date date not null,
  end_date date not null,
  -- How they get here from the previous stop; null for the first stop.
  arrive_by text check (arrive_by in ('flying', 'driving', 'train', 'ferry')),
  stay_type text check (stay_type in ('hotel', 'rental', 'family_friends', 'camping', 'cruise')),
  climate jsonb check (climate is null or jsonb_typeof(climate) = 'object'),
  foreign key (trip_id, household_id) references public.trips (id, household_id) on delete cascade,
  unique (trip_id, position) deferrable initially deferred,
  constraint stops_dates_in_order check (end_date >= start_date),
  constraint stops_first_has_no_leg check (position <> 1 or arrive_by is null)
);

-- Bag -----------------------------------------------------------------------

create table public.bags (
  id uuid primary key,
  household_id uuid not null references public.households (id) on delete cascade,
  trip_id uuid not null,
  name text not null check (char_length(name) between 1 and 30 and name = btrim(name)),
  type text not null check (type in ('checked', 'carry_on', 'backpack', 'tote')),
  position integer not null check (position >= 1),
  foreign key (trip_id, household_id) references public.trips (id, household_id) on delete cascade,
  unique (id, trip_id, household_id)
);

-- Item line -----------------------------------------------------------------

create table public.item_lines (
  id uuid primary key,
  household_id uuid not null references public.households (id) on delete cascade,
  trip_id uuid not null,
  -- Person id, or null for Shared.
  owner_person_id uuid,
  -- Null for a custom item. The catalog ships with the app (W3-03).
  catalog_item_id text check (char_length(catalog_item_id) >= 1),
  name text not null check (char_length(name) between 1 and 60 and name = btrim(name)),
  renamed boolean not null default false,
  category text not null check (category in ('clothing', 'toiletries', 'sleep_comfort', 'activities', 'travel_day', 'other')),
  need integer not null check (need between 1 and 99),
  packed integer not null default 0 check (packed between 0 and 99),
  -- Independent of packing (R5).
  shopping text not null default 'have' check (shopping in ('have', 'to_buy', 'bought')),
  bag_id uuid,
  note text not null default '' check (char_length(note) <= 300),
  source text not null check (source in ('rule', 'scout', 'user', 'past_trip', 'always_pack', 'memory')),
  -- Scout lines only.
  reason text check (char_length(reason) between 1 and 120),
  scout_run_id uuid,
  size_check boolean not null default false,
  updated_at timestamptz not null default now(),
  -- Adult id, or null for a guest.
  updated_by uuid,
  foreign key (trip_id, household_id) references public.trips (id, household_id) on delete cascade,
  foreign key (owner_person_id, household_id) references public.persons (id, household_id) on delete cascade,
  foreign key (bag_id, trip_id, household_id) references public.bags (id, trip_id, household_id),
  constraint item_lines_packed_within_need check (packed <= need),
  constraint item_lines_reason_scout_only check (reason is null or source = 'scout')
);

-- Removing a bag leaves its items in "No bag yet" (S10b). Runs as the
-- caller, inside the access rules.
create function private.bags_release_items() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  update public.item_lines set bag_id = null where bag_id = old.id;
  return old;
end;
$$;

create trigger bags_release_items
  before delete on public.bags
  for each row execute function private.bags_release_items();

-- Memory (spec 4.3.2) -------------------------------------------------------

create table public.memories (
  id uuid primary key,
  household_id uuid not null references public.households (id) on delete cascade,
  -- Null for a household memory.
  person_id uuid,
  kind text not null check (kind in ('always_pack', 'never_pack', 'travels_with', 'habit', 'quantity', 'household')),
  -- One sentence, written by Scout, editable by the user.
  text text not null check (char_length(text) between 1 and 120 and text = btrim(text)),
  item_ref text check (char_length(item_ref) between 1 and 60),
  status text not null check (status in ('proposed', 'confirmed', 'declined')),
  source text not null check (source in ('s08_prompt', 's05_card', 's09b_heard', 's09b_typed')),
  source_trip_id uuid,
  created_by uuid,
  confirmed_at timestamptz,
  last_used_trip_id uuid,
  use_count integer not null default 0 check (use_count >= 0),
  -- At 3, the memory stops going to Scout (Q23).
  trips_since_used integer not null default 0 check (trips_since_used >= 0),
  foreign key (person_id, household_id) references public.persons (id, household_id) on delete cascade
);

-- Scout card (S05 "Scout noticed") ------------------------------------------

create table public.scout_cards (
  id uuid primary key,
  household_id uuid not null references public.households (id) on delete cascade,
  trip_id uuid not null,
  title text not null check (char_length(title) between 1 and 80),
  body text not null check (char_length(body) between 1 and 240),
  proposal jsonb not null default '[]' check (jsonb_typeof(proposal) = 'array'),
  memory_proposal jsonb check (memory_proposal is null or jsonb_typeof(memory_proposal) = 'object'),
  state text not null default 'open' check (state in ('open', 'accepted', 'declined')),
  position integer not null check (position between 1 and 3),
  foreign key (trip_id, household_id) references public.trips (id, household_id) on delete cascade
);

-- Invite (decision 37; used from W11) ---------------------------------------

create table public.invites (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  -- The crew person the invite is for.
  crew_person_id uuid not null,
  -- Null for a link invite.
  email text check (char_length(email) between 3 and 254 and email ~ '^[^[:space:]@]+@[^[:space:]@]+$'),
  -- The admin. Deleting their account deletes their invites (spec 4.4.6).
  created_by uuid not null,
  expires_at timestamptz not null default (now() + interval '7 days'),
  accepted_by uuid references public.adults (id) on delete set null,
  foreign key (crew_person_id, household_id) references public.persons (id, household_id) on delete cascade,
  foreign key (created_by, household_id) references public.adults (id, household_id) on delete cascade
);

-- Indexes for the access rules and the per-trip reads -----------------------

create index persons_household_id on public.persons (household_id);
create index adults_household_id on public.adults (household_id);
create index trips_household_id on public.trips (household_id);
create index stops_household_id on public.stops (household_id);
create index stops_trip_id on public.stops (trip_id, household_id);
create index bags_household_id on public.bags (household_id);
create index bags_trip_id on public.bags (trip_id, household_id);
create index item_lines_household_id on public.item_lines (household_id);
create index item_lines_trip_id on public.item_lines (trip_id, household_id);
create index item_lines_owner on public.item_lines (owner_person_id, household_id);
create index item_lines_bag on public.item_lines (bag_id, trip_id, household_id);
create index memories_household_id on public.memories (household_id);
create index memories_person on public.memories (person_id, household_id);
create index scout_cards_trip_id on public.scout_cards (trip_id, household_id);
create index invites_household_id on public.invites (household_id);
create index invites_crew_person on public.invites (crew_person_id, household_id);
create index invites_created_by on public.invites (created_by, household_id);
create index invites_accepted_by on public.invites (accepted_by);
create index households_admin on public.households (admin_adult_id, id);
create index adults_crew_person on public.adults (crew_person_id, household_id);
