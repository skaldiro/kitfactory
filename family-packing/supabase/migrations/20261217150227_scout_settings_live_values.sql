-- Scout settings measured live on Dec 16 (W6-02, issue #84). With thinking
-- off, J1 took 2.4 to 3.6 s and J2 3.6 to 4.5 s, so a founder raised their
-- latency budgets to 4 s and 6 s (spec 4.2.1, decision 32), and J2 moved to
-- prompt ask.v2. The kitmunk project was changed by SQL that day; this makes
-- every database built from the migrations (production, W9-01) start the same.
-- Only these three values change: anything else a founder set stays.
-- DEFAULT_APP_SETTINGS in entities.ts matches; src/features/model/sql.test.ts checks it.
update public.app_settings
set settings = jsonb_set(jsonb_set(jsonb_set(settings,
      '{jobs,read,latency_budget_ms}', '4000'),
      '{jobs,ask,latency_budget_ms}', '6000'),
      '{jobs,ask,prompt_version}', '"ask.v2"'),
    updated_at = now()
where id;
