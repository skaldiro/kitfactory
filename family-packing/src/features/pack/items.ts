/**
 * The item sheet (S07) and Add an item (S07b) as pure functions of the stored
 * records (spec section 6). Screens only draw these.
 *
 * Packing and shopping stay independent (R5): nothing here changes `packed`
 * except the Packed stepper and a lower Need.
 */
import { loadCatalogV1 } from '../catalog/v1';
import type { ItemLine } from '../model/entities';
import { withNeed, withPacked, withShopping } from '../model/progress';
import { NEED_MAX, NEED_MIN, type Category, type Shopping } from '../model/vocab';
import { newId } from '../../lib/id';

import { CATEGORY_NAMES, SHARED, ownerKey, type Owner } from './workspace';

// Editing a line (S07) ----------------------------------------------------

export const NAME_MAX = 60;
export const NOTE_MAX = 300;

export type LineEdit =
  | { kind: 'need'; need: number }
  | { kind: 'packed'; packed: number }
  | { kind: 'shopping'; shopping: Shopping }
  | { kind: 'bag'; bagId: string | null }
  | { kind: 'name'; name: string }
  | { kind: 'note'; note: string };

const CATALOG = loadCatalogV1().items;
const CATALOG_NAME = new Map(CATALOG.map((item) => [item.id, item.name]));

/**
 * One change from S07, stamped with the time. Need stays 1 to 99 and pulls
 * Packed down with it (S07-1); Shopping never touches Packed (S07-2). An empty
 * name keeps the old one; renaming a catalog item keeps its link and marks it.
 */
export function editLine(line: ItemLine, edit: LineEdit, now: Date = new Date()): ItemLine {
  let next: ItemLine;
  switch (edit.kind) {
    case 'need':
      next = withNeed(line, edit.need);
      break;
    case 'packed':
      next = withPacked(line, edit.packed);
      break;
    case 'shopping':
      next = withShopping(line, edit.shopping);
      break;
    case 'bag':
      next = { ...line, bag_id: edit.bagId };
      break;
    case 'name': {
      const name = edit.name.replace(/\s+/g, ' ').trim().slice(0, NAME_MAX);
      if (!name || name === line.name) return line;
      const catalogName = line.catalog_item_id ? CATALOG_NAME.get(line.catalog_item_id) : undefined;
      next = { ...line, name, renamed: catalogName !== undefined && name !== catalogName };
      break;
    }
    case 'note': {
      const note = edit.note.slice(0, NOTE_MAX);
      if (note === line.note) return line;
      next = { ...line, note };
      break;
    }
  }
  return lineChanged(line, next) ? { ...next, updated_at: now.toISOString() } : line;
}

/** True when anything a person can see on the line differs. */
export function lineChanged(a: ItemLine, b: ItemLine): boolean {
  return (
    a.name !== b.name ||
    a.need !== b.need ||
    a.packed !== b.packed ||
    a.shopping !== b.shopping ||
    a.bag_id !== b.bag_id ||
    a.note !== b.note
  );
}

/** S07 header: "Ivy · Clothing". */
export const itemKicker = (owner: Pick<Owner, 'name'>, line: Pick<ItemLine, 'category'>) =>
  `${owner.name} · ${CATEGORY_NAMES[line.category]}`;

/** Scout's reason shows only on lines Scout added or changed. */
export const scoutReason = (line: Pick<ItemLine, 'source' | 'reason'>) => (line.source === 'scout' ? line.reason : null);

/** S06 toasts after S07: "Updated Pajamas · Ivy", "Removed Pajamas · Ivy". */
export const updatedText = (line: Pick<ItemLine, 'name'>, ownerName: string) => `Updated ${line.name} · ${ownerName}`;
export const removedText = (line: Pick<ItemLine, 'name'>, ownerName: string) => `Removed ${line.name} · ${ownerName}`;

// Reading typed text (S07b) ---------------------------------------------

/** Lowercase, single spaces, and a plain plural made singular, for matching names. */
export function nameKey(name: string): string {
  const words = name
    .toLowerCase()
    .replace(/[^a-z0-9' ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean);
  if (words.length === 0) return '';
  const last = words[words.length - 1];
  words[words.length - 1] = singular(last);
  return words.join(' ');
}

function singular(word: string): string {
  if (word.length <= 3) return word;
  if (/(ss|us|is)$/.test(word)) return word;
  if (/ies$/.test(word)) return `${word.slice(0, -3)}y`;
  if (/(ches|shes|xes|sses)$/.test(word)) return word.slice(0, -2);
  if (/s$/.test(word)) return word.slice(0, -1);
  return word;
}

const CATALOG_BY_KEY = new Map<string, { id: string; category: Category }>();
for (const item of CATALOG) {
  const key = nameKey(item.name);
  if (!CATALOG_BY_KEY.has(key)) CATALOG_BY_KEY.set(key, { id: item.id, category: item.category as Category });
}

/** Words that pick a category when the name isn't in the catalog (the canvas's rules, widened). */
const CATEGORY_WORDS: [Category, RegExp][] = [
  ['activities', /binocular|book|game|toy|ball|camera|sketch|puzzle|swim|snorkel|goggle|kite|frisbee|bucket|spade/],
  ['clothing', /shirt|sock|jacket|hat|shoe|pant|sweater|coat|umbrella|dress|short|skirt|hoodie|leggings|jean|boot|sandal|pajama|scarf|glove|mitten|cap|belt|tie/],
  ['toiletries', /toothbrush|toothpaste|sunscreen|shampoo|soap|lotion|deodorant|razor|comb|brush|floss|lip balm|tissue|wipe/],
  ['sleep_comfort', /pillow|blanket|lovey|teddy|bunny|stuffed|nightlight|night light|sleep/],
  ['travel_day', /charger|passport|snack|adapter|bottle|ticket|headphone|tablet|cable|power bank|wallet|keys/],
];

/** Swimwear a parent types; read as Clothing (spec S07b-1). */
const SWIMWEAR = /swimsuit|swim suit|swim trunk|swim short|bathing suit|rash guard|wetsuit/;

export type Reading = {
  /** Display name, first letter capitalized; empty when nothing is typed yet. */
  name: string;
  /** 1 to 99; null when the text has no number. */
  quantity: number | null;
  /** An owner key (person id or `shared`) named in the text; null when none. */
  owner: string | null;
  category: Category;
  catalogItemId: string | null;
};

/**
 * On-phone reading of S07b text, like the canvas: a named person (or
 * "everyone", "all of us", "shared") is the owner, the first number is the
 * quantity, the rest is the name. The category comes from the catalog when
 * the name is a catalog item (swimwear excepted: Clothing), else from
 * keywords, else Other. Scout takes
 * this over in W8-02 and these rules stay as its fallback.
 */
export function readItemText(text: string, owners: readonly Pick<Owner, 'key' | 'name'>[]): Reading {
  // iOS types curly apostrophes (smart punctuation): "Leo’s".
  text = text.replace(/’/g, "'");
  const lower = text.toLowerCase();
  let owner: string | null = null;
  for (const o of owners) {
    if (o.key === SHARED) continue;
    if (new RegExp(`\\b${escape(o.name.toLowerCase())}(?:'s)?\\b`).test(lower)) owner = o.key;
  }
  if (/\b(everyone|everybody|all of us|shared)\b/.test(lower)) owner = SHARED;

  const m = lower.match(/(?:x|×)\s*(\d+)|\b(\d+)\b/);
  const quantity = m ? clampNeed(parseInt(m[1] ?? m[2], 10)) : null;

  const ownerNames = owners.filter((o) => o.key !== SHARED).map((o) => escape(o.name));
  let name = text
    .replace(/\b(?:for|to)\s+(?:everyone|everybody|all of us|the shared list|shared)\b/gi, '')
    .replace(ownerNames.length ? new RegExp(`\\b(?:for|to)\\s+(?:${ownerNames.join('|')})(?:'s)?(?:\\s+list)?\\b`, 'gi') : /$^/, '')
    .replace(/(?:x|×)\s*\d+|\b\d+\b/i, '')
    .replace(/^\s*(?:an?|some|more)\s+/i, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, NAME_MAX);
  name = name ? name.charAt(0).toUpperCase() + name.slice(1) : '';

  const match = name ? CATALOG_BY_KEY.get(nameKey(name)) : undefined;
  const key = nameKey(name);
  // Spec S07b-1: typed swimwear is Clothing, though the catalog files it under
  // Activities for beach trips. The catalog id stays, so S07b-2 still finds that line.
  const category = SWIMWEAR.test(key)
    ? 'clothing'
    : (match?.category ?? CATEGORY_WORDS.find(([, re]) => re.test(key))?.[0] ?? 'other');
  return { name, quantity, owner, category, catalogItemId: match?.id ?? null };
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const clampNeed = (n: number) => Math.max(NEED_MIN, Math.min(NEED_MAX, n));

/** The line already on this owner's list that the reading names, if any (S07b-2). */
export function matchingLine(
  lines: readonly ItemLine[],
  owner: string,
  reading: Pick<Reading, 'name' | 'catalogItemId'>,
): ItemLine | null {
  const key = nameKey(reading.name);
  if (!key) return null;
  return (
    lines.find(
      (l) =>
        ownerKey(l) === owner &&
        ((reading.catalogItemId !== null && l.catalog_item_id === reading.catalogItemId) || nameKey(l.name) === key),
    ) ?? null
  );
}

export type AddChoice = {
  reading: Reading;
  owner: string;
  quantity: number;
  shopping: Extract<Shopping, 'have' | 'to_buy'>;
  bagId: string | null;
};

/** S07b button: "Add to Leo's list", "Add to the shared list", or "Add 2 more to Binoculars". */
export function addLabel(choice: Pick<AddChoice, 'owner' | 'quantity'>, ownerName: string, match: ItemLine | null): string {
  if (match) return `Add ${choice.quantity} more to ${match.name}`;
  return choice.owner === SHARED ? 'Add to the shared list' : `Add to ${ownerName}'s list`;
}

/**
 * The line S07b writes: a new user line, or the existing line with its Need
 * raised (never a duplicate). Shopping only moves to To buy when chosen; a
 * chosen bag replaces the old one. Packed is untouched.
 */
export function addToList(
  lines: readonly ItemLine[],
  choice: AddChoice,
  ids: { householdId: string; tripId: string; updatedBy: string | null },
  now: Date = new Date(),
): { line: ItemLine; previous: ItemLine | null } {
  const match = matchingLine(lines, choice.owner, choice.reading);
  const at = now.toISOString();
  if (match) {
    let line = withNeed(match, match.need + choice.quantity);
    if (choice.shopping === 'to_buy') line = withShopping(line, 'to_buy');
    if (choice.bagId) line = { ...line, bag_id: choice.bagId };
    return { line: { ...line, updated_at: at, updated_by: ids.updatedBy }, previous: match };
  }
  const catalogName = choice.reading.catalogItemId ? CATALOG_NAME.get(choice.reading.catalogItemId) : undefined;
  return {
    previous: null,
    line: {
      id: newId(),
      household_id: ids.householdId,
      trip_id: ids.tripId,
      owner_person_id: choice.owner === SHARED ? null : choice.owner,
      catalog_item_id: choice.reading.catalogItemId,
      name: choice.reading.name,
      renamed: catalogName !== undefined && catalogName !== choice.reading.name,
      category: choice.reading.category,
      need: clampNeed(choice.quantity),
      packed: 0,
      shopping: choice.shopping,
      bag_id: choice.bagId,
      note: '',
      source: 'user',
      reason: null,
      scout_run_id: null,
      size_check: false,
      updated_at: at,
      updated_by: ids.updatedBy,
    },
  };
}

/** S06 toast after S07b: "Added Swimsuits ×2 · Ana" or "Added 2 more Binoculars · Leo". */
export function addedText(line: Pick<ItemLine, 'name' | 'need'>, previous: Pick<ItemLine, 'need'> | null, ownerName: string): string {
  return previous
    ? `Added ${line.need - previous.need} more ${line.name} · ${ownerName}`
    : `Added ${line.name} ×${line.need} · ${ownerName}`;
}
