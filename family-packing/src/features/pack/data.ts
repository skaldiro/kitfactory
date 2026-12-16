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
import { useCallback, useRef, useState } from 'react';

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

/** Queues a write after every write already queued on this store, with retries. */
export function enqueue(store: Store, write: () => Promise<void>): Promise<void> {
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

/** Writes a line as it is now (S07, S07b, S10) and queues the write. */
export function saveLine(store: Store, line: ItemLine): void {
  void enqueue(store, () => store.put('item_lines', line)).catch(() => undefined);
}

/** Deletes a line (S07 Remove). Undo puts the same line back with `saveLine`. */
export function deleteLine(store: Store, id: string): void {
  void enqueue(store, () => store.remove('item_lines', id)).catch(() => undefined);
}

/** Writes a trip as it is now (D1's shown date) and queues the write. */
export function saveTrip(store: Store, trip: Trip): void {
  void enqueue(store, () => store.put('trips', trip)).catch(() => undefined);
}

export function saveBag(store: Store, bag: Bag): void {
  void enqueue(store, () => store.put('bags', bag)).catch(() => undefined);
}

export function deleteBag(store: Store, id: string): void {
  void enqueue(store, () => store.remove('bags', id)).catch(() => undefined);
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

/** `error`: the store couldn't be read; the screen shows the shared error with Try again (R22). */
export type Loaded = { kind: 'loading' } | { kind: 'missing' } | { kind: 'error' } | { kind: 'ready'; data: TripData };

/** Loads the trip whenever the screen gains focus, so S05 shows what S06 just packed. */
export function useTrip(tripId: string | undefined) {
  const { store, error } = useStore();
  const [state, setState] = useState<Loaded>({ kind: 'loading' });
  const live = useRef(true);

  const load = useCallback(async () => {
    if (error || !tripId) {
      setState({ kind: 'missing' });
      return;
    }
    if (!store) return;
    try {
      const data = await loadTrip(store, tripId);
      if (live.current) setState(data ? { kind: 'ready', data } : { kind: 'missing' });
    } catch {
      // A read that fails is not a missing trip: the trip is still on the phone.
      if (live.current) setState({ kind: 'error' });
    }
  }, [store, error, tripId]);

  useFocusEffect(
    useCallback(() => {
      live.current = true;
      void load();
      return () => {
        live.current = false;
      };
    }, [load]),
  );

  /** Replaces lines on screen at once (the write is queued by `packLine`). */
  const replaceLines = useCallback((changed: ItemLine[]) => {
    setState((s) => {
      if (s.kind !== 'ready') return s;
      const byId = new Map(changed.map((l) => [l.id, l]));
      return { kind: 'ready', data: { ...s.data, lines: s.data.lines.map((l) => byId.get(l.id) ?? l) } };
    });
  }, []);

  /**
   * Applies a change on screen at once: lines and bags replaced by id or
   * added, and the ids in `removed` taken out. Writes are queued separately.
   */
  const apply = useCallback(
    (change: { lines?: ItemLine[]; bags?: Bag[]; removedLines?: string[]; removedBags?: string[] }) => {
      setState((s) => {
        if (s.kind !== 'ready') return s;
        return {
          kind: 'ready',
          data: {
            ...s.data,
            lines: merge(s.data.lines, change.lines ?? [], change.removedLines ?? []),
            bags: merge(s.data.bags, change.bags ?? [], change.removedBags ?? []),
          },
        };
      });
    },
    [],
  );

  return { state, store, replaceLines, apply, retry: load };
}

/** Replaces rows by id, appends new ones, and drops removed ids, keeping order. */
export function merge<R extends { id: string }>(rows: readonly R[], changed: readonly R[], removed: readonly string[]): R[] {
  if (changed.length === 0 && removed.length === 0) return rows as R[];
  const byId = new Map(changed.map((r) => [r.id, r]));
  const gone = new Set(removed);
  const out = rows.filter((r) => !gone.has(r.id)).map((r) => byId.get(r.id) ?? r);
  const have = new Set(out.map((r) => r.id));
  for (const r of changed) if (!have.has(r.id) && !gone.has(r.id)) out.push(r);
  return out;
}
