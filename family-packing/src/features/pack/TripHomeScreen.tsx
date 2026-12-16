/**
 * S05 Trip home (spec section 6, W4-02): the trip on ink with its stops and
 * progress, then Everyone's lists, To buy and Bags, and Open the packing list.
 *
 * The menu opens M1 (W5-04). Not here yet: Scout noticed cards (W8-02; with
 * none, the card is hidden as in the caught-up state), the guest save prompt (S13, W9-02) and the "Not
 * synced yet" line (sync, W9).
 */
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ArrowRight, Briefcase, ChevronLeft, ChevronRight, Ellipsis, Users } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button } from '@/components/Button';
import { Contours } from '@/components/Contours';
import { CrewAvatar } from '@/components/Crew';
import { IconButton, ICON_STROKE } from '@/components/IconButton';
import { Tag } from '@/components/ItemRow';
import { Text } from '@/components/Text';
import { LoadError } from '@/components/LoadError';
import { todayOn } from '@/features/trip-draft/dates';
import { goHomeWith, TripMenu } from '@/features/trips/TripMenu';
import { canArchive, tripSpanOf } from '@/features/trips/trips';
import { archivo, color, iconSize, radius, spacing, type } from '@/theme';

import { useTrip, type TripData } from './data';
import { TripMissing } from './TripMissing';
import { ownerLabel, ownersOf, progressFor, stopCards, tripHome, type Filter } from './workspace';

const HERO_RINGS = [{ x: 330, y: 110, scales: [0.5, 1.1, 1.8, 2.6] }];
const HERO_RING_HEIGHT = 300;

export function TripHomeScreen({ tripId }: { tripId: string | undefined }) {
  const { state, retry } = useTrip(tripId);
  if (state.kind === 'missing') return <TripMissing />;
  if (state.kind === 'error') return <LoadError onRetry={retry} />;
  if (state.kind === 'loading') return <View style={styles.loading} />;
  return <TripHome data={state.data} />;
}

function openPack(tripId: string, person?: string, filter?: Filter) {
  router.push({
    pathname: '/trips/[id]/pack',
    params: { id: tripId, ...(person && { person }), ...(filter && { filter }) },
  });
}

function TripHome({ data }: { data: TripData }) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const today = todayOn(new Date());
  const { trip, stops, people, lines, bags } = data;
  const owners = useMemo(() => ownersOf(trip, people, lines, today), [trip, people, lines, today]);
  const home = tripHome(owners, stops, lines, bags, today);
  const cards = stopCards(stops);
  const share = home.progress.total ? home.progress.done / home.progress.total : 0;
  const [menu, setMenu] = useState(false);

  return (
    <View style={styles.screen}>
      <StatusBar style="light" />
      <View style={[styles.hero, { paddingTop: insets.top + spacing['3'] }]}>
        <Contours width={width} height={HERO_RING_HEIGHT} rings={HERO_RINGS} />
        <View style={styles.heroBar}>
          <IconButton icon={ChevronLeft} label="All trips" tone="deep" onPress={() => router.replace('/')} />
          <View style={styles.flex} />
          <IconButton icon={Users} label="Pack together" tone="deep" onPress={() => router.push('/household')} />
          <IconButton icon={Ellipsis} label="Trip menu" tone="deep" onPress={() => setMenu(true)} />
        </View>
        <Text variant="label" tone="on-ink-label" style={styles.kicker}>
          {home.kicker}
        </Text>
        <Text variant="display" tone="mist" numberOfLines={2} adjustsFontSizeToFit accessibilityRole="header" style={styles.name}>
          {trip.name}
        </Text>
        {cards.length ? (
          <View style={styles.stops}>
            {cards.map((c) => (
              <View key={c.key} accessible accessibilityLabel={c.label} style={styles.stop}>
                <Text variant="label" tone="on-ink-label" style={styles.plain}>
                  {c.dates}
                </Text>
                <Text variant="small" tone="mist" numberOfLines={1} style={styles.stopName}>
                  {c.name}
                </Text>
                {c.weather ? (
                  <Text variant="label" tone="on-ink-soft" style={styles.plain}>
                    {c.weather}
                  </Text>
                ) : null}
                {c.sky ? (
                  <Text variant="label" tone="on-ink-label" style={styles.plain}>
                    {c.sky}
                  </Text>
                ) : null}
              </View>
            ))}
          </View>
        ) : null}
        <View style={styles.progress}>
          <Text variant="body-strong" tone="mist">
            {home.progressText}
          </Text>
          {home.first ? null : (
            <View style={styles.track} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
              <View style={[styles.fill, { width: `${share * 100}%` }]} />
            </View>
          )}
        </View>
      </View>

      <ScrollView style={styles.flex} contentContainerStyle={styles.body}>
        <View style={styles.lists}>
          <Text variant="label" tone="muted" accessibilityRole="header" style={styles.listsLabel}>
            {"Everyone's lists"}
          </Text>
          {owners.map((o) => {
            const p = progressFor(lines, o.key);
            return (
              <Pressable
                key={o.key}
                accessibilityRole="button"
                accessibilityLabel={ownerLabel(o.name, p)}
                onPress={() => openPack(trip.id, o.key)}
                style={({ pressed }) => [styles.person, pressed && styles.pressed]}
              >
                <CrewAvatar name={o.name} crew={o.crew} size={40} progress={p.total ? p.done / p.total : 0} decorative />
                <View style={styles.personText}>
                  <Text variant="body-strong" numberOfLines={1}>
                    {o.name}
                  </Text>
                  {o.sub ? (
                    <Text variant="label" tone="muted" numberOfLines={1} style={styles.plain}>
                      {o.sub}
                    </Text>
                  ) : null}
                </View>
                <Text variant="small" tone="muted" style={styles.count}>
                  {p.done} of {p.total}
                </Text>
                <ChevronRight size={iconSize.regular} color={color.edge} strokeWidth={ICON_STROKE} />
              </Pressable>
            );
          })}
        </View>

        <View style={styles.tiles}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`To buy: ${home.toBuy.text}`}
            disabled={home.toBuy.count === 0}
            onPress={() => openPack(trip.id, home.toBuy.owner ?? undefined, 'buy')}
            style={({ pressed }) => [styles.tile, pressed && styles.pressed]}
          >
            <Tag kind="to-buy" />
            <Text variant="body-strong" style={styles.flex}>
              {home.toBuy.text}
            </Text>
            {home.toBuy.count ? <ChevronRight size={iconSize.regular} color={color.edge} strokeWidth={ICON_STROKE} /> : null}
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Bags: ${home.bags.sub}`}
            onPress={() => router.push({ pathname: '/trips/[id]/bags', params: { id: trip.id } })}
            style={({ pressed }) => [styles.tile, styles.tileDivider, pressed && styles.pressed]}
          >
            <Briefcase size={iconSize.regular} color={color.ink} strokeWidth={ICON_STROKE} />
            <View style={styles.flex}>
              <Text variant="body-strong">{home.bags.text}</Text>
              {home.bags.sub ? (
                <Text variant="label" tone="muted" style={styles.plain}>
                  {home.bags.sub}
                </Text>
              ) : null}
            </View>
            <ChevronRight size={iconSize.regular} color={color.edge} strokeWidth={ICON_STROKE} />
          </Pressable>
        </View>
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: insets.bottom + spacing['3'] }]}>
        <Button label="Open the packing list" wide trailingIcon={ArrowRight} onPress={() => openPack(trip.id)} />
      </View>

      <TripMenu
        visible={menu}
        tripId={trip.id}
        name={trip.name}
        span={tripSpanOf(stops)}
        lineCount={lines.length}
        canArchive={canArchive(trip)}
        onClose={() => setMenu(false)}
        onDone={goHomeWith}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  loading: { flex: 1, backgroundColor: color.mist },
  screen: { flex: 1, backgroundColor: color.mist },
  flex: { flex: 1 },
  plain: { textTransform: 'none', letterSpacing: 0 },
  pressed: { opacity: 0.85 },
  hero: {
    overflow: 'hidden',
    backgroundColor: color.ink,
    borderBottomLeftRadius: radius.card,
    borderBottomRightRadius: radius.card,
    paddingHorizontal: spacing['screen-edge'],
    paddingBottom: spacing['4'] + 2,
  },
  heroBar: { flexDirection: 'row', alignItems: 'center', gap: spacing['2'] },
  kicker: { marginTop: spacing['3'] },
  name: { marginTop: spacing['1'], lineHeight: (type.display.fontSize as number) * 0.88 + spacing['2'] },
  stops: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: spacing['3'] + 2 },
  stop: {
    flexBasis: '31%',
    flexGrow: 1,
    backgroundColor: color.deep,
    borderRadius: radius.control,
    padding: spacing['2'] + 2,
    gap: 2,
  },
  stopName: { fontFamily: archivo('700') },
  progress: { flexDirection: 'row', alignItems: 'center', gap: spacing['3'], marginTop: spacing['4'] },
  track: { flex: 1, height: spacing['1'], borderRadius: radius.pill, backgroundColor: color.contour, overflow: 'hidden' },
  fill: { height: spacing['1'], borderRadius: radius.pill, backgroundColor: color.mist },
  body: { padding: spacing['screen-edge'], paddingBottom: spacing['3'], gap: spacing['3'] },
  lists: {
    backgroundColor: color.card,
    borderRadius: radius.card,
    paddingTop: spacing['3'],
    paddingLeft: spacing['4'],
    paddingRight: spacing['2'],
    paddingBottom: spacing['1'],
  },
  listsLabel: { paddingBottom: 6 },
  person: {
    minHeight: spacing.button,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing['3'],
    paddingRight: 6,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: color.divider,
  },
  personText: { flex: 1, minWidth: 0, gap: 2 },
  count: { fontFamily: archivo('600') },
  tiles: { backgroundColor: color.card, borderRadius: radius.card, paddingLeft: spacing['4'], paddingRight: spacing['2'] },
  tile: { minHeight: spacing.button, flexDirection: 'row', alignItems: 'center', gap: spacing['3'], paddingRight: 6 },
  tileDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.divider },
  footer: { paddingTop: spacing['2'], paddingHorizontal: spacing['screen-edge'], backgroundColor: color.mist },
});
