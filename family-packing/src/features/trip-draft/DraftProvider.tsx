/**
 * Holds the new-trip draft for S02, S02b and S04, and keeps it on the phone
 * as it changes, so a half-filled form reopens after the app is killed
 * (S01a-3, R12). Mounted by app/trips/new/_layout.tsx.
 */
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';

import type { Trip } from '../model/entities';
import { ensureHousehold } from '../store/open';
import { useStore } from '../store/StoreProvider';
import { createTripFromDraft, newDraft, type TripDraft } from './draft';

type DraftState = {
  /** Null while the store opens and the draft loads. */
  draft: TripDraft | null;
  error: Error | null;
  /** Applies a change and saves it. Every change marks the draft as touched. */
  update: (change: (draft: TripDraft) => TripDraft) => void;
  /** Forgets the draft on this phone (C1 Discard new trip). */
  discard: () => Promise<void>;
  /** Saves the trip and forgets the draft. Resolves to the same trip on a second call. */
  create: () => Promise<Trip>;
  /** True once the trip is saved: leaving no longer asks to discard. */
  created: boolean;
};

const DraftContext = createContext<DraftState | null>(null);

const asError = (e: unknown) => (e instanceof Error ? e : new Error(String(e)));

export function DraftProvider({ children, now = () => new Date() }: { children: React.ReactNode; now?: () => Date }) {
  const { store, error: storeError } = useStore();
  const [draft, setDraft] = useState<TripDraft | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const [created, setCreated] = useState(false);
  // Writes run one after another, so the last change is the one kept.
  const writes = useRef<Promise<void>>(Promise.resolve());
  const creating = useRef<Promise<Trip> | null>(null);
  const nowRef = useRef(now);

  useEffect(() => {
    if (!store) return;
    let live = true;
    (async () => {
      const saved = await store.getDraft();
      if (saved) return saved;
      const household = await ensureHousehold(store, nowRef.current);
      const crew = await store.list('people', (p) => p.household_id === household.id);
      return newDraft(crew, nowRef.current());
    })().then(
      (loaded) => live && setDraft(loaded),
      (e: unknown) => live && setError(asError(e)),
    );
    return () => {
      live = false;
    };
  }, [store]);

  const update = useCallback(
    (change: (draft: TripDraft) => TripDraft) => {
      setDraft((current) => {
        if (!current) return current;
        const next = { ...change(current), touched: true };
        if (store) {
          writes.current = writes.current
            .then(() => store.putDraft(next))
            .catch((e: unknown) => setError(asError(e)));
        }
        return next;
      });
    },
    [store],
  );

  const discard = useCallback(async () => {
    if (!store) return;
    await writes.current;
    await store.clearDraft();
  }, [store]);

  const create = useCallback(() => {
    // A double tap on Create makes one trip, not two (S04-4).
    if (creating.current) return creating.current;
    if (!store || !draft) return Promise.reject(new Error('The trip is still loading'));
    const run = (async () => {
      await writes.current;
      const trip = await createTripFromDraft(store, draft, nowRef.current());
      await store.clearDraft();
      setCreated(true);
      return trip;
    })();
    creating.current = run;
    run.catch(() => {
      creating.current = null;
    });
    return run;
  }, [store, draft]);

  return (
    <DraftContext.Provider value={{ draft, error: storeError ?? error, update, discard, create, created }}>
      {children}
    </DraftContext.Provider>
  );
}

export function useDraft(): DraftState {
  const state = useContext(DraftContext);
  if (!state) throw new Error('useDraft needs a DraftProvider (app/trips/new/_layout.tsx)');
  return state;
}
