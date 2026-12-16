/**
 * S01c · Home loading and S01d · Home could not load (spec section 7,
 * design/source/Loading.dc.html and HomeError.dc.html; W5-05).
 *
 * S01c: the S01b layout in skeletons while the trips load on a cold start.
 * Plan a trip works at once. Header pills, the greeting bar and Repeat a trip
 * are left out, as S01b has none of them until W10-04 (S13 for the greeting).
 *
 * S01d: the trips couldn't be read. `offline` is the drawn case (the server
 * can't be reached, from W9 sync on): "No connection", the trips saved on this
 * phone, and "Start a new trip anyway". `read` is today's case (everything is
 * on the phone and the read itself failed): the shared words of R22.
 */
import { router } from 'expo-router';
import { ChevronRight, Plus } from 'lucide-react-native';
import { useEffect } from 'react';
import { Pressable, ScrollView, StyleSheet, View, type DimensionValue, type ViewStyle } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button } from '@/components/Button';
import { ICON_STROKE } from '@/components/IconButton';
import { ErrorCard, LOAD_ERROR } from '@/components/LoadError';
import { LogoCaseReversed } from '@/components/Marks';
import { Text } from '@/components/Text';
import type { SavedCard } from '@/features/trips/trips';
import { APP_NAME } from '@/lib/app';
import { color, iconSize, motion, radius, spacing, type } from '@/theme';

const openTrip = (id: string) => router.push({ pathname: '/trips/[id]', params: { id } });
const planTrip = () => router.push('/trips/new');

/** Wordmark and "Where to next?", as on S01b. */
function Top() {
  return (
    <>
      <View style={styles.lockup}>
        <LogoCaseReversed size={spacing['6'] + spacing['1']} />
        <Text variant="heading" accessibilityRole="header">
          {APP_NAME.toLowerCase()}
        </Text>
      </View>
      <Text variant="display" style={styles.headline}>
        Where to next?
      </Text>
    </>
  );
}

// S01c ----------------------------------------------------------------------

const HERO_HEIGHT = 214;
const RING = spacing['6'] * 2 + spacing['4'];
const BAR = spacing['3'];

/** A skeleton bar: 12 tall, pill ends. */
function Bar({ width, tone, height = BAR, style }: { width: DimensionValue; tone: string; height?: number; style?: ViewStyle }) {
  return <View style={[{ width, height, borderRadius: height === BAR ? radius.pill : radius.tag, backgroundColor: tone }, style]} />;
}

/**
 * Fades between full and half strength once per Scout stage beat, each block
 * a little after the one above. Reduced motion holds it still (R20).
 */
function Pulse({ delay, style, children }: { delay: number; style: ViewStyle; children?: React.ReactNode }) {
  const reduced = useReducedMotion();
  const t = useSharedValue(0);
  useEffect(() => {
    if (reduced) {
      cancelAnimation(t);
      t.value = 0;
      return;
    }
    const half = motion['scout-stage'].duration / 2;
    t.value = withDelay(delay, withRepeat(withTiming(1, { duration: half, easing: Easing.inOut(Easing.ease) }), -1, true));
    return () => cancelAnimation(t);
  }, [reduced, delay, t]);
  const fade = useAnimatedStyle(() => ({ opacity: 1 - 0.5 * t.value }));
  return <Animated.View style={[style, fade]}>{children}</Animated.View>;
}

export function HomeLoading() {
  const insets = useSafeAreaInsets();
  return (
    <View style={styles.screen}>
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingTop: insets.top + spacing['3'], paddingBottom: insets.bottom + spacing['6'] },
        ]}
      >
        <Top />
        <Button label="Plan a trip" variant="scout" wide leadingIcon={Plus} onPress={planTrip} />

        {/* One stop for screen readers: the skeletons inside are grouped under "Getting your trips". */}
        <View accessible accessibilityLabel="Getting your trips" accessibilityState={{ busy: true }} style={styles.skeletons}>
          <View style={styles.section}>
            <Bar width={96} tone={color.line} style={styles.sectionLabel} />
            <Pulse delay={0} style={styles.skeletonHero}>
              <Bar width={140} tone={color.contour} />
              <Bar width={160} height={spacing.button} tone={color.contour} style={styles.radiusControl} />
              <Bar width={200} tone={color.contour} />
              <View style={styles.flex} />
              <Bar width={150} tone={color.contour} />
              <View style={styles.skeletonRing} />
            </Pulse>
            <Pulse delay={200} style={styles.skeletonCard}>
              <Bar width={130} tone={color.track} />
              <Bar width={200} height={22} tone={color.track} />
            </Pulse>
          </View>

          <View style={styles.section}>
            <Bar width={80} tone={color.line} style={styles.sectionLabel} />
            <Pulse delay={400} style={styles.skeletonRows}>
              {[140, 100].map((w, i) => (
                <View key={w} style={[styles.skeletonRow, i > 0 && styles.rowDivider]}>
                  <Bar width={w} tone={color.track} />
                  <Bar width={80} tone={color.track} />
                </View>
              ))}
            </Pulse>
          </View>
        </View>
      </ScrollView>
      <View pointerEvents="none" style={[styles.statusBack, { height: insets.top }]} />
    </View>
  );
}

// S01d ----------------------------------------------------------------------

type ErrorProps = {
  reason: 'offline' | 'read';
  /** Trips kept on this phone; empty hides "Saved on this phone". */
  saved: SavedCard[];
  /** Resolves when the retry has finished. */
  onRetry: () => Promise<unknown>;
};

/** The design's sample card, for the development preview of S01d (`/?state=offline`). */
export const PREVIEW_SAVED: SavedCard[] = [
  {
    id: 'preview',
    kicker: 'Nov 20–29 · updated 2 min ago',
    name: 'Italy',
    progress: '74 of 160 packed when we last checked',
    label: 'Italy, Nov 20–29 · updated 2 min ago, 74 of 160 packed when we last checked',
  },
];

const WORDS = {
  offline: {
    kicker: 'No connection',
    title: "Your trips didn't load.",
    body: 'Your lists are safe. This is a connection problem, not a lost trip.',
  },
  read: { kicker: undefined, ...LOAD_ERROR },
} as const;

export function HomeError({ reason, saved, onRetry }: ErrorProps) {
  const insets = useSafeAreaInsets();
  const words = WORDS[reason];
  return (
    <View style={styles.screen}>
      <ScrollView
        contentContainerStyle={[
          styles.content,
          styles.grow,
          { paddingTop: insets.top + spacing['3'], paddingBottom: insets.bottom + spacing['6'] },
        ]}
      >
        <Top />
        <View style={styles.errorCard}>
          <ErrorCard kicker={words.kicker} title={words.title} body={words.body} onRetry={onRetry} />
        </View>

        {saved.length ? (
          <View style={styles.section}>
            <Text variant="label" tone="muted" accessibilityRole="header" style={styles.sectionLabel}>
              Saved on this phone
            </Text>
            {saved.map((card) => (
              <Pressable
                key={card.id}
                accessibilityRole="button"
                accessibilityLabel={card.label}
                onPress={() => openTrip(card.id)}
                style={({ pressed }) => [styles.saved, pressed && styles.pressed]}
              >
                <View style={styles.savedText}>
                  <Text variant="label" tone="on-ink-label">
                    {card.kicker}
                  </Text>
                  <Text variant="display" tone="mist" numberOfLines={1} adjustsFontSizeToFit style={styles.savedName}>
                    {card.name}
                  </Text>
                  <Text variant="small" tone="on-ink-soft">
                    {card.progress}
                  </Text>
                </View>
                <ChevronRight size={iconSize.regular} color={color.mist} strokeWidth={ICON_STROKE} />
              </Pressable>
            ))}
          </View>
        ) : null}

        <View style={styles.flex} />
        <View style={styles.anyway}>
          <Button label="Start a new trip anyway" variant="secondary" wide onPress={planTrip} />
        </View>
      </ScrollView>
      <View pointerEvents="none" style={[styles.statusBack, { height: insets.top }]} />
    </View>
  );
}

const displayLine = (type.display.fontSize as number) * 0.88 + spacing['2'];

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.mist },
  content: { paddingHorizontal: spacing['screen-edge'], gap: spacing['3'] },
  grow: { flexGrow: 1 },
  flex: { flex: 1 },
  pressed: { opacity: 0.85 },
  skeletons: { gap: spacing['3'] },
  lockup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing['2'],
    minHeight: spacing.input,
    paddingHorizontal: spacing['1'],
  },
  headline: { marginTop: spacing['4'], paddingHorizontal: spacing['1'], lineHeight: displayLine },
  section: { gap: spacing['3'], marginTop: spacing['3'] },
  sectionLabel: { marginHorizontal: spacing['1'] },
  radiusControl: { borderRadius: radius.control },
  skeletonHero: {
    height: HERO_HEIGHT,
    borderRadius: radius.card,
    backgroundColor: color.ink,
    paddingVertical: spacing['4'] + spacing['1'],
    paddingHorizontal: spacing['4'] + 2,
    gap: spacing['3'] + 2,
  },
  skeletonRing: {
    position: 'absolute',
    right: spacing['4'] + 2,
    bottom: spacing['4'] + 2,
    width: RING,
    height: RING,
    borderRadius: RING / 2,
    borderWidth: spacing['1'],
    borderColor: color.contour,
  },
  skeletonCard: {
    height: 92,
    borderRadius: radius.card,
    backgroundColor: color.card,
    paddingVertical: spacing['4'] + 2,
    paddingHorizontal: spacing['4'],
    gap: spacing['2'] + 2,
  },
  skeletonRows: { borderRadius: radius.card, backgroundColor: color.card, overflow: 'hidden' },
  skeletonRow: {
    height: spacing.button,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing['4'],
  },
  rowDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.divider },
  errorCard: { marginTop: spacing['2'] },
  saved: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing['3'] + 2,
    borderRadius: radius.card,
    backgroundColor: color.ink,
    padding: spacing['4'] + 2,
  },
  savedText: { flex: 1, minWidth: 0, gap: spacing['1'] + 2 },
  savedName: { fontSize: 40, lineHeight: 40 * 0.9 + spacing['1'] },
  anyway: { marginTop: spacing['6'] },
  statusBack: { position: 'absolute', top: 0, left: 0, right: 0, backgroundColor: color.mist },
});
