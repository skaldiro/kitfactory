/**
 * Scout caught (S02): one short chip per fact or item Scout read from the
 * note, for example "Laundry in Florence" or "Stroller for Leo". Words only;
 * the chips themselves are in TripBasics.
 */
import type { Activity, FactKey, StayType, Transport } from '../model/vocab';
import { FACT_LABELS, humanize, shortPlace } from '../scout/questions';
import { ACTIVITY_LABELS, STAY_LABELS, TRANSPORT_LABELS } from './draft';
import type { DraftAbout, TripDraft } from './draftSchema';
import { factChipId, itemChipId, keptRead } from './scout';

export type CaughtChip = { id: string; label: string };

const GEAR: Record<string, string> = {
  stroller: 'Stroller',
  pull_ups: 'Pull-ups',
  car_seat: 'Car seat',
  travel_crib: 'Travel crib',
  high_chair: 'High chair',
  blackout_shade: 'Blackout shade',
};

const LAUNDRY: Record<string, string> = { none: 'No laundry', weekly: 'Laundry weekly', whenever: 'Laundry any time' };

function valueWords(key: FactKey, value: string): string {
  if (key === 'getting_there' || key === 'leg') return TRANSPORT_LABELS[value as Transport] ?? humanize(value);
  if (key === 'staying_in' || key === 'stay') return STAY_LABELS[value as StayType] ?? humanize(value);
  if (key === 'doing') return ACTIVITY_LABELS[value as Activity] ?? humanize(value);
  if (key === 'travels_with') return GEAR[value] ?? humanize(value);
  return humanize(value);
}

/** The chip for one fact read from the note. */
export function factChipLabel(draft: TripDraft, f: { key: FactKey; value: readonly string[]; about?: DraftAbout }): string {
  const stop = draft.stops.find((s) => s.key === f.about?.stop_key);
  const place = stop ? shortPlace(stop.place.trim()) : null;
  const person = draft.people.find((p) => p.key === f.about?.person_key)?.name.trim() || null;
  const words = f.value.map((v) => valueWords(f.key, v)).join(' and ');
  const one = f.value[0];
  switch (f.key) {
    case 'laundry':
      return one === 'once' ? `Laundry${place ? ` in ${place}` : ' once'}` : (LAUNDRY[one] ?? `Laundry ${words.toLowerCase()}`);
    case 'leg':
      return place ? `${words} to ${place}` : words;
    case 'stay':
      return place ? `${words} in ${place}` : words;
    case 'getting_there':
    case 'doing':
      return words;
    case 'staying_in':
      return `Staying in ${words.toLowerCase()}`;
    case 'travels_with':
      return person ? `${words} for ${person}` : words;
    case 'sleeping':
      return `${words}${person ? ` for ${person}` : ''}`;
    case 'ski_gear':
      return one === 'renting' ? 'Renting skis' : one === 'own' ? 'Own skis' : 'Ski clothes only';
    case 'camping_gear':
      return one === 'own' ? 'Own camping gear' : 'Camping gear there';
    case 'weather':
      return `${words}${place ? ` in ${place}` : ''}`;
    default:
      return `${FACT_LABELS[f.key]}: ${words.toLowerCase()}${person ? `, ${person}` : ''}`;
  }
}

/** Every chip the person kept, facts first, in the order Scout read them. */
export function caughtChips(draft: TripDraft): CaughtChip[] {
  const { facts, items } = keptRead(draft);
  const chips = facts.map((f) => ({ id: factChipId(f), label: factChipLabel(draft, f) }));
  for (const item of items) {
    const owner = draft.people.find((p) => p.key === item.owner_key)?.name.trim();
    const what = item.need > 1 ? `${item.need} ${item.name}` : item.name;
    chips.push({ id: itemChipId(item), label: owner ? `${capitalize(what)} for ${owner}` : capitalize(what) });
  }
  // Two readings of the same words can give the same chip; show it once.
  return chips.filter((c, i) => chips.findIndex((d) => d.id === c.id) === i);
}

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}
