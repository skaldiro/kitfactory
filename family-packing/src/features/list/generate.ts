/**
 * The rule-based list (spec 4.1.5, architecture.md "Rule list first"): a trip
 * becomes one list per person plus Shared, from the catalog and the quantity
 * rules, on the phone, with no network. Scout's additions (W7-01) go on top
 * of it; when Scout fails, this list is what the family gets.
 *
 * Two steps, so each can be tested on its own:
 * 1. `resolveTrip` turns the stored trip, stops and people into the facts
 *    the catalog's conditions read (spec 4.1.2), with each fact's rule
 *    default when nothing else set it (spec 4.1.1, last row).
 * 2. `buildRuleList` picks every catalog item whose age bands, style and
 *    condition fit each person, then Shared, with its quantity.
 *
 * Relative imports only: the Edge Functions may import this file too.
 */
import {
  childrenWhere,
  conditionHolds,
  styleIncludes,
  type CatalogFile,
  type CatalogItem,
  type ChildContext,
  type ConditionContext,
  type Facts,
} from '../catalog/format';
import { ageBandOn, nightsBetween, tripAgeDate } from '../model/age';
import type { ItemLine, Person, Stop, Trip, TripFact } from '../model/entities';
import { needsPassport, needsPlugAdapter } from '../model/plugs';
import { quantityFor, resolveLaundry, UNKNOWN_LAUNDRY_NIGHTS, type LaundryPlan } from '../model/quantity';
import {
  FACT_SOURCES,
  FACTS,
  type AgeBand,
  type Category,
  type ClimateBand,
  type FactKey,
  type PackingStyle,
} from '../model/vocab';

// What the rules read --------------------------------------------------------

/** One person on the trip, as the rules see them. */
export type ListPerson = {
  /** The person id on the phone; a first name in the test trips. */
  key: string;
  ageBand: AgeBand;
  /** A crew profile of kind child (any age band under adult). */
  child: boolean;
  /** Person facts only (pull_ups, getting_around, sleeping, travels_with). */
  facts: Facts;
};

export type ListInput = {
  style: PackingStyle;
  /** Trip and stop facts, rule defaults applied. */
  facts: Facts;
  nights: number;
  laundry: LaundryPlan;
  climateBands: ClimateBand[];
  maxWetDaysPerWeek: number;
  /** A stop is outside the home country (passports, decision 42). */
  abroad: boolean;
  /** A stop's plugs don't take home plugs (adapters, #62 item 4). */
  foreignPlugs: boolean;
  /** In the trip's order. */
  people: ListPerson[];
};

/** One line of the rule list, before it is stored. */
export type RuleLine = {
  /** A `ListPerson.key`, or null for Shared. */
  owner: string | null;
  catalogItemId: string;
  name: string;
  category: Category;
  need: number;
};

// Step 1: the trip's facts ------------------------------------------------------

/** Rule defaults when nothing else set a fact (spec 4.1.2, "When unknown"). */
export const RULE_DEFAULTS = {
  staying_in: ['hotel'],
  doing: ['sightseeing'],
  style: 'balanced',
} as const;

/** Luggage follows packing style when nothing set it (spec 4.1.2, Luggage). */
const LUGGAGE_FOR_STYLE: Record<PackingStyle, string> = {
  light: 'carry_on_only',
  balanced: 'one_checked',
  ready: 'checked_as_needed',
};

/**
 * Usual weather bands from a stop's climate average, in Celsius as stored.
 * Starting thresholds (W4-01), tuned with the test trips in W7-03:
 * warm when the usual high is 24 °C (75 °F) or more, cold when the usual
 * low is 5 °C (41 °F) or less, mild when neither. A stop can be warm and cold.
 */
export const WARM_HIGH_C = 24;
export const COLD_LOW_C = 5;

export function climateBandsFor(climate: { low: number; high: number }): ClimateBand[] {
  const bands: ClimateBand[] = [];
  if (climate.high >= WARM_HIGH_C) bands.push('warm');
  if (climate.low <= COLD_LOW_C) bands.push('cold');
  return bands.length > 0 ? bands : ['mild'];
}

/**
 * When a stop has no climate and no W1 answer yet (before W6-03, or offline):
 * "mild with rain" (spec 4.1.2, Per stop: usual weather), as 3 wet days a week.
 */
export const UNKNOWN_WEATHER = { bands: ['mild'] as ClimateBand[], wetDaysPerWeek: 3 };

/** A W1 answer as climate bands; "A mix" packs for all three and some rain. */
function bandsForWeatherAnswer(value: string): { bands: ClimateBand[]; wetDaysPerWeek: number } {
  if (value === 'mix') return { bands: ['warm', 'mild', 'cold'], wetDaysPerWeek: 3 };
  return { bands: [value as ClimateBand], wetDaysPerWeek: 0 };
}

/** Passports and adapters from the stops' countries. Unknown places count as home. */
export function placeFlags(countries: readonly (string | null)[], home: string): { abroad: boolean; foreignPlugs: boolean } {
  const known = countries.filter((c): c is string => c !== null);
  return {
    abroad: known.some((c) => needsPassport(c, home)),
    foreignPlugs: known.some((c) => needsPlugAdapter(c, home)),
  };
}

type FactLike = Pick<TripFact, 'key' | 'value' | 'about' | 'source'>;

/** The most trusted fact for each subject and key (spec 4.1.1: a higher source always wins). */
function bestFacts(facts: readonly FactLike[]): FactLike[] {
  const best = new Map<string, FactLike>();
  for (const f of facts) {
    const subject = `${f.key}|${f.about?.stop ?? ''}|${f.about?.person_id ?? ''}`;
    const held = best.get(subject);
    if (!held || FACT_SOURCES.indexOf(f.source) < FACT_SOURCES.indexOf(held.source)) best.set(subject, f);
  }
  return [...best.values()];
}

/** Answered S03 questions count as the user's facts when no fact records them yet. */
function answersAsFacts(trip: Trip): FactLike[] {
  return trip.answers
    .filter((a) => a.option !== null)
    .map((a) => ({ key: a.fact, value: [a.option as string], about: a.about, source: 'user' as const }));
}

function addValues(facts: Record<string, string[]>, key: FactKey, values: readonly string[]): void {
  if (values.length === 0) return;
  facts[key] = [...new Set([...(facts[key] ?? []), ...values])];
}

export type TripRecords = {
  trip: Trip;
  stops: readonly Stop[];
  /** The people on the trip; others are ignored. */
  people: readonly Person[];
  /** The household's home country (US at launch, decision 10). */
  homeCountry: string;
};

/** The facts the rules read, from what is stored about the trip. */
export function resolveTrip({ trip, stops, people, homeCountry }: TripRecords): ListInput {
  if (stops.length === 0) throw new Error('A trip needs at least one stop with dates');
  const ordered = [...stops].sort((a, b) => a.position - b.position);
  const nights = nightsBetween(ordered[0].start_date, ordered[ordered.length - 1].end_date);
  const all = bestFacts([...answersAsFacts(trip), ...trip.facts]);

  // Trip facts: S02's chips, the legs and stays per stop, then every trip and stop fact.
  const facts: Record<string, string[]> = {};
  addValues(facts, 'getting_there', trip.getting_there);
  addValues(facts, 'staying_in', trip.staying_in);
  addValues(facts, 'doing', trip.activities);
  for (const stop of ordered) {
    if (stop.arrive_by) addValues(facts, 'getting_there', [stop.arrive_by]);
    if (stop.stay_type) addValues(facts, 'staying_in', [stop.stay_type]);
  }
  for (const f of all) {
    if (FACTS[f.key].scope === 'person') continue;
    // A many-valued fact adds to the chips, a stop fact collects every stop's value;
    // a single-valued trip fact is the value.
    if (FACTS[f.key].multi || FACTS[f.key].scope === 'stop') addValues(facts, f.key, f.value);
    else facts[f.key] = [...f.value];
    if (f.key === 'leg') addValues(facts, 'getting_there', f.value);
    if (f.key === 'stay') addValues(facts, 'staying_in', f.value);
  }

  // Rule defaults (spec 4.1.2): getting there has none ("not driving").
  if (!facts.staying_in) facts.staying_in = [...RULE_DEFAULTS.staying_in];
  if (!facts.doing) facts.doing = [...RULE_DEFAULTS.doing];
  const style = (trip.style ?? facts.style?.[0] ?? RULE_DEFAULTS.style) as PackingStyle;
  facts.style = [style];
  if (!facts.luggage) facts.luggage = [LUGGAGE_FOR_STYLE[style]];
  const laundryFact = all.find((f) => f.key === 'laundry');
  const laundry = resolveLaundry(laundryFact, ordered);
  if (!facts.laundry) facts.laundry = [nights > UNKNOWN_LAUNDRY_NIGHTS ? 'weekly' : 'none'];

  // Usual weather per stop: the climate average, else the W1 answer, else "mild with rain".
  const climateBands = new Set<ClimateBand>();
  let maxWetDaysPerWeek = 0;
  for (const stop of ordered) {
    const answer = all.find((f) => f.key === 'weather' && f.about?.stop === stop.position);
    const weather = stop.climate
      ? { bands: climateBandsFor(stop.climate), wetDaysPerWeek: stop.climate.wet_days_per_week }
      : answer
        ? bandsForWeatherAnswer(answer.value[0])
        : UNKNOWN_WEATHER;
    weather.bands.forEach((b) => climateBands.add(b));
    maxWetDaysPerWeek = Math.max(maxWetDaysPerWeek, weather.wetDaysPerWeek);
  }

  const ageDate = tripAgeDate(ordered);
  const byId = new Map(people.map((p) => [p.id, p]));
  const listPeople: ListPerson[] = trip.people.flatMap((id) => {
    const person = byId.get(id);
    if (!person) return [];
    const own: Record<string, string[]> = {};
    for (const f of all) if (f.about?.person_id === id && FACTS[f.key].scope === 'person') addValues(own, f.key, f.value);
    return [{ key: id, ageBand: ageBandOn(person, ageDate), child: person.kind === 'child', facts: own }];
  });

  return {
    style,
    facts,
    nights,
    laundry,
    climateBands: [...climateBands],
    maxWetDaysPerWeek,
    ...placeFlags(
      ordered.map((s) => s.place?.country ?? null),
      homeCountry,
    ),
    people: listPeople,
  };
}

// Step 2: the lines ---------------------------------------------------------------

function merge(...sources: Facts[]): Facts {
  const out: Record<string, string[]> = {};
  for (const source of sources) for (const [k, v] of Object.entries(source)) addValues(out, k as FactKey, v ?? []);
  return out;
}

/**
 * Every catalog item that fits, per person in trip order and then Shared,
 * each in catalog order (the S06 categories). Needs are 1 to 99.
 *
 * On a Shared line a person fact holds when it holds for anyone on the trip
 * (catalog-format.md); `any_child` and `per_child_shared` look at each child.
 */
export function buildRuleList(catalog: CatalogFile, input: ListInput): RuleLine[] {
  const children: ChildContext[] = input.people
    .filter((p) => p.child)
    .map((p) => ({ ageBand: p.ageBand, facts: merge(input.facts, p.facts) }));
  const base: Omit<ConditionContext, 'facts' | 'ageBand'> = {
    climateBands: input.climateBands,
    maxWetDaysPerWeek: input.maxWetDaysPerWeek,
    nights: input.nights,
    abroad: input.abroad,
    foreignPlugs: input.foreignPlugs,
    children,
  };
  const fits = (item: CatalogItem, ctx: ConditionContext) =>
    styleIncludes(input.style, item.style_min) && (!item.when || conditionHolds(item.when, ctx));
  const line = (item: CatalogItem, owner: string | null, need: number): RuleLine => ({
    owner,
    catalogItemId: item.id,
    name: item.name,
    category: item.category,
    need,
  });

  const lines: RuleLine[] = [];
  for (const person of input.people) {
    const ctx: ConditionContext = { ...base, facts: merge(input.facts, person.facts), ageBand: person.ageBand };
    for (const item of catalog.items) {
      if (item.scope !== 'person' || !item.age_bands.includes(person.ageBand) || !fits(item, ctx)) continue;
      const need = quantityFor(item.quantity, {
        nights: input.nights,
        laundry: input.laundry,
        travelers: input.people.length,
        nightsOnly: person.facts.pull_ups?.includes('nights') ?? false,
      });
      lines.push(line(item, person.key, need));
    }
  }

  const shared: ConditionContext = { ...base, facts: merge(input.facts, ...input.people.map((p) => p.facts)), ageBand: null };
  for (const item of catalog.items) {
    if (item.scope !== 'shared' || !fits(item, shared)) continue;
    const kids = item.quantity.rule === 'per_child_shared' ? childrenWhere(item.quantity.who, shared) : 0;
    if (item.quantity.rule === 'per_child_shared' && kids === 0) continue;
    const need = quantityFor(item.quantity, {
      nights: input.nights,
      laundry: input.laundry,
      travelers: input.people.length,
      children: kids,
    });
    lines.push(line(item, null, need));
  }
  return lines;
}

// Stored lines ----------------------------------------------------------------------

/** The rule lines as item lines for the trip (spec 4.1.5): nothing packed, nothing to buy. */
export function toItemLines(lines: readonly RuleLine[], trip: Pick<Trip, 'id' | 'household_id'>, now: Date, newId: () => string): ItemLine[] {
  const stamp = now.toISOString();
  return lines.map((l) => ({
    id: newId(),
    household_id: trip.household_id,
    trip_id: trip.id,
    owner_person_id: l.owner,
    catalog_item_id: l.catalogItemId,
    name: l.name,
    renamed: false,
    category: l.category,
    need: l.need,
    packed: 0,
    shopping: 'have',
    bag_id: null,
    note: '',
    source: 'rule',
    reason: null,
    scout_run_id: null,
    size_check: false,
    updated_at: stamp,
    updated_by: null,
  }));
}
