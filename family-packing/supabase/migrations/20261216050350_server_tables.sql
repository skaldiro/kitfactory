-- W5-02: server-only records (spec 4.1.5, 4.2.5, 4.2.6). Only the Edge
-- Functions read and write these, with the service role. The app never sees
-- them: the access rules give the app no way in.

-- Usage count (decision 6) --------------------------------------------------

-- One row per household, account and 30-day period. For a guest,
-- household_id is the anonymous session id (spec 4.2.5, Q21), so it is not a
-- foreign key.
create table public.usage_counts (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null,
  -- Null for a guest session.
  adult_id uuid,
  period_start date not null,
  trips_created integer not null default 0 check (trips_created >= 0),
  list_builds integer not null default 0 check (list_builds >= 0),
  change_requests integer not null default 0 check (change_requests >= 0)
);

-- One row per household, account (or none) and period.
create unique index usage_counts_one_per_period
  on public.usage_counts (household_id, coalesce(adult_id, '00000000-0000-0000-0000-000000000000'::uuid), period_start);

-- Scout run log (spec 4.2.6) ------------------------------------------------

-- Never holds names, the note or request text, typed item names, emails or
-- account ids. household_id is the household or the guest's anonymous
-- session id.
create table public.scout_runs (
  id uuid primary key,
  household_id uuid not null,
  trip_id uuid,
  job text not null check (job in ('read', 'ask', 'build', 'change')),
  prompt_version text not null check (char_length(prompt_version) between 1 and 20),
  model text not null check (char_length(model) between 1 and 60),
  effort text not null check (effort in ('low', 'medium', 'high')),
  started_at timestamptz not null,
  latency_ms integer not null check (latency_ms >= 0),
  input_tokens integer not null check (input_tokens >= 0),
  output_tokens integer not null check (output_tokens >= 0),
  cached_tokens integer not null check (cached_tokens >= 0),
  cost_usd numeric(12, 6) not null check (cost_usd >= 0),
  outcome text not null check (outcome in ('ok', 'repaired', 'partial', 'fallback')),
  reason text check (reason in ('timeout', 'schema', 'quality', 'empty', 'limit', 'error')),
  lines_proposed integer not null check (lines_proposed >= 0),
  lines_dropped integer not null check (lines_dropped >= 0),
  -- Counts by validator rule (DROP_RULES in vocab.ts).
  drop_reasons jsonb not null default '{}' check (jsonb_typeof(drop_reasons) = 'object'),
  -- Fact keys of the questions asked (J2).
  questions_asked text[] not null default '{}',
  retry_count integer not null default 0 check (retry_count between 0 and 1),
  -- The outcome rules (architecture.md; outcomeProblems in entities.ts).
  constraint scout_runs_fallback_names_reason check ((outcome = 'fallback') = (reason is not null)),
  constraint scout_runs_ok_dropped_nothing check (outcome not in ('ok', 'repaired') or lines_dropped = 0),
  constraint scout_runs_partial_dropped_some check (outcome <> 'partial' or lines_dropped > 0)
);

create index scout_runs_household_started on public.scout_runs (household_id, started_at);
create index scout_runs_started on public.scout_runs (started_at);

-- Scout's validated answer with names replaced by role tokens, kept 30 days
-- for debugging (Q26). The 30-day clean-up job comes with W6-02.
create table public.scout_run_outputs (
  run_id uuid primary key references public.scout_runs (id) on delete cascade,
  output jsonb not null,
  created_at timestamptz not null default now()
);

create index scout_run_outputs_created on public.scout_run_outputs (created_at);

-- App settings (Q32) --------------------------------------------------------

-- One row. A founder changes it without an app release; every Edge Function
-- reads it. Shape: AppSettingsSchema in entities.ts.
create table public.app_settings (
  id boolean primary key default true check (id),
  settings jsonb not null check (jsonb_typeof(settings) = 'object'),
  updated_at timestamptz not null default now()
);

-- Starting values: DEFAULT_APP_SETTINGS in entities.ts (spec 4.2.1, 4.2.5,
-- decision 32). The models are starting models; decision 31 picks per job in
-- week 8. src/features/model/sql.test.ts checks this row matches.
insert into public.app_settings (id, settings) values (true, '{
  "guest_limits": {"list_builds": 1, "change_requests": 1, "read_ask_per_minute": 30},
  "household_limits": {"list_builds_per_30_days": 30, "change_requests_per_30_days": 200},
  "daily_spend_stop_usd": 5,
  "fallback_drop_share": 0.2,
  "jobs": {
    "read": {"model": "claude-haiku-5-5", "effort": "low", "prompt_version": "read.v1", "latency_budget_ms": 2000},
    "ask": {"model": "claude-haiku-5-5", "effort": "low", "prompt_version": "ask.v1", "latency_budget_ms": 4000},
    "build": {"model": "claude-sonnet-5-5", "effort": "medium", "prompt_version": "build.v1", "latency_budget_ms": 15000},
    "change": {"model": "claude-sonnet-5-5", "effort": "medium", "prompt_version": "change.v1", "latency_budget_ms": 8000}
  }
}');
