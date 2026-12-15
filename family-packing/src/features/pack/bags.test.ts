import { parse } from '../../lib/schema';
import { BagSchema, type Bag, type ItemLine } from '../model/entities';
import { adultPerson, IDS, kidPerson, line, trip } from '../model/fixtures';
import {
  bagCards,
  bagName,
  bagPerson,
  bagsKicker,
  looseText,
  moreText,
  newBag,
  nextBagType,
  ownerTag,
  removedBagText,
  unbagLines,
} from './bags';
import { editLine } from './items';
import { ownersOf, SHARED } from './workspace';

const NOW = new Date('2026-12-14T12:00:00Z');
const id = (n: number) => `aaaaaaaa-aaaa-4aaa-8aaa-${String(n).padStart(12, '0')}`;
const people = [
  adultPerson({ first_name: 'Sam' }),
  adultPerson({ id: IDS.adultB, first_name: 'Leo', color: 'yellow' }),
  kidPerson({ first_name: 'Ivy', color: 'pink' }),
];
const t = trip();
const owners = ownersOf(t, people, [], '2026-12-14');
const bag = (n: number, o: Partial<Bag> = {}): Bag => ({
  id: id(900 + n),
  household_id: IDS.household,
  trip_id: IDS.trip,
  name: `Bag ${n}`,
  type: 'checked',
  position: n,
  ...o,
});
const checked = bag(1, { name: 'Checked case' });
const leos = bag(2, { name: "Leo's backpack", type: 'backpack' });
const bags = [leos, checked];
const L = (n: number, o: Partial<ItemLine>) => line({ id: id(n), ...o });
const lines: ItemLine[] = [
  L(1, { owner_person_id: IDS.adultB, name: 'Headlamp', bag_id: leos.id, need: 1, packed: 1 }),
  L(2, { owner_person_id: IDS.adultB, name: 'Sketchbook', bag_id: leos.id, need: 1, packed: 0, shopping: 'to_buy' }),
  L(3, { owner_person_id: IDS.kid, name: 'Bunny (the one)', bag_id: leos.id, need: 1, packed: 0 }),
  L(4, { owner_person_id: IDS.adultA, name: 'Tops', bag_id: checked.id, need: 5, packed: 2 }),
  L(5, { owner_person_id: null, name: 'Passports', bag_id: checked.id, need: 3, packed: 3 }),
  L(6, { owner_person_id: IDS.kid, name: 'Socks', bag_id: null, need: 6, packed: 0 }),
];

describe('S10 bag cards', () => {
  it('orders bags by position and counts item lines packed in each (R4)', () => {
    const cards = bagCards(bags, lines, owners);
    expect(cards.map((c) => [c.bag.name, c.typeLabel, c.progress])).toEqual([
      ['Checked case', 'Checked', { done: 1, total: 2 }],
      ["Leo's backpack", 'Backpack', { done: 1, total: 3 }],
    ]);
  });

  it('draws the crew color mix in trip order, with Shared last', () => {
    const [chk, pack] = bagCards(bags, lines, owners);
    expect(chk.mix.map((m) => [m.key, m.n])).toEqual([
      [IDS.adultA, 1],
      [SHARED, 1],
    ]);
    expect(pack.mix.map((m) => [m.key, m.n])).toEqual([
      [IDS.adultB, 2],
      [IDS.kid, 1],
    ]);
  });

  it("notes an item riding in another person's bag; it still counts for its owner", () => {
    const pack = bagCards(bags, lines, owners)[1];
    expect(bagPerson(leos, owners)).toBe(IDS.adultB);
    expect(bagPerson(checked, owners)).toBeNull();
    expect(bagPerson({ name: 'Leo’s backpack' }, owners)).toBe(IDS.adultB);
    expect(pack.note).toBe("Ivy's bunny (the one) rides in Leo's backpack. It still counts toward Ivy's list.");
    expect(bagCards(bags, lines, owners)[0].note).toBeNull();
    const tops = lines.map((l) => (l.id === id(3) ? { ...l, name: 'Tops' } : l));
    expect(bagCards(bags, tops, owners)[1].note).toBe("Ivy's tops ride in Leo's backpack. They still count toward Ivy's list.");
  });

  it('S10-2: choosing a bag in S07 moves the item between cards and updates No bag yet', () => {
    const socks = editLine(lines[5], { kind: 'bag', bagId: checked.id }, NOW);
    const moved = lines.map((l) => (l.id === socks.id ? socks : l));
    expect(bagCards(bags, moved, owners)[0].progress.total).toBe(3);
    expect(moved.filter((l) => l.bag_id === null)).toHaveLength(0);
    const back = editLine(lines[3], { kind: 'bag', bagId: leos.id }, NOW);
    const moved2 = lines.map((l) => (l.id === back.id ? back : l));
    const [chk, pack] = bagCards(bags, moved2, owners);
    expect([chk.progress.total, pack.progress.total]).toEqual([1, 4]);
  });

  it('words the header, No bag yet, more rows and row owners', () => {
    expect(bagsKicker({ name: 'Italy' }, 4)).toBe('Italy · 4 bags');
    expect(bagsKicker({ name: 'Italy' }, 1)).toBe('Italy · 1 bag');
    expect(looseText(44)).toBe('44 items. Choose a bag for each in its item sheet.');
    expect(looseText(1)).toBe('1 item. Choose a bag for each in its item sheet.');
    expect(moreText(9, 4)).toBe('5 more in this bag');
    expect(moreText(4, 4)).toBeNull();
    expect(ownerTag({ key: IDS.adultB, name: 'Leo' })).toBe("Leo's");
    expect(ownerTag({ key: SHARED, name: 'Shared' })).toBe('Shared');
  });
});

describe('S10b bag setup', () => {
  it('S10-1: removing a bag sends its items to No bag yet; undo restores the bag and its items', () => {
    const before = lines.filter((l) => l.bag_id === leos.id);
    const moved = unbagLines(lines, leos.id, NOW);
    expect(moved.map((l) => l.id)).toEqual(before.map((l) => l.id));
    expect(moved.every((l) => l.bag_id === null && l.packed === before.find((b) => b.id === l.id)!.packed)).toBe(true);
    expect(removedBagText(leos)).toBe("Removed Leo's backpack");
    // Undo: the bag and its lines as they were.
    const after = lines.map((l) => moved.find((m) => m.id === l.id) ?? l);
    const restored = after.map((l) => before.find((b) => b.id === l.id) ?? l);
    expect(bagCards(bags, restored, owners)[1].progress.total).toBe(3);
  });

  it('cycles the type chip and adds a carry-on at the end', () => {
    expect([nextBagType('checked'), nextBagType('carry_on'), nextBagType('backpack'), nextBagType('tote')]).toEqual([
      'carry_on',
      'backpack',
      'tote',
      'checked',
    ]);
    const b = newBag(t, bags);
    expect([b.type, b.name, b.position, b.trip_id]).toEqual(['carry_on', 'Carry-on', 3, IDS.trip]);
    expect(parse(BagSchema, b).ok).toBe(true);
  });

  it('an empty name stores the bag type; names stop at 30 characters', () => {
    expect(bagName('   ', 'tote')).toBe('Tote');
    expect(bagName(' Day  bag ', 'backpack')).toBe('Day bag');
    expect(bagName('x'.repeat(40), 'tote')).toHaveLength(30);
  });
});
