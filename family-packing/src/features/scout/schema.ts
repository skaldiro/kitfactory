/**
 * Scout's request and answer formats for its four jobs (spec 4.2,
 * docs/scout-design.md), shared by the app and the Edge Functions.
 *
 * - Each answer schema becomes the job's JSON output format (`answerJsonSchema`).
 * - `parseAnswer` is the `schema` step of the validator: a structural check.
 *   Line-level rules (unknown owner, quantity band, limits, duplicates and
 *   the rest) drop lines later and never fail the whole answer.
 * - People and lines are short per-call refs ("p1", "l42"); database ids
 *   never reach the model.
 * - Changing these shapes is a spec change and bumps SCOUT_SCHEMA_VERSION.
 *   The phone checks the version and falls back to the rule list on a mismatch.
 *
 * Relative imports only: the Edge Functions (Deno) import this file.
 */
import { factProblems, outcomeProblems } from '../model/entities.ts';
import {
  AGE_BANDS,
  CATEGORIES,
  CLIMATE_BANDS,
  FACT_KEYS,
  FACT_SOURCES,
  FALLBACK_REASONS,
  MEMORY_KINDS,
  NEED_MAX,
  NEED_MIN,
  SCOUT_JOBS,
  SCOUT_OUTCOMES,
  STAY_TYPES,
  TRANSPORT,
  TRAVELS_WITH,
  type FallbackReason,
  type ScoutJob,
  type ScoutOutcome,
} from '../model/vocab.ts';
import { healthWordIn } from './health.ts';
import {
  anyValue,
  arr,
  int,
  isoDate,
  nullable,
  num,
  obj,
  oneOf,
  opt,
  parse,
  refine,
  str,
  tagged,
  uuid,
  type Infer,
  type Issue,
  type JsonSchema,
  type ParseResult,
  type Schema,
} from '../../lib/schema.ts';

export const SCOUT_SCHEMA_VERSION = 1;

/** Limits the validator applies line by line (spec 4.2.3, 4.2.4). Over them, the first ones are kept. */
export const ANSWER_LIMITS = {
  build_additions: 40,
  build_adjustments: 40,
  change_changes: 30,
  reason_chars: 120,
} as const;

// Refs and shared pieces ---------------------------------------------------

const personRef = () => str({ pattern: /^p\d{1,3}$/ });
const lineRef = () => str({ pattern: /^l\d{1,4}$/ });
const memoryRef = () => str({ pattern: /^m\d{1,3}$/ });
/** A person ref or `shared`. */
const owner = () => str({ pattern: /^(p\d{1,3}|shared)$/ });
const reason = () => str({ min: 1, max: ANSWER_LIMITS.reason_chars });

export const PersonRefSchema = obj({
  ref: personRef(),
  first_name: str({ min: 1, max: 30 }),
  age_band: oneOf(AGE_BANDS),
  travels_with: opt(arr(oneOf(TRAVELS_WITH), { unique: true })),
});
export type PersonRef = Infer<typeof PersonRefSchema>;

/** What a fact or question is about, in per-call refs. */
const ScoutAboutSchema = obj({ stop: opt(int({ min: 1, max: 20 })), person: opt(personRef()) });

export const ScoutFactSchema = refine(
  obj({
    key: oneOf(FACT_KEYS),
    value: arr(str({ min: 1 }), { min: 1, unique: true }),
    about: opt(ScoutAboutSchema),
    source: oneOf(FACT_SOURCES),
  }),
  (f) => factProblems(f.key, f.value, f.about),
);

export const TripSummarySchema = obj({
  nights: int({ min: 0, max: 365 }),
  stops: arr(
    obj({
      position: int({ min: 1, max: 20 }),
      label: str({ min: 1, max: 120 }),
      country: opt(str({ pattern: /^[A-Z]{2}$/ })),
      start_date: isoDate(),
      end_date: isoDate(),
      arrive_by: opt(oneOf(TRANSPORT)),
      stay: opt(oneOf(STAY_TYPES)),
      /** Usual weather, °C (J3 only). */
      climate: opt(
        obj({ low: num(), high: num(), wet_days_per_week: num({ min: 0, max: 7 }), band: oneOf(CLIMATE_BANDS) }),
      ),
    }),
    { min: 1 },
  ),
  facts: arr(ScoutFactSchema),
  people: arr(PersonRefSchema, { min: 1 }),
});
export type TripSummary = Infer<typeof TripSummarySchema>;

/** A confirmed memory as Scout sees it (spec 4.3.3). */
export const MemoryForScoutSchema = obj({
  ref: memoryRef(),
  person: opt(personRef()),
  kind: oneOf(MEMORY_KINDS),
  text: str({ min: 1, max: 120 }),
});

/** A past trip's digest as Scout sees it: no ids, no free text from notes (spec 4.3.4). */
export const DigestForScoutSchema = obj({
  nights: int({ min: 0 }),
  activities: arr(str()),
  stay_types: arr(str()),
  getting_there: arr(str()),
  climate_bands: arr(oneOf(CLIMATE_BANDS)),
  crew_age_bands: arr(oneOf(AGE_BANDS)),
  added: arr(str({ max: 60 })),
  removed: arr(str({ max: 60 })),
  quantity_changes: arr(obj({ name: str({ max: 60 }), from: int({ min: 1 }), to: int({ min: 1 }) })),
  unpacked: arr(str({ max: 60 })),
});

export const MemoryProposalSchema = obj({
  person: opt(personRef()),
  kind: oneOf(MEMORY_KINDS),
  text: str({ min: 1, max: 120 }),
  item: opt(str({ min: 1, max: 60 })),
});
export type MemoryProposal = Infer<typeof MemoryProposalSchema>;

const addFields = {
  owner: owner(),
  catalog_id: opt(str({ min: 1, max: 60 })),
  custom_name: opt(str({ min: 1, max: 60 })),
  category: oneOf(CATEGORIES),
  need: int({ min: NEED_MIN, max: NEED_MAX }),
  reason: reason(),
};

export const ChangeSchema = tagged('kind', {
  add: obj({ kind: oneOf(['add'] as const), ...addFields }),
  change: obj({
    kind: oneOf(['change'] as const),
    line_ref: lineRef(),
    need: opt(int({ min: NEED_MIN, max: NEED_MAX })),
    name: opt(str({ min: 1, max: 60 })),
    note: opt(str({ max: 300 })),
    reason: reason(),
  }),
  remove: obj({ kind: oneOf(['remove'] as const), line_ref: lineRef(), reason: reason() }),
});
export type Change = Infer<typeof ChangeSchema>;

// J1 Read --------------------------------------------------------------------

export const ReadRequestSchema = obj({
  mode: oneOf(['trip_note', 'voice', 'add_item', 'profile'] as const),
  text: str({ min: 1, max: 2000 }),
  people: arr(PersonRefSchema),
  stops: arr(obj({ position: int({ min: 1, max: 20 }), place_text: str({ min: 1, max: 120 }) })),
});
export type ReadRequest = Infer<typeof ReadRequestSchema>;

export const ReadAnswerSchema = obj({
  facts: arr(
    refine(
      obj({
        key: oneOf(FACT_KEYS),
        value: arr(str({ min: 1 }), { min: 1, unique: true }),
        about: opt(ScoutAboutSchema),
        /** The words it came from. */
        evidence: str({ min: 1, max: 60 }),
      }),
      (f) => factProblems(f.key, f.value, f.about),
    ),
  ),
  stops: opt(
    arr(
      obj({
        position: int({ min: 1, max: 20 }),
        place_text: str({ min: 1, max: 120 }),
        label: str({ min: 1, max: 80 }),
        country: str({ pattern: /^[A-Z]{2}$/ }),
        lat: num({ min: -90, max: 90 }),
        lon: num({ min: -180, max: 180 }),
        start_date: opt(isoDate()),
        end_date: opt(isoDate()),
        confidence: oneOf(['high', 'low'] as const),
      }),
    ),
  ),
  /** Voice mode only. */
  people: opt(arr(obj({ first_name: str({ min: 1, max: 30 }), age_band: opt(oneOf(AGE_BANDS)) }))),
  items: opt(
    arr(
      obj({
        owner: owner(),
        name: str({ min: 1, max: 60 }),
        catalog_id: opt(str({ min: 1, max: 60 })),
        category: opt(oneOf(CATEGORIES)),
        need: int({ min: NEED_MIN, max: NEED_MAX }),
      }),
    ),
  ),
  removals: opt(arr(obj({ name: str({ min: 1, max: 60 }), owner: opt(owner()) }))),
});
export type ReadAnswer = Infer<typeof ReadAnswerSchema>;

// J2 Ask ---------------------------------------------------------------------

export const AskRequestSchema = obj({
  trip: TripSummarySchema,
  /** Facts still unknown, with how many lines each value would change. */
  unknown_facts: arr(
    obj({ key: oneOf(FACT_KEYS), about: opt(ScoutAboutSchema), lines_changed: int({ min: 0 }) }),
  ),
  memories: arr(MemoryForScoutSchema, { max: 8 }),
  default_style: opt(oneOf(['light', 'balanced', 'ready'] as const)),
});
export type AskRequest = Infer<typeof AskRequestSchema>;

export const QuestionSchema = refine(
  obj({
    /** The fact the answer fills (spec 4.1.2). */
    fact: oneOf(FACT_KEYS),
    about: opt(ScoutAboutSchema),
    /** The "Asking because" line. */
    because: str({ min: 1, max: 100 }),
    /** The question as shown, names filled in. */
    text: str({ min: 1, max: 120 }),
    /** 2 to 4 options, each mapped to a value of the fact. No free text. */
    options: arr(obj({ label: str({ min: 1, max: 40 }), value: str({ min: 1 }) }), { min: 2, max: 4 }),
    /** The fact value saved, dashed, when the question is skipped: the safe one. */
    skip_value: str({ min: 1 }),
  }),
  (q) => {
    const problems = factProblems(q.fact, [], q.about).filter((p) => !p.startsWith('value'));
    for (const o of q.options) {
      problems.push(...factProblems(q.fact, [o.value], q.about).filter((p) => p.startsWith('value')));
    }
    problems.push(...factProblems(q.fact, [q.skip_value], q.about).filter((p) => p.startsWith('value')));
    const values = q.options.map((o) => o.value);
    if (new Set(values).size !== values.length) problems.push('options: two options map to the same value');
    return problems.map((p) => p.replace(/^value:/, 'options:'));
  },
);
export type Question = Infer<typeof QuestionSchema>;

export const AskAnswerSchema = obj({
  questions: arr(QuestionSchema, { max: 6 }),
  assumed_facts: arr(
    refine(
      obj({
        key: oneOf(FACT_KEYS),
        value: arr(str({ min: 1 }), { min: 1, unique: true }),
        about: opt(ScoutAboutSchema),
        reason: str({ min: 1, max: 100 }),
      }),
      (f) => factProblems(f.key, f.value, f.about),
    ),
  ),
  trip_names: arr(str({ min: 1, max: 40 }), { min: 1, max: 3 }),
});
export type AskAnswer = Infer<typeof AskAnswerSchema>;

// J3 Build -------------------------------------------------------------------

export const BuildRequestSchema = obj({
  trip: TripSummarySchema,
  memories: arr(MemoryForScoutSchema, { max: 15 }),
  past_trips: arr(DigestForScoutSchema, { max: 2 }),
  /** The rule list, compact. */
  rule_list: arr(
    obj({
      ref: lineRef(),
      owner: owner(),
      catalog_id: opt(str({ min: 1, max: 60 })),
      custom_name: opt(str({ min: 1, max: 60 })),
      need: int({ min: NEED_MIN, max: NEED_MAX }),
    }),
  ),
  /** Catalog ids in the cached catalog subset (about 150 at most). */
  catalog_ids: arr(str({ min: 1, max: 60 }), { max: 200 }),
});
export type BuildRequest = Infer<typeof BuildRequestSchema>;

export const ScoutCardAnswerSchema = obj({
  title: str({ min: 1, max: 80 }),
  body: str({ min: 1, max: 240 }),
  changes: arr(ChangeSchema),
  memory: opt(MemoryProposalSchema),
});

export const BuildAnswerSchema = obj({
  additions: arr(obj(addFields)),
  adjustments: arr(obj({ rule_line_ref: lineRef(), need: int({ min: NEED_MIN, max: NEED_MAX }), reason: reason() })),
  cards: arr(ScoutCardAnswerSchema, { max: 3 }),
});
export type BuildAnswer = Infer<typeof BuildAnswerSchema>;

// J4 Change ------------------------------------------------------------------

export const ChangeRequestSchema = obj({
  /** The parent's words, or a generated line for M1 edits ("Trip changed: 9 nights to 5 nights"). */
  request: str({ min: 1, max: 1000 }),
  trip: TripSummarySchema,
  memories: arr(MemoryForScoutSchema, { max: 10 }),
  from_trip: opt(DigestForScoutSchema),
  list: arr(
    obj({
      ref: lineRef(),
      name: str({ min: 1, max: 60 }),
      owner: owner(),
      category: oneOf(CATEGORIES),
      need: int({ min: NEED_MIN, max: NEED_MAX }),
      packed: int({ min: 0, max: NEED_MAX }),
      bag: opt(str({ max: 30 })),
    }),
  ),
  catalog_ids: arr(str({ min: 1, max: 60 }), { max: 200 }),
});
export type ChangeRequest = Infer<typeof ChangeRequestSchema>;

export const ChangeAnswerSchema = refine(
  obj({
    changes: arr(ChangeSchema),
    memory: opt(MemoryProposalSchema),
    /** "Your list already covers that." when nothing changes. */
    no_change_reply: opt(str({ min: 1, max: 160 })),
  }),
  (a) => {
    if (a.changes.length === 0 && a.no_change_reply === undefined) {
      return ['no_change_reply: needed when there are no changes'];
    }
    if (a.changes.length > 0 && a.no_change_reply !== undefined) {
      return ['no_change_reply: only when there are no changes'];
    }
    return [];
  },
);
export type ChangeAnswer = Infer<typeof ChangeAnswerSchema>;

// By job ---------------------------------------------------------------------

export const REQUEST_SCHEMAS = {
  read: ReadRequestSchema,
  ask: AskRequestSchema,
  build: BuildRequestSchema,
  change: ChangeRequestSchema,
} as const;

export const ANSWER_SCHEMAS = {
  read: ReadAnswerSchema,
  ask: AskAnswerSchema,
  build: BuildAnswerSchema,
  change: ChangeAnswerSchema,
} as const;

export type AnswerFor<J extends ScoutJob> = Infer<(typeof ANSWER_SCHEMAS)[J]>;
export type RequestFor<J extends ScoutJob> = Infer<(typeof REQUEST_SCHEMAS)[J]>;

/** The JSON Schema passed to the API as the job's output format. */
export function answerJsonSchema(job: ScoutJob): JsonSchema {
  return ANSWER_SCHEMAS[job].json();
}

/**
 * The validator's `schema` step for a model answer, given as text or as
 * already-parsed JSON. A failure here means one repair call, then a
 * `fallback: schema` (architecture.md).
 */
export function parseAnswer<J extends ScoutJob>(job: J, raw: unknown): ParseResult<AnswerFor<J>> {
  let value = raw;
  if (typeof raw === 'string') {
    try {
      value = JSON.parse(raw);
    } catch {
      return { ok: false, issues: [{ path: '$', message: 'not valid JSON' }] };
    }
  }
  return parse(ANSWER_SCHEMAS[job] as Schema<AnswerFor<J>>, value);
}

export function parseRequest<J extends ScoutJob>(job: J, value: unknown): ParseResult<RequestFor<J>> {
  return parse(REQUEST_SCHEMAS[job] as Schema<RequestFor<J>>, value);
}

/**
 * Why a memory proposal must be dropped (rule `memory_blocklist`, decision 39),
 * or null when it may be shown. Dropping it keeps the changes around it.
 */
export function memoryProposalProblem(memory: Pick<MemoryProposal, 'text' | 'item'>): string | null {
  const word = healthWordIn(memory.text) ?? (memory.item ? healthWordIn(memory.item) : null);
  return word ? `memory_blocklist: names "${word}"` : null;
}

// Response to the phone -------------------------------------------------------

const answerOrNull = (job: ScoutJob) => nullable(ANSWER_SCHEMAS[job] as Schema<unknown>);

/**
 * What an Edge Function returns to the phone for one run. Exactly one outcome;
 * a fallback names its reason and carries no answer, so the phone shows the
 * rule list with the honest line (spec 3.5). No path returns an empty or
 * trimmed answer as `ok`.
 */
export const ScoutResponseSchema = refine(
  obj({
    schema_version: int({ min: 1 }),
    job: oneOf(SCOUT_JOBS),
    run_id: uuid(),
    outcome: oneOf(SCOUT_OUTCOMES),
    reason: nullable(oneOf(FALLBACK_REASONS)),
    lines_dropped: int({ min: 0 }),
    /** Validated answer; null for a fallback. Checked against the job's schema below. */
    answer: anyValue(),
  }),
  (r) => {
    const problems = outcomeProblems(r.outcome, r.reason, r.lines_dropped);
    if (r.outcome === 'fallback' && r.answer !== null) problems.push('answer: a fallback carries no answer');
    if (r.outcome !== 'fallback') {
      if (r.answer === null) problems.push(`answer: ${r.outcome} needs an answer`);
      else {
        const issues: Issue[] = [];
        answerOrNull(r.job).check(r.answer, '$.answer', issues);
        problems.push(...issues.map((i) => `${i.path.replace(/^\$\./, '')}: ${i.message}`));
      }
    }
    return problems;
  },
);

export type ScoutResponse<J extends ScoutJob = ScoutJob> = {
  schema_version: number;
  job: J;
  run_id: string;
  outcome: ScoutOutcome;
  reason: FallbackReason | null;
  lines_dropped: number;
  answer: AnswerFor<J> | null;
};

/**
 * Check a response from the Edge Function. A wrong schema version, or any
 * issue, means the phone uses the rule list (`fallback: schema`).
 */
export function parseResponse(value: unknown): ParseResult<ScoutResponse> {
  const result = parse(ScoutResponseSchema, value);
  if (!result.ok) return result as ParseResult<ScoutResponse>;
  const r = result.value as ScoutResponse;
  if (r.schema_version !== SCOUT_SCHEMA_VERSION) {
    return {
      ok: false,
      issues: [{ path: '$.schema_version', message: `expected ${SCOUT_SCHEMA_VERSION}, got ${r.schema_version}` }],
    };
  }
  return { ok: true, value: r };
}
