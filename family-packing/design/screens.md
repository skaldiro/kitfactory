# Screens

36 screens from the design canvas (Design v1.0, reviewed Nov 21 2026; re-exported Dec 13 2026 in W2-31 to match the signed spec). Each row names its canvas file in `source/`; the image is `screens/<same name>.png` (for example `Pack.dc.html` → `screens/Pack.png`), rendered at 2x from that file. Routes are proposals for Expo Router. Sheets open over the screen named in "Opens from".

`DESIGN.md` and `tokens.json` are the source of truth for values, the images for layout. `docs/spec-v2.md` (signed in W2-09) is the source of truth for behavior.

## 01 · Start a trip

| ID | Source | Screen | Route or type | Opens from | Goes to | States to build |
| --- | --- | --- | --- | --- | --- | --- |
| S01a | `Main.dc.html` | Home, first run | `/` (no trips) | App launch | S02, S13 sign in | Default |
| S02 | `Describe.dc.html` | Trip basics: stops, when, crew, activities, notes | `/trips/new` | S01 | S02b, S03, V1 | Dates; adult or kid, kid age stepper; health hint on notes; Rather just talk? opens V1; after voice (props): filled fields dashed to confirm, Scout caught chips; place search (W6-08, no canvas artboard yet): suggestions with what and where, `Add "…"` last, GeoNames credit; picked line; What's the nearest town? with Skip; Where in Italy? with Skip |
| S02b | `DatePicker.dc.html` | Date picker | Sheet | S02 | S02 | Leave picked; range picked; past days disabled |
| S03 | `Clarify.dc.html` | Scout's tailored questions, auto weather | `/trips/new/questions` | S02 | S04 | Question 1 to 6; answered with Change; Skip the rest; skipped shows Assumed; usual weather per stop (an average, not a forecast); done |
| S04 | `Review.dc.html` | Trip ticket review | `/trips/new/review` | S03 | S04b | Assumptions dashed orange; usual weather line (an average, not a forecast); unplaced stop: passports and adapters may be missing, Set the country (W6-08) |
| S04b | `Generating.dc.html` | Generating | `/trips/new/generating` | S04 | S05 or S04c | Stage 1 to 3; done |
| S04c | `GenError.dc.html` | Generation failed | `/trips/new/error` | S04b | Retry, basic checklist, edit | Retrying |

## 02 · Pack it

| ID | Source | Screen | Route or type | Opens from | Goes to | States to build |
| --- | --- | --- | --- | --- | --- | --- |
| S05 | `Reveal.dc.html` | Trip home | `/trips/[id]` | S04b, home | S06, Bags, menu, Scout | First visit vs in progress; usual weather per stop; Scout card 1 to 3, answered, undo, caught up |
| S06 | `Pack.dc.html` | Packing workspace | `/trips/[id]/pack` | S05 | S07, S07b, S08 | Person selected; filter To pack, Packed, To buy; category open or closed; toast with undo; empty filter |
| S06b | `PackScrolled.dc.html` | Packing, header collapsed | Same route, scrolled | S06 | Same | Collapses when list scrolls past about 170 points |
| S07 | `Item.dc.html` | Item sheet | Sheet | S06 row tap | S06 | Need and packed steppers; zero warning; have, need to buy, bought; bag; note (keyboard dictation, no mic) |
| S07b | `AddItem.dc.html` | Add an item | Sheet | S06 plus button | S06 | Parsed name, quantity, owner, category; quick adds (no mic) |
| S08a | `ScoutStart.dc.html` | Ask Scout, opening | Sheet | S06 Scout bar, S05 | S08 | Idle (no mic) |
| S08 | `Scout.dc.html` | Ask Scout, change preview | Sheet | S08a | S06 | Per-line toggles; apply count; memory prompt remember, just this trip, change |
| S10 | `Bags.dc.html` | Bags | `/trips/[id]/bags` | S05 tile, menu | S10b | Bag expanded (Scout bag sort is Later) |
| S10b | `BagSheet.dc.html` | Bag setup | Sheet | S10 | S10 | Rename, type, remove, add (Scout bag suggestion is Later) |
| M1 | `TripMenu.dc.html` | Trip menu | Sheet | S05, S06 | S04, S10, S11, S12, S01e | Archive at once with undo; delete confirm (C1) |
| D1 | `Done.dc.html` | All packed | `/trips/[id]/done` | S06 at 100 percent | Home | Door checklist |

## 03 · Home and family memory

| ID | Source | Screen | Route or type | Opens from | Goes to | States to build |
| --- | --- | --- | --- | --- | --- | --- |
| S01b | `Trips.dc.html` | Home, returning family | `/` (has trips) | App launch | S05, S02, S12, S09, account | Upcoming, past rows |
| S01c | `Loading.dc.html` | Home loading | `/` | App launch | S01b | Skeletons |
| S01d | `HomeError.dc.html` | Home could not load | `/` | App launch | Retry, cached trip | Retrying |
| S01e | `PastTrips.dc.html` | Past and archived trips | `/trips/past` | S01b | S12, S05 | Past tab, Archived tab, empty |
| S09 | `Crew.dc.html` | Crew and Scout's memory | `/family` | S01b, account | S09b, S09c | Suggestions waiting line (open S08 proposals only); forget and undo |
| S09b | `Profile.dc.html` | One person, edit or add | `/family/[id]`, `/family/new` | S09 | S09 | Adult or kid; kid age, or from the birth month; birth month and year optional; color; Scout heard cards; always pack; travels with; notes |
| S12 | `Repeat.dc.html` | Pack like a past trip | `/trips/new/from/[id]` | S01b, S01e, M1 | S01b | Kept, swapped, added, dropped |

## 04 · Accounts and sharing

| ID | Source | Screen | Route or type | Opens from | Goes to | States to build |
| --- | --- | --- | --- | --- | --- | --- |
| S13 | `SignIn.dc.html` | Sign in or save | Modal | S01, S05, S13b | Back to origin | Apple, Google, email link sent |
| S13b | `Join.dc.html` | Join from an invite | Deep link | Invite link | S13 | Default |
| S11 | `Share.dc.html` | Pack together, invites | `/household` | S06 Live chip, M1, account | Same | Admin or Member (props); invite names who it is for; pending invite resend; remove (admin only); link copied; invite sent |
| A1 | `Account.dc.html` | Account and settings | `/account` | S01b | S11, S09, A2 | Admin or Member (props); Free while we're new; units, packing style, toggles, export, leave household (members only), delete, sign out |

## 05 · Shared patterns (added in v1.0)

| ID | Source | Screen | Route or type | Opens from | Goes to | States to build |
| --- | --- | --- | --- | --- | --- | --- |
| S09c | `Memory.dc.html` | What Scout remembers | `/family/memory` | S09 | S09 | Filter by person; search; forget with undo (pattern suggestions are Later) |
| A2 | `Privacy.dc.html` | Your data and privacy | `/account/privacy` | A1, S13 | A1 | Default |
| V1 | `VoiceRecord.dc.html` | Voice, recording | Full-screen modal | S02 Rather just talk? | V2 | Listening with live text and Try to mention prompts; cancel |
| V2 | `VoiceTranscribe.dc.html` | Voice, transcribing | Full-screen modal | V1 | S02, fields filled dashed to confirm | Transcribing; done |
| C1 | `Confirm.dc.html` | Destructive confirm (9 variants in the canvas props) | Dialog | Trip menu, A1, S09b, S11 | Back to origin | Delete trip, remove person, discard new trip, forget everything, leave household, sign out, delete account (member), delete account (admin, offers Make <name> the admin first), remove account |

## Reference boards (not screens)

| Source | What it is |
| --- | --- |
| `V2System.dc.html` | Design system v1.0 board (image `screens/V2System.png`) |
| `canvas.json` | Canvas layout and artboard titles |

## Not drawn yet

Paywall and manage plan (only if decision 6 is paid), app icon and splash at final size (W3-06), push notification prompts, onboarding for a second adult after joining, offline banner.
