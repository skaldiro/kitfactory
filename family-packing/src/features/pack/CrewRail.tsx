/**
 * The S06 crew rail: one tile per person and Shared with a progress ring,
 * the initial and the name; the selected tile is white. `mini` is the row of
 * rings in the collapsed header (S06b).
 */
import { memo } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { CrewAvatar } from '@/components/Crew';
import { Text } from '@/components/Text';
import type { Progress } from '@/features/model/progress';
import { archivo, color, radius, spacing } from '@/theme';

import { ownerLabel, type Owner } from './workspace';

type Props = {
  owners: readonly Owner[];
  progress: ReadonlyMap<string, Progress>;
  selected: string;
  onPick: (key: string) => void;
};

/** Up to five tiles share the width; more scroll sideways at the same tile width. */
const FIT = 5;
const TILE_WIDTH = spacing.button + spacing['3'];

const share = (p: Progress | undefined) => (p && p.total ? p.done / p.total : 0);

export const CrewRail = memo(function CrewRail({ owners, progress, selected, onPick }: Props) {
  const tiles = owners.map((o) => {
    const on = o.key === selected;
    const p = progress.get(o.key) ?? { done: 0, total: 0 };
    return (
      <Pressable
        key={o.key}
        accessibilityRole="button"
        accessibilityLabel={ownerLabel(o.name, p)}
        accessibilityState={{ selected: on }}
        onPress={() => onPick(o.key)}
        style={[styles.tile, owners.length > FIT ? styles.fixed : styles.flex, on && styles.on]}
      >
        <CrewAvatar name={o.name} crew={o.crew} size={48} progress={share(p)} decorative />
        <Text variant="label" numberOfLines={1} style={[styles.name, on && styles.nameOn]}>
          {o.name}
        </Text>
      </Pressable>
    );
  });
  if (owners.length <= FIT) return <View style={styles.row}>{tiles}</View>;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
      {tiles}
    </ScrollView>
  );
});

export const MiniRail = memo(function MiniRail({ owners, progress, selected, onPick }: Props) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={styles.miniScroll}
      contentContainerStyle={styles.mini}
    >
      {owners.map((o) => {
        const on = o.key === selected;
        const p = progress.get(o.key) ?? { done: 0, total: 0 };
        return (
          <Pressable
            key={o.key}
            accessibilityRole="button"
            accessibilityLabel={ownerLabel(o.name, p)}
            accessibilityState={{ selected: on }}
            onPress={() => onPick(o.key)}
            style={[styles.miniTile, on && styles.on]}
          >
            <CrewAvatar name={o.name} crew={o.crew} size={28} progress={share(p)} decorative />
          </Pressable>
        );
      })}
    </ScrollView>
  );
});

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: spacing['1'] },
  tile: {
    alignItems: 'center',
    gap: spacing['1'],
    paddingVertical: spacing['2'] - 2,
    borderRadius: radius.control,
  },
  flex: { flex: 1, minWidth: 0 },
  fixed: { width: TILE_WIDTH },
  on: { backgroundColor: color.card },
  name: { textTransform: 'none', letterSpacing: 0, fontFamily: archivo('500') },
  nameOn: { fontFamily: archivo('700') },
  miniScroll: { flexGrow: 0, flexShrink: 1 },
  mini: { flexDirection: 'row', gap: 2 },
  miniTile: {
    width: spacing.touch,
    height: spacing.touch,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
