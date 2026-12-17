/**
 * The new-trip draft (S02 to S04): everything typed before Create, kept on the
 * phone only until the trip is created or discarded (spec 4.3.1, R12).
 *
 * A draft is looser than a trip: stops may have no place or dates yet and
 * people may have no name yet. `createTripFromDraft` turns a ready draft into
 * the household's records in their stored shape (spec 4.1.5).
 */
import { newId } from '../../lib/id';
import { ageInMonthsOn } from '../model/age';
import type { ItemLine, Person, Stop, Trip } from '../model/entities';
import { CREW_COLORS, type Activity, type CrewColor, type StayType, type Transport } from '../model/vocab';
import { ensureHousehold } from '../store/open';
import type { Store } from '../store/store';
import { addDays, daysBetween, todayOn, tripSpan } from './dates';
import { answersForTrip, keptRead, placesForTrip, scoutFactsForTrip, scoutOf, scoutTripName } from './scout';
import {
  KID_MAX_MONTHS,
  NEW_KID_MONTHS,
  PLACE_MAX,
  TRIP_NAME_MAX,
  type DraftPerson,
  type DraftPick,
  type DraftStop,
  type TripDraft,
} from './draftSchema';

export * from './draftSchema';

// Labels ------------------------------------------------------------------

export const TRANSPORT_LABELS: Record<Transport, string> = {
  flying: 'Flying',
  driving: 'Driving',
  train: 'Train',
  ferry: 'Ferry',
};
export const STAY_LABELS: Record<StayType, string> = {
  hotel: 'Hotel',
  rental: 'Rental',
  family_friends: 'Family or friends',
  camping: 'Camping',
  cruise: 'Cruise',
};
export const ACTIVITY_LABELS: Record<Activity, string> = {
  sightseeing: 'Sightseeing',
  museums: 'Museums',
  hiking: 'Hiking',
  beach: 'Beach',
  swimming: 'Swimming',
  skiing: 'Skiing',
  theme_park: 'Theme park',
  nice_dinners: 'Nice dinners',
  event: 'A wedding or event',
};

/** "Flying", "Flying and train", "Sightseeing, museums and hiking". */
export function sentenceList(labels: readonly string[]): string {
  const words = labels.map((label, i) => (i === 0 ? label : label.charAt(0).toLowerCase() + label.slice(1)));
  if (words.length <= 1) return words.join('');
  return `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`;
}

// Starting a draft --------------------------------------------------------

function nextColor(people: readonly Pick<DraftPerson, 'color'>[]): CrewColor {
  const used = new Set(people.map((p) => p.color));
  return CREW_COLORS.find((c) => !used.has(c)) ?? CREW_COLORS[people.length % CREW_COLORS.length];
}

export function blankPerson(people: readonly DraftPerson[]): DraftPerson {
  return { key: newId(), crew_id: null, name: '', kind: 'adult', months: NEW_KID_MONTHS, color: nextColor(people) };
}

export function blankStop(previous?: DraftStop): DraftStop {
  // Each stop starts the day the previous one ends, by default (spec S02).
  return { key: newId(), place: '', start: previous?.end ?? null, end: null };
}

/**
 * An empty draft. A returning household starts with its whole current crew
 * (spec S02); a phone with no crew starts with 2 adults to name (decision 14).
 */
export function newDraft(crew: readonly Person[], now: Date): TripDraft {
  const today = todayOn(now);
  const current = crew.filter((p) => p.removed_at === null);
  let people: DraftPerson[] = current.map((p) => ({
    key: newId(),
    crew_id: p.id,
    name: p.first_name,
    kind: p.kind,
    months: p.kind === 'child' ? Math.min(KID_MAX_MONTHS, ageInMonthsOn(p, today) ?? 0) : NEW_KID_MONTHS,
    color: p.color,
  }));
  if (people.length === 0) {
    const first = blankPerson([]);
    people = [first, blankPerson([first])];
  }
  return {
    started_at: now.toISOString(),
    touched: false,
    stops: [blankStop()],
    people,
    getting_there: [],
    staying_in: [],
    activities: [],
    note: '',
    name: null,
  };
}

// Kids' age stepper ---------------------------------------------------------

/** Plus: a month at a time under 2, then a year at a time, up to 17 yrs. 22 mos, 23 mos, 2 yrs. */
export function older(months: number): number {
  if (months < 24) return months + 1;
  return Math.min(KID_MAX_MONTHS, (Math.floor(months / 12) + 1) * 12);
}

/** Minus: the reverse of `older`. 2 yrs, 23 mos, 22 mos. Never below 0. */
export function younger(months: number): number {
  if (months <= 24) return Math.max(0, months - 1);
  const years = Math.floor(months / 12);
  // An age that has aged forward (2 yrs 6 mos) steps down to the whole year below it.
  const down = months % 12 === 0 ? years - 1 : years;
  return down >= 2 ? down * 12 : 23;
}

// Stops and dates ---------------------------------------------------------

export function isDated(stop: DraftStop): stop is DraftStop & { start: string; end: string } {
  return stop.start !== null && stop.end !== null;
}

export function stopName(stop: DraftStop, index: number): string {
  return stop.place.trim() || `Stop ${index + 1}`;
}

// Places (W6-08) ------------------------------------------------------------

/** What the parent typed for a stop. A pick belongs to the text it was made for, so typing clears it. */
export function setStopText(draft: TripDraft, index: number, text: string): TripDraft {
  return { ...draft, stops: draft.stops.map((s, i) => (i === index ? { ...s, place: text, pick: null } : s)) };
}

/** A pick, with the text the field shows for it: the place's own name, or the parent's for their own place. */
export function setStopPick(draft: TripDraft, index: number, text: string, pick: DraftPick | null): TripDraft {
  return { ...draft, stops: draft.stops.map((s, i) => (i === index ? { ...s, place: text.slice(0, PLACE_MAX), pick } : s)) };
}

/** Countries the other stops are in, as picked: their places rank higher in suggestions. */
export function tripCountries(draft: TripDraft, except: number): string[] {
  const out = new Set<string>();
  for (const [i, s] of draft.stops.entries()) if (i !== except && s.pick) out.add(s.pick.place.country);
  return [...out];
}

/**
 * Stops whose country nobody knows yet: no pick and no Scout reading. S04
 * says passports and adapters may be missing for them (issue #64).
 */
export function unplacedStops(draft: TripDraft): DraftStop[] {
  const places = placesForTrip(draft);
  return draft.stops.filter((s) => s.place.trim() && !places.get(s.key));
}

/** Moves a stop to start on `start`, keeping its number of nights. */
function shiftTo(stop: DraftStop, start: string): DraftStop {
  if (!isDated(stop)) return { ...stop, start };
  return { ...stop, start, end: addDays(start, daysBetween(stop.start, stop.end)) };
}

export type DateCheck =
  | { kind: 'ok'; movesNext: string | null }
  | { kind: 'swallows'; next: string }
  | { kind: 'before-previous'; previous: string; previousEnd: string };

/**
 * What setting stop `index` to `start`–`end` does to its neighbours (S02b).
 * Overlap is allowed only on the boundary day: a stop can't start before the
 * previous one ends, and a range that covers the next stop's whole stay asks
 * before moving it.
 */
export function checkStopDates(draft: TripDraft, index: number, start: string, end: string): DateCheck {
  const previous = draft.stops[index - 1];
  if (previous && previous.end !== null && start < previous.end) {
    return { kind: 'before-previous', previous: stopName(previous, index - 1), previousEnd: previous.end };
  }
  const next = draft.stops[index + 1];
  if (!next) return { kind: 'ok', movesNext: null };
  if (next.end !== null && end > next.end) return { kind: 'swallows', next: stopName(next, index + 1) };
  return { kind: 'ok', movesNext: next.start !== end ? stopName(next, index + 1) : null };
}

/**
 * Sets a stop's dates. The next stop then starts the day this one ends
 * (spec S02-2); a later stop that would now overlap moves along, keeping
 * its nights.
 */
export function setStopDates(draft: TripDraft, index: number, start: string, end: string): TripDraft {
  const stops = draft.stops.map((s) => ({ ...s }));
  stops[index] = { ...stops[index], start, end };
  for (let j = index + 1; j < stops.length; j += 1) {
    const before = stops[j - 1].end;
    if (before === null) break;
    const stop = stops[j];
    if (j === index + 1) {
      stops[j] = stop.end !== null && stop.end < before ? shiftTo(stop, before) : { ...stop, start: before };
    } else if (stop.start !== null && stop.start < before) {
      stops[j] = shiftTo(stop, before);
    } else {
      break;
    }
  }
  return { ...draft, touched: true, stops };
}

export type TripDates = { start: string; end: string; nights: number; span: string };

/** The trip's first arrive to last leave, from the stops that have dates. */
export function tripDates(stops: readonly DraftStop[]): TripDates | null {
  const dated = stops.filter(isDated);
  if (dated.length === 0) return null;
  const start = dated.map((s) => s.start).sort()[0];
  const end = dated.map((s) => s.end).sort()[dated.length - 1];
  return { start, end, nights: daysBetween(start, end), span: tripSpan(start, end) };
}

// Ready to continue -------------------------------------------------------

/**
 * The first thing missing before Continue, in the order the form reads, or
 * null when the draft is ready (spec S02-3: Continue says which is missing).
 */
export function missingForContinue(draft: TripDraft): string | null {
  for (const [i, stop] of draft.stops.entries()) {
    if (!stop.place.trim()) return draft.stops.length === 1 ? 'Add where you’re going.' : `Add a place for stop ${i + 1}.`;
    if (!isDated(stop)) return `Add dates for ${stop.place.trim()}.`;
  }
  if (draft.people.length === 0) return 'Add someone who’s coming.';
  for (const [i, person] of draft.people.entries()) {
    if (!person.name.trim()) return `Add a name for person ${i + 1}.`;
  }
  return null;
}

/** The name before Scout names the trip: the first stop's place (spec S04). */
export function placeTripName(draft: TripDraft): string {
  return (draft.stops[0]?.place.trim() || 'New trip').slice(0, TRIP_NAME_MAX);
}

/** The name S04 shows when nobody typed one: Scout's pick (R15), else the first stop's place. */
export function defaultTripName(draft: TripDraft): string {
  return scoutTripName(draft) ?? placeTripName(draft);
}

export function tripName(draft: TripDraft): string {
  return draft.name?.trim() || defaultTripName(draft);
}

/** "From your note": the reason on a line Scout read from the note (S06 shows it). */
export const READ_ITEM_REASON = 'From your note';

// Creating the trip -------------------------------------------------------

function personRecord(person: DraftPerson, householdId: string, today: string, existing: Person | null): Person {
  const base = {
    id: existing?.id ?? newId(),
    household_id: householdId,
    first_name: person.name.trim(),
    color: existing?.color ?? person.color,
    removed_at: null,
  };
  if (person.kind === 'adult') return { ...base, kind: 'adult' };
  const sameAge = existing?.kind === 'child' && ageInMonthsOn(existing, today) === person.months;
  if (existing && existing.kind === 'child' && sameAge) {
    return { ...existing, first_name: base.first_name };
  }
  // A changed age updates the profile and the date it was set (decision 13). Months only under 2.
  return {
    ...base,
    kind: 'child',
    age_years: Math.floor(person.months / 12),
    age_months: person.months < 24 ? person.months : null,
    age_set_on: today,
    birth_month: null,
    birth_year: null,
  };
}

/**
 * Saves a ready draft as a trip with status `building` (spec S04), its stops,
 * and its people: crew rows are updated, new people join the crew now (S02).
 * Throws when the draft isn't ready; writes people, then the trip, then stops,
 * so nothing ever points at a record that isn't there.
 */
export async function createTripFromDraft(store: Store, draft: TripDraft, now: Date = new Date()): Promise<Trip> {
  const missing = missingForContinue(draft);
  if (missing) throw new Error(`The trip isn't ready: ${missing}`);
  const household = await ensureHousehold(store, () => now);
  const today = todayOn(now);
  const stamp = now.toISOString();

  const people: Person[] = [];
  const personIds = new Map<string, string>();
  for (const person of draft.people) {
    const existing = person.crew_id ? await store.get('people', person.crew_id) : null;
    const record = personRecord(person, household.id, today, existing);
    await store.put('people', record);
    people.push(record);
    personIds.set(person.key, record.id);
  }
  const personId = (key: string) => personIds.get(key);

  const trip: Trip = {
    id: newId(),
    household_id: household.id,
    name: tripName(draft),
    name_source: !draft.name?.trim() && scoutTripName(draft) ? 'scout' : 'user',
    status: 'building',
    created_by: null,
    created_at: stamp,
    updated_at: stamp,
    getting_there: [...draft.getting_there],
    staying_in: [...draft.staying_in],
    activities: [...draft.activities],
    note: draft.note,
    style: null,
    // What Scout read from the note and assumed in S03 (W6-02); answers count as the user's.
    facts: scoutFactsForTrip(draft, personId),
    answers: answersForTrip(draft, personId),
    people: people.map((p) => p.id),
    from_trip_id: null,
    digest: null,
    d1_shown_on: null,
  };
  await store.put('trips', trip);

  const places = placesForTrip(draft);
  for (const [i, stop] of draft.stops.entries()) {
    if (!isDated(stop)) throw new Error('Every stop needs dates');
    const record: Stop = {
      id: newId(),
      household_id: household.id,
      trip_id: trip.id,
      position: i + 1,
      place_text: stop.place.trim(),
      place: places.get(stop.key) ?? null,
      start_date: stop.start,
      end_date: stop.end,
      arrive_by: null,
      stay_type: null,
      climate: null,
    };
    await store.put('stops', record);
  }

  // Things the note says to pack become Scout lines; the rule list goes around them (S04b).
  const readRun = scoutOf(draft).read?.run_id ?? null;
  for (const item of keptRead(draft).items) {
    const owner = item.owner_key === null ? null : personId(item.owner_key);
    if (owner === undefined) continue;
    const line: ItemLine = {
      id: newId(),
      household_id: household.id,
      trip_id: trip.id,
      owner_person_id: owner,
      catalog_item_id: null,
      name: item.name.trim(),
      renamed: false,
      category: item.category ?? 'other',
      need: item.need,
      packed: 0,
      shopping: 'have',
      bag_id: null,
      note: '',
      source: 'scout',
      reason: READ_ITEM_REASON,
      scout_run_id: readRun,
      size_check: false,
      updated_at: stamp,
      updated_by: null,
    };
    await store.put('item_lines', line);
  }
  return trip;
}
