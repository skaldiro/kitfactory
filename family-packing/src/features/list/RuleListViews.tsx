/**
 * A plain stand-in so the rule list can be built on a phone (issue #9): the
 * build step inside the S04b placeholder. W7-02 builds S04b and replaces it.
 */
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/Button';
import { Text } from '@/components/Text';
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
