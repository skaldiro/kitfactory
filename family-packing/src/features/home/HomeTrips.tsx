/**
 * S01b · Home, returning family, core (spec section 7, design/source/Trips.dc.html;
 * W5-04): the wordmark, "Where to next?", Plan a trip, Upcoming cards (the
 * soonest on ink with its stops, crew and a progress ring; the rest as white
 * rows), the latest two Past trips and "See all past and archived trips".
 *
 * W10-04 adds Repeat a trip and Pack like this (S12), the crew avatars (S09),
 * the account button (A1) and the live activity line ("Sam is packing now").
 * Guests see no greeting (S01b rules); the signed-in greeting comes with S13.
 */
import { router } from 'expo-router';
import { ChevronRight, Ellipsis, Plus } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle } from 'react-native-svg';

import { Button, TextLink } from '@/components/Button';
import { Contours } from '@/components/Contours';
import { CrewDots } from '@/components/Crew';
import { IconButton, ICON_STROKE } from '@/components/IconButton';
import { LogoCaseReversed } from '@/components/Marks';
import { Toast } from '@/components/Sheet';
import { Text } from '@/components/Text';
import { TripMenu } from '@/features/trips/TripMenu';
import type { Notice } from '@/features/trips/notice';
import {
  canArchive,
  HOME_PAST_ROWS,
  sortTrips,
  tripRow,
  tripSpanOf,
  upcomingCard,
  type TripSummary,
  type UpcomingCard,
} from '@/features/trips/trips';
import { APP_NAME } from '@/lib/app';
import { archivo, color, iconSize, radius, spacing, type } from '@/theme';

type Props = {
  trips: TripSummary[];
  today: string;
  notice: Notice | null;
  onNotice: (notice: Notice) => void;
  onUndo: () => void;
};

const openTrip = (id: string) => router.push({ pathname: '/trips/[id]', params: { id } });

export function HomeTrips({ trips, today, notice, onNotice, onUndo }: Props) {
  const insets = useSafeAreaInsets();
  const { upcoming, past } = sortTrips(trips, today);
  const [menuFor, setMenuFor] = useState<TripSummary | null>(null);
  const [hero, ...rest] = upcoming.map((s) => upcomingCard(s, today));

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
        <View style={styles.lockup}>
          <LogoCaseReversed size={spacing['6'] + spacing['1']} />
          <Text variant="heading" accessibilityRole="header">
            {APP_NAME.toLowerCase()}
          </Text>
        </View>

        <Text variant="display" style={styles.headline}>
          Where to next?
        </Text>
        <Button label="Plan a trip" variant="scout" wide leadingIcon={Plus} onPress={() => router.push('/trips/new')} />

        {hero ? (
          <View style={styles.section}>
            <Text variant="label" tone="muted" accessibilityRole="header" style={styles.sectionLabel}>
              {`Upcoming · ${upcoming.length}`}
            </Text>
            <HeroCard card={hero} onMenu={() => setMenuFor(upcoming[0])} />
            {rest.map((c) => (
              <TripCard key={c.id} card={c} />
            ))}
          </View>
        ) : null}

        {past.length ? (
          <View style={styles.section}>
            <Text variant="label" tone="muted" accessibilityRole="header" style={styles.sectionLabel}>
              Past trips
            </Text>
            <View style={styles.rows}>
              {past.slice(0, HOME_PAST_ROWS).map((s, i) => {
                const row = tripRow(s);
                return (
                  <Pressable
                    key={row.id}
                    accessibilityRole="button"
                    accessibilityLabel={`${row.name}, ${row.short}`}
                    onPress={() => openTrip(row.id)}
                    style={({ pressed }) => [styles.row, i > 0 && styles.rowDivider, pressed && styles.pressed]}
                  >
                    <View style={styles.flex}>
                      <Text variant="body-strong" numberOfLines={1}>
                        {row.name}
                      </Text>
                      <Text variant="label" tone="muted" style={styles.plain}>
                        {row.short}
                      </Text>
                    </View>
                    <ChevronRight size={iconSize.regular} color={color.muted} strokeWidth={ICON_STROKE} />
                  </Pressable>
                );
              })}
            </View>
          </View>
        ) : null}

        <View style={styles.seeAll}>
          <TextLink label="See all past and archived trips" tone="muted" onPress={() => router.push('/trips/past')} />
        </View>
      </ScrollView>

      {/* Content scrolls under the status bar, never into the clock. */}
      <View pointerEvents="none" style={[styles.statusBack, { height: insets.top }]} />

      {notice ? (
        <View style={[styles.toast, { bottom: insets.bottom + spacing['3'] }]}>
          <Toast message={notice.text} onUndo={notice.undo ? onUndo : undefined} />
        </View>
      ) : null}

      {menuFor ? (
        <TripMenu
          visible
          tripId={menuFor.trip.id}
          name={menuFor.trip.name}
          span={tripSpanOf(menuFor.stops)}
          lineCount={menuFor.lines.length}
          canArchive={canArchive(menuFor.trip)}
          onClose={() => setMenuFor(null)}
          onDone={onNotice}
        />
      ) : null}
    </View>
  );
}

const HERO_HEIGHT = 214;
const HERO_RINGS = [{ x: 290, y: 160, scales: [0.6, 1.3, 2.1, 3] }];
const RING = spacing['6'] * 2 + spacing['4'];

/** The soonest trip on ink: kicker, name, stops, crew, packing state and its progress ring. */
function HeroCard({ card, onMenu }: { card: UpcomingCard; onMenu: () => void }) {
  const [width, setWidth] = useState(0);
  const share = card.progress.total ? card.progress.done / card.progress.total : 0;
  return (
    <View style={styles.hero} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      {width ? <Contours width={width} height={HERO_HEIGHT} rings={HERO_RINGS} /> : null}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={card.label}
        onPress={() => openTrip(card.id)}
        style={({ pressed }) => [styles.heroBody, pressed && styles.pressed]}
      >
        <Text variant="label" tone="on-ink-label" numberOfLines={1} style={styles.heroKicker}>
          {card.kicker}
        </Text>
        <Text variant="display" tone="mist" numberOfLines={1} adjustsFontSizeToFit style={styles.heroName}>
          {card.name}
        </Text>
        {card.places ? (
          <Text variant="small" tone="on-ink-soft" numberOfLines={1}>
            {card.places}
          </Text>
        ) : null}
        <CrewDots crew={card.crew} size={spacing['6']} border={color.ink} style={styles.heroCrew} />
        <View style={styles.flex} />
        <Text variant="small" tone="mist" numberOfLines={1} style={styles.activity}>
          {card.activity}
        </Text>
      </Pressable>
      <View style={styles.ring} pointerEvents="none">
        <ProgressRing share={share} />
        <View style={styles.ringText}>
          <Text variant="label" tone="mist" style={[styles.plain, styles.center]}>
            {`${card.progress.done}\nof ${card.progress.total}`}
          </Text>
        </View>
      </View>
      <View style={styles.menu}>
        <IconButton icon={Ellipsis} label={`Trip menu: ${card.name}`} tone="deep" onPress={onMenu} />
      </View>
    </View>
  );
}

/** Later upcoming trips as white rows. */
function TripCard({ card }: { card: UpcomingCard }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={card.label}
      onPress={() => openTrip(card.id)}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
    >
      <View style={styles.cardText}>
        <Text variant="label" tone="muted" numberOfLines={1}>
          {card.kicker}
        </Text>
        <Text variant="heading" numberOfLines={1}>
          {card.name}
        </Text>
        <Text variant="label" tone="muted" numberOfLines={1} style={styles.plain}>
          {card.activity}
        </Text>
      </View>
      <ChevronRight size={iconSize.regular} color={color.muted} strokeWidth={ICON_STROKE} />
    </Pressable>
  );
}

function ProgressRing({ share }: { share: number }) {
  const stroke = spacing['1'];
  const r = (RING - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <Svg width={RING} height={RING}>
      <Circle cx={RING / 2} cy={RING / 2} r={r} fill="none" stroke={color.contour} strokeWidth={stroke} />
      {share > 0 ? (
        <Circle
          cx={RING / 2}
          cy={RING / 2}
          r={r}
          fill="none"
          stroke={color.mist}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={`${c * share} ${c}`}
          transform={`rotate(-90 ${RING / 2} ${RING / 2})`}
        />
      ) : null}
    </Svg>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.mist },
  content: { paddingHorizontal: spacing['screen-edge'], gap: spacing['3'] },
  flex: { flex: 1 },
  plain: { textTransform: 'none', letterSpacing: 0 },
  center: { textAlign: 'center' },
  pressed: { opacity: 0.85 },
  lockup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing['2'],
    minHeight: spacing.input,
    paddingHorizontal: spacing['1'],
  },
  headline: {
    marginTop: spacing['4'],
    paddingHorizontal: spacing['1'],
    lineHeight: (type.display.fontSize as number) * 0.88 + spacing['2'],
  },
  section: { gap: spacing['3'], marginTop: spacing['3'] },
  sectionLabel: { paddingHorizontal: spacing['1'] },
  hero: {
    minHeight: HERO_HEIGHT,
    borderRadius: radius.card,
    backgroundColor: color.ink,
    overflow: 'hidden',
  },
  heroBody: { flex: 1, minHeight: HERO_HEIGHT, padding: spacing['4'] + 2 },
  heroKicker: { marginRight: spacing.touch },
  heroName: {
    marginTop: spacing['2'],
    marginRight: spacing.touch,
    lineHeight: (type.display.fontSize as number) * 0.88 + spacing['2'],
  },
  heroCrew: { marginTop: spacing['3'] },
  activity: {
    fontFamily: archivo('600'),
    maxWidth: '60%',
    marginTop: spacing['3'],
  },
  ring: {
    position: 'absolute',
    right: spacing['4'] + 2,
    bottom: spacing['4'] + 2,
    width: RING,
    height: RING,
  },
  ringText: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  menu: {
    position: 'absolute',
    top: spacing['2'] + 2,
    right: spacing['2'] + 2,
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing['3'],
    backgroundColor: color.card,
    borderRadius: radius.card,
    paddingVertical: spacing['3'] + 2,
    paddingHorizontal: spacing['4'],
  },
  cardText: { flex: 1, minWidth: 0, gap: spacing['1'] },
  rows: {
    backgroundColor: color.card,
    borderRadius: radius.card,
    overflow: 'hidden',
  },
  row: {
    minHeight: spacing.button,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing['3'],
    paddingVertical: spacing['2'],
    paddingLeft: spacing['4'],
    paddingRight: spacing['3'],
  },
  rowDivider: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: color.divider,
  },
  seeAll: { alignItems: 'center', marginTop: spacing['2'] },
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
