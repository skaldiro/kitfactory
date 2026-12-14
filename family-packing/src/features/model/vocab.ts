/**
 * Every fixed list of values in the data model (spec 4.1.2, 4.1.5, 4.2, 4.3.2).
 * Adding a value here is a spec change.
 *
 * Relative imports only: the Edge Functions import this file too.
 */

/** The six crew colors, assigned in this order (DESIGN.md). */
export const CREW_COLORS = ['blue', 'mint', 'yellow', 'pink', 'lavender', 'peach'] as const;
export type CrewColor = (typeof CREW_COLORS)[number];

/** Age bands pick catalog variants (spec 4.1.2). */
export const AGE_BANDS = ['under1', '1to2', '3to5', '6to12', '13to17', 'adult'] as const;
export type AgeBand = (typeof AGE_BANDS)[number];
export const CHILD_AGE_BANDS = ['under1', '1to2', '3to5', '6to12', '13to17'] as const;

/** The six categories in S06, in display order. */
export const CATEGORIES = ['clothing', 'toiletries', 'sleep_comfort', 'activities', 'travel_day', 'other'] as const;
export type Category = (typeof CATEGORIES)[number];

export const TRANSPORT = ['flying', 'driving', 'train', 'ferry'] as const;
export type Transport = (typeof TRANSPORT)[number];

export const STAY_TYPES = ['hotel', 'rental', 'family_friends', 'camping', 'cruise'] as const;
export type StayType = (typeof STAY_TYPES)[number];

/** The nine S02 "What you'll do" chips. */
export const ACTIVITIES = [
  'sightseeing',
  'museums',
  'hiking',
  'beach',
  'swimming',
  'skiing',
  'theme_park',
  'nice_dinners',
  'event',
] as const;
export type Activity = (typeof ACTIVITIES)[number];

export const STYLES = ['light', 'balanced', 'ready'] as const;
export type PackingStyle = (typeof STYLES)[number];

export const LAUNDRY = ['none', 'once', 'weekly', 'whenever'] as const;
export type Laundry = (typeof LAUNDRY)[number];

/** S09b "Travels with" chips. */
export const TRAVELS_WITH = ['stroller', 'pull_ups', 'car_seat', 'travel_crib', 'high_chair', 'blackout_shade'] as const;
export type TravelsWith = (typeof TRAVELS_WITH)[number];

export const SHOPPING = ['have', 'to_buy', 'bought'] as const;
export type Shopping = (typeof SHOPPING)[number];

export const ITEM_SOURCES = ['rule', 'scout', 'user', 'past_trip', 'always_pack', 'memory'] as const;
export type ItemSource = (typeof ITEM_SOURCES)[number];

export const TRIP_STATUSES = ['draft', 'building', 'ready', 'archived'] as const;
export type TripStatus = (typeof TRIP_STATUSES)[number];

export const BAG_TYPES = ['checked', 'carry_on', 'backpack', 'tote'] as const;
export type BagType = (typeof BAG_TYPES)[number];

export const MEMORY_KINDS = ['always_pack', 'never_pack', 'travels_with', 'habit', 'quantity', 'household'] as const;
export type MemoryKind = (typeof MEMORY_KINDS)[number];

export const MEMORY_STATUSES = ['proposed', 'confirmed', 'declined'] as const;
export type MemoryStatus = (typeof MEMORY_STATUSES)[number];

/** Where a memory came from: S08 prompt, S05 card, S09b "Scout heard", S09b typed. */
export const MEMORY_SOURCES = ['s08_prompt', 's05_card', 's09b_heard', 's09b_typed'] as const;
export type MemorySource = (typeof MEMORY_SOURCES)[number];

/** Where a fact came from, highest trust first (spec 4.1.1). A higher source always wins. */
export const FACT_SOURCES = ['user', 'confirmed', 'memory', 'adult_default', 'read', 'assumed', 'rule_default'] as const;
export type FactSource = (typeof FACT_SOURCES)[number];

/** True when `a` may replace `b` without asking (a is at least as trusted). */
export function outranksOrEqual(a: FactSource, b: FactSource): boolean {
  return FACT_SOURCES.indexOf(a) <= FACT_SOURCES.indexOf(b);
}

/** Usual-weather bands a catalog condition can name (the W1 question's values). */
export const CLIMATE_BANDS = ['warm', 'mild', 'cold'] as const;
export type ClimateBand = (typeof CLIMATE_BANDS)[number];

/** What a fact is about. */
export type FactScope = 'trip' | 'stop' | 'person';

type FactDef = { scope: FactScope; values: readonly string[]; multi: boolean };

/**
 * Every fact the list needs (spec 4.1.2) and the facts Scout's questions
 * fill (spec 4.1.3). A question's options must map to these values.
 */
export const FACTS = {
  getting_there: { scope: 'trip', values: TRANSPORT, multi: true },
  staying_in: { scope: 'trip', values: STAY_TYPES, multi: true },
  laundry: { scope: 'trip', values: LAUNDRY, multi: false },
  luggage: { scope: 'trip', values: ['carry_on_only', 'one_checked', 'checked_as_needed'], multi: false },
  doing: { scope: 'trip', values: ACTIVITIES, multi: true },
  style: { scope: 'trip', values: STYLES, multi: false },
  car_seats: { scope: 'trip', values: ['bringing', 'renting', 'not_needed'], multi: false },
  dress_code: { scope: 'trip', values: ['formal', 'smart_casual', 'casual'], multi: false },
  hikes: { scope: 'trip', values: ['short_walks', 'day_hikes'], multi: false },
  ski_gear: { scope: 'trip', values: ['renting', 'own', 'clothes_only'], multi: false },
  camping_gear: { scope: 'trip', values: ['own', 'provided'], multi: false },
  leg: { scope: 'stop', values: TRANSPORT, multi: false },
  stay: { scope: 'stop', values: STAY_TYPES, multi: false },
  weather: { scope: 'stop', values: ['warm', 'mild', 'cold', 'mix'], multi: false },
  pull_ups: { scope: 'person', values: ['nights', 'day_and_night', 'no'], multi: false },
  getting_around: { scope: 'person', values: ['stroller', 'carrier', 'on_foot', 'mix'], multi: false },
  sleeping: { scope: 'person', values: ['crib_there', 'travel_crib', 'shares_bed'], multi: false },
  travels_with: { scope: 'person', values: TRAVELS_WITH, multi: true },
} as const satisfies Record<string, FactDef>;

export type FactKey = keyof typeof FACTS;
export const FACT_KEYS = Object.keys(FACTS) as FactKey[];

/** Facts S04 counts for "All 6 covered". */
export const COVERED_FACTS = ['getting_there', 'staying_in', 'laundry', 'luggage', 'doing', 'style'] as const;

export function isFactValue(key: FactKey, value: string): boolean {
  return (FACTS[key].values as readonly string[]).includes(value);
}

/** Scout's four jobs (spec 4.2.1). */
export const SCOUT_JOBS = ['read', 'ask', 'build', 'change'] as const;
export type ScoutJob = (typeof SCOUT_JOBS)[number];

/** How a Scout run ended (architecture.md, failure table). */
export const SCOUT_OUTCOMES = ['ok', 'repaired', 'partial', 'fallback'] as const;
export type ScoutOutcome = (typeof SCOUT_OUTCOMES)[number];

export const FALLBACK_REASONS = ['timeout', 'schema', 'quality', 'empty', 'limit', 'error'] as const;
export type FallbackReason = (typeof FALLBACK_REASONS)[number];

/** Validator rule names, used as keys of `drop_reasons` (scout-design.md, Validator). */
export const DROP_RULES = [
  'schema',
  'unknown_owner',
  'unknown_line',
  'invented_item',
  'catalog_mismatch',
  'qty_range',
  'qty_band',
  'duplicate',
  'limit',
  'reason_missing',
  'bank',
  'override',
  'forbidden_fact',
  'memory_blocklist',
  'scope',
] as const;
export type DropRule = (typeof DROP_RULES)[number];

/** Quantities on every line are bounded to this range (spec 4.1.5). */
export const NEED_MIN = 1;
export const NEED_MAX = 99;
