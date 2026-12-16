/**
 * What home with trips (S01b), past and archived trips (S01e), the trip menu
 * (M1) and all packed (D1) show, as pure functions of the stored records
 * (spec sections 6 and 7). Screens only draw these.
 *
 * Progress counts item lines (R4) through `model/progress.ts`, so a card on
 * S01b reads the same as S05 (S01b-1).
 */
import type { ItemLine, Person, Stop, Trip } from '../model/entities';
import { isDone, progressOf, type Progress } from '../model/progress';
import type { CrewColor } from '../model/vocab';
import { countdown, countdownShort, sortedStops, tripDates } from '../pack/workspace';
import { daysBetween, monthDay, monthYear, todayOn, tripSpan } from '../trip-draft/dates';
import { STAY_LABELS, TRANSPORT_LABELS } from '../trip-draft/draft';

/** One trip with what its card or row needs. `people` are the trip's people, in trip order. */
export type TripSummary = {
  trip: Trip;
  stops: Stop[];
  people: Person[];
  lines: ItemLine[];
};

export type TripPhase = 'upcoming' | 'past' | 'archived';

/**
 * S01b rules: archived trips are neither upcoming nor past; a trip is past
 * from the day after its last stop ends (S05 rules). A trip with no dates yet
 * is upcoming.
 */
export function phaseOf(trip: Pick<Trip, 'status'>, stops: readonly Stop[], today: string): TripPhase {
  if (trip.status === 'archived') return 'archived';
  const d = tripDates(stops);
  return d && today > d.end ? 'past' : 'upcoming';
}

const startOf = (s: TripSummary) => tripDates(s.stops)?.start ?? '9999-12-31';
const endOf = (s: TripSummary) => tripDates(s.stops)?.end ?? '';

/** Upcoming by start date, soonest first; past by end date, newest first; archived newest archive first. */
export function sortTrips(summaries: readonly TripSummary[], today: string) {
  const of = (phase: TripPhase) => summaries.filter((s) => phaseOf(s.trip, s.stops, today) === phase);
  return {
    upcoming: of('upcoming').sort((a, b) => startOf(a).localeCompare(startOf(b)) || a.trip.created_at.localeCompare(b.trip.created_at)),
    past: of('past').sort((a, b) => endOf(b).localeCompare(endOf(a))),
    archived: of('archived').sort((a, b) => b.trip.updated_at.localeCompare(a.trip.updated_at)),
  };
}

/** The most S01b shows under Past trips; the rest are on S01e. */
export const HOME_PAST_ROWS = 2;

const peopleCount = (n: number) => `${n} ${n === 1 ? 'person' : 'people'}`;
const itemCount = (n: number) => `${n} ${n === 1 ? 'item' : 'items'}`;

/** "Packing" state words for a card: nothing packed, some, or every line. */
export function packingState(p: Progress, lines: readonly Pick<ItemLine, 'packed'>[]): string {
  if (p.total > 0 && p.done === p.total) return 'all packed';
  return lines.some((l) => l.packed > 0) ? 'packing' : 'not started';
}

export type UpcomingCard = {
  id: string;
  /** "Nov 20–29 · in 9 days" */
  kicker: string;
  name: string;
  /** "Rome · Florence · Cinque Terre" */
  places: string;
  crew: CrewColor[];
  progress: Progress;
  /** "4 people · not started", "4 people · 74 of 160 packed" */
  activity: string;
  /** The whole card for screen readers. */
  label: string;
};

/** An S01b Upcoming card (S01b content; live activity lines are Later with presence). */
export function upcomingCard({ trip, stops, people, lines }: TripSummary, today: string): UpcomingCard {
  const d = tripDates(stops);
  const c = countdown(stops, today);
  const kicker = [d ? tripSpan(d.start, d.end) : '', c ? countdownShort(c) : ''].filter(Boolean).join(' · ');
  const progress = progressOf(lines);
  const state = packingState(progress, lines);
  const count = peopleCount(trip.people.length);
  const activity = state === 'packing' ? `${count} · ${progress.done} of ${progress.total} packed` : `${count} · ${state}`;
  const places = sortedStops(stops)
    .map((s) => s.place?.label.split(',')[0] ?? s.place_text)
    .join(' · ');
  return {
    id: trip.id,
    kicker,
    name: trip.name,
    places,
    crew: people.map((p) => p.color),
    progress,
    activity,
    label: [trip.name, kicker, places, `${count}, ${progress.done} of ${progress.total} packed`].filter(Boolean).join(', '),
  };
}

export type TripRow = {
  id: string;
  /** S01e kicker: "Aug 2026 · 5 days", or "Oct 2026 · never packed" for an archived trip nothing was packed for. */
  when: string;
  name: string;
  /** S01e: "Rental · driving · 78 items", or "Archived Oct 14 · 52 items" (the day on this phone). */
  meta: string;
  /** S01b's short line: "Aug 2026 · 78 items". */
  short: string;
  crew: CrewColor[];
};

/** A past or archived trip's row (S01b Past trips, S01e). */
export function tripRow({ trip, stops, people, lines }: TripSummary): TripRow {
  const d = tripDates(stops);
  const month = d ? monthYear(d.start) : '';
  const days = d ? daysBetween(d.start, d.end) + 1 : 0;
  const items = itemCount(lines.length);
  const archived = trip.status === 'archived';
  const neverPacked = lines.every((l) => l.packed === 0);
  const when = [month, archived && neverPacked ? 'never packed' : days ? `${days} ${days === 1 ? 'day' : 'days'}` : '']
    .filter(Boolean)
    .join(' · ');
  const how = [
    trip.staying_in[0] && STAY_LABELS[trip.staying_in[0]],
    trip.getting_there[0] && TRANSPORT_LABELS[trip.getting_there[0]].toLowerCase(),
  ];
  const meta = archived
    ? `Archived ${monthDay(todayOn(new Date(trip.updated_at)))} · ${items}`
    : [...how, items].filter(Boolean).join(' · ');
  return {
    id: trip.id,
    when,
    name: trip.name,
    meta,
    short: [month, items].filter(Boolean).join(' · '),
    crew: people.map((p) => p.color),
  };
}

/** M1's kicker: "Nov 20–29", or nothing before the trip has dates. */
export function tripSpanOf(stops: readonly Stop[]): string {
  const d = tripDates(stops);
  return d ? tripSpan(d.start, d.end) : '';
}

// All packed (D1) ---------------------------------------------------------

/**
 * M1 and S01e offer Archive only once the trip's list is made. A trip still
 * building is built when opened (pack/data.ts); archiving it would leave nothing
 * to tell, at Restore, whether it was ready or building.
 */
export function canArchive(trip: Pick<Trip, 'status'>): boolean {
  return trip.status === 'ready';
}

/** Every line on the trip is done (R4), and there is at least one. */
export function allPacked(lines: readonly Pick<ItemLine, 'need' | 'packed'>[]): boolean {
  return lines.length > 0 && lines.every(isDone);
}

/**
 * D1 opens when packing makes the whole trip done (`wasDone` false, `nowDone`
 * true), at most once a day: unpacking one and repacking it on the day D1 was
 * shown does not open it again (D1-1). Opening a trip that is already packed
 * never opens it.
 */
export function opensDone(wasDone: boolean, nowDone: boolean, shownOn: string | null, today: string): boolean {
  return !wasDone && nowDone && shownOn !== today;
}

/** "160 of 160 across 4 people. Have a great trip." */
export function doneLine(lines: readonly Pick<ItemLine, 'need' | 'packed'>[], people: number): string {
  const p = progressOf(lines);
  return `${p.done} of ${p.total} across ${peopleCount(people)}. Have a great trip.`;
}

// Confirm and toasts ------------------------------------------------------

/** C1 Delete trip (spec 9): names the trip and its real item count (C1-1). */
export function deleteConfirm(trip: Pick<Trip, 'name'>, lineCount: number) {
  return {
    title: `Delete ${trip.name} for everyone?`,
    body: `The list and its ${itemCount(lineCount)} go for the whole household. Your crew and what Scout learned stay.`,
  };
}

export const archivedText = (name: string) => `Archived ${name}`;
export const restoredText = (name: string) => `Restored ${name}`;
export const deletedText = (name: string) => `Deleted ${name}`;

// Home could not load (S01d) ------------------------------------------------

/** "just now", "2 min ago", "3 hr ago", then the day: "on Nov 20". */
export function updatedAgo(at: string, now: Date): string {
  const minutes = Math.floor((now.getTime() - new Date(at).getTime()) / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  if (minutes < 24 * 60) return `${Math.floor(minutes / 60)} hr ago`;
  return `on ${monthDay(todayOn(new Date(at)))}`;
}

export type SavedCard = {
  id: string;
  /** "Nov 20–29 · updated 2 min ago" */
  kicker: string;
  name: string;
  /** "74 of 160 packed when we last checked" */
  progress: string;
  /** The whole card for screen readers. */
  label: string;
};

/**
 * A trip kept on this phone, under "Saved on this phone" when home can't
 * reach the server (S01d). Updated is the newest change to the trip or its lines.
 */
export function savedCard({ trip, stops, lines }: TripSummary, now: Date): SavedCard {
  const latest = lines.reduce((at, l) => (l.updated_at > at ? l.updated_at : at), trip.updated_at);
  const kicker = [tripSpanOf(stops), `updated ${updatedAgo(latest, now)}`].filter(Boolean).join(' · ');
  const p = progressOf(lines);
  const progress = `${p.done} of ${p.total} packed when we last checked`;
  return { id: trip.id, kicker, name: trip.name, progress, label: [trip.name, kicker, progress].join(', ') };
}
