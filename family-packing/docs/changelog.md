# Changelog

One line per merged task, newest first.

- 2026-12-13: W2-31: design export from the Dec 13 canvas: 20 changed artboards and canvas.json in design/source/ (byte-identical to the canvas), their 2x images in design/screens/ from the canvas's own PNG export; the canvas now follows the signed spec (mic only on S02 with V1 and V2, up to 6 questions with usual weather, no bag sort or bag suggestion, no memory pattern card, no Recent feed, archive with undo, admin and member views on S11 and A1, C1 variants per spec); screens.md states and README updated.
- 2026-11-23: W2-09: spec v2 signed. Every Q1 to Q34 answered in section 1 and applied; decisions 6 to 10, 12, 13, 30, 32 to 34, 36 closed and 37 (household admin), 38 (adults-only accounts), 39 (no health data) added; Decided synced 2026-11-23; dates only (no length mode); Scout writes up to 6 skippable questions; per-day counts without style caps; voice on S02 only (W10-07) with development builds in week 9 (W9-10); free at launch with an access check, usage counts and limits as app settings; architecture.md week 9 development builds.
- 2026-11-22: W2-10 follow-up: .github/workflows/preview-cleanup.yml deletes a PR's EAS branch pr-<number> when the PR is merged or closed.
- 2026-11-21: W2-24: the weekly drift audit moves from a scheduled task into the session-start skill (step 5); findings go to the tracker's Drift log tab, the only tracker write a session may make.
- 2026-11-21: W2-16, W2-17, W2-18, W2-26: spec v2 section 4 (intake and data model, Scout, memory and context, privacy), Q20 to Q34, docs/scout-design.md.
- 2026-11-21: W1-16: docs/spec-v2.md draft: every screen with states, rules and acceptance criteria; global rules R1 to R22; 19 open questions for W2-09; scope (must have, cuts, later, never) with the amendment rule, 21 design vs PRD conflicts and the glossary (W1-15); slots for W2-16, W2-17, W2-18 and W2-26.
- 2026-11-22: W2-10: EAS Update previews: expo-updates with runtimeVersion exposdk:58.0.0 (derived from the installed SDK) so Expo Go can load published updates; .github/workflows/preview.yml publishes branch pr-<number> and comments a QR code on every PR touching family-packing/; .github/workflows/update.yml publishes main to the EAS channel main after every merge, with a fixed QR code in family-packing/README.md; preview step added to the session-end and pr-checklist skills, the PR template and the Commands table.
- 2026-11-22: W2-23: Decided synced from the Decisions tab: decision 17 added, decision 36 listed as open, sync date 2026-11-22.
- 2026-11-22: W2-07: Expo SDK 58 app scaffold (TypeScript, Expo Router, phones first); theme read only from design/tokens.json with bundled Archivo files; core components and a /gallery screen; a placeholder for all 19 routes in design/screens.md; scripts/check.sh gate (tokens, Decided date, routes, design drift, type check, lint, tests with a 4.5:1 contrast test, expo-doctor) and .github/workflows/check.yml; EAS build profiles and the link to the Expo project @kitfactory/kitmunk; icon sizes limited to 20 and 24 through the theme; Commands section in CLAUDE.md.
- 2026-11-21: Drift fixes: Drive folder name Kitmunk, decision 13 marked open in the child rule, open decisions 30 to 34 listed, development builds in week 11.
- 2026-11-21: W1-14 follow-up: design/source/ refreshed to the v1.0 canvas (System and Logo boards removed, six files added); screens re-rendered at 2x; canvas fixed for decision 35 outlines and colors and for avatar initials.
- 2026-11-21: W1-13 and W1-14: design system v1.0 (design/DESIGN.md, generated tokens.json, build-tokens.py, design/system/ export of the design system artifact with logos), 35 screen images in design/screens/, decisions 29 (extended) and 35 (contrast) in CLAUDE.md.
- 2026-11-21: Build harness: Kitmunk name, "Decided" section, working style, approvals, definition of done and loop stop rules in CLAUDE.md; checker and repo-search agents; /loop; secret and push guard hook; session-start, session-end, screen-from-design, scout-change and pr-checklist skills; PR and build-task templates; lessons.md; architecture.md gains the data model, Scout failure table, evals and the drift map.
- 2026-11-17: Moved the plan, decisions and Claude Project instructions to Google Drive; added docs/architecture.md.
- 2026-11-17: Added design sources, tokens and screen inventory.

## Nov 17, 2026 · Build issues and session workflow

- Created one GitHub issue per build task on the tracker (#3 to #33), titled with the tracker ID, labeled `build`, in weekly milestones.
- `CLAUDE.md`: added "Starting a session" so Claude Code can start from "Work on W3-01" or "Work on the next task" without waiting for weekly issue creation.
