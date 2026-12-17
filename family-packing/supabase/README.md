# supabase/

The Kitmunk backend: Postgres tables with household access rules, and the Edge Functions. Supabase project `kitmunk` (us-east-2, Ohio), chosen Dec 15 for W5-01. The production project comes in W9-01.

| Path | What |
| --- | --- |
| `migrations/` | The tables (spec 4.1.5) and the access rules, applied in file-name order. Each file name carries the version the project recorded when it was applied, so the folder and the project's migration list match. Shapes follow `src/features/model/entities.ts`; value lists follow `vocab.ts`, checked by `src/features/model/sql.test.ts`. Never edit an applied migration: add a new one. |
| `functions/status/` | The first Edge Function: `GET /functions/v1/status` says whether the server reaches the database and reads the app settings. No household data. Deployed with JWT verification on: it answers with the app's public key (legacy anon or `sb_publishable_`) and refuses calls with no key. |
| `functions/scout/` | Scout (W6-02): `POST /functions/v1/scout` with `{ job: "read" \| "ask", request }`. J1 reads a trip note into facts, places and items (the S02 chips); J2 writes up to 6 questions from the bank (S03). Needs a signed-in session: a guest's anonymous one or an adult's. Calls the Claude API with `ANTHROPIC_API_KEY` from the project's secrets; model, effort, token caps, rate limit and spend stop come from `app_settings`. Every call writes one `scout_runs` row with its outcome and reason, and a redacted `scout_run_outputs` row (no note text, no names). Shared code (schema, validator, question bank) comes from `src/features/scout/` and is deployed with it. Deployed with JWT verification on. |
| `functions/deno-env.d.ts` | Deno globals for the app's type check only. |
| `tests/` | Database and access tests (`*.test.sql`) and their setup: a stand-in for the bits of Supabase the migrations use, assertions and a seed with two households and a guest. |

## The access rules in one paragraph

A signed-in adult reads and writes only their own household's rows: crew, trips, stops, bags, item lines, memories and Scout cards. Only the household's admin changes or deletes the household and makes or withdraws invites (decision 37). Nobody in the app changes a household's plan, an account's email or household, or makes households and accounts: the server does that at sign-in (W9-02). Guests (anonymous sessions, Q21) and the anon key see nothing, so guest trips stay on the phone (R1). The Scout log, saved Scout answers, usage counts and app settings give the app no rights and a rule that refuses it every row; only the Edge Functions reach them, with the service role.

## Secure by default

Supabase normally gives the anon key and signed-in users every right on each new table and function in `public`, leaving row-level security as the only guard. The access rules migration turns that off for objects our migrations make, so every new table starts closed: its migration grants exactly what the app needs, and `npm run test:db` checks that. The server-only tables also carry a rule that refuses the app outright, so a grant added by mistake still exposes nothing. GraphQL is not enabled.

## Applied to the project (Dec 15 to Dec 17; migration versions are UTC)

Four migrations (`household_tables`, `server_tables`, `access_rules`, `advisor_fixes`) and the `status` function. Checked on the project itself:

- A fingerprint of the live schema (columns, constraints, indexes, rules, grants, helper functions, triggers, row-level security) matches a local database built from this folder.
- All of `tests/*.test.sql` passed on the live database inside a transaction that was rolled back; nothing was left behind.
- Supabase's security advisor has no findings. The performance advisor lists only indexes not yet used, expected while the tables are empty.
- Through the real API with the public key: trips, settings and the Scout log are refused; `/functions/v1/status` answers `{"ok":true,"database":"ok",...}`; with no key it answers 401.

Dec 16 (W6-02): the migration `scout_spend_and_clean_up` and the `scout` function. Checked on the project itself:

- `scout_spend_since` and `scout_clean_up` run for the service role only; the public key and signed-in users can't call them. The nightly `scout-clean-up` job (pg_cron, 03:17 UTC) is active. The security advisor has no findings.
- The `scout` function was deployed with JWT verification on, then downloaded again: all 16 files match the repo byte for byte (the function, its prompts, `deno.json` and the shared files under `src/` it imports).
- With no key it answers 401; with only the public key it answers 401 `sign_in_needed`. A real answer needs a guest session (the dashboard steps below) and the `ANTHROPIC_API_KEY` secret; without the secret every run is logged as a fallback with reason `error` and the app uses its own questions.
- Version 2 the same day: J1 and J2 run without thinking, prompt ask.v2, and the laundry "once" rule. All 17 files match the repo. Guest sign-in and the `ANTHROPIC_API_KEY` secret are on; live guest calls answer and log one outcome each. `app_settings` on the project uses `ask.v2` for J2, and latency budgets of 4000 ms for J1 and 6000 ms for J2 (a founder's call after live measurement; spec 4.2.1). Both were changed by SQL that day; the migration below makes them the seeded values.

Dec 17 (#84): the migration `scout_settings_live_values` sets the same three values with `jsonb_set` (read budget 4000, ask budget 6000, ask prompt `ask.v2`) and touches nothing else, so a database built from this folder, such as production (W9-01), starts like `kitmunk`. On `kitmunk` it changed no value, only `updated_at`. `DEFAULT_APP_SETTINGS` matches, and `sql.test.ts` checks the seed with every later update applied. The `scout` function, which imports `entities.ts`, was deployed again (version 3) and compared file by file.

- The function is deployed by hand today (no Supabase CLI in CI): after changing anything it imports, deploy it again and compare the files the same way.

## Sign-in settings to set in the dashboard

Read from the project's public auth settings on Dec 15: email sign-up is open (with email confirmation), anonymous sign-ins are off, no other providers.

- Until sign-in ships (W9-02), a founder can turn off "Allow new users to sign up" (Authentication, Sign In / Providers). Today an account made by a stranger sees nothing, but it can still send confirmation emails from the project.
- For Scout to answer guests (W6-02, Q21), a founder turns on, in Authentication, Sign In / Providers: "Allow new users to sign up" and "Allow anonymous sign-ins", and turns off the Email provider so no one can make an email account before W9-02 (anonymous sign-ins need sign-ups on). Until then the app gets no session, shows no chips and asks its own rule-based questions; nothing breaks. Scout limits each caller to 30 J1 and J2 calls a minute (`app_settings`), and Supabase's own anonymous sign-in rate limit (30 an hour per IP by default) stays on. CAPTCHA can come with W9-02.
- W9-02 sets the providers (Apple, Google, email magic link) and the sign-in email sender (W9-01).

## Commands

Run from `family-packing/`.

| What | Command |
| --- | --- |
| Database and access tests (local Postgres, no keys, no project). Part of the gate: required in CI on every pull request; skipped with a notice on a computer without Postgres or on Windows (#77) | `npm run test:db` |
| Function and value-list tests | `npm test` (part of the gate) |

Applying migrations to the project and deploying functions are done by Claude Code through the Supabase connection, after a founder's yes (CLAUDE.md, Approvals). Never paste keys into a chat or the repo: functions get `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` from Supabase itself.

## Not here yet

- The app's sign-in (W9-02). W6-02 added only what Scout needs: a guest session over plain fetch (`src/features/scout/client.ts`), kept on the phone.
- Making a household and its first adult at sign-in, and moving a guest household up unchanged (W9-02).
- The shared catalog stays bundled with the app (W3-03); no table for it.
