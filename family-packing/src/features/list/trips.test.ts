/**
 * The list generator on every test trip in eval/trips (issue #9): each item
 * the family packed is on the rule list for its owner, with the quantity the
 * trace names; the trace's excess items are there and its absent items are
 * not. This is also catalog v1's Q20 check (spec 4.1.5), moved here from
 * catalog-v1.test.ts in W4-01 so it runs through the real generator.
 */
import { readdirSync } from 'node:fs';
import { join } from 'node:path';

import { TRACE_V1, type TraceTrip } from '../catalog/trace-v1';
import { loadCatalogV1 } from '../catalog/v1';
import { buildRuleList, placeFlags, type ListInput, type RuleLine } from './generate';

const catalog = loadCatalogV1();
const byId = new Map(catalog.items.map((i) => [i.id, i]));
const TRIPS_DIR = join(__dirname, '../../../eval/trips');

function inputFor(trip: TraceTrip): ListInput {
  return {
    style: trip.style,
    facts: trip.facts,
    nights: trip.nights,
    laundry: trip.laundry,
    climateBands: trip.climate,
    maxWetDaysPerWeek: trip.wetDaysPerWeek,
    ...placeFlags(trip.countries, 'US'),
    people: trip.people.map((p) => ({ key: p.name, ageBand: p.band, child: p.band !== 'adult', facts: p.facts ?? {} })),
  };
}

describe('every trip file in eval/trips has a trace, so the generator is tested on it', () => {
  const files = readdirSync(TRIPS_DIR).filter((f) => f.endsWith('.md') && f !== 'TEMPLATE.md');

  it.each(files)('%s', (file) => {
    expect(TRACE_V1.map((t) => t.file)).toContain(file);
  });

  it('and every trace names a file that exists', () => {
    for (const trip of TRACE_V1) expect(files).toContain(trip.file);
  });
});

describe.each(TRACE_V1.map((t) => [t.file, t] as const))('rule list for %s', (_file, trip) => {
  const lines = buildRuleList(catalog, inputFor(trip));
  const find = (id: string, owner: string | null): RuleLine | undefined =>
    lines.find((l) => l.catalogItemId === id && l.owner === owner);
  const onList = (id: string) => lines.some((l) => l.catalogItemId === id);

  it('gives every person a list, and Shared too', () => {
    for (const person of trip.people) expect({ person: person.name, lines: lines.filter((l) => l.owner === person.name).length > 5 }).toEqual({ person: person.name, lines: true });
    expect(lines.filter((l) => l.owner === null).length).toBeGreaterThan(0);
  });

  it('never repeats an item for the same owner, and every need is 1 to 99', () => {
    const keys = lines.map((l) => `${l.owner}|${l.catalogItemId}`);
    expect(new Set(keys).size).toBe(keys.length);
    for (const l of lines) expect(l.need >= 1 && l.need <= 99).toBe(true);
  });

  it('owners in the trace are people on the trip or Shared', () => {
    for (const line of trip.lines) {
      for (const name of line.owners.split('+')) expect(name === 'Shared' || trip.people.some((p) => p.name === name)).toBe(true);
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
        const owner = item!.scope === 'shared' || name === 'Shared' ? null : name;
        const got = find(id, owner);
        expect({ id, owner: name, onList: got !== undefined }).toEqual({ id, owner: name, onList: true });
        if (typeof ref === 'object') expect({ id, owner: name, need: got?.need }).toEqual({ id, owner: name, need: ref.need });
      }
    }
  });

  it('the excess notes are true: the rule list adds those items', () => {
    for (const { id } of trip.excess) expect({ id, onList: onList(id) }).toEqual({ id, onList: true });
  });

  it('the absent items are left off (W3-04 review fixes)', () => {
    for (const { id } of trip.absent) expect({ id, onList: onList(id) }).toEqual({ id, onList: false });
  });
});
