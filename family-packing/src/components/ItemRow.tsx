import { Briefcase } from 'lucide-react-native';
import { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { isDone, quantityLabel } from '@/features/model/progress';
import { archivo, color, components, type CrewName, iconSize, padding, radius, spacing } from '@/theme';

import { PackCheck, type PackState } from './Crew';
import { ICON_STROKE } from './IconButton';
import { Text } from './Text';

export type ShoppingState = 'have' | 'to-buy' | 'bought';

/** To buy is outlined ink; Bought sits on mist. Never orange. */
export function Tag({ kind }: { kind: 'to-buy' | 'bought' }) {
  const token = kind === 'to-buy' ? components['tag-to-buy'] : components['tag-bought'];
  return (
    <View
      style={[
        styles.tag,
        {
          minHeight: token.height,
          borderRadius: token.rounded,
          backgroundColor: 'backgroundColor' in token ? token.backgroundColor : 'transparent',
          borderWidth: 'borderWidth' in token ? token.borderWidth : 0,
          borderColor: 'borderColor' in token ? token.borderColor : 'transparent',
        },
      ]}
    >
      <Text variant="label" style={[styles.tagText, { color: token.textColor }]}>
        {kind === 'to-buy' ? 'To buy' : 'Bought'}
      </Text>
    </View>
  );
}

type Props = {
  name: string;
  crew: CrewName | 'shared';
  need: number;
  packed: number;
  shopping?: ShoppingState;
  bag?: string;
  /** The row that just changed holds row-highlight for the undo window. */
  highlighted?: boolean;
  onToggle?: () => void;
  /** Opens the item (S07). Without it the row body is not a control. */
  onPress?: () => void;
};

/** Progress counts item lines: a row is done when packed is at least need. */
export function packState(packed: number, need: number): PackState {
  if (isDone({ packed, need })) return 'done';
  return packed > 0 ? 'partial' : 'empty';
}

/**
 * Check, name, optional tag, optional bag, quantity. Done rows are struck
 * through in muted. A hairline above each row separates it from the one
 * before (or the category header). Memoized: S06 draws up to a few hundred.
 */
export const ItemRow = memo(function ItemRow({ name, crew, need, packed, shopping = 'have', bag, highlighted, onToggle, onPress }: Props) {
  const token = components['item-row'];
  const state = packState(packed, need);
  const done = state === 'done';
  const body = (
    <>
      <Text numberOfLines={1} tone={done ? 'muted' : 'ink'} style={[styles.name, done && styles.struck]}>
        {name}
      </Text>
      {shopping !== 'have' && <Tag kind={shopping} />}
      <View style={styles.spacer} />
      {bag ? (
        <View style={styles.bag}>
          <Briefcase size={iconSize.regular} color={color.muted} strokeWidth={ICON_STROKE} />
          <Text variant="label" tone="muted" numberOfLines={1} style={styles.plain}>
            {bag}
          </Text>
        </View>
      ) : null}
      <Text variant="small" tone="muted" style={styles.qty}>
        {quantityLabel({ packed, need })}
      </Text>
    </>
  );
  return (
    <View
      style={[
        styles.row,
        padding(token.padding),
        {
          minHeight: token.height,
          backgroundColor: highlighted ? color['row-highlight'] : token.backgroundColor,
          borderTopColor: token.borderColor,
        },
      ]}
    >
      <PackCheck state={state} crew={crew} label={`${done ? 'Unpack' : 'Mark packed'}: ${name}`} onPress={onToggle} />
      {onPress ? (
        <Pressable accessibilityRole="button" accessibilityLabel={`Open ${name}`} onPress={onPress} style={styles.body}>
          {body}
        </Pressable>
      ) : (
        <View style={styles.body}>{body}</View>
      )}
    </View>
  );
});

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', borderTopWidth: StyleSheet.hairlineWidth },
  body: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing['2'], minHeight: spacing.touch },
  name: { flexShrink: 1 },
  spacer: { flex: 1 },
  struck: { textDecorationLine: 'line-through' },
  bag: { flexDirection: 'row', alignItems: 'center', gap: spacing['1'], flexShrink: 1 },
  plain: { textTransform: 'none', letterSpacing: 0 },
  qty: { fontFamily: archivo('600'), minWidth: spacing.touch - spacing['3'], textAlign: 'right' },
  tagText: { textTransform: 'none', letterSpacing: 0 },
  tag: { paddingHorizontal: spacing['2'], justifyContent: 'center', borderRadius: radius.tag },
});
