import { adultPerson, IDS, kidPerson, line, stop, trip } from '../model/fixtures';
import type { ItemLine } from '../model/entities';
import {
  byListOrder,
  checkLabel,
  countdown,
  countdownLong,
  countdownShort,
  defaultOwner,
  filterCounts,
  groupsFor,
  leftLabel,
  nextPacked,
  ownerLabel,
  ownersOf,
  packHeader,
  progressFor,
  stopCards,
  toastText,
  tripHome,
} from './workspace';

const id = (n: number) => `aaaaaaaa-aaaa-4aaa-8aaa-${String(n).padStart(12, '0')}`;

const people = [adultPerson(), adultPerson({ id: IDS.adultB, first_name: 'Nadia', color: 'mint' }), kidPerson()];
const t = trip();
const stops = [
  stop(),
  stop({ id: IDS.stop2, position: 2, place_text: 'Florence', place: null, start_date: '2027-07-05', end_date: '2027-07-10', arrive_by: 'train' }),
];

const L = (n: number, o: Partial<ItemLine>) => line({ id: id(n), ...o });

const lines: ItemLine[] = [
  L(1, { owner_person_id: IDS.kid, name: 'Socks', catalog_item_id: 'clothing-socks', need: 6, packed: 0 }),
  L(2, { owner_person_id: IDS.kid, name: 'Pajamas', catalog_item_id: 'clothing-pajamas', need: 3, packed: 2 }),
  L(3, { owner_person_id: IDS.kid, name: 'Sun hat', catalog_item_id: null, category: 'clothing', need: 1, packed: 0, shopping: 'to_buy' }),
  L(4, { owner_person_id: IDS.kid, name: 'Night-light', catalog_item_id: null, category: 'sleep_comfort', need: 1, packed: 1 }),
  L(5, { owner_person_id: IDS.adultA, name: 'Tops', catalog_item_id: null, need: 5, packed: 5 }),
  L(6, { owner_person_id: null, name: 'Passports', catalog_item_id: null, category: 'travel_day', need: 3, packed: 0 }),
  L(7, { owner_person_id: null, name: 'Plug adapters', catalog_item_id: null, category: 'travel_day', need: 2, packed: 0, shopping: 'bought' }),
];

describe('owners', () => {
  it('lists the trip people in trip order, then Shared, with age or role', () => {
    const owners = ownersOf(t, people, lines, '2026-12-14');
    expect(owners.map((o) => [o.name, o.sub])).toEqual([
      ['Sam', 'Adult'],
      ['Nadia', 'Adult'],
      ['Ivy', '3 yrs'],
      ['Shared', 'Passports, Plug adapters'],
    ]);
  });

  it('opens on the person tapped in S05, else the most left to pack, else the first adult', () => {
    const owners = ownersOf(t, people, lines, '2026-12-14');
    expect(defaultOwner(owners, lines, IDS.adultB)).toBe(IDS.adultB);
    expect(defaultOwner(owners, lines, 'someone-else')).toBe(IDS.kid);
    expect(defaultOwner(owners, lines)).toBe(IDS.kid);
    const allPacked = lines.map((l) => ({ ...l, packed: l.need }));
    expect(defaultOwner(owners, allPacked)).toBe(IDS.adultA);
  });
});

describe('progress counts item lines, not units (R4)', () => {
  it('counts a partial line as not done', () => {
    expect(progressFor(lines, IDS.kid)).toEqual({ done: 1, total: 4 });
    expect(ownerLabel('Ivy', progressFor(lines, IDS.kid))).toBe('Ivy, 1 of 4 packed');
  });

  it('the header total equals the sum of the rail (S06-6)', () => {
    const owners = ownersOf(t, people, lines, '2026-12-14');
    const sum = owners.reduce((n, o) => n + progressFor(lines, o.key).done, 0);
    expect(packHeader(stops, lines, '2027-06-22')).toBe(`${sum} of ${lines.length} packed · in 9 days`);
  });
});

describe('filters', () => {
  it('counts To pack, Packed and To buy for the selected person only', () => {
    expect(filterCounts(lines, IDS.kid)).toEqual({ todo: 3, packed: 1, buy: 1 });
    expect(filterCounts(lines, 'shared')).toEqual({ todo: 2, packed: 0, buy: 0 });
  });

  it('groups by category in spec order with "N left"', () => {
    const groups = groupsFor(lines, IDS.kid, null);
    expect(groups.map((g) => [g.name, leftLabel(g.left), g.lines.map((l) => l.name)])).toEqual([
      ['Clothing', '3 left', ['Socks', 'Pajamas', 'Sun hat']],
      ['Sleep and comfort', 'Done', ['Night-light']],
    ]);
  });

  it('To pack hides done lines, but keeps the one just packed for the undo window (S06-3)', () => {
    const packed = lines.map((l) => (l.id === id(1) ? { ...l, packed: 6 } : l));
    expect(groupsFor(packed, IDS.kid, 'todo').flatMap((g) => g.lines.map((l) => l.name))).toEqual(['Pajamas', 'Sun hat']);
    expect(groupsFor(packed, IDS.kid, 'todo', id(1)).flatMap((g) => g.lines.map((l) => l.name))).toEqual([
      'Socks',
      'Pajamas',
      'Sun hat',
    ]);
  });

  it('To buy shows only To buy lines; Bought is not To buy (S06-4)', () => {
    expect(groupsFor(lines, IDS.kid, 'buy').flatMap((g) => g.lines.map((l) => l.name))).toEqual(['Sun hat']);
    expect(groupsFor(lines, 'shared', 'buy')).toEqual([]);
  });

  it('Packed shows only done lines; an empty filter has no groups', () => {
    expect(groupsFor(lines, IDS.kid, 'packed').flatMap((g) => g.lines.map((l) => l.name))).toEqual(['Night-light']);
    expect(groupsFor(lines, 'shared', 'packed')).toEqual([]);
  });

  it('keeps catalog order, custom items last', () => {
    const custom = L(9, { catalog_item_id: null, name: 'Bunny', updated_at: '2026-12-01T00:00:00Z' });
    const socks = L(8, { catalog_item_id: 'clothing-socks' });
    expect([custom, socks].sort(byListOrder).map((l) => l.name)).toEqual(['Socks', 'Bunny']);
  });
});

describe('the check box', () => {
  it('packs all, unpacks to 0, and completes a partial line (S06-2)', () => {
    expect(nextPacked({ need: 6, packed: 0 })).toBe(6);
    expect(nextPacked({ need: 6, packed: 6 })).toBe(0);
    expect(nextPacked({ need: 3, packed: 2 })).toBe(3);
  });

  it('says what it will do to VoiceOver (S06-7)', () => {
    expect(checkLabel({ name: 'Socks', need: 6, packed: 0 })).toBe('Mark packed: Socks');
    expect(checkLabel({ name: 'Socks', need: 6, packed: 6 })).toBe('Unpack: Socks');
    expect(checkLabel({ name: 'Pajamas', need: 3, packed: 2 })).toBe('Mark packed: Pajamas');
  });

  it('names the item and owner in the toast', () => {
    expect(toastText({ name: 'Socks', need: 6 }, true, 'Ivy')).toBe('Packed Socks ×6 · Ivy');
    expect(toastText({ name: 'Socks', need: 6 }, false, 'Ivy')).toBe('Unpacked Socks · Ivy');
  });
});

describe('countdown', () => {
  it('counts to the first stop, then the day, the trip and home', () => {
    const at = (today: string) => {
      const c = countdown(stops, today)!;
      return [countdownLong(c), countdownShort(c)];
    };
    expect(at('2027-06-22')).toEqual(['leaving in 9 days', 'in 9 days']);
    expect(at('2027-06-30')).toEqual(['leaving in 1 day', 'in 1 day']);
    expect(at('2027-07-01')).toEqual(['leaving today', 'today']);
    expect(at('2027-07-10')).toEqual(['on the trip', 'on the trip']);
    expect(at('2027-07-11')).toEqual(['Back home', 'back home']);
  });
});

describe('trip home (S05)', () => {
  const owners = ownersOf(t, people, lines, '2027-06-22');

  it('first visit says how many things, then "N of M packed" (S05-1)', () => {
    const fresh = lines.map((l) => ({ ...l, packed: 0 }));
    const first = tripHome(owners, stops, fresh, [], '2027-06-22');
    expect(first.first).toBe(true);
    expect(first.kicker).toBe('Your lists are ready · Jul 1–10');
    expect(first.progressText).toBe('7 things to pack');
    const one = fresh.map((l, i) => (i === 0 ? { ...l, packed: l.need } : l));
    const after = tripHome(owners, stops, one, [], '2027-06-22');
    expect(after.first).toBe(false);
    expect(after.kicker).toBe('Jul 1–10 · leaving in 9 days');
    expect(after.progressText).toBe('1 of 7 packed');
  });

  it('a partly packed line is no longer a first visit, but counts as not done', () => {
    const home = tripHome(owners, stops, lines, [], '2027-06-22');
    expect(home.first).toBe(false);
    expect(home.progressText).toBe('2 of 7 packed');
  });

  it('To buy counts the trip and opens the first person with To buy items', () => {
    const home = tripHome(owners, stops, lines, [], '2027-06-22');
    expect(home.toBuy).toEqual({ count: 1, text: '1 thing to get first', owner: IDS.kid });
    const none = tripHome(owners, stops, lines.map((l) => ({ ...l, shopping: 'have' as const })), [], '2027-06-22');
    expect(none.toBuy).toEqual({ count: 0, text: 'Nothing to buy', owner: null });
  });

  it('Bags says how many and how many items are not in one', () => {
    expect(tripHome(owners, stops, lines, [], '2027-06-22').bags.sub).toBe('Add bags if you want them');
    const bag = { id: id(20), household_id: IDS.household, trip_id: IDS.trip, name: 'Carry-on', type: 'carry_on' as const, position: 1 };
    const inBag = lines.map((l, i) => (i < 2 ? { ...l, bag_id: bag.id } : l));
    expect(tripHome(owners, stops, inBag, [bag], '2027-06-22').bags.sub).toBe('1 bag · 5 items not in one yet');
  });

  it('stop cards show dates, place and usual weather once known', () => {
    const withClimate = [
      stop({
        climate: { low: 8, high: 16, unit: 'C', wet_days_per_week: 2, sky: 'Some showers', source: 'nasa_power', fetched_at: '2026-12-13T18:00:00Z' },
      }),
      stops[1],
    ];
    const cards = stopCards(withClimate);
    expect(cards[0]).toMatchObject({ dates: 'Jul 1 → 5', name: 'Rome', weather: 'Usually 46–61°F', sky: 'Some showers' });
    expect(cards[0].label).toBe('Rome, Jul 1 to 5: usually 46 to 61°F in July, some showers');
    expect(cards[1]).toMatchObject({ dates: 'Jul 5 → 10', name: 'Florence', weather: null, sky: null, label: 'Florence, Jul 5 to 10' });
  });
});
