/**
 * Temporary, on the placeholder home only: saves a test trip and lists the
 * trips stored on this phone, for the W3-02 phone check. Removed when W3-01
 * builds the trip form and S01a.
 */
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/Button';
import { Text } from '@/components/Text';
import { color, components, radius, spacing } from '@/theme';

import type { Trip } from '../model/entities';
import { useStore } from './StoreProvider';
import { createTestTrip } from './testTrip';

export function TestTripsPanel() {
  const { store, error } = useStore();
  const [trips, setTrips] = useState<Trip[]>([]);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const reload = useCallback(async () => {
    if (!store) return;
    try {
      const rows = await store.list('trips');
      setTrips(rows.sort((a, b) => b.created_at.localeCompare(a.created_at)));
      setProblem(null);
    } catch (e) {
      setProblem(e instanceof Error ? e.message : String(e));
    }
  }, [store]);

  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload]),
  );

  const create = async () => {
    if (!store || busy) return;
    setBusy(true);
    try {
      await createTestTrip(store);
      await reload();
    } catch (e) {
      setProblem(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const message = error?.message ?? problem;

  return (
    <View style={styles.card}>
      <Text variant="label" tone="muted">
        On-phone storage check (W3-02)
      </Text>
      <Text tone="muted">
        Save a test trip, close the app fully, turn on airplane mode and reopen: the trip is still listed.
      </Text>
      <Button label={busy ? 'Saving…' : 'Create a test trip'} onPress={create} disabled={!store || busy} />
      {message ? <Text tone="danger">{message}</Text> : null}
      <Text variant="label" tone="muted" accessibilityRole="header">
        {store ? `Trips on this phone · ${trips.length}` : 'Opening storage…'}
      </Text>
      {trips.map((trip) => (
        <View key={trip.id} style={styles.row}>
          <Text>{trip.name}</Text>
          <Text variant="small" tone="muted">
            Saved {new Date(trip.created_at).toLocaleString('en-US')} · {trip.people.length} people
          </Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: color.card, borderRadius: radius.card, padding: spacing['4'], gap: spacing['3'] },
  row: {
    gap: spacing['1'],
    paddingTop: spacing['2'],
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: components['item-row'].borderColor,
  },
});
