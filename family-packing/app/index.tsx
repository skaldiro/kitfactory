import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';

import { FirstRun } from '@/features/home/FirstRun';
import { HomeTrips } from '@/features/home/HomeTrips';
import { HomeError, HomeLoading, PREVIEW_SAVED } from '@/features/home/HomeStates';
import { useStore } from '@/features/store/StoreProvider';
import { todayOn } from '@/features/trip-draft/dates';
import { loadTrips } from '@/features/trips/actions';
import { takeNotice, useNotice } from '@/features/trips/notice';
import type { TripSummary } from '@/features/trips/trips';

/** Trips on this phone, still loading (null), or the read failed. */
type Loaded = TripSummary[] | null | 'failed';

/**
 * "/": S01a when the phone has no trips (spec S01a), else S01b (W5-04 core).
 * A household whose trips are all archived still gets S01b, the way to S01e.
 * While the trips load on a cold start, S01c; if they can't be read, S01d
 * (W5-05). Trips already on screen refresh quietly on focus (spec section 7).
 * An undo toast left by M1 over S05 or S06 shows here (M1-2).
 */
export default function Home() {
  const { store, error } = useStore();
  const [trips, setTrips] = useState<Loaded>(null);
  const load = useCallback(async () => {
    if (!store) return;
    try {
      setTrips(await loadTrips(store));
    } catch {
      setTrips((now) => (Array.isArray(now) ? now : 'failed'));
    }
  }, [store]);
  // After an archive, a delete or an undo on this screen.
  const { notice, show, undo } = useNotice(load);
  const preview = usePreview();

  useFocusEffect(
    useCallback(() => {
      const left = takeNotice();
      if (left) show(left);
      void load();
    }, [load, show]),
  );

  if (preview === 'loading') return <HomeLoading />;
  if (preview === 'offline' || preview === 'read') {
    return <HomeError reason={preview} saved={preview === 'offline' ? PREVIEW_SAVED : []} onRetry={() => new Promise((done) => setTimeout(done, PREVIEW_RETRY_MS))} />;
  }

  // S01a needs nothing from the store, so it shows at once if the store can't open (S01a-1).
  // Right after deleting the last trip, S01b stays for the undo window.
  if (error || (Array.isArray(trips) && trips.length === 0 && !notice)) return <FirstRun />;
  if (trips === null) return <HomeLoading />;
  // Nothing on this phone could be read, so there are no saved trips to offer yet.
  if (trips === 'failed') return <HomeError reason="read" saved={[]} onRetry={load} />;

  return (
    <HomeTrips
      trips={trips}
      today={todayOn(new Date())}
      notice={notice}
      onNotice={(n) => {
        show(n);
        void load();
      }}
      onUndo={undo}
    />
  );
}

/** Long enough in the preview to see and screenshot "Trying again…". */
const PREVIEW_RETRY_MS = 6000;

/**
 * Development builds only: `/?state=loading`, `offline` or `read` holds S01c or
 * S01d for review and screenshots, since a local read is too fast to see one.
 */
function usePreview(): 'loading' | 'offline' | 'read' | null {
  const { state } = useLocalSearchParams<{ state?: string }>();
  if (!__DEV__) return null;
  return state === 'loading' || state === 'offline' || state === 'read' ? state : null;
}
