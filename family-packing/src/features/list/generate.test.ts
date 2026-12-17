import { parse } from '../../lib/schema';
import { loadCatalogV1 } from '../catalog/v1';
import { ItemLineSchema, type Person, type Stop, type Trip } from '../model/entities';
import { adultPerson, IDS, kidPerson, stop, trip as tripFixture } from '../model/fixtures';
import { buildRuleList, climateBandsFor, placeFlags, resolveTrip, toItemLines, type TripRecords } from './generate';

const catalog = loadCatalogV1();
const ADULT_B = adultPerson({ id: IDS.adultB, first_name: 'Alex', color: 'mint' });
const KID2 = '99999999-9999-4999-8999-999999999999';
const TEEN = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

/** Two adults and Ivy (3), five nights in Rome, unless overridden. */
function records(o: { trip?: Partial<Trip>; stops?: Stop[]; people?: Person[] } = {}): TripRecords {
  const people = o.people ?? [adultPerson(), ADULT_B, kidPerson()];
  return {
    trip: tripFixture({ facts: [], answers: [], people: people.map((p) => p.id), ...o.trip }),
    stops: o.stops ?? [stop()],
    people,
    homeCountry: 'US',
  };
}
const build = (r: TripRecords) => buildRuleList(catalog, resolveTrip(r));
const ids = (lines: ReturnType<typeof build>, owner: string | null) => lines.filter((l) => l.owner === owner).map((l) => l.catalogItemId);
const line = (lines: ReturnType<typeof build>, id: string, owner: string | null = null) =>
  lines.find((l) => l.catalogItemId === id && l.owner === owner);

describe('resolveTrip: the facts the rules read', () => {
  it('counts nights across stops and ages kids on the first stop', () => {
    const input = resolveTrip(
      records({
        stops: [stop(), stop({ id: IDS.stop2, position: 2, start_date: '2027-07-05', end_date: '2027-07-12', arrive_by: 'train' })],
      }),
    );
    expect(input.nights).toBe(11);
    expect(input.people.map((p) => [p.ageBand, p.child])).toEqual([
      ['adult', false],
      ['adult', false],
      ['3to5', true],
    ]);
    expect(input.facts.getting_there).toEqual(['flying', 'train']);
  });

  it('applies the rule defaults when nothing set a fact (spec 4.1.2)', () => {
    const input = resolveTrip(records({ trip: { staying_in: [], activities: [], style: null } }));
    expect(input.facts.staying_in).toEqual(['hotel']);
    expect(input.facts.doing).toEqual(['sightseeing']);
    expect(input.style).toBe('balanced');
    expect(input.facts.luggage).toEqual(['one_checked']);
    expect(input.facts.laundry).toEqual(['none']); // 4 nights
    expect(resolveTrip(records({ stops: [stop({ end_date: '2027-07-20' })] })).facts.laundry).toEqual(['weekly']);
  });

  it('a more trusted fact wins over a less trusted one (spec 4.1.1)', () => {
    const input = resolveTrip(
      records({
        trip: {
          facts: [
            { key: 'dress_code', value: ['casual'], source: 'assumed', confirmed: false },
            { key: 'dress_code', value: ['formal'], source: 'user', confirmed: true },
          ],
        },
      }),
    );
    expect(input.facts.dress_code).toEqual(['formal']);
  });

  it('keeps person facts with their person, and reads answered questions', () => {
    const input = resolveTrip(
      records({
        trip: {
          answers: [
            { question: 'Does Ivy still need pull-ups?', fact: 'pull_ups', about: { person_id: IDS.kid }, option: 'nights', assumed: false, source: 'fallback' },
          ],
        },
      }),
    );
    expect(input.people[2].facts).toEqual({ pull_ups: ['nights'] });
    expect(input.facts.pull_ups).toBeUndefined();
  });

  it('usual weather: the climate average, else the W1 answer, else mild with rain', () => {
    expect(climateBandsFor({ low: 18, high: 30 })).toEqual(['warm']);
    expect(climateBandsFor({ low: -4, high: 3 })).toEqual(['cold']);
    expect(climateBandsFor({ low: 8, high: 18 })).toEqual(['mild']);
    expect(climateBandsFor({ low: 2, high: 26 })).toEqual(['warm', 'cold']);
    const climate = { low: 20, high: 31, unit: 'C' as const, wet_days_per_week: 1, sky: 'Sunny', source: 'nasa_power' as const, fetched_at: '2026-12-14T00:00:00Z' };
    expect(resolveTrip(records({ stops: [stop({ climate })] }))).toMatchObject({ climateBands: ['warm'], maxWetDaysPerWeek: 1 });
    const answered = records({ trip: { facts: [{ key: 'weather', value: ['cold'], about: { stop: 1 }, source: 'user', confirmed: true }] } });
    expect(resolveTrip(answered)).toMatchObject({ climateBands: ['cold'], maxWetDaysPerWeek: 0 });
    expect(resolveTrip(records())).toMatchObject({ climateBands: ['mild'], maxWetDaysPerWeek: 3 });
  });
});

describe('W3-04 review fixes (issue #62 items 4 to 8, #60)', () => {
  const at = (country: string | null) =>
    stop({ place: country ? { label: country, country, lat: 0, lon: 0, resolved_by: 'read' } : null });

  it('4: a plug adapter only where US plugs do not fit', () => {
    expect(placeFlags(['MX'], 'US')).toEqual({ abroad: true, foreignPlugs: false });
    expect(placeFlags(['US', 'CO'], 'US')).toEqual({ abroad: true, foreignPlugs: false });
    expect(placeFlags(['JP', 'FJ'], 'US')).toEqual({ abroad: true, foreignPlugs: true });
    expect(placeFlags(['IT'], 'US')).toEqual({ abroad: true, foreignPlugs: true });
    expect(placeFlags(['US', null], 'US')).toEqual({ abroad: false, foreignPlugs: false });
    // US territories: no passport (W6-08, issue #64 item 6), except American Samoa.
    expect(placeFlags(['PR'], 'US')).toEqual({ abroad: false, foreignPlugs: false });
    expect(placeFlags(['VI', 'GU', 'MP'], 'US')).toEqual({ abroad: false, foreignPlugs: false });
    expect(placeFlags(['AS'], 'US').abroad).toBe(true);
    for (const country of ['CA', 'MX', 'CO', 'JP', 'JM', 'BS', 'DO']) expect(line(build(records({ stops: [at(country)] })), 'travel-plug-adapter')).toBeUndefined();
    expect(line(build(records({ stops: [at('IT')] })), 'travel-plug-adapter')?.need).toBe(2); // 3 people, one per 2
  });

  it('5: one passport per person on Shared for any stop outside the US (decision 42)', () => {
    expect(line(build(records({ stops: [at('MX')] })), 'travel-passports')?.need).toBe(3);
    expect(line(build(records({ stops: [at('US')] })), 'travel-passports')).toBeUndefined();
    expect(ids(build(records({ stops: [at('IT')] })), IDS.kid)).not.toContain('travel-passports');
  });

  it('6: one car seat per child who needs one, on Shared (#60)', () => {
    const kid2 = kidPerson({ id: KID2, first_name: 'Leo', age_years: 1, age_months: 18, color: 'pink' });
    const teen = kidPerson({ id: TEEN, first_name: 'Max', age_years: 14, color: 'peach' });
    const people = [adultPerson(), ADULT_B, kidPerson(), kid2, teen];
    const bringing = records({ people, trip: { facts: [{ key: 'car_seats', value: ['bringing'], source: 'user', confirmed: true }] } });
    expect(line(build(bringing), 'travel-car-seat')?.need).toBe(2);
    const oneSeat = records({
      people,
      trip: { facts: [{ key: 'travels_with', value: ['car_seat'], about: { person_id: KID2 }, source: 'memory', confirmed: true }] },
    });
    expect(line(build(oneSeat), 'travel-car-seat')?.need).toBe(1);
    expect(line(build(records({ people })), 'travel-car-seat')).toBeUndefined();
    const teenOnly = records({
      people: [adultPerson(), teen],
      trip: { facts: [{ key: 'car_seats', value: ['bringing'], source: 'user', confirmed: true }] },
    });
    expect(line(build(teenOnly), 'travel-car-seat')).toBeUndefined();
  });

  it('7: headphones for driving as well as flying', () => {
    expect(ids(build(records({ trip: { getting_there: ['driving'] } })), IDS.adultA)).toContain('travel-headphones');
    expect(ids(build(records({ trip: { getting_there: ['flying'] } })), IDS.adultA)).toContain('travel-headphones');
    expect(ids(build(records({ trip: { getting_there: ['train'] } })), IDS.adultA)).not.toContain('travel-headphones');
  });

  it("8: kids' shampoo and wash only when a child under 13 comes", () => {
    expect(line(build(records()), 'toiletries-kids-bath')).toBeDefined();
    expect(line(build(records({ people: [adultPerson(), ADULT_B] })), 'toiletries-kids-bath')).toBeUndefined();
    const teen = kidPerson({ id: TEEN, first_name: 'Max', age_years: 14, color: 'peach' });
    expect(line(build(records({ people: [adultPerson(), teen] })), 'toiletries-kids-bath')).toBeUndefined();
  });
});

describe('the list', () => {
  it('has every person, then Shared, each in catalog order', () => {
    const lines = build(records());
    const owners = [...new Set(lines.map((l) => l.owner))];
    expect(owners).toEqual([IDS.adultA, IDS.adultB, IDS.kid, null]);
    const order = new Map(catalog.items.map((i, n) => [i.id, n]));
    for (const owner of owners) {
      const positions = ids(lines, owner).map((id) => order.get(id)!);
      expect(positions).toEqual([...positions].sort((a, b) => a - b));
    }
  });

  it('skips people who are not on the trip', () => {
    const r = records();
    expect(resolveTrip({ ...r, people: [...r.people, kidPerson({ id: KID2 })] }).people).toHaveLength(3);
  });

  it('becomes valid item lines: rule source, nothing packed, nothing to buy', () => {
    const r = records();
    let n = 0;
    const id = () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
    const lines = toItemLines(build(r), r.trip, new Date('2026-12-14T12:00:00Z'), id);
    expect(lines.length).toBeGreaterThan(40);
    for (const l of lines) {
      const result = parse(ItemLineSchema, l);
      expect(result.ok ? [] : result.issues).toEqual([]);
      expect(l).toMatchObject({ source: 'rule', packed: 0, shopping: 'have', trip_id: IDS.trip, reason: null });
    }
  });

  it('builds a big trip well inside the 2-second phone budget', () => {
    const people = [adultPerson(), ADULT_B, ...Array.from({ length: 8 }, (_, i) => kidPerson({ id: `bbbbbbbb-bbbb-4bbb-8bbb-${String(i).padStart(12, '0')}`, age_years: i * 2 }))];
    const stops = Array.from({ length: 6 }, (_, i) =>
      stop({ id: `cccccccc-cccc-4ccc-8ccc-${String(i).padStart(12, '0')}`, position: i + 1, start_date: `2027-07-${String(1 + i * 4).padStart(2, '0')}`, end_date: `2027-07-${String(5 + i * 4).padStart(2, '0')}`, arrive_by: i ? 'driving' : null }),
    );
    const started = Date.now();
    for (let i = 0; i < 20; i++) build(records({ people, stops }));
    expect((Date.now() - started) / 20).toBeLessThan(100);
  });
});
