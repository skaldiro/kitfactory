/**
 * Bags (S10) and Bag setup (S10b) as pure functions of the stored records
 * (spec section 6). Bags are per trip and optional; an item line has at most
 * one bag, and its owner and its bag are independent. Bag counts follow R4:
 * item lines, done when packed reaches need.
 */
import type { Bag, ItemLine, Trip } from '../model/entities';
import { progressOf, type Progress } from '../model/progress';
import { BAG_TYPES, type BagType } from '../model/vocab';
import { newId } from '../../lib/id';

import { nameKey } from './items';
import { byListOrder, ownerKey, SHARED, type Owner } from './workspace';

export const BAG_NAME_MAX = 30;

export const BAG_TYPE_LABEL: Record<BagType, string> = {
  checked: 'Checked',
  carry_on: 'Carry-on',
  backpack: 'Backpack',
  tote: 'Tote',
};

/** S10b type chip: tap cycles Checked, Carry-on, Backpack, Tote. */
export const nextBagType = (type: BagType): BagType => BAG_TYPES[(BAG_TYPES.indexOf(type) + 1) % BAG_TYPES.length];

export const byPosition = (a: Bag, b: Bag) => a.position - b.position || a.id.localeCompare(b.id);

/** "Add a bag": a carry-on at the end, named for its type until the person names it. */
export function newBag(trip: Pick<Trip, 'id' | 'household_id'>, bags: readonly Bag[]): Bag {
  const position = bags.reduce((max, b) => Math.max(max, b.position), 0) + 1;
  return { id: newId(), household_id: trip.household_id, trip_id: trip.id, name: BAG_TYPE_LABEL.carry_on, type: 'carry_on', position };
}

/** A bag's stored name: what was typed, or its type when the field is empty (a name is required). */
export function bagName(typed: string, type: BagType): string {
  return typed.replace(/\s+/g, ' ').trim().slice(0, BAG_NAME_MAX) || BAG_TYPE_LABEL[type];
}

/** Removing a bag never removes what's in it: its lines move to No bag yet. */
export function unbagLines(lines: readonly ItemLine[], bagId: string, now: Date = new Date()): ItemLine[] {
  const at = now.toISOString();
  return lines.filter((l) => l.bag_id === bagId).map((l) => ({ ...l, bag_id: null, updated_at: at }));
}

/** Toast in S10b: "Removed Day bag". The sheet already says its items stay, in No bag yet. */
export const removedBagText = (bag: Pick<Bag, 'name'>) => `Removed ${bag.name}`;

// S10 cards ---------------------------------------------------------------

export type MixPart = { key: string; crew: Owner['crew']; n: number };

export type BagCard = {
  bag: Bag;
  typeLabel: string;
  progress: Progress;
  /** One part per owner with lines in the bag, in trip order (the crew color mix bar). */
  mix: MixPart[];
  lines: ItemLine[];
  /** "Ivy's bunny rides in Leo's backpack. It still counts toward Ivy's list." */
  note: string | null;
};

/**
 * The person a bag belongs to, read from its name ("Leo's backpack"). There
 * is no carrier field at launch (Q3); this only words the S10 note.
 */
export function bagPerson(bag: Pick<Bag, 'name'>, owners: readonly Pick<Owner, 'key' | 'name'>[]): string | null {
  // iOS types a curly apostrophe (smart punctuation): "Leo’s backpack".
  const name = bag.name.toLowerCase().replace(/’/g, "'");
  const o = owners.find((x) => x.key !== SHARED && name.startsWith(`${x.name.toLowerCase()}'s`));
  return o?.key ?? null;
}

export function bagCards(bags: readonly Bag[], lines: readonly ItemLine[], owners: readonly Owner[]): BagCard[] {
  const names = new Map(owners.map((o) => [o.key, o.name]));
  return [...bags].sort(byPosition).map((bag) => {
    const inBag = lines.filter((l) => l.bag_id === bag.id).sort(byOwnerThenList(owners));
    const mix = owners.flatMap((o) => {
      const n = inBag.filter((l) => ownerKey(l) === o.key).length;
      return n ? [{ key: o.key, crew: o.crew, n }] : [];
    });
    const person = bagPerson(bag, owners);
    const riders = person ? inBag.filter((l) => ownerKey(l) !== person && ownerKey(l) !== SHARED) : [];
    let note: string | null = null;
    if (riders.length === 1) {
      const who = names.get(ownerKey(riders[0])) ?? '';
      const name = riders[0].name;
      const item = name.charAt(0).toLowerCase() + name.slice(1);
      // "tops ride", "bunny rides": a name whose last word reads as plural takes the plural verb.
      const plural = nameKey(name) !== name.toLowerCase().replace(/[^a-z0-9' ]+/g, ' ').replace(/\s+/g, ' ').trim();
      note = `${who}'s ${item} ${plural ? 'ride' : 'rides'} in ${bag.name}. ${plural ? 'They still count' : 'It still counts'} toward ${who}'s list.`;
    } else if (riders.length > 1) {
      note = `${riders.length} things from other lists ride in ${bag.name}. Each still counts toward its own list.`;
    }
    return { bag, typeLabel: BAG_TYPE_LABEL[bag.type], progress: progressOf(inBag), mix, lines: inBag, note };
  });
}

function byOwnerThenList(owners: readonly Owner[]) {
  const order = new Map(owners.map((o, i) => [o.key, i]));
  return (a: ItemLine, b: ItemLine) =>
    (order.get(ownerKey(a)) ?? owners.length) - (order.get(ownerKey(b)) ?? owners.length) || byListOrder(a, b);
}

/** Rows an expanded card shows before "N more in this bag". */
export const ROWS_SHOWN = 6;

/** "5 more in this bag", or null when every row shows. */
export function moreText(total: number, shown: number): string | null {
  const more = total - shown;
  return more > 0 ? `${more} more in this bag` : null;
}

/** S10 header label: "Italy · 4 bags". */
export const bagsKicker = (trip: Pick<Trip, 'name'>, count: number) => `${trip.name} · ${count} ${count === 1 ? 'bag' : 'bags'}`;

/** No bag yet card: "44 items. Choose a bag for each in its item sheet." */
export function looseText(count: number): string {
  if (count === 0) return 'Everything is in a bag.';
  return `${count} ${count === 1 ? 'item' : 'items'}. Choose a bag for each in its item sheet.`;
}

/** Row owner tag: "Leo's", or "Shared". */
export const ownerTag = (owner: Pick<Owner, 'key' | 'name'>) => (owner.key === SHARED ? 'Shared' : `${owner.name}'s`);
