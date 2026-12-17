# Catalog file format

The catalog is the shared, read-only list of items the rule-based list is built from (spec 4.1.5). W3-03 writes catalog v1 in this format; W4-01's list generator reads it. The types and the validator are in `src/features/catalog/format.ts`; anything this page and that file disagree on, the file wins and this page is fixed.

Catalog v1 is `src/features/catalog/catalog-v1.json` (now `catalog_version` v1.1, after the W3-04 review), loaded with `loadCatalogV1()` from `v1.ts`. `trace-v1.ts` is its Q20 check: every item packed on Daniel's 5 test trips traced to a catalog item, a custom item or nothing on the list, plus items the list must leave off. `src/features/list/trips.test.ts` runs the list generator (W4-01, `src/features/list/generate.ts`) on each trip and checks every line, including key quantities; it fails when a file in `eval/trips/` has no trace. Change the catalog in the JSON file, bump `catalog_version`, then keep those tests passing.

## The file

One JSON file:

```json
{
  "format": "kitmunk-catalog",
  "format_version": 1,
  "catalog_version": "v1",
  "items": [ ... ]
}
```

- `format_version` changes only when this format changes. `catalog_version` changes with every catalog edit and is recorded with each list built from it.
- `parseCatalog(json)` checks the whole file and lists every problem with its path. A catalog that fails never ships.

## An item

```json
{
  "id": "activities-swim-diapers",
  "name": "Swim diapers",
  "category": "activities",
  "scope": "person",
  "age_bands": ["under1", "1to2"],
  "when": { "all": [ { "fact": "doing", "has": "beach" }, { "age_band": ["under1", "1to2"] } ] },
  "quantity": { "rule": "per_n_days", "k": 2 },
  "style_min": "light",
  "tags": ["beach", "baby"]
}
```

| Field | Values | Notes |
| --- | --- | --- |
| `id` | lowercase words joined by `-`, 3 to 60 characters | Stable: item lines, memories and Scout refer to it. Never reuse an id for a different item. |
| `name` | 1 to 60 characters | As shown on the list. |
| `category` | `clothing`, `toiletries`, `sleep_comfort`, `activities`, `travel_day`, `other` | The six S06 categories, in this order. |
| `scope` | `person` or `shared` | `shared` items go on the Shared list. |
| `age_bands` | any of `under1`, `1to2`, `3to5`, `6to12`, `13to17`, `adult`, at least one | Who gets a `person` item. `shared` items list every band. |
| `when` | a condition, or absent | Absent: always on the list for those age bands. |
| `quantity` | a quantity rule | Below. |
| `style_min` | `light`, `balanced`, `ready` | The lightest packing style that packs it. `light` means every trip; style changes optional extras only, never per-day counts (Q30). |
| `tags` | lowercase words | Pick the catalog subset sent to Scout's J3 (about 150 items at most). |

## Conditions

A condition is one JSON object of one of these kinds. Facts and their values are the ones in spec 4.1.2, listed in `src/features/model/vocab.ts` (`FACTS`).

| Condition | Example | True when |
| --- | --- | --- |
| `all` | `{ "all": [c1, c2] }` | every condition in the list holds |
| `any` | `{ "any": [c1, c2] }` | at least one holds |
| `not` | `{ "not": c }` | `c` does not hold |
| fact `has` | `{ "fact": "doing", "has": "beach" }` | a many-valued fact (`getting_there`, `staying_in`, `doing`, `travels_with`) includes the value |
| fact `in` | `{ "fact": "laundry", "in": ["none"] }` | the fact's value is one of these |
| `age_band` | `{ "age_band": ["3to5"] }` | the line's owner is in one of these bands on the trip (false for Shared lines) |
| `climate` | `{ "climate": ["cold"] }` | any stop's usual weather is in one of these bands (`warm`, `mild`, `cold`) |
| `wet_days_per_week_min` | `{ "wet_days_per_week_min": 3 }` | any stop has at least this many wet days a week |
| `nights` | `{ "nights": { "min": 8 } }` | the trip's nights are within the bounds (inclusive) |
| `abroad` | `{ "abroad": true }` | a stop is in a country other than home (passports, decision 42) |
| `foreign_plugs` | `{ "foreign_plugs": true }` | a stop is in a country whose sockets don't take home plugs (plug adapters; the US plug countries are in `src/features/model/plugs.ts`) |
| `any_child` | `{ "any_child": { "age_band": ["under1", "1to2", "3to5", "6to12"] } }` | at least one child on the trip meets the inner condition, checked with that child's age band and facts (kids' shampoo when a child under 13 comes). Cannot nest inside another `any_child` or a `per_child_shared` rule. |

On a Shared line, a person fact (`travels_with`, `sleeping`, `getting_around`, `pull_ups`) holds when it holds for anyone on the trip: a stroller on Shared comes when any child travels with one. The list generator (`buildRuleList` in `src/features/list/generate.ts`) does this.

A stop's country comes from the place the parent picked in S02 (W6-08), else from J1's reading of the typed text. A stop with neither is unresolved and counts as home for `abroad` and `foreign_plugs`, so a trip abroad could miss passports and adapters: S04 says so and links back to S02 to set the country. A country or big region is enough for both conditions; it has no coordinates, so weather does not treat it as exact. US territories (Puerto Rico, the US Virgin Islands, Guam, the Northern Mariana Islands) count as home for `abroad`; American Samoa does not (`needsPassport` in `src/features/model/plugs.ts`).

A fact nobody has set is never true: `{ "fact": "ski_gear", "in": ["renting"] }` is false until it is known. Conditions nest at most 6 deep.

The spec's example `activities has beach and age_band in [under1, 1to2]` is the `when` in the item above.

## Quantity rules

| Rule | Example | Need |
| --- | --- | --- |
| `fixed` | `{ "rule": "fixed", "n": 1 }` | Always `n` (toothbrush 1). |
| `per_day` | `{ "rule": "per_day" }` | Days are nights + 1, counted up to the first wash, plus 1 spare. With no laundry fact: no wash for 7 nights or fewer, one a week beyond. |
| `per_n_days` | `{ "rule": "per_n_days", "k": 3 }` | One per `k` days, at least 1 (pajamas every 3 days). |
| `per_night_child` | `{ "rule": "per_night_child", "per_day": 6, "per_night": 1 }` | Diapers and pull-ups for kids only: `per_day` × days, or `per_night` × nights when the K1 answer is "Nights only". |
| `per_person_shared` | `{ "rule": "per_person_shared", "per": 2 }` | One per `per` travelers (default 1), on Shared (adapters: one per 2 people; passports: one each). Shared items only. |
| `per_child_shared` | `{ "rule": "per_child_shared", "who": { "fact": "travels_with", "has": "car_seat" } }` | One per child on the trip for whom `who` holds (every child without `who`), checked with that child's age band and facts, on Shared (car seats, #60). With no such child the line is left off. Shared items only. |

Every need is then kept within 1 to 99. The rules are in `src/features/model/quantity.ts`, with tests.

Laundry, in detail (`resolveLaundry`): "none" is no wash; "once" is one wash on the arrive day of the stop the fact names; "about once a week" is a wash every 7 days; "whenever we want" is planned as a wash every 3 days (`WHENEVER_WASH_EVERY_DAYS`, which W3-03 may tune).
