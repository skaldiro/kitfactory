import { type Href, Link, router, useFocusEffect } from 'expo-router';
import { ArrowRight } from 'lucide-react-native';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Button } from '@/components/Button';
import { ICON_STROKE } from '@/components/IconButton';
import { Logo } from '@/components/Marks';
import { Placeholder } from '@/components/Placeholder';
import { Text } from '@/components/Text';
import { FirstRun } from '@/features/home/FirstRun';
import type { Trip } from '@/features/model/entities';
import { useStore } from '@/features/store/StoreProvider';
import { screenRoutes } from '@/lib/routes';
import { color, components, iconSize, radius, spacing } from '@/theme';

/**
 * "/": S01a when the phone has no trips (spec S01a), else S01b. S01b is built
 * in W10-04; until then its stand-in lists the trips on this phone, starts a
 * new one, and links to the component gallery and every placeholder route.
 */
export default function Home() {
  const { store, error } = useStore();
  const [trips, setTrips] = useState<Trip[] | null>(null);

  useFocusEffect(
    useCallback(() => {
      if (!store) return;
      let live = true;
      store
        .list('trips', (t) => t.status !== 'archived')
        .then((rows) => live && setTrips(rows.sort((a, b) => b.created_at.localeCompare(a.created_at))))
        .catch(() => live && setTrips([]));
      return () => {
        live = false;
      };
    }, [store]),
  );

  // S01a needs nothing from the store, so it shows at once if the store can't open (S01a-1).
  if (error || (trips !== null && trips.length === 0)) return <FirstRun />;
  if (trips === null) return <View style={styles.blank} />;

  return (
    <Placeholder route="/" id="S01b">
      <Logo />
      <Button label="Plan a trip" variant="scout" wide trailingIcon={ArrowRight} onPress={() => router.push('/trips/new')} />
      <Text variant="label" tone="muted">
        Trips on this phone · {trips.length}
      </Text>
      <View style={styles.card}>
        {trips.map((trip) => (
          <View key={trip.id} style={styles.row}>
            <View style={styles.flex}>
              <Text variant="body-strong">{trip.name}</Text>
              <Text variant="small" tone="muted">
                {trip.people.length} people · {trip.status}
              </Text>
            </View>
          </View>
        ))}
      </View>
      <View style={styles.card}>
        <NavRow href="/gallery" title="Component gallery" detail="Every core component" />
      </View>
      <Text variant="label" tone="muted">
        Every route
      </Text>
      <View style={styles.card}>
        {screenRoutes
          .filter((screen) => screen.route !== '/')
          .map((screen) => (
            <NavRow key={screen.route} href={screen.href as Href} title={screen.title} detail={`${screen.id} · ${screen.route}`} />
          ))}
      </View>
    </Placeholder>
  );
}

function NavRow({ href, title, detail }: { href: Href; title: string; detail: string }) {
  return (
    <Link href={href} asChild>
      <Pressable accessibilityRole="link" style={styles.row}>
        <View style={styles.flex}>
          <Text variant="body-strong">{title}</Text>
          <Text variant="small" tone="muted">
            {detail}
          </Text>
        </View>
        <ArrowRight size={iconSize.regular} color={color.muted} strokeWidth={ICON_STROKE} />
      </Pressable>
    </Link>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  blank: { flex: 1, backgroundColor: color.ink },
  card: { backgroundColor: color.card, borderRadius: radius.card, overflow: 'hidden' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing['3'],
    minHeight: spacing.input,
    paddingVertical: spacing['2'],
    paddingHorizontal: spacing['4'],
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: components['item-row'].borderColor,
  },
});
