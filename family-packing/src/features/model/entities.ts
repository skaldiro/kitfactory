/**
 * The data model (spec 4.1.5, 4.2.6, 4.3.2): one schema per record, from which
 * the TypeScript type is inferred. The same shapes live on the phone (guests,
 * offline) and, from W5-02 and W9-02, in Postgres.
 *
 * - Every record carries `household_id`; access rules check it on every read and write.
 * - IDs are UUIDs made on the phone, so nothing is renumbered when a guest
 *   household moves to an account (R1).
 * - Dates are `YYYY-MM-DD`; times are ISO 8601 with a zone.
 */
import {
  arr,
  bool,
  int,
  isoDate,
  isoTime,
  num,
  nullable,
  obj,
  oneOf,
  opt,
  refine,
  str,
  uuid,
  type Infer,
  type Schema,
} from '../../lib/schema.ts';
import {
  ACTIVITIES,
  AGE_BANDS,
  CLIMATE_BANDS,
  BAG_TYPES,
  CATEGORIES,
  CREW_COLORS,
  DROP_RULES,
  FACT_KEYS,
  FACT_SOURCES,
  FACTS,
  FALLBACK_REASONS,
  ITEM_SOURCES,
  MEMORY_KINDS,
  MEMORY_SOURCES,
  MEMORY_STATUSES,
  NEED_MAX,
  NEED_MIN,
  SCOUT_JOBS,
  SCOUT_OUTCOMES,
  SHOPPING,
  STAY_TYPES,
  STYLES,
  TRANSPORT,
  TRIP_STATUSES,
  isFactValue,
  type FactKey,
} from './vocab.ts';
import { STOP_PLACE_KINDS } from '../places/kinds.ts';

const firstName = () => str({ min: 1, max: 30, trim: true });

// Household ---------------------------------------------------------------

export const HouseholdSchema = obj({
  id: uuid(),
  created_at: isoTime(),
  /** The creator's adult id (decision 37). Null while the household is a guest's. */
  admin_adult_id: nullable(uuid()),
  /** US at launch (decision 10); used for plug adapters. ISO 3166-1 alpha-2. */
  home_country: str({ pattern: /^[A-Z]{2}$/ }),
  /** Read by the access check (decision 6). Only `free` exists at launch. */
  plan: oneOf(['free'] as const),
});
export type Household = Infer<typeof HouseholdSchema>;

// Adult account -----------------------------------------------------------

export const AdultSettingsSchema = obj({
  temp_unit: oneOf(['F', 'C'] as const),
  default_style: nullable(oneOf(STYLES)),
  suggest_memories: bool(),
  email_on_join: bool(),
});
export type AdultSettings = Infer<typeof AdultSettingsSchema>;

export const DEFAULT_ADULT_SETTINGS: AdultSettings = {
  temp_unit: 'F',
  default_style: null,
  suggest_memories: true,
  email_on_join: true,
};

/** An account: an adult 18 and over (decision 38). Guests have none. */
export const AdultSchema = obj({
  id: uuid(),
  household_id: uuid(),
  first_name: firstName(),
  /** Sign-in only. */
  email: str({ min: 3, max: 254, pattern: /^[^\s@]+@[^\s@]+$/ }),
  joined_at: isoTime(),
  settings: AdultSettingsSchema,
  /** The adult's own crew profile. */
  crew_person_id: uuid(),
});
export type Adult = Infer<typeof AdultSchema>;

// Person (crew profile) ---------------------------------------------------

/**
 * A crew profile. Kids are profiles, never accounts (R6). Adults have no age
 * fields; kids have an age with the date it was set, and optionally a birth
 * month and year (decision 13).
 */
export const PersonSchema = refine(
  obj({
    id: uuid(),
    household_id: uuid(),
    kind: oneOf(['adult', 'child'] as const),
    first_name: firstName(),
    color: oneOf(CREW_COLORS),
    /** Set when removed from the crew; the name stays on past trips. */
    removed_at: nullable(isoTime()),
    /** Children only: whole years, 0 to 17. */
    age_years: opt(int({ min: 0, max: 17 })),
    /** Children under 2 only: age in months, 0 to 23 (the stepper counts months under 2). */
    age_months: opt(nullable(int({ min: 0, max: 23 }))),
    /** Children only: the date the age was entered, so it ages forward. */
    age_set_on: opt(isoDate()),
    birth_month: opt(nullable(int({ min: 1, max: 12 }))),
    birth_year: opt(nullable(int({ min: 1990, max: 2200 }))),
  }),
  (p) => {
    const problems: string[] = [];
    const childFields = ['age_years', 'age_months', 'age_set_on', 'birth_month', 'birth_year'] as const;
    if (p.kind === 'adult') {
      for (const f of childFields) if (p[f] !== undefined) problems.push(`${f}: adults have no age (decision 13)`);
    } else {
      if (p.age_years === undefined) problems.push('age_years: required for a child');
      if (p.age_set_on === undefined) problems.push('age_set_on: required for a child');
      const months = p.age_months ?? null;
      if (months !== null && p.age_years !== Math.floor(months / 12)) {
        problems.push('age_months: must agree with age_years');
      }
      if (months === null && p.age_years !== undefined && p.age_years < 2) {
        problems.push('age_months: required under 2');
      }
    }
    return problems;
  },
);
export type Person = Infer<typeof PersonSchema>;

// Facts and answers -------------------------------------------------------

/** What a fact or a question is about: the whole trip, a stop (by position) or a person. */
export const AboutSchema = obj({
  stop: opt(int({ min: 1, max: 20 })),
  person_id: opt(uuid()),
});
export type About = Infer<typeof AboutSchema>;

export const TripFactSchema = refine(
  obj({
    key: oneOf(FACT_KEYS),
    value: arr(str({ min: 1 }), { min: 1, unique: true }),
    about: opt(AboutSchema),
    source: oneOf(FACT_SOURCES),
    confirmed: bool(),
  }),
  (f) => factProblems(f.key, f.value, f.about),
);
export type TripFact = Infer<typeof TripFactSchema>;

/** Shared rule for any fact-like value: right values, right count, right subject. */
export function factProblems(
  key: FactKey,
  values: readonly string[],
  about: { stop?: number; person_id?: string; person?: string } | undefined,
): string[] {
  const def = FACTS[key];
  const problems: string[] = [];
  for (const v of values) if (!isFactValue(key, v)) problems.push(`value: "${v}" is not a value of ${key}`);
  if (!def.multi && values.length > 1) problems.push(`value: ${key} takes one value`);
  const hasStop = about?.stop !== undefined;
  const hasPerson = about?.person_id !== undefined || about?.person !== undefined;
  if (def.scope === 'stop' && !hasStop) problems.push(`about: ${key} needs a stop`);
  if (def.scope === 'person' && !hasPerson) problems.push(`about: ${key} needs a person`);
  if (def.scope === 'trip' && hasPerson) problems.push(`about: ${key} is about the trip, not a person`);
  // Laundry "once" names the stop where the wash happens.
  if (key === 'laundry' && values.includes('once') && !hasStop) problems.push('about: laundry once needs the stop');
  return problems;
}

/** One answered or skipped question (S03), kept on the trip. */
export const TripAnswerSchema = obj({
  /** The question text as shown. */
  question: str({ min: 1, max: 200 }),
  fact: oneOf(FACT_KEYS),
  about: opt(AboutSchema),
  /** The chosen fact value; null when skipped. */
  option: nullable(str({ min: 1 })),
  /** True when skipped: Scout's stated assumption was saved, dashed. */
  assumed: bool(),
  source: oneOf(['scout', 'fallback'] as const),
});
export type TripAnswer = Infer<typeof TripAnswerSchema>;

// Trip and stop -----------------------------------------------------------

export const TripDigestSchema = obj({
  activities: arr(oneOf(ACTIVITIES)),
  stay_types: arr(oneOf(STAY_TYPES)),
  getting_there: arr(oneOf(TRANSPORT)),
  nights: int({ min: 0, max: 365 }),
  climate_bands: arr(oneOf(CLIMATE_BANDS)),
  crew_age_bands: arr(oneOf(AGE_BANDS)),
  /** Item names the family added themselves. */
  added: arr(str({ min: 1, max: 60 })),
  removed: arr(str({ min: 1, max: 60 })),
  /** Quantities changed by more than 1. */
  quantity_changes: arr(obj({ name: str({ min: 1, max: 60 }), from: int({ min: 1 }), to: int({ min: 1 }) })),
  unpacked: arr(str({ min: 1, max: 60 })),
  memories_used: arr(uuid()),
});
export type TripDigest = Infer<typeof TripDigestSchema>;

export const TripSchema = obj({
  id: uuid(),
  household_id: uuid(),
  name: str({ min: 1, max: 40, trim: true }),
  name_source: oneOf(['scout', 'user'] as const),
  status: oneOf(TRIP_STATUSES),
  /** Adult id, or null for a guest. */
  created_by: nullable(uuid()),
  created_at: isoTime(),
  updated_at: isoTime(),
  getting_there: arr(oneOf(TRANSPORT), { unique: true }),
  staying_in: arr(oneOf(STAY_TYPES), { unique: true }),
  activities: arr(oneOf(ACTIVITIES), { unique: true }),
  /** Stored as typed; never interpreted as health data (decision 39). */
  note: str({ max: 2000 }),
  style: nullable(oneOf(STYLES)),
  facts: arr(TripFactSchema),
  answers: arr(TripAnswerSchema, { max: 6 }),
  /** Person ids on this trip. */
  people: arr(uuid(), { min: 1, unique: true }),
  from_trip_id: nullable(uuid()),
  digest: nullable(TripDigestSchema),
  d1_shown_on: nullable(isoDate()),
});
export type Trip = Infer<typeof TripSchema>;

/**
 * Where a stop is (spec 4.1.2, "Per stop: place"; W6-08, issue #64). `user`:
 * the parent picked it in the place search, and Scout's J1 never replaces it;
 * `read`: J1 placed a stop nobody picked. Trips saved before W6-08 have only
 * label, country, lat, lon and resolved_by.
 */
export const PlaceSchema = obj({
  /** "Florence, Tuscany, Italy", or the parent's own name: "Grandma's farm". */
  label: str({ min: 1, max: 80 }),
  country: str({ pattern: /^[A-Z]{2}$/ }),
  /** Null for a country or region picked without saying where in it: no weather as if exact. */
  lat: nullable(num({ min: -90, max: 90 })),
  lon: nullable(num({ min: -180, max: 180 })),
  resolved_by: oneOf(['read', 'user'] as const),
  kind: opt(oneOf(STOP_PLACE_KINDS)),
  /** First-level region: "Tuscany", "California". */
  region: opt(nullable(str({ min: 1, max: 80 }))),
  /** Second-level region: "Monroe County". */
  subregion: opt(nullable(str({ min: 1, max: 80 }))),
  /** "geonames:3176959" or "kitmunk:lake-tahoe", in the bundled place file. */
  source_id: opt(nullable(str({ min: 1, max: 60 }))),
  /** The town a parent's own place or a big area is near: "Rome, Lazio, Italy". */
  near: opt(nullable(str({ min: 1, max: 80 }))),
});

export const ClimateSchema = obj({
  low: num({ min: -60, max: 60 }),
  high: num({ min: -60, max: 60 }),
  /** Always Celsius in storage; shown in the adult's unit. */
  unit: oneOf(['C'] as const),
  wet_days_per_week: num({ min: 0, max: 7 }),
  sky: str({ max: 60 }),
  source: oneOf(['nasa_power', 'question'] as const),
  fetched_at: isoTime(),
});

export const StopSchema = refine(
  obj({
    id: uuid(),
    household_id: uuid(),
    trip_id: uuid(),
    /** 1-based order. */
    position: int({ min: 1, max: 20 }),
    place_text: str({ min: 1, max: 120, trim: true }),
    place: nullable(PlaceSchema),
    start_date: isoDate(),
    end_date: isoDate(),
    /** How they get here from the previous stop; null for the first stop. */
    arrive_by: nullable(oneOf(TRANSPORT)),
    /** Overrides the trip's staying_in for this stop. */
    stay_type: nullable(oneOf(STAY_TYPES)),
    climate: nullable(ClimateSchema),
  }),
  (s) => {
    const problems: string[] = [];
    if (s.end_date < s.start_date) problems.push('end_date: before start_date');
    if (s.position === 1 && s.arrive_by !== null) problems.push('arrive_by: the first stop has no leg before it');
    return problems;
  },
);
export type Stop = Infer<typeof StopSchema>;

// Bag and item line -------------------------------------------------------

export const BagSchema = obj({
  id: uuid(),
  household_id: uuid(),
  trip_id: uuid(),
  name: str({ min: 1, max: 30, trim: true }),
  type: oneOf(BAG_TYPES),
  position: int({ min: 1 }),
});
export type Bag = Infer<typeof BagSchema>;

export const ItemLineSchema = refine(
  obj({
    id: uuid(),
    household_id: uuid(),
    trip_id: uuid(),
    /** Person id, or null for Shared. */
    owner_person_id: nullable(uuid()),
    /** Null for a custom item. */
    catalog_item_id: nullable(str({ min: 1 })),
    name: str({ min: 1, max: 60, trim: true }),
    renamed: bool(),
    category: oneOf(CATEGORIES),
    need: int({ min: NEED_MIN, max: NEED_MAX }),
    packed: int({ min: 0, max: NEED_MAX }),
    /** Independent of packing (R5). */
    shopping: oneOf(SHOPPING),
    bag_id: nullable(uuid()),
    note: str({ max: 300 }),
    source: oneOf(ITEM_SOURCES),
    /** Scout lines only. */
    reason: nullable(str({ min: 1, max: 120 })),
    scout_run_id: nullable(uuid()),
    /** "Check size" on S12. */
    size_check: bool(),
    updated_at: isoTime(),
    /** Adult id, or null for a guest. */
    updated_by: nullable(uuid()),
  }),
  (l) => {
    const problems: string[] = [];
    if (l.packed > l.need) problems.push('packed: more than need');
    if (l.reason !== null && l.source !== 'scout') problems.push('reason: only Scout lines have a reason');
    return problems;
  },
);
export type ItemLine = Infer<typeof ItemLineSchema>;

// Memory ------------------------------------------------------------------

export const MemorySchema = obj({
  id: uuid(),
  household_id: uuid(),
  /** Null for a household memory. */
  person_id: nullable(uuid()),
  kind: oneOf(MEMORY_KINDS),
  /** One sentence, written by Scout, editable by the user. */
  text: str({ min: 1, max: 120, trim: true }),
  /** Catalog id or a custom name, for the item kinds. */
  item_ref: nullable(str({ min: 1, max: 60 })),
  status: oneOf(MEMORY_STATUSES),
  source: oneOf(MEMORY_SOURCES),
  source_trip_id: nullable(uuid()),
  created_by: nullable(uuid()),
  confirmed_at: nullable(isoTime()),
  last_used_trip_id: nullable(uuid()),
  use_count: int({ min: 0 }),
  /** At 3, the memory stops going to Scout (Q23). */
  trips_since_used: int({ min: 0 }),
});
export type Memory = Infer<typeof MemorySchema>;

// Scout card --------------------------------------------------------------

/**
 * A stored change (S05 card or S08 row). Same shape as J4's `Change`, with
 * the per-call refs already mapped back to ids: `owner` is a person id or
 * `shared`, `line_id` an item line id.
 */
export const StoredChangeSchema = obj({
  kind: oneOf(['add', 'change', 'remove'] as const),
  line_id: opt(uuid()),
  owner: opt(str({ min: 1 })),
  catalog_id: opt(str({ min: 1 })),
  custom_name: opt(str({ min: 1, max: 60 })),
  category: opt(oneOf(CATEGORIES)),
  need: opt(int({ min: NEED_MIN, max: NEED_MAX })),
  name: opt(str({ min: 1, max: 60 })),
  note: opt(str({ max: 300 })),
  reason: str({ min: 1, max: 120 }),
});

export const StoredMemoryProposalSchema = obj({
  person_id: nullable(uuid()),
  kind: oneOf(MEMORY_KINDS),
  text: str({ min: 1, max: 120 }),
  item: nullable(str({ min: 1, max: 60 })),
});

export const ScoutCardSchema = obj({
  id: uuid(),
  household_id: uuid(),
  trip_id: uuid(),
  title: str({ min: 1, max: 80 }),
  body: str({ min: 1, max: 240 }),
  proposal: arr(StoredChangeSchema),
  memory_proposal: nullable(StoredMemoryProposalSchema),
  state: oneOf(['open', 'accepted', 'declined'] as const),
  position: int({ min: 1, max: 3 }),
});
export type ScoutCard = Infer<typeof ScoutCardSchema>;

// Scout run log (server) --------------------------------------------------

/**
 * One row per Scout call (spec 4.2.6), written by the Edge Function. Never
 * holds names, note or request text, typed item names, emails or account ids.
 */
export const ScoutRunSchema = refine(
  obj({
    id: uuid(),
    /** Household id, or the guest's anonymous session id. */
    household_id: uuid(),
    trip_id: nullable(uuid()),
    job: oneOf(SCOUT_JOBS),
    prompt_version: str({ min: 1, max: 20 }),
    model: str({ min: 1, max: 60 }),
    effort: oneOf(['low', 'medium', 'high'] as const),
    started_at: isoTime(),
    latency_ms: int({ min: 0 }),
    input_tokens: int({ min: 0 }),
    output_tokens: int({ min: 0 }),
    cached_tokens: int({ min: 0 }),
    cost_usd: num({ min: 0 }),
    outcome: oneOf(SCOUT_OUTCOMES),
    reason: nullable(oneOf(FALLBACK_REASONS)),
    lines_proposed: int({ min: 0 }),
    lines_dropped: int({ min: 0 }),
    drop_reasons: obj(
      Object.fromEntries(DROP_RULES.map((r) => [r, opt(int({ min: 1 }))])) as Record<
        (typeof DROP_RULES)[number],
        Schema<number> & { optional: true }
      >,
    ),
    /** Fact keys of the questions asked (J2). */
    questions_asked: arr(oneOf(FACT_KEYS)),
    retry_count: int({ min: 0, max: 1 }),
  }),
  (r) => outcomeProblems(r.outcome, r.reason, r.lines_dropped),
);
export type ScoutRun = Infer<typeof ScoutRunSchema>;

/**
 * The outcome rules shared by the log and the response (architecture.md):
 * a fallback always names its reason; nothing else has one; `ok` and
 * `repaired` dropped nothing; `partial` dropped something.
 */
export function outcomeProblems(outcome: string, reason: string | null | undefined, dropped: number): string[] {
  const problems: string[] = [];
  const hasReason = reason !== null && reason !== undefined;
  if (outcome === 'fallback' && !hasReason) problems.push('reason: a fallback names its reason');
  if (outcome !== 'fallback' && hasReason) problems.push(`reason: only a fallback has a reason, not ${outcome}`);
  if ((outcome === 'ok' || outcome === 'repaired') && dropped > 0) {
    problems.push(`outcome: ${outcome} with dropped lines must be partial`);
  }
  if (outcome === 'partial' && dropped === 0) problems.push('outcome: partial needs at least one dropped line');
  return problems;
}

// Invite, usage count, app settings (server) -----------------------------

export const InviteSchema = obj({
  id: uuid(),
  household_id: uuid(),
  /** The crew person the invite is for (decision 37). */
  crew_person_id: uuid(),
  /** Null for a link invite. */
  email: nullable(str({ min: 3, max: 254, pattern: /^[^\s@]+@[^\s@]+$/ })),
  /** The admin. */
  created_by: uuid(),
  /** 7 days after creation. */
  expires_at: isoTime(),
  accepted_by: nullable(uuid()),
});
export type Invite = Infer<typeof InviteSchema>;

/** One row per household, account and 30-day period (decision 6). Written by Edge Functions. */
export const UsageCountSchema = obj({
  household_id: uuid(),
  /** Null for a guest session. */
  adult_id: nullable(uuid()),
  period_start: isoDate(),
  trips_created: int({ min: 0 }),
  list_builds: int({ min: 0 }),
  change_requests: int({ min: 0 }),
});
export type UsageCount = Infer<typeof UsageCountSchema>;

const JobSettingsSchema = obj({
  model: str({ min: 1, max: 60 }),
  effort: oneOf(['low', 'medium', 'high'] as const),
  prompt_version: str({ min: 1, max: 20 }),
  /** p95 latency budget (spec 4.2.1). */
  latency_budget_ms: int({ min: 500, max: 60000 }),
});

/**
 * Server settings, not per household; a founder changes them without an app
 * release (Q32). Read by every Edge Function.
 */
export const AppSettingsSchema = obj({
  guest_limits: obj({
    list_builds: int({ min: 0 }),
    change_requests: int({ min: 0 }),
    read_ask_per_minute: int({ min: 0 }),
  }),
  household_limits: obj({
    list_builds_per_30_days: int({ min: 0 }),
    change_requests_per_30_days: int({ min: 0 }),
  }),
  daily_spend_stop_usd: num({ min: 0 }),
  /** Decision 32: share of lines dropped above which a run is a fallback. */
  fallback_drop_share: num({ min: 0, max: 1 }),
  jobs: obj({ read: JobSettingsSchema, ask: JobSettingsSchema, build: JobSettingsSchema, change: JobSettingsSchema }),
});
export type AppSettings = Infer<typeof AppSettingsSchema>;

/**
 * Starting values (spec 4.2.1, 4.2.5, decision 32). Models are the starting
 * models; decision 31 is still open and picks per job in week 8. J1 and J2
 * budgets and the J2 prompt were changed on Dec 16 after live measurement
 * (W6-02, #84). The migrations seed the same row; sql.test.ts checks it.
 */
export const DEFAULT_APP_SETTINGS: AppSettings = {
  guest_limits: { list_builds: 1, change_requests: 1, read_ask_per_minute: 30 },
  household_limits: { list_builds_per_30_days: 30, change_requests_per_30_days: 200 },
  daily_spend_stop_usd: 5,
  fallback_drop_share: 0.2,
  jobs: {
    read: { model: 'claude-haiku-5-5', effort: 'low', prompt_version: 'read.v1', latency_budget_ms: 4000 },
    ask: { model: 'claude-haiku-5-5', effort: 'low', prompt_version: 'ask.v2', latency_budget_ms: 6000 },
    build: { model: 'claude-sonnet-5-5', effort: 'medium', prompt_version: 'build.v1', latency_budget_ms: 15000 },
    change: { model: 'claude-sonnet-5-5', effort: 'medium', prompt_version: 'change.v1', latency_budget_ms: 8000 },
  },
};
