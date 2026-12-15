/**
 * The catalog file format (spec 4.1.5; docs/catalog-format.md). W3-03 writes
 * catalog v1 in this format; W4-01's list generator reads it.
 *
 * The catalog is shared and read-only; it is not owned by a household.
 */
import {
  arr,
  int,
  obj,
  oneOf,
  opt,
  parse,
  refine,
  str,
  tagged,
  type Infer,
  type Issue,
  type ParseResult,
  type Schema,
} from '../../lib/schema';
import type { QuantityRule } from '../model/quantity';
import {
  AGE_BANDS,
  CATEGORIES,
  CHILD_AGE_BANDS,
  CLIMATE_BANDS,
  FACT_KEYS,
  FACTS,
  STYLES,
  isFactValue,
  type AgeBand,
  type ClimateBand,
  type FactKey,
  type PackingStyle,
} from '../model/vocab';

export const CATALOG_FORMAT = 'kitmunk-catalog';
export const CATALOG_FORMAT_VERSION = 1;

/**
 * A condition over the facts (spec 4.1.2). The spec's example
 * `activities has beach and age_band in [under1, 1to2]` is written
 * `{ "all": [ { "fact": "doing", "has": "beach" }, { "age_band": ["under1", "1to2"] } ] }`.
 */
export type Condition =
  | { all: Condition[] }
  | { any: Condition[] }
  | { not: Condition }
  /** The fact includes this value (for many-valued facts such as doing). */
  | { fact: FactKey; has: string }
  /** The fact's value is one of these. */
  | { fact: FactKey; in: string[] }
  /** The owner's age band at the trip is one of these. */
  | { age_band: AgeBand[] }
  /** Any stop's usual weather is in one of these bands. */
  | { climate: ClimateBand[] }
  /** Any stop has at least this many wet days per week. */
  | { wet_days_per_week_min: number }
  /** Nights in the whole trip, inclusive bounds. */
  | { nights: { min?: number; max?: number } }
  /** A stop is in a country other than home (passports, decision 42). */
  | { abroad: true }
  /** A stop is in a country where home plugs don't fit (plug adapters; plugs.ts). */
  | { foreign_plugs: true }
  /**
   * At least one child on the trip for whom the inner condition holds, checked
   * with that child's age band and facts (kids' shampoo when a child under 13
   * comes). Cannot nest inside another `any_child` or a `per_child_shared` rule.
   */
  | { any_child: Condition };

/** A condition schema; `perChild` marks one already checked per child, where `any_child` can't nest. */
const conditionSchemaFor = (perChild: boolean): Schema<Condition> => ({
  optional: false,
  json: () => ({ type: 'object', description: 'Condition; see docs/catalog-format.md' }),
  check(value, path, issues) {
    checkCondition(value, path, issues, 0, perChild);
  },
});
const conditionSchema = conditionSchemaFor(false);

function checkCondition(v: unknown, path: string, issues: Issue[], depth: number, perChild: boolean): void {
  if (depth > 6) {
    issues.push({ path, message: 'nested more than 6 deep' });
    return;
  }
  if (typeof v !== 'object' || v === null || Array.isArray(v)) {
    issues.push({ path, message: 'expected a condition object' });
    return;
  }
  const c = v as Record<string, unknown>;
  const keys = Object.keys(c).sort().join(',');
  const list = (x: unknown, allowed: readonly string[], at: string) => {
    if (!Array.isArray(x) || x.length === 0) issues.push({ path: at, message: 'expected a non-empty list' });
    else x.forEach((y, i) => !allowed.includes(y as string) && issues.push({ path: `${at}[${i}]`, message: `unknown value ${JSON.stringify(y)}` }));
  };
  switch (keys) {
    case 'all':
    case 'any':
      if (!Array.isArray(c[keys]) || (c[keys] as unknown[]).length === 0) {
        issues.push({ path: `${path}.${keys}`, message: 'expected a non-empty list' });
      } else (c[keys] as unknown[]).forEach((x, i) => checkCondition(x, `${path}.${keys}[${i}]`, issues, depth + 1, perChild));
      return;
    case 'not':
      checkCondition(c.not, `${path}.not`, issues, depth + 1, perChild);
      return;
    case 'any_child':
      if (perChild) issues.push({ path, message: 'any_child is already checked per child here; it cannot nest' });
      else checkCondition(c.any_child, `${path}.any_child`, issues, depth + 1, true);
      return;
    case 'fact,has':
    case 'fact,in': {
      const fact = c.fact as FactKey;
      if (!FACT_KEYS.includes(fact)) {
        issues.push({ path: `${path}.fact`, message: `unknown fact ${JSON.stringify(c.fact)}` });
        return;
      }
      if (keys === 'fact,has') {
        if (!FACTS[fact].multi) issues.push({ path: `${path}.has`, message: `${fact} has one value; use "in"` });
        if (typeof c.has !== 'string' || !isFactValue(fact, c.has)) {
          issues.push({ path: `${path}.has`, message: `not a value of ${fact}` });
        }
      } else list(c.in, FACTS[fact].values, `${path}.in`);
      return;
    }
    case 'age_band':
      list(c.age_band, AGE_BANDS, `${path}.age_band`);
      return;
    case 'climate':
      list(c.climate, CLIMATE_BANDS, `${path}.climate`);
      return;
    case 'wet_days_per_week_min':
      if (typeof c.wet_days_per_week_min !== 'number' || c.wet_days_per_week_min < 0 || c.wet_days_per_week_min > 7) {
        issues.push({ path: `${path}.wet_days_per_week_min`, message: 'expected 0 to 7' });
      }
      return;
    case 'nights': {
      const n = c.nights as Record<string, unknown> | null;
      const ok =
        typeof n === 'object' &&
        n !== null &&
        Object.keys(n).length > 0 &&
        Object.entries(n).every(([k, x]) => (k === 'min' || k === 'max') && Number.isInteger(x) && (x as number) >= 0);
      if (!ok) issues.push({ path: `${path}.nights`, message: 'expected { min?, max } whole numbers' });
      return;
    }
    case 'abroad':
    case 'foreign_plugs':
      if (c[keys] !== true) issues.push({ path: `${path}.${keys}`, message: 'expected true' });
      return;
    default:
      issues.push({ path, message: `unknown condition with keys ${keys || '(none)'}` });
  }
}

const QuantityRuleSchema = tagged('rule', {
  fixed: obj({ rule: oneOf(['fixed'] as const), n: int({ min: 1, max: 99 }) }),
  per_day: obj({ rule: oneOf(['per_day'] as const) }),
  per_n_days: obj({ rule: oneOf(['per_n_days'] as const), k: int({ min: 2, max: 30 }) }),
  per_night_child: obj({
    rule: oneOf(['per_night_child'] as const),
    per_day: int({ min: 1, max: 12 }),
    per_night: int({ min: 1, max: 4 }),
  }),
  per_person_shared: obj({ rule: oneOf(['per_person_shared'] as const), per: opt(int({ min: 1, max: 10 })) }),
  per_child_shared: obj({ rule: oneOf(['per_child_shared'] as const), who: opt(conditionSchemaFor(true)) }),
}) as Schema<QuantityRule>;

export const CatalogItemSchema = refine(
  obj({
    /** Stable, lowercase: `clothing-socks`. Never reused for another item. */
    id: str({ min: 3, max: 60, pattern: /^[a-z0-9]+(-[a-z0-9]+)*$/ }),
    name: str({ min: 1, max: 60 }),
    category: oneOf(CATEGORIES),
    scope: oneOf(['person', 'shared'] as const),
    /** Who gets it; `shared` items list every band. */
    age_bands: arr(oneOf(AGE_BANDS), { min: 1, unique: true }),
    /** Absent: always on the list for these age bands. */
    when: opt(conditionSchema),
    quantity: QuantityRuleSchema,
    /** The lightest style that packs it; `light` means every trip. */
    style_min: oneOf(STYLES),
    /** For J3's catalog subset. */
    tags: arr(str({ min: 1, max: 30, pattern: /^[a-z0-9_]+$/ }), { unique: true }),
  }),
  (item) => {
    const problems: string[] = [];
    if ((item.quantity.rule === 'per_person_shared' || item.quantity.rule === 'per_child_shared') && item.scope !== 'shared') {
      problems.push(`quantity: ${item.quantity.rule} is for shared items`);
    }
    if (item.quantity.rule === 'per_night_child') {
      const adultOnly = item.age_bands.some((b) => !(CHILD_AGE_BANDS as readonly string[]).includes(b));
      if (adultOnly || item.scope !== 'person') problems.push('quantity: per_night_child is for children only');
    }
    return problems;
  },
);
export type CatalogItem = Infer<typeof CatalogItemSchema>;

export const CatalogFileSchema = refine(
  obj({
    format: oneOf([CATALOG_FORMAT] as const),
    format_version: oneOf([CATALOG_FORMAT_VERSION] as const),
    /** The catalog's own version, for example `v1`; recorded with every list built from it. */
    catalog_version: str({ min: 1, max: 20 }),
    items: arr(CatalogItemSchema, { min: 1 }),
  }),
  (file) => {
    const seen = new Set<string>();
    const problems: string[] = [];
    for (const item of file.items) {
      if (seen.has(item.id)) problems.push(`items: duplicate id ${item.id}`);
      seen.add(item.id);
    }
    return problems;
  },
);
export type CatalogFile = Infer<typeof CatalogFileSchema>;

export function parseCatalog(value: unknown): ParseResult<CatalogFile> {
  return parse(CatalogFileSchema, value);
}

export type Facts = Partial<Record<FactKey, readonly string[]>>;

/** One child on the trip, for `any_child` and `per_child_shared`. */
export type ChildContext = { ageBand: AgeBand; facts: Facts };

/** What a condition is checked against, for one owner on one trip. */
export type ConditionContext = {
  facts: Facts;
  /** Null for Shared lines: age band conditions are then false. */
  ageBand: AgeBand | null;
  climateBands: readonly ClimateBand[];
  maxWetDaysPerWeek: number;
  nights: number;
  abroad: boolean;
  foreignPlugs: boolean;
  /** Every child on the trip, with their own facts merged over the trip's. */
  children: readonly ChildContext[];
};

export function conditionHolds(c: Condition, ctx: ConditionContext): boolean {
  if ('all' in c) return c.all.every((x) => conditionHolds(x, ctx));
  if ('any' in c) return c.any.some((x) => conditionHolds(x, ctx));
  if ('not' in c) return !conditionHolds(c.not, ctx);
  if ('has' in c) return (ctx.facts[c.fact] ?? []).includes(c.has);
  if ('in' in c) return (ctx.facts[c.fact] ?? []).some((v) => c.in.includes(v));
  if ('age_band' in c) return ctx.ageBand !== null && c.age_band.includes(ctx.ageBand);
  if ('climate' in c) return ctx.climateBands.some((b) => c.climate.includes(b));
  if ('wet_days_per_week_min' in c) return ctx.maxWetDaysPerWeek >= c.wet_days_per_week_min;
  if ('nights' in c) return ctx.nights >= (c.nights.min ?? 0) && ctx.nights <= (c.nights.max ?? Infinity);
  if ('any_child' in c) return childrenWhere(c.any_child, ctx) > 0;
  if ('foreign_plugs' in c) return ctx.foreignPlugs;
  return ctx.abroad;
}

/**
 * How many children on the trip the condition holds for, each checked with
 * their own age band and facts. No condition counts every child.
 */
export function childrenWhere(c: Condition | undefined, ctx: ConditionContext): number {
  return ctx.children.filter((child) => !c || conditionHolds(c, { ...ctx, ageBand: child.ageBand, facts: child.facts, children: [] }))
    .length;
}

/** True when `style` packs an item whose lightest style is `styleMin`. */
export function styleIncludes(style: PackingStyle, styleMin: PackingStyle): boolean {
  return STYLES.indexOf(style) >= STYLES.indexOf(styleMin);
}
