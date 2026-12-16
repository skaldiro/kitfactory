# supabase/

The Kitmunk backend: Postgres tables with household access rules, and the Edge Functions. Supabase project `kitmunk` (us-east-2, Ohio), chosen Dec 15 for W5-01. The production project comes in W9-01.

| Path | What |
| --- | --- |
| `migrations/` | The tables (spec 4.1.5) and the access rules, applied in file-name order. Each file name carries the version the project recorded when it was applied, so the folder and the project's migration list match. Shapes follow `src/features/model/entities.ts`; value lists follow `vocab.ts`, checked by `src/features/model/sql.test.ts`. Never edit an applied migration: add a new one. |
| `functions/status/` | The first Edge Function: `GET /functions/v1/status` says whether the server reaches the database and reads the app settings. No household data. Deployed with JWT verification on: it answers with the app's public key (legacy anon or `sb_publishable_`) and refuses calls with no key. |
| `functions/deno-env.d.ts` | Deno globals for the app's type check only. |
| `tests/` | Database and access tests (`*.test.sql`) and their setup: a stand-in for the bits of Supabase the migrations use, assertions and a seed with two households and a guest. |

## The access rules in one paragraph

A signed-in adult reads and writes only their own household's rows: crew, trips, stops, bags, item lines, memories and Scout cards. Only the household's admin changes or deletes the household and makes or withdraws invites (decision 37). Nobody in the app changes a household's plan, an account's email or household, or makes households and accounts: the server does that at sign-in (W9-02). Guests (anonymous sessions, Q21) and the anon key see nothing, so guest trips stay on the phone (R1). The Scout log, saved Scout answers, usage counts and app settings give the app no rights and a rule that refuses it every row; only the Edge Functions reach them, with the service role.

## Secure by default

Supabase normally gives the anon key and signed-in users every right on each new table and function in `public`, leaving row-level security as the only guard. The access rules migration turns that off for objects our migrations make, so every new table starts closed: its migration grants exactly what the app needs, and `npm run test:db` checks that. The server-only tables also carry a rule that refuses the app outright, so a grant added by mistake still exposes nothing. GraphQL is not enabled.

## Applied to the project (Dec 15; migration versions are UTC)

Four migrations (`household_tables`, `server_tables`, `access_rules`, `advisor_fixes`) and the `status` function. Checked on the project itself:

- A fingerprint of the live schema (columns, constraints, indexes, rules, grants, helper functions, triggers, row-level security) matches a local database built from this folder.
- All of `tests/*.test.sql` passed on the live database inside a transaction that was rolled back; nothing was left behind.
- Supabase's security advisor has no findings. The performance advisor lists only indexes not yet used, expected while the tables are empty.
- Through the real API with the public key: trips, settings and the Scout log are refused; `/functions/v1/status` answers `{"ok":true,"database":"ok",...}`; with no key it answers 401.

## Sign-in settings to set in the dashboard

Read from the project's public auth settings on Dec 15: email sign-up is open (with email confirmation), anonymous sign-ins are off, no other providers.

- Until sign-in ships (W9-02), a founder can turn off "Allow new users to sign up" (Authentication, Sign In / Providers). Today an account made by a stranger sees nothing, but it can still send confirmation emails from the project.
- W6-02 turns on anonymous sign-ins for guests (Q21), with CAPTCHA or the rate limits it chooses.
- W9-02 sets the providers (Apple, Google, email magic link) and the sign-in email sender (W9-01).

## Commands

Run from `family-packing/`.

| What | Command |
| --- | --- |
| Database and access tests (local Postgres, no keys, no project). Part of the gate: required in CI on every pull request; skipped with a notice on a computer without Postgres or on Windows (#77) | `npm run test:db` |
| Function and value-list tests | `npm test` (part of the gate) |

Applying migrations to the project and deploying functions are done by Claude Code through the Supabase connection, after a founder's yes (CLAUDE.md, Approvals). Never paste keys into a chat or the repo: functions get `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` from Supabase itself.

## Not here yet

- The app's Supabase client: arrives with its first use (anonymous sessions for Scout in W6-02, sign-in in W9-02); the app behaves the same until then.
- Making a household and its first adult at sign-in, and moving a guest household up unchanged (W9-02).
- The 30-day clean-up of `scout_run_outputs` and the 13-month clean-up of `scout_runs` and `usage_counts` (spec 4.4.6; with W6-02).
- The shared catalog stays bundled with the app (W3-03); no table for it.
