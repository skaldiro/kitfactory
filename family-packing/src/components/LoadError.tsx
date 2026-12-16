/**
 * The error state every screen falls back to (spec R22): "That didn't load.
 * Your trips are safe." with Try again. S01d (home) uses the card with its own
 * words; trip screens use the whole screen.
 */
import { router } from 'expo-router';
import { ChevronLeft, RotateCw } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { color, components, radius, spacing } from '@/theme';

import { Button } from './Button';
import { IconButton } from './IconButton';
import { Text } from './Text';

export const LOAD_ERROR = { title: "That didn't load.", body: 'Your trips are safe.' } as const;

type CardProps = {
  /** A small uppercase line above the title, for example "No connection" (S01d). */
  kicker?: string;
  title?: string;
  body?: string;
  /** Resolves when the retry has finished, whatever its outcome. */
  onRetry: () => Promise<unknown> | void;
};

/** White card, line outline, title, body and Try again ("Trying again…" with a turning icon while it works). */
export function ErrorCard({ kicker, title = LOAD_ERROR.title, body = LOAD_ERROR.body, onRetry }: CardProps) {
  const [busy, setBusy] = useState(false);
  const retry = async () => {
    setBusy(true);
    try {
      await onRetry();
    } catch {
      // The screen behind the card shows what came of it; the card just offers Try again again.
    }
    setBusy(false);
  };
  return (
    <View accessibilityRole="alert" style={styles.card}>
      {kicker ? (
        <Text variant="label" tone="muted">
          {kicker}
        </Text>
      ) : null}
      <Text variant="heading" accessibilityRole="header">
        {title}
      </Text>
      <Text tone="muted">{body}</Text>
      <View style={styles.retry}>
        <Button label={busy ? 'Trying again…' : 'Try again'} leadingIcon={RotateCw} busy={busy} onPress={retry} />
      </View>
    </View>
  );
}

/** A whole screen that couldn't load its data: back to all trips, then the shared error card. */
export function LoadError({ onRetry }: { onRetry: CardProps['onRetry'] }) {
  return (
    <SafeAreaView style={styles.screen} edges={['top', 'bottom']}>
      <IconButton icon={ChevronLeft} label="All trips" onPress={() => router.replace('/')} />
      <ErrorCard onRetry={onRetry} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.mist, padding: spacing['screen-edge'], gap: spacing['4'] },
  card: {
    backgroundColor: color.card,
    borderColor: color.line,
    borderWidth: components['button-secondary'].borderWidth,
    borderRadius: radius.card,
    padding: spacing['4'] + 2,
    gap: spacing['2'],
  },
  retry: { marginTop: spacing['1'] + 2, alignItems: 'flex-start' },
});
