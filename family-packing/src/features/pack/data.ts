/**
 * Loading a trip for S05 and S06, and writing check marks (R10).
 *
 * Taps update the screen at once; the write goes to the phone's store in tap
 * order through one queue per store. Every load waits for the queue, so a
 * screen opened right after a tap (S06 back to S05, or a reopen) reads the
 * count the person just made (S06-6). A failed write is retried and never
 * reverts what the person sees.
 */
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

import { buildAndSaveRuleList } from '../list/save';
import type { Bag, ItemLine, Person, Stop, Trip } from '../model/entities';
import { withPacked } from '../model/progress';
import { useStore } from '../store/StoreProvider';
import type { Store } from '../store/store';

export type TripData = { trip: Trip; stops: Stop[]; people: Person[]; lines: ItemLine[]; bags: Bag[] };

const queues = new WeakMap<Store, Promise<void>>();
const RETRIES = 3;

/** Resolves once every write queued so far on this store has finished. */
export function settled(store: Store): Promise<void> {
  return queues.get(store) ?? Promise.resolve();
}

function enqueue(store: Store, write: () => Promise<void>): Promise<void> {
  const run = async () => {
    for (let attempt = 1; ; attempt++) {
      try {
        return await write();
      } catch (e) {
        if (attempt >= RETRIES) throw e;
      }
    }
  };
  const next = settled(store).then(run, run);
  // The queue itself never rejects, so one failed write doesn't block later ones.
  queues.set(
    store,
    next.catch(() => undefined),
  );
  return next;
}

/** Sets a line's packed count (0 to need) and queues the write. Shopping is untouched (R5). */
export function packLine(store: Store, line: ItemLine, packed: number, now: Date = new Date()): ItemLine {
  const next = { ...withPacked(line, packed), updated_at: now.toISOString() };
  void enqueue(store, () => store.put('item_lines', next)).catch(() => undefined);
  return next;
}

/** Everything S05 and S06 draw for one trip, after pending writes land. Null when the trip isn't on this phone. */
export async function loadTrip(store: Store, tripId: string): Promise<TripData | null> {
  await settled(store);
  let trip = await store.get('trips', tripId);
  if (!trip) return null;
  // A trip left building (the app closed before its list was made) gets its list now (S04b-2).
  if (trip.status === 'building') trip = (await buildAndSaveRuleList(store, tripId)).trip;
  const [stops, people, lines, bags] = await Promise.all([
    store.list('stops', (s) => s.trip_id === tripId),
    store.list('people', (p) => trip.people.includes(p.id)),
    store.list('item_lines', (l) => l.trip_id === tripId),
    store.list('bags', (b) => b.trip_id === tripId),
  ]);
  return { trip, stops, people, lines, bags };
}

export type Loaded = { kind: 'loading' } | { kind: 'missing' } | { kind: 'ready'; data: TripData };

/** Loads the trip whenever the screen gains focus, so S05 shows what S06 just packed. */
export function useTrip(tripId: string | undefined) {
  const { store, error } = useStore();
  const [state, setState] = useState<Loaded>({ kind: 'loading' });

  useFocusEffect(
    useCallback(() => {
      if (error || !tripId) {
        setState({ kind: 'missing' });
        return;
      }
      if (!store) return;
      let live = true;
      loadTrip(store, tripId).then(
        (data) => live && setState(data ? { kind: 'ready', data } : { kind: 'missing' }),
        () => live && setState({ kind: 'missing' }),
      );
      return () => {
        live = false;
      };
    }, [store, error, tripId]),
  );

  /** Replaces lines on screen at once (the write is queued by `packLine`). */
  const replaceLines = useCallback((changed: ItemLine[]) => {
    setState((s) => {
      if (s.kind !== 'ready') return s;
      const byId = new Map(changed.map((l) => [l.id, l]));
      return { kind: 'ready', data: { ...s.data, lines: s.data.lines.map((l) => byId.get(l.id) ?? l) } };
    });
  }, []);

  return { state, store, replaceLines };
}
