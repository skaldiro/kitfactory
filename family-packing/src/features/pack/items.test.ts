import { parse } from '../../lib/schema';
import { ItemLineSchema, type ItemLine } from '../model/entities';
import { adultPerson, IDS, kidPerson, line, trip } from '../model/fixtures';
import { isDone, progressOf } from '../model/progress';
import { createStore, memoryBackend } from '../store/store';
import { deleteLine, loadTrip, merge, saveLine, settled } from './data';
import {
  addedText,
  addLabel,
  addToList,
  editLine,
  itemKicker,
  lineChanged,
  matchingLine,
  nameKey,
  readItemText,
  removedText,
  scoutReason,
  updatedText,
} from './items';
import { ownersOf, SHARED } from './workspace';

const NOW = new Date('2026-12-14T12:00:00Z');
const id = (n: number) => `aaaaaaaa-aaaa-4aaa-8aaa-${String(n).padStart(12, '0')}`;
const ANA = IDS.kid;
const people = [
  adultPerson(),
  adultPerson({ id: IDS.adultB, first_name: 'Leo', color: 'yellow' }),
  kidPerson({ first_name: 'Ana' }),
];
const t = trip();
const owners = ownersOf(t, people, [], '2026-12-14');
const ids = { householdId: IDS.household, tripId: IDS.trip, updatedBy: null };
const valid = (l: ItemLine) => expect(parse(ItemLineSchema, l).ok).toBe(true);

describe('S07 item sheet', () => {
  it('S07-1: lowering Need below Packed lowers Packed and the row is done', () => {
    let l = line({ need: 3, packed: 2 });
    l = editLine(l, { kind: 'need', need: 2 }, NOW);
    l = editLine(l, { kind: 'need', need: 1 }, NOW);
    expect([l.need, l.packed, isDone(l)]).toEqual([1, 1, true]);
    valid(l);
  });

  it('keeps Need at 1 to 99 and Packed at 0 to Need', () => {
    expect(editLine(line({ need: 1 }), { kind: 'need', need: 0 }, NOW).need).toBe(1);
    expect(editLine(line({ need: 99 }), { kind: 'need', need: 100 }, NOW).need).toBe(99);
    expect(editLine(line({ need: 3, packed: 3 }), { kind: 'packed', packed: 4 }, NOW).packed).toBe(3);
    expect(editLine(line({ need: 3, packed: 0 }), { kind: 'packed', packed: -1 }, NOW).packed).toBe(0);
  });

  it('S07-2: setting To buy, then Bought, never changes Packed (R5)', () => {
    let l = line({ need: 3, packed: 0 });
    l = editLine(l, { kind: 'shopping', shopping: 'to_buy' }, NOW);
    l = editLine(l, { kind: 'shopping', shopping: 'bought' }, NOW);
    expect([l.shopping, l.packed]).toEqual(['bought', 0]);
    l = editLine(line({ need: 3, packed: 2 }), { kind: 'shopping', shopping: 'bought' }, NOW);
    expect(l.packed).toBe(2);
  });

  it('S07-3: picking a bag sets the line bag, and No bag yet clears it', () => {
    const l = editLine(line(), { kind: 'bag', bagId: id(900) }, NOW);
    expect(l.bag_id).toBe(id(900));
    expect(editLine(l, { kind: 'bag', bagId: null }, NOW).bag_id).toBeNull();
  });

  it('renaming a catalog item keeps its link and marks it renamed; an empty name keeps the old one', () => {
    const l = editLine(line({ name: 'Socks', catalog_item_id: 'clothing-socks' }), { kind: 'name', name: '  Wool   socks ' }, NOW);
    expect([l.name, l.catalog_item_id, l.renamed]).toEqual(['Wool socks', 'clothing-socks', true]);
    expect(editLine(l, { kind: 'name', name: 'Socks' }, NOW).renamed).toBe(false);
    expect(editLine(l, { kind: 'name', name: '   ' }, NOW)).toBe(l);
    const custom = editLine(line({ catalog_item_id: null, name: 'Bunny' }), { kind: 'name', name: 'Bunny (the one)' }, NOW);
    expect(custom.renamed).toBe(false);
  });

  it('notes stop at 300 characters; an unchanged edit returns the same line', () => {
    const l = editLine(line(), { kind: 'note', note: 'x'.repeat(400) }, NOW);
    expect(l.note).toHaveLength(300);
    expect(l.updated_at).toBe(NOW.toISOString());
    expect(editLine(l, { kind: 'note', note: l.note }, NOW)).toBe(l);
    expect(editLine(l, { kind: 'shopping', shopping: 'have' }, NOW)).toBe(l);
    expect(lineChanged(line(), l)).toBe(true);
  });

  it('words the header and toasts; shows a reason only on Scout lines', () => {
    expect(itemKicker({ name: 'Ivy' }, line({ category: 'clothing' }))).toBe('Ivy · Clothing');
    expect(updatedText({ name: 'Pajamas' }, 'Ivy')).toBe('Updated Pajamas · Ivy');
    expect(removedText({ name: 'Pajamas' }, 'Ivy')).toBe('Removed Pajamas · Ivy');
    expect(scoutReason(line({ source: 'scout', reason: 'Three because of a wash.' }))).toBe('Three because of a wash.');
    expect(scoutReason(line({ source: 'rule', reason: null }))).toBeNull();
  });
});

describe('S07b reading typed text on the phone', () => {
  it('S07b-1: "2 swimsuits for Ana" reads as Swimsuits ×2 for Ana in Clothing', () => {
    const r = readItemText('2 swimsuits for Ana', owners);
    expect(r).toMatchObject({ name: 'Swimsuits', quantity: 2, owner: ANA, category: 'clothing', catalogItemId: 'activities-swimsuit' });
    expect(readItemText('rash guard for Ana', owners).category).toBe('clothing');
  });

  it('reads the canvas example, Shared words, "x3" and a missing number', () => {
    expect(readItemText('2 binoculars for Leo', owners)).toMatchObject({ name: 'Binoculars', quantity: 2, owner: IDS.adultB, category: 'activities' });
    expect(readItemText('sunscreen for everyone', owners)).toMatchObject({ name: 'Sunscreen', owner: SHARED, category: 'toiletries', quantity: null });
    expect(readItemText('Leo phone charger x3', owners)).toMatchObject({ owner: IDS.adultB, quantity: 3, category: 'travel_day' });
    expect(readItemText('a rain jacket', owners)).toMatchObject({ name: 'Rain jacket', catalogItemId: 'clothing-rain-jacket', quantity: null, owner: null });
    expect(readItemText('Leo’s headphones for Leo', owners)).toMatchObject({ owner: IDS.adultB, category: 'travel_day' });
    expect(readItemText('', owners)).toMatchObject({ name: '', owner: null, quantity: null, category: 'other' });
  });

  it('keeps quantity in 1 to 99 and unknown items in Other', () => {
    expect(readItemText('500 marbles', owners).quantity).toBe(99);
    expect(readItemText('0 marbles', owners).quantity).toBe(1);
    expect(readItemText('kazoo', owners).category).toBe('other');
  });

  it('matches plurals to singular names', () => {
    expect(nameKey('Swimsuits')).toBe(nameKey('Swimsuit'));
    expect(nameKey('Toy boxes')).toBe('toy box');
    expect(nameKey('Glasses')).toBe('glass');
    expect(nameKey('Baby food pouches')).toBe('baby food pouch');
  });
});

describe('S07b adding', () => {
  const existing = [
    line({ id: id(1), owner_person_id: IDS.adultB, catalog_item_id: null, name: 'Binoculars', category: 'activities', need: 1, packed: 1 }),
    line({ id: id(2), owner_person_id: ANA, catalog_item_id: 'activities-swimsuit', name: 'Swimsuit', category: 'activities', need: 1 }),
  ];

  it('S07b-1: adds a new user line on the named list', () => {
    const reading = readItemText('2 swimsuits for Ana', owners);
    const { line: added, previous } = addToList([], { reading, owner: ANA, quantity: 2, shopping: 'have', bagId: null }, ids, NOW);
    expect(previous).toBeNull();
    expect(added).toMatchObject({ owner_person_id: ANA, name: 'Swimsuits', need: 2, packed: 0, source: 'user', renamed: true, category: 'clothing' });
    valid(added);
    expect(addedText(added, null, 'Ana')).toBe('Added Swimsuits ×2 · Ana');
  });

  it('S07b-2: adding an item already on the list raises its quantity instead of duplicating it', () => {
    const reading = readItemText('2 binoculars for Leo', owners);
    expect(matchingLine(existing, IDS.adultB, reading)?.id).toBe(id(1));
    const { line: raised, previous } = addToList(existing, { reading, owner: IDS.adultB, quantity: 2, shopping: 'have', bagId: null }, ids, NOW);
    expect([raised.id, raised.need, raised.packed]).toEqual([id(1), 3, 1]);
    expect(previous?.need).toBe(1);
    expect(addLabel({ owner: IDS.adultB, quantity: 2 }, 'Leo', previous)).toBe('Add 2 more to Binoculars');
    expect(addedText(raised, previous, 'Leo')).toBe('Added 2 more Binoculars · Leo');
    // By catalog id too: "swimsuits" finds Ana's Swimsuit line.
    const swim = readItemText('swimsuits', owners);
    expect(matchingLine(existing, ANA, swim)?.id).toBe(id(2));
    // Joining it keeps that line where it is.
    const joined = addToList(existing, { reading: swim, owner: ANA, quantity: 1, shopping: 'have', bagId: null }, ids, NOW).line;
    expect(joined.category).toBe(existing.find((l) => l.id === id(2))?.category);
    // Not on another person's list.
    expect(matchingLine(existing, ANA, reading)).toBeNull();
  });

  it('labels the button by owner', () => {
    expect(addLabel({ owner: IDS.adultB, quantity: 1 }, 'Leo', null)).toBe("Add to Leo's list");
    expect(addLabel({ owner: SHARED, quantity: 1 }, 'Shared', null)).toBe('Add to the shared list');
  });

  it('a Shared add has no owner; To buy and a bag carry over', () => {
    const reading = readItemText('beach umbrella for everyone', owners);
    const { line: added } = addToList([], { reading, owner: SHARED, quantity: 1, shopping: 'to_buy', bagId: id(900) }, ids, NOW);
    expect([added.owner_person_id, added.shopping, added.bag_id]).toEqual([null, 'to_buy', id(900)]);
    valid(added);
  });
});

describe('writes on the phone', () => {
  it('S06-1: pack 3 of 5 socks in S07, reopen: the line reads 3 of 5 and counts are unchanged', async () => {
    const store = createStore(memoryBackend());
    await store.put('trips', t);
    for (const p of people) await store.put('people', p);
    const socks = line({ id: id(1), owner_person_id: ANA, need: 5, packed: 0 });
    await store.put('item_lines', socks);
    await store.put('item_lines', line({ id: id(2), owner_person_id: ANA, name: 'Tops', need: 2, packed: 2 }));

    let l = socks;
    for (let i = 0; i < 3; i++) {
      l = editLine(l, { kind: 'packed', packed: l.packed + 1 }, NOW);
      saveLine(store, l);
    }
    // A fresh load (as after closing and reopening the app) waits for the queue.
    const data = await loadTrip(store, IDS.trip);
    const reread = data!.lines.find((x) => x.id === id(1))!;
    expect(`${reread.packed} of ${reread.need}`).toBe('3 of 5');
    expect(progressOf(data!.lines)).toEqual({ done: 1, total: 2 });
  });

  it('S07-4: remove takes the line out of every count; undo puts it back with its packed count', async () => {
    const store = createStore(memoryBackend());
    const l = line({ id: id(1), need: 3, packed: 2 });
    await store.put('item_lines', l);
    deleteLine(store, l.id);
    await settled(store);
    expect(await store.list('item_lines')).toHaveLength(0);
    saveLine(store, l);
    await settled(store);
    expect((await store.get('item_lines', l.id))?.packed).toBe(2);
  });

  it('merges changes on screen: replace by id, append new, drop removed, keep order', () => {
    const rows = [{ id: 'a', v: 1 }, { id: 'b', v: 1 }, { id: 'c', v: 1 }];
    expect(merge(rows, [{ id: 'b', v: 2 }, { id: 'd', v: 1 }], ['a'])).toEqual([
      { id: 'b', v: 2 },
      { id: 'c', v: 1 },
      { id: 'd', v: 1 },
    ]);
    expect(merge(rows, [], [])).toBe(rows);
  });
});
