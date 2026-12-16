/**
 * D1 All packed (spec section 6, design/source/Done.dc.html): opens once when
 * the whole trip is packed (useAllPacked.ts). Ink screen with the trip's
 * kicker, "Everything's packed.", the count across the crew, a checked circle
 * for each person and Shared, and Back to my trips.
 *
 * The door checklist in the design is Later (spec Q8), so it isn't here. The
 * trip stays in Upcoming until its last stop ends (D1 rules).
 */
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ChevronLeft } from 'lucide-react-native';
import { useMemo } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Path } from 'react-native-svg';

import { Button } from '@/components/Button';
import { Contours } from '@/components/Contours';
import { IconButton } from '@/components/IconButton';
import { Text } from '@/components/Text';
import { LoadError } from '@/components/LoadError';
import { useTrip, type TripData } from '@/features/pack/data';
import { TripMissing } from '@/features/pack/TripMissing';
import { ownersOf, type Owner } from '@/features/pack/workspace';
import { todayOn } from '@/features/trip-draft/dates';
import { color, components, crewColors, spacing } from '@/theme';

import { doneLine, tripSpanOf } from './trips';

const RINGS = [{ x: 300, y: 170, scales: [0.6, 1.3, 2.1, 3, 4, 5.2] }];
/** The big check disc: 72 points. */
const DISC = spacing.input + spacing['6'];
/** Each person's checked circle: the 48 avatar. */
const DOT = spacing.input;

export function DoneScreen({ tripId }: { tripId: string | undefined }) {
  const { state, retry } = useTrip(tripId);
  if (state.kind === 'missing') return <TripMissing />;
  if (state.kind === 'error') return <LoadError onRetry={retry} />;
  if (state.kind === 'loading') return <View style={styles.screen} />;
  return <Done {...state.data} />;
}

function Done({ trip, stops, people, lines }: TripData) {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const today = todayOn(new Date());
  const owners = useMemo(() => ownersOf(trip, people, lines, today), [trip, people, lines, today]);
  const kicker = [trip.name, tripSpanOf(stops)].filter(Boolean).join(' · ');

  const back = () =>
    router.canGoBack()
      ? router.back()
      : router.replace({
          pathname: '/trips/[id]/pack',
          params: { id: trip.id },
        });

  return (
    <View
      style={[
        styles.screen,
        {
          paddingTop: insets.top + spacing['3'],
          paddingBottom: insets.bottom + spacing['3'],
        },
      ]}
    >
      <StatusBar style="light" />
      <Contours width={width} height={height} rings={RINGS} />
      <View style={styles.bar}>
        <IconButton icon={ChevronLeft} label="Back to the list" tone="deep" onPress={back} />
        <Text variant="label" tone="on-ink-label" numberOfLines={1} style={styles.kicker}>
          {kicker}
        </Text>
        <View style={styles.spacer} />
      </View>

      <View style={styles.words}>
        <Svg width={DISC} height={DISC} viewBox="0 0 72 72" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <Circle cx={36} cy={36} r={34} fill={color.mist} />
          <Path d="M22 37l9 9 19-20" fill="none" stroke={color.ink} strokeWidth={5} strokeLinecap="round" strokeLinejoin="round" />
        </Svg>
        <Text variant="display" tone="mist" accessibilityRole="header">
          {"Everything's packed."}
        </Text>
        <Text tone="on-ink-soft">{doneLine(lines, trip.people.length)}</Text>
      </View>

      <View style={styles.crew}>
        {owners.map((o) => (
          <PackedDot key={o.key} owner={o} />
        ))}
      </View>

      <View style={styles.flex} />
      <Button label="Back to my trips" variant="onDark" wide onPress={() => router.dismissTo('/')} />
    </View>
  );
}

/** A person's circle with a check: their crew color as ring and fill; Shared in mist on ink. */
function PackedDot({ owner }: { owner: Owner }) {
  const fill = owner.crew === 'shared' ? color.mist : crewColors(owner.crew).fill;
  const ring = components.avatar.ringWidth;
  return (
    <View accessible accessibilityLabel={`${owner.name}, all packed`} style={styles.person}>
      <Svg width={DOT} height={DOT} viewBox="0 0 48 48">
        <Circle cx={24} cy={24} r={21.5} fill="none" stroke={fill} strokeWidth={ring} />
        <Circle cx={24} cy={24} r={16.5} fill={fill} />
        <Path d="M18 24.5l4.5 4.5 8-9" fill="none" stroke={color.ink} strokeWidth={ring} strokeLinecap="round" strokeLinejoin="round" />
      </Svg>
      <Text variant="label" tone="mist" numberOfLines={1} style={styles.plain}>
        {owner.name}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    overflow: 'hidden',
    backgroundColor: color.ink,
    paddingHorizontal: spacing['screen-edge'],
  },
  flex: { flex: 1 },
  plain: { textTransform: 'none', letterSpacing: 0 },
  bar: { flexDirection: 'row', alignItems: 'center', gap: spacing['2'] },
  kicker: { flex: 1, textAlign: 'center' },
  spacer: { width: spacing.touch },
  words: {
    marginTop: spacing['6'] * 2 + spacing['4'],
    paddingHorizontal: spacing['1'],
    gap: spacing['3'],
  },
  crew: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginTop: spacing['6'] + spacing['1'],
    rowGap: spacing['3'],
  },
  person: { width: '20%', alignItems: 'center', gap: spacing['1'] },
});
