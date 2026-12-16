import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { FirstRun } from '@/features/home/FirstRun';
import { HomeTrips } from '@/features/home/HomeTrips';
import { useStore } from '@/features/store/StoreProvider';
import { todayOn } from '@/features/trip-draft/dates';
import { loadTrips } from '@/features/trips/actions';
import { takeNotice, useNotice } from '@/features/trips/notice';
import type { TripSummary } from '@/features/trips/trips';
import { color } from '@/theme';

/**
 * "/": S01a when the phone has no trips (spec S01a), else S01b (W5-04 core).
 * A household whose trips are all archived still gets S01b, the way to S01e.
 * An undo toast left by M1 over S05 or S06 shows here (M1-2).
 */
export default function Home() {
  const { store, error } = useStore();
  const [trips, setTrips] = useState<TripSummary[] | null>(null);
  const load = useCallback(() => {
    if (!store) return;
    loadTrips(store).then(setTrips, () => setTrips([]));
  }, [store]);
  // After an archive, a delete or an undo on this screen.
  const { notice, show, undo } = useNotice(load);

  useFocusEffect(
    useCallback(() => {
      const left = takeNotice();
      if (left) show(left);
      load();
    }, [load, show]),
  );

  // S01a needs nothing from the store, so it shows at once if the store can't open (S01a-1).
  // Right after deleting the last trip, S01b stays for the undo window.
  if (error || (trips !== null && trips.length === 0 && !notice)) return <FirstRun />;
  if (trips === null) return <View style={styles.blank} />;

  return (
    <HomeTrips
      trips={trips}
      today={todayOn(new Date())}
      notice={notice}
      onNotice={(n) => {
        show(n);
        load();
      }}
      onUndo={undo}
    />
  );
}

const styles = StyleSheet.create({
  blank: { flex: 1, backgroundColor: color.mist },
});
