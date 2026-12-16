/**
 * Archive, restore and delete a trip (M1, S01e), and loading every trip for
 * S01b and S01e.
 *
 * Writes go through the same queue as check marks (pack/data.ts), so a trip
 * archived right after a tap keeps that tap. Each action reads the trip fresh
 * from the store, so a screen holding an older copy (for example before D1
 * set its shown date) never writes stale fields back.
 *
 * Archive and Restore act at once with undo (R9). Delete removes the trip and
 * every row that belongs to it at once; the phone keeps a copy for the
 * 5-second undo (spec 4.4.6). Memories stay: Scout keeps what it learned.
 */
import type { Bag, ItemLine, ScoutCard, Stop, Trip } from '../model/entities';
import { enqueue, settled } from '../pack/data';
import type { Store } from '../store/store';
import type { TripSummary } from './trips';

/** Every trip on this phone with its stops, people and lines, after pending writes land. */
export async function loadTrips(store: Store): Promise<TripSummary[]> {
  await settled(store);
  const [trips, stops, people, lines] = await Promise.all([
    store.list('trips'),
    store.list('stops'),
    store.list('people'),
    store.list('item_lines'),
  ]);
  const byTrip = <R extends { trip_id: string }>(rows: R[]) => {
    const map = new Map<string, R[]>();
    for (const r of rows) map.set(r.trip_id, [...(map.get(r.trip_id) ?? []), r]);
    return map;
  };
  const stopsOf = byTrip(stops);
  const linesOf = byTrip(lines);
  const personById = new Map(people.map((p) => [p.id, p]));
  return trips.map((trip) => ({
    trip,
    stops: stopsOf.get(trip.id) ?? [],
    people: trip.people.flatMap((id) => personById.get(id) ?? []),
    lines: linesOf.get(trip.id) ?? [],
  }));
}

export type StatusChange = { before: Trip; after: Trip };

async function setStatus(store: Store, tripId: string, status: Trip['status'], now: Date): Promise<StatusChange | null> {
  await settled(store);
  const before = await store.get('trips', tripId);
  if (!before) return null;
  const after: Trip = { ...before, status, updated_at: now.toISOString() };
  await enqueue(store, () => store.put('trips', after));
  return { before, after };
}

/** Moves the trip to S01e Archived (M1-2). Undo with `putTrip(before)`. */
export function archiveTrip(store: Store, tripId: string, now: Date = new Date()) {
  return setStatus(store, tripId, 'archived', now);
}

/**
 * Brings an archived trip back unchanged, every check mark intact (S01e-1). Only a
 * ready trip can be archived (`canArchive`), so ready is the status it had before.
 */
export function restoreTrip(store: Store, tripId: string, now: Date = new Date()) {
  return setStatus(store, tripId, 'ready', now);
}

/** Puts a trip back exactly as it was (undo of archive or restore). */
export function putTrip(store: Store, trip: Trip): Promise<void> {
  return enqueue(store, () => store.put('trips', trip));
}

/** Everything that belongs to one trip, kept for the 5-second undo after Delete. */
export type TripSnapshot = {
  trip: Trip;
  stops: Stop[];
  bags: Bag[];
  lines: ItemLine[];
  cards: ScoutCard[];
};

/** Deletes the trip and its stops, bags, lines and Scout cards for the whole household. */
export async function deleteTrip(store: Store, tripId: string): Promise<TripSnapshot | null> {
  await settled(store);
  const trip = await store.get('trips', tripId);
  if (!trip) return null;
  const mine = <R extends { trip_id: string }>(r: R) => r.trip_id === tripId;
  const [stops, bags, lines, cards] = await Promise.all([
    store.list('stops', mine),
    store.list('bags', mine),
    store.list('item_lines', mine),
    store.list('scout_cards', mine),
  ]);
  await enqueue(store, async () => {
    // The trip goes first, so an interrupted delete never leaves a trip without its lines.
    await store.remove('trips', trip.id);
    for (const r of stops) await store.remove('stops', r.id);
    for (const r of bags) await store.remove('bags', r.id);
    for (const r of lines) await store.remove('item_lines', r.id);
    for (const r of cards) await store.remove('scout_cards', r.id);
  });
  return { trip, stops, bags, lines, cards };
}

/** Undo of Delete: every row back as it was, the trip last. */
export function putBack(store: Store, s: TripSnapshot): Promise<void> {
  return enqueue(store, async () => {
    for (const r of s.stops) await store.put('stops', r);
    for (const r of s.bags) await store.put('bags', r);
    for (const r of s.lines) await store.put('item_lines', r);
    for (const r of s.cards) await store.put('scout_cards', r);
    await store.put('trips', s.trip);
  });
}

/** Records the day D1 was shown (D1-1), on the trip as stored now. */
export function markDoneShown(store: Store, tripId: string, today: string, now: Date = new Date()): Promise<void> {
  return enqueue(store, async () => {
    const trip = await store.get('trips', tripId);
    if (trip)
      await store.put('trips', {
        ...trip,
        d1_shown_on: today,
        updated_at: now.toISOString(),
      });
  });
}
