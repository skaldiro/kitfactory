/**
 * S01e Past and archived trips (spec section 7, design/source/PastTrips.dc.html):
 * "Where you've been", Past and Archived tabs with counts, one card per trip
 * (when, name, meta, crew dots) and the footer line.
 *
 * Past: View list (S05, packing is allowed) and Archive (at once, with undo).
 * Archived: Restore (at once, with undo) and Delete (C1, then home).
 * Pack like this (S12) comes in W10-04.
 */
import { router, useFocusEffect } from 'expo-router';
import { ChevronLeft, Trash2 } from 'lucide-react-native';
import { useCallback, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, TextLink } from '@/components/Button';
import { Confirm } from '@/components/Confirm';
import { CrewDots } from '@/components/Crew';
import { Segmented } from '@/components/Form';
import { IconButton } from '@/components/IconButton';
import { ErrorCard } from '@/components/LoadError';
import { Toast } from '@/components/Sheet';
import { Text } from '@/components/Text';
import { useStore } from '@/features/store/StoreProvider';
import { todayOn } from '@/features/trip-draft/dates';
import { color, radius, spacing, type } from '@/theme';

import { archiveTrip, deleteTrip, loadTrips, putBack, putTrip, restoreTrip } from './actions';
import { leaveNotice, makeNotice, useNotice } from './notice';
import { archivedText, canArchive, deletedText, deleteConfirm, restoredText, sortTrips, tripRow, type TripSummary } from './trips';

type Tab = 'past' | 'archived';

const EMPTY: Record<Tab, string> = {
  past: 'No past trips yet. Finished trips show up here so you can pack like them again.',
  archived: 'Nothing archived. Trips you archive land here and can be restored any time.',
};

export function PastTripsScreen() {
  const insets = useSafeAreaInsets();
  const { store } = useStore();
  // Null while loading; 'failed' when the phone's store couldn't be read (R22).
  const [trips, setTrips] = useState<TripSummary[] | null | 'failed'>(null);
  const [tab, setTab] = useState<Tab>('past');
  const [deleting, setDeleting] = useState<TripSummary | null>(null);
  const reload = useCallback(async () => {
    if (!store) return;
    try {
      setTrips(await loadTrips(store));
    } catch {
      // A failed read is not an empty list: keep what is on screen, or say it didn't load.
      setTrips((now) => (Array.isArray(now) ? now : 'failed'));
    }
  }, [store]);
  const { notice, show, undo } = useNotice(reload);

  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload]),
  );

  const { past, archived } = sortTrips(Array.isArray(trips) ? trips : [], todayOn(new Date()));
  const shown = tab === 'past' ? past : archived;

  const archive = async (s: TripSummary) => {
    if (!store) return;
    const change = await archiveTrip(store, s.trip.id);
    void reload();
    if (change) show(makeNotice(archivedText(s.trip.name), () => putTrip(store, change.before)));
  };

  const restore = async (s: TripSummary) => {
    if (!store) return;
    const change = await restoreTrip(store, s.trip.id);
    void reload();
    if (change) show(makeNotice(restoredText(s.trip.name), () => putTrip(store, change.before)));
  };

  // C1 Delete trip, then home with Undo (C1 "After go: Home").
  const remove = async (s: TripSummary) => {
    setDeleting(null);
    if (!store) return;
    const snapshot = await deleteTrip(store, s.trip.id);
    if (snapshot) leaveNotice(makeNotice(deletedText(s.trip.name), () => putBack(store, snapshot)));
    router.dismissTo('/');
  };

  const words = deleting ? deleteConfirm(deleting.trip, deleting.lines.length) : null;

  return (
    <View style={styles.screen}>
      <ScrollView
        contentContainerStyle={[
          styles.content,
          {
            paddingTop: insets.top + spacing['3'],
            paddingBottom: insets.bottom + spacing['6'] + (notice ? spacing.toast : 0),
          },
        ]}
      >
        <View style={styles.bar}>
          <IconButton icon={ChevronLeft} label="Back to home" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
          <Text variant="label" tone="muted" style={styles.barTitle}>
            All trips
          </Text>
          <View style={styles.spacer} />
        </View>

        <Text variant="display" accessibilityRole="header" style={styles.headline}>
          {"Where you've been"}
        </Text>

        <View style={styles.tabs}>
          <Segmented
            label="Which trips"
            fill
            onMist
            value={tab}
            onChange={setTab}
            options={[
              { value: 'past', label: `Past · ${past.length}` },
              { value: 'archived', label: `Archived · ${archived.length}` },
            ]}
          />
        </View>

        {trips === 'failed' ? <ErrorCard onRetry={reload} /> : null}

        {Array.isArray(trips) && shown.length === 0 ? (
          <View style={styles.empty}>
            <Text variant="small" tone="muted" style={styles.center}>
              {EMPTY[tab]}
            </Text>
          </View>
        ) : null}

        {shown.map((s) => {
          const row = tripRow(s);
          return (
            <View key={row.id} style={styles.card} accessibilityLabel={`${row.name}, ${row.when}, ${row.meta}`}>
              <View style={styles.top}>
                <View style={styles.words}>
                  <Text variant="label" tone="muted" numberOfLines={1}>
                    {row.when}
                  </Text>
                  <Text variant="heading" numberOfLines={2}>
                    {row.name}
                  </Text>
                  <Text variant="small" tone="muted" numberOfLines={1}>
                    {row.meta}
                  </Text>
                </View>
                <CrewDots crew={row.crew} size={spacing['6'] - 2} border={color.card} style={styles.dots} />
              </View>
              {tab === 'past' ? (
                <View style={styles.actions}>
                  <Button
                    label="View list"
                    variant="secondary"
                    size="small"
                    onPress={() =>
                      router.push({
                        pathname: '/trips/[id]',
                        params: { id: row.id },
                      })
                    }
                  />
                  <View style={styles.flex} />
                  {canArchive(s.trip) ? <TextLink label="Archive" tone="muted" role="button" onPress={() => void archive(s)} /> : null}
                </View>
              ) : (
                <View style={styles.actions}>
                  <Button label="Restore" size="small" onPress={() => void restore(s)} />
                  <View style={styles.flex} />
                  <TextLink label="Delete" tone="danger" role="button" onPress={() => setDeleting(s)} />
                </View>
              )}
            </View>
          );
        })}

        <Text variant="label" tone="muted" style={[styles.plain, styles.footer]}>
          Archiving hides a trip from home. Scout keeps what it learned either way.
        </Text>
      </ScrollView>

      {/* Content scrolls under the status bar, never into the clock. */}
      <View pointerEvents="none" style={[styles.statusBack, { height: insets.top }]} />

      {notice ? (
        <View style={[styles.toast, { bottom: insets.bottom + spacing['3'] }]}>
          <Toast message={notice.text} onUndo={notice.undo ? undo : undefined} />
        </View>
      ) : null}

      <Confirm
        visible={deleting !== null}
        icon={Trash2}
        title={words?.title ?? ''}
        body={words?.body ?? ''}
        go="Delete trip"
        back="Keep it"
        onGo={() => deleting && void remove(deleting)}
        onBack={() => setDeleting(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.mist },
  content: { paddingHorizontal: spacing['screen-edge'], gap: spacing['3'] },
  flex: { flex: 1 },
  plain: { textTransform: 'none', letterSpacing: 0 },
  center: { textAlign: 'center' },
  bar: { flexDirection: 'row', alignItems: 'center' },
  barTitle: { flex: 1, textAlign: 'center' },
  spacer: { width: spacing.touch },
  headline: {
    marginTop: spacing['3'],
    paddingHorizontal: spacing['1'],
    lineHeight: (type.display.fontSize as number) * 0.88 + spacing['2'],
  },
  tabs: { marginTop: spacing['1'] },
  empty: {
    backgroundColor: color.card,
    borderRadius: radius.card,
    paddingVertical: spacing['6'],
    paddingHorizontal: spacing['4'] + spacing['1'],
  },
  card: {
    backgroundColor: color.card,
    borderRadius: radius.card,
    paddingTop: spacing['4'],
    paddingBottom: spacing['2'] + 2,
    paddingLeft: spacing['4'],
    paddingRight: spacing['3'],
    gap: spacing['2'] + 2,
  },
  top: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing['2'] + 2,
  },
  words: { flex: 1, minWidth: 0, gap: spacing['1'] },
  dots: { paddingTop: spacing['1'], paddingRight: spacing['1'] },
  actions: { flexDirection: 'row', alignItems: 'center', gap: spacing['2'] },
  footer: { marginTop: spacing['1'], paddingHorizontal: spacing['1'] },
  toast: {
    position: 'absolute',
    left: spacing['screen-edge'],
    right: spacing['screen-edge'],
  },
  statusBack: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    backgroundColor: color.mist,
  },
});
