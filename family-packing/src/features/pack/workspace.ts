/**
 * What trip home (S05) and the packing workspace (S06, S06b) show, as pure
 * functions of the stored records (spec section 6). Screens only draw these.
 *
 * Progress counts item lines (R4) through `model/progress.ts`, so the header,
 * the rail, S05 and S01b always agree (S06-6). Filters never change data.
 */
import { loadCatalogV1 } from '../catalog/v1';
import { ageInMonthsOn, ageLabel, parseDate } from '../model/age';
import type { Bag, ItemLine, Person, Stop, Trip } from '../model/entities';
import { isDone, progressOf, type Progress } from '../model/progress';
import { CATEGORIES, type Category, type CrewColor } from '../model/vocab';
import { daysBetween, MONTH_NAMES, stopRange, tripSpan } from '../trip-draft/dates';

/** A list owner: a person on the trip, or Shared. `key` is the person id or `shared`. */
export type Owner = {
  key: string;
  name: string;
  crew: CrewColor | 'shared';
  /** "Adult", "3 yrs", or for Shared the first few of its items. */
  sub: string;
  kind: 'adult' | 'child' | 'shared';
};

export const SHARED = 'shared';

export const ownerKey = (line: Pick<ItemLine, 'owner_person_id'>) => line.owner_person_id ?? SHARED;

/** The trip's people in trip order, then Shared (S05 rows, S06 rail). */
export function ownersOf(trip: Trip, people: readonly Person[], lines: readonly ItemLine[], today: string): Owner[] {
  const owners: Owner[] = trip.people.flatMap((id) => {
    const p = people.find((x) => x.id === id);
    if (!p) return [];
    return [
      {
        key: p.id,
        name: p.first_name,
        crew: p.color,
        sub: p.kind === 'adult' ? 'Adult' : ageLabel(ageInMonthsOn(p, today)),
        kind: p.kind,
      },
    ];
  });
  const shared = lines.filter((l) => l.owner_person_id === null).sort(byListOrder);
  owners.push({ key: SHARED, name: 'Shared', crew: 'shared', sub: shared.slice(0, 3).map((l) => l.name).join(', '), kind: 'shared' });
  return owners;
}

export function progressFor(lines: readonly ItemLine[], key: string): Progress {
  return progressOf(lines.filter((l) => ownerKey(l) === key));
}

/** S06 rule: the person tapped in S05, else the most left to pack, else the first adult. */
export function defaultOwner(owners: readonly Owner[], lines: readonly ItemLine[], requested?: string): string {
  if (requested && owners.some((o) => o.key === requested)) return requested;
  let best: { key: string; left: number } | null = null;
  for (const o of owners) {
    const p = progressFor(lines, o.key);
    const left = p.total - p.done;
    if (left > 0 && (!best || left > best.left)) best = { key: o.key, left };
  }
  if (best) return best.key;
  return (owners.find((o) => o.kind === 'adult') ?? owners[0]).key;
}

// Order -------------------------------------------------------------------

const CATALOG_ORDER = new Map(loadCatalogV1().items.map((item, i) => [item.id, i]));

/**
 * S06 order: categories in the spec's order; items in catalog order, custom
 * items last in the order added (by `updated_at` until lines carry a created
 * time, then id for a stable tie-break).
 */
export function byListOrder(a: ItemLine, b: ItemLine): number {
  const category = CATEGORIES.indexOf(a.category) - CATEGORIES.indexOf(b.category);
  if (category) return category;
  const at = (l: ItemLine) => CATALOG_ORDER.get(l.catalog_item_id ?? '') ?? Number.MAX_SAFE_INTEGER;
  return at(a) - at(b) || a.updated_at.localeCompare(b.updated_at) || a.id.localeCompare(b.id);
}

export const CATEGORY_NAMES: Record<Category, string> = {
  clothing: 'Clothing',
  toiletries: 'Toiletries',
  sleep_comfort: 'Sleep and comfort',
  activities: 'Activities',
  travel_day: 'Travel-day essentials',
  other: 'Other',
};

// Filters and groups ------------------------------------------------------

export type Filter = 'todo' | 'packed' | 'buy';
export const FILTERS: { key: Filter; label: string }[] = [
  { key: 'todo', label: 'To pack' },
  { key: 'packed', label: 'Packed' },
  { key: 'buy', label: 'To buy' },
];

/** Pill counts for the selected person (S06 rules). */
export function filterCounts(lines: readonly ItemLine[], key: string): Record<Filter, number> {
  const mine = lines.filter((l) => ownerKey(l) === key);
  const done = mine.filter(isDone).length;
  return { todo: mine.length - done, packed: done, buy: mine.filter((l) => l.shopping === 'to_buy').length };
}

export type Group = { category: Category; name: string; left: number; lines: ItemLine[] };

/**
 * The selected person's categories with the lines the filter shows. A
 * category with no lines for the person is left out; with a filter on, a
 * category with nothing to show is left out too. With To pack on, the row
 * just packed (`recentId`) stays for the undo window (S06-3).
 */
export function groupsFor(lines: readonly ItemLine[], key: string, filter: Filter | null, recentId: string | null = null): Group[] {
  const mine = lines.filter((l) => ownerKey(l) === key).sort(byListOrder);
  const shows = (l: ItemLine) => {
    if (filter === 'todo') return !isDone(l) || l.id === recentId;
    if (filter === 'packed') return isDone(l);
    if (filter === 'buy') return l.shopping === 'to_buy';
    return true;
  };
  return CATEGORIES.flatMap((category) => {
    const all = mine.filter((l) => l.category === category);
    const visible = all.filter(shows);
    if (visible.length === 0) return [];
    return [{ category, name: CATEGORY_NAMES[category], left: all.filter((l) => !isDone(l)).length, lines: visible }];
  });
}

export const leftLabel = (left: number) => (left ? `${left} left` : 'Done');

// Packing a line ----------------------------------------------------------

/** Check box rule: not done becomes all packed; done becomes 0; partial becomes done. */
export const nextPacked = (line: Pick<ItemLine, 'need' | 'packed'>) => (isDone(line) ? 0 : line.need);

/** "Packed Socks ×6 · Ivy" or "Unpacked Socks · Ivy" (S06 toast). */
export function toastText(line: Pick<ItemLine, 'name' | 'need'>, packed: boolean, ownerName: string): string {
  return packed ? `Packed ${line.name} ×${line.need} · ${ownerName}` : `Unpacked ${line.name} · ${ownerName}`;
}

/** VoiceOver label for the check box (S06-7). */
export const checkLabel = (line: Pick<ItemLine, 'name' | 'need' | 'packed'>) =>
  `${isDone(line) ? 'Unpack' : 'Mark packed'}: ${line.name}`;

/** VoiceOver label for a rail tile or an S05 row (S06-7): "Ivy, 19 of 41 packed". */
export const ownerLabel = (name: string, p: Progress) => `${name}, ${p.done} of ${p.total} packed`;

// Dates -------------------------------------------------------------------

export const sortedStops = (stops: readonly Stop[]) => [...stops].sort((a, b) => a.position - b.position);

/** The trip's first and last day, from its stops. */
export function tripDates(stops: readonly Stop[]): { start: string; end: string } | null {
  if (stops.length === 0) return null;
  const s = sortedStops(stops);
  return { start: s[0].start_date, end: s.reduce((end, x) => (x.end_date > end ? x.end_date : end), s[0].end_date) };
}

export type Countdown = { phase: 'before' | 'today' | 'during' | 'after'; days: number };

/** S05 rule: days from today to the first stop's start; then on the day, during, after. */
export function countdown(stops: readonly Stop[], today: string): Countdown | null {
  const d = tripDates(stops);
  if (!d) return null;
  if (today < d.start) return { phase: 'before', days: daysBetween(today, d.start) };
  if (today === d.start) return { phase: 'today', days: 0 };
  if (today <= d.end) return { phase: 'during', days: 0 };
  return { phase: 'after', days: 0 };
}

/** S05 kicker words: "leaving in 9 days", "leaving today", "on the trip", "Back home". */
export function countdownLong(c: Countdown): string {
  switch (c.phase) {
    case 'before':
      return `leaving in ${c.days} ${c.days === 1 ? 'day' : 'days'}`;
    case 'today':
      return 'leaving today';
    case 'during':
      return 'on the trip';
    case 'after':
      return 'Back home';
  }
}

/** S06 header words: "in 9 days", "today", "on the trip", "back home". */
export function countdownShort(c: Countdown): string {
  switch (c.phase) {
    case 'before':
      return `in ${c.days} ${c.days === 1 ? 'day' : 'days'}`;
    case 'today':
      return 'today';
    case 'during':
      return 'on the trip';
    case 'after':
      return 'back home';
  }
}

// Trip home (S05) ---------------------------------------------------------

export type StopCard = { key: string; dates: string; name: string; weather: string | null; sky: string | null; label: string };

const toF = (c: number) => Math.round((c * 9) / 5 + 32);

/** One card per stop: dates, place, and usual weather once it is known (decision 7, W6-03). */
export function stopCards(stops: readonly Stop[]): StopCard[] {
  return sortedStops(stops).map((s) => {
    const dates = stopRange(s.start_date, s.end_date);
    const name = s.place?.label.split(',')[0] ?? s.place_text;
    const weather = s.climate ? `Usually ${toF(s.climate.low)}–${toF(s.climate.high)}°F` : null;
    const sky = s.climate?.sky || null;
    const month = MONTH_NAMES[parseDate(s.start_date).m - 1];
    const spoken = s.climate
      ? `${name}, ${dates.replace('→', 'to')}: usually ${toF(s.climate.low)} to ${toF(s.climate.high)}°F in ${month}${sky ? `, ${sky.toLowerCase()}` : ''}`
      : `${name}, ${dates.replace('→', 'to')}`;
    return { key: s.id, dates, name, weather, sky, label: spoken };
  });
}

export type TripHome = {
  /** First visit: nothing packed yet (S05-1). */
  first: boolean;
  kicker: string;
  /** "160 things to pack" on first visit, else "74 of 160 packed". */
  progressText: string;
  progress: Progress;
  toBuy: { count: number; text: string; owner: string | null };
  bags: { text: string; sub: string | null };
};

export function tripHome(
  owners: readonly Owner[],
  stops: readonly Stop[],
  lines: readonly ItemLine[],
  bags: readonly Bag[],
  today: string,
): TripHome {
  const progress = progressOf(lines);
  const first = lines.every((l) => l.packed === 0);
  const d = tripDates(stops);
  const span = d ? tripSpan(d.start, d.end) : '';
  const c = countdown(stops, today);
  const kicker = first
    ? ['Your lists are ready', span].filter(Boolean).join(' · ')
    : [span, c ? countdownLong(c) : ''].filter(Boolean).join(' · ');
  const things = (n: number) => `${n} ${n === 1 ? 'thing' : 'things'}`;
  const toBuyLines = lines.filter((l) => l.shopping === 'to_buy');
  const toBuyOwner = owners.find((o) => toBuyLines.some((l) => ownerKey(l) === o.key))?.key ?? null;
  const loose = lines.filter((l) => l.bag_id === null).length;
  return {
    first,
    kicker,
    progressText: first ? `${things(progress.total)} to pack` : `${progress.done} of ${progress.total} packed`,
    progress,
    toBuy: {
      count: toBuyLines.length,
      text: toBuyLines.length ? `${things(toBuyLines.length)} to get first` : 'Nothing to buy',
      owner: toBuyOwner,
    },
    bags: bags.length
      ? {
          text: 'Bags',
          sub: `${bags.length} ${bags.length === 1 ? 'bag' : 'bags'} · ${loose} ${loose === 1 ? 'item' : 'items'} not in one yet`,
        }
      : { text: 'Bags', sub: 'Add bags if you want them' },
  };
}

/** S06 header: "74 of 160 packed · in 9 days". */
export function packHeader(stops: readonly Stop[], lines: readonly ItemLine[], today: string): string {
  const p = progressOf(lines);
  const c = countdown(stops, today);
  return [`${p.done} of ${p.total} packed`, c ? countdownShort(c) : ''].filter(Boolean).join(' · ');
}
