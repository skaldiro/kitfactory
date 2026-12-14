import raw from './catalog-v1.json';
import { conditionHolds, parseCatalog, styleIncludes, type CatalogItem, type ConditionContext } from './format';
import { TRACE_V1, type Facts, type TracePerson, type TraceTrip } from './trace-v1';
import { loadCatalogV1 } from './v1';
import { quantityFor } from '../model/quantity';
import { CATEGORIES } from '../model/vocab';

const catalog = loadCatalogV1();
const byId = new Map(catalog.items.map((i) => [i.id, i]));

/** Trip facts plus one person's facts (a person line), or every person's (a Shared line). */
function factsFor(trip: TraceTrip, people: TracePerson[]): Facts {
  const facts: Record<string, string[]> = {};
  for (const source of [trip.facts, ...people.map((p) => p.facts ?? {})]) {
    for (const [k, v] of Object.entries(source)) facts[k] = [...new Set([...(facts[k] ?? []), ...(v ?? [])])];
  }
  return facts;
}

function context(trip: TraceTrip, person: TracePerson | null): ConditionContext {
  return {
    facts: factsFor(trip, person ? [person] : trip.people),
    ageBand: person ? person.band : null,
    climateBands: trip.climate,
    maxWetDaysPerWeek: trip.wetDaysPerWeek,
    nights: trip.nights,
    abroad: trip.abroad,
  };
}

/** Why `item` would not be on this owner's rule list, or null when it is. */
function whyNotOnList(item: CatalogItem, trip: TraceTrip, person: TracePerson | null): string | null {
  if (!styleIncludes(trip.style, item.style_min)) return `needs style ${item.style_min}, trip is ${trip.style}`;
  if (item.scope === 'person') {
    if (!person) return 'a person item traced to Shared';
    if (!item.age_bands.includes(person.band)) return `${person.name} is ${person.band}, item is for ${item.age_bands.join(', ')}`;
  }
  if (item.when && !conditionHolds(item.when, context(trip, item.scope === 'person' ? person : null))) return 'its condition does not hold';
  return null;
}

function need(item: CatalogItem, trip: TraceTrip, person: TracePerson | null): number {
  return quantityFor(item.quantity, {
    nights: trip.nights,
    laundry: trip.laundry,
    travelers: trip.people.length,
    nightsOnly: person?.facts?.pull_ups?.includes('nights') ?? false,
  });
}

describe('catalog v1 file', () => {
  it('passes the format check', () => {
    const result = parseCatalog(raw);
    expect(result.ok ? [] : result.issues).toEqual([]);
    expect(catalog.catalog_version).toBe('v1');
  });

  it('lists items in the S06 category order, ids prefixed by their category', () => {
    const order = catalog.items.map((i) => CATEGORIES.indexOf(i.category));
    expect(order).toEqual([...order].sort((a, b) => a - b));
    const prefix = { clothing: 'clothing-', toiletries: 'toiletries-', sleep_comfort: 'sleep-', activities: 'activities-', travel_day: 'travel-', other: 'other-' };
    for (const item of catalog.items) expect(item.id.startsWith(prefix[item.category])).toBe(true);
  });

  it('stays small enough for J3 (about 150 items at most) and every item has a tag', () => {
    expect(catalog.items.length).toBeLessThanOrEqual(150);
    for (const item of catalog.items) expect(item.tags.length).toBeGreaterThan(0);
  });

  it('never names a health condition (decision 39): only the generic "Personal medicines"', () => {
    const health = /\b(allerg|asthma|epipen|inhaler|insulin|diabet|adhd|prescription|antibiotic|ibuprofen|tylenol|benadryl)/i;
    for (const item of catalog.items) expect(item.name).not.toMatch(health);
  });
});

describe('Q20: every item packed on the 5 test trips traces to the catalog or is custom', () => {
  describe.each(TRACE_V1.map((t) => [t.file, t] as const))('%s', (_file, trip) => {
    const person = (name: string) => trip.people.find((p) => p.name === name) ?? null;

    it('owners are people on the trip or Shared', () => {
      for (const line of trip.lines) {
        for (const name of line.owners.split('+')) expect(name === 'Shared' || person(name) !== null).toBe(true);
      }
    });

    it.each(trip.lines.map((l) => [l.packed, l] as const))('%s', (_packed, line) => {
      expect(line.refs.length).toBeGreaterThan(0);
      for (const ref of line.refs) {
        if (typeof ref === 'object' && !('id' in ref)) continue; // custom or outside
        const id = typeof ref === 'string' ? ref : ref.id;
        const item = byId.get(id);
        expect(item ? id : `unknown catalog id ${id}`).toBe(id);
        for (const name of line.owners.split('+')) {
          const owner = item!.scope === 'shared' || name === 'Shared' ? null : person(name);
          expect({ id, owner: name, problem: whyNotOnList(item!, trip, owner) }).toEqual({ id, owner: name, problem: null });
          if (typeof ref === 'object') expect({ id, owner: name, need: need(item!, trip, owner) }).toEqual({ id, owner: name, need: ref.need });
        }
      }
    });

    it('the excess notes are true: the rule list adds those items', () => {
      for (const { id } of trip.excess) {
        const item = byId.get(id)!;
        const owners = item.scope === 'shared' ? [null] : trip.people;
        expect({ id, onList: owners.some((p) => whyNotOnList(item, trip, p) === null) }).toEqual({ id, onList: true });
      }
    });
  });

  it('every trip file in the trace exists in eval/trips', () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { existsSync } = require('node:fs') as typeof import('node:fs');
    for (const trip of TRACE_V1) expect(existsSync(`${__dirname}/../../../eval/trips/${trip.file}`)).toBe(true);
  });
});
