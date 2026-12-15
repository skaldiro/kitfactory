/**
 * Plain stand-ins so the rule list can be checked on a phone (issue #9):
 * the build step inside the S04b placeholder, and the list inside the S05
 * placeholder. W7-02 builds S04b and W4-02 builds S05 and S06; both replace
 * these views.
 */
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/Button';
import { Text } from '@/components/Text';
import { loadCatalogV1 } from '@/features/catalog/v1';
import type { ItemLine, Person, Trip } from '@/features/model/entities';
import { CATEGORIES } from '@/features/model/vocab';
import { useStore } from '@/features/store/StoreProvider';
import { color, radius, spacing } from '@/theme';

import { buildAndSaveRuleList } from './save';

type BuildState =
  | { kind: 'building' }
  | { kind: 'ready'; things: number; lists: number; seconds: number }
  | { kind: 'failed'; message: string };

/** Builds the trip's rule list on the phone, then offers the list. Never moves on by itself (S04b rules). */
export function RuleListBuild({ tripId }: { tripId: string | undefined }) {
  const { store, error } = useStore();
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<BuildState>({ kind: 'building' });

  useEffect(() => {
    if (!store || !tripId) return;
    let live = true;
    const started = Date.now();
    buildAndSaveRuleList(store, tripId).then(
      (result) =>
        live &&
        setState({
          kind: 'ready',
          things: result.lines.length,
          lists: new Set(result.lines.map((l) => l.owner_person_id)).size,
          seconds: (Date.now() - started) / 1000,
        }),
      (e: unknown) => live && setState({ kind: 'failed', message: e instanceof Error ? e.message : String(e) }),
    );
    return () => {
      live = false;
    };
  }, [store, tripId, attempt]);

  if (!tripId) return <Card title="No trip to pack for" body="Start a trip from home." />;
  if (error) return <Card title="That didn't work" body={error.message} />;
  if (state.kind === 'building') return <Card title="Making your lists" body="From our catalog, on this phone." />;
  if (state.kind === 'failed') {
    return (
      <Card title="That didn't work" body={`${state.message} Your trip is saved exactly as you entered it.`}>
        <Button
          label="Try again"
          wide
          onPress={() => {
            setState({ kind: 'building' });
            setAttempt((n) => n + 1);
          }}
        />
      </Card>
    );
  }
  return (
    <Card
      title="Your lists are ready."
      body={`${state.things} things to pack in ${state.lists} lists. Made on this phone in ${state.seconds.toFixed(1)} s.`}
    >
      <Button label="See the list" wide onPress={() => router.replace({ pathname: '/trips/[id]', params: { id: tripId } })} />
    </Card>
  );
}

type Loaded = { trip: Trip; people: Person[]; lines: ItemLine[] };

const CATALOG_ORDER = new Map(loadCatalogV1().items.map((item, i) => [item.id, i]));

/** S06's category order, then catalog order; custom lines last in their category. */
function byListOrder(a: ItemLine, b: ItemLine): number {
  const category = CATEGORIES.indexOf(a.category) - CATEGORIES.indexOf(b.category);
  const at = (l: ItemLine) => CATALOG_ORDER.get(l.catalog_item_id ?? '') ?? Number.MAX_SAFE_INTEGER;
  return category || at(a) - at(b);
}

/** The trip's lines, one section per person in trip order, then Shared. */
export function RuleListPreview({ tripId }: { tripId: string | undefined }) {
  const { store } = useStore();
  const [data, setData] = useState<Loaded | null | 'missing'>(null);

  useEffect(() => {
    if (!store || !tripId) return;
    let live = true;
    (async () => {
      let trip = await store.get('trips', tripId);
      if (!trip) return live && setData('missing');
      // A trip left building (the app closed before its list was made) gets its list now (S04b-2).
      if (trip.status === 'building') trip = (await buildAndSaveRuleList(store, tripId)).trip;
      const people = await store.list('people', (p) => trip.people.includes(p.id));
      const lines = (await store.list('item_lines', (l) => l.trip_id === tripId)).sort(byListOrder);
      if (live) setData({ trip, people, lines });
    })().catch(() => live && setData('missing'));
    return () => {
      live = false;
    };
  }, [store, tripId]);

  if (data === 'missing' || !tripId) return <Card title="Trip not found" body="It may have been deleted on this phone." />;
  if (data === null) return <Card title="Opening the trip" body="" />;

  const owners: { key: string | null; name: string }[] = [
    ...data.trip.people.flatMap((id) => {
      const person = data.people.find((p) => p.id === id);
      return person ? [{ key: id, name: person.first_name }] : [];
    }),
    { key: null, name: 'Shared' },
  ];
  return (
    <View style={styles.stack}>
      <Card
        title={data.trip.name}
        body={`${data.lines.length} things to pack. A plain list until W4-02 builds the trip home and packing screens.`}
      />
      {owners.map(({ key, name }) => {
        const lines = data.lines.filter((l) => l.owner_person_id === key);
        return (
          <View key={key ?? 'shared'} style={styles.card}>
            <Text variant="heading" accessibilityRole="header">
              {name} · {lines.length} things
            </Text>
            {lines.map((l) => (
              <View key={l.id} style={styles.row} accessible accessibilityLabel={`${l.name}, ${l.need}`}>
                <Text style={styles.name}>{l.name}</Text>
                <Text tone="muted">×{l.need}</Text>
              </View>
            ))}
          </View>
        );
      })}
    </View>
  );
}

function Card({ title, body, children }: { title: string; body: string; children?: React.ReactNode }) {
  return (
    <View style={styles.card}>
      <Text variant="heading" accessibilityRole="header">
        {title}
      </Text>
      {body ? <Text tone="muted">{body}</Text> : null}
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { gap: spacing['4'] },
  card: { backgroundColor: color.card, borderRadius: radius.card, padding: spacing['4'], gap: spacing['2'] },
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing['2'] },
  name: { flex: 1 },
});
