/**
 * S07 Item sheet (spec section 6, W5-03). Changes apply as they are made;
 * Done closes the sheet and S06 shows "Updated Pajamas · Ivy" with Undo.
 * Need never goes below 1: minus at 1 offers "Remove from list?" inline (Q7).
 */
import { Minus, Plus } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { Button, TextLink } from '@/components/Button';
import { Chip } from '@/components/Chip';
import { Segmented, Stepper, TextField } from '@/components/Form';
import { ScoutMark } from '@/components/Marks';
import { Sheet } from '@/components/Sheet';
import { Text } from '@/components/Text';
import type { Bag, ItemLine } from '@/features/model/entities';
import { NEED_MAX, NEED_MIN, type Shopping } from '@/features/model/vocab';
import { color, crewColors, MAX_FONT_SCALE, spacing, type } from '@/theme';

import { editLine, itemKicker, NAME_MAX, NOTE_MAX, scoutReason, type LineEdit } from './items';
import type { Owner } from './workspace';

export const SHOPPING_OPTIONS: { value: Shopping; label: string }[] = [
  { value: 'have', label: 'Have it' },
  { value: 'to_buy', label: 'To buy' },
  { value: 'bought', label: 'Bought' },
];

type Props = {
  line: ItemLine;
  owner: Owner;
  bags: readonly Bag[];
  /** Every change, at once (the caller shows it and queues the write). */
  onChange: (line: ItemLine) => void;
  onRemove: (line: ItemLine) => void;
  onClose: () => void;
};

export function ItemSheet({ line: initial, owner, bags, onChange, onRemove, onClose }: Props) {
  const [line, setLine] = useState(initial);
  const [name, setName] = useState(initial.name);
  const [note, setNote] = useState(initial.note);
  const [askRemove, setAskRemove] = useState(false);
  // Text is committed on blur and on close; the ref keeps the latest line for both.
  const current = useRef(line);
  useEffect(() => {
    current.current = line;
  }, [line]);

  const edit = (e: LineEdit) => {
    const next = editLine(current.current, e);
    if (next === current.current) return;
    current.current = next;
    setLine(next);
    onChange(next);
  };

  const commitName = () => {
    edit({ kind: 'name', name });
    setName(current.current.name);
  };
  const commitNote = () => edit({ kind: 'note', note });

  const close = () => {
    commitName();
    commitNote();
    onClose();
  };

  const reason = scoutReason(line);

  return (
    <Sheet
      visible
      title={`Edit item: ${line.name}`}
      onClose={close}
      header={
        <View style={styles.headerText}>
          <View style={styles.kicker}>
            <View style={[styles.dot, { backgroundColor: crewColors(owner.crew).fill }]} />
            <Text variant="label" tone="muted">
              {itemKicker(owner, line)}
            </Text>
          </View>
          <TextInput maxFontSizeMultiplier={MAX_FONT_SCALE}
            accessibilityLabel="Item name"
            value={name}
            onChangeText={setName}
            onEndEditing={commitName}
            maxLength={NAME_MAX}
            returnKeyType="done"
            style={[type.title, styles.name]}
          />
        </View>
      }
      footer={
        <View style={styles.footer}>
          <TextLink label="Remove from list" onPress={() => onRemove(current.current)} />
          <Button label="Done" onPress={close} />
        </View>
      }
    >
      {reason ? (
        <View style={styles.reason}>
          <ScoutMark size={spacing['4']} />
          <Text variant="small" tone="scout-text" style={styles.flex}>
            {reason}
          </Text>
        </View>
      ) : null}

      <View>
        <View style={styles.countRow}>
          <Text variant="body-strong" style={styles.flex}>
            Need
          </Text>
          <Stepper
            label={`Need for ${line.name}`}
            value={`${line.need}`}
            canMinus
            canPlus={line.need < NEED_MAX}
            onMinus={() => (line.need > NEED_MIN ? edit({ kind: 'need', need: line.need - 1 }) : setAskRemove(true))}
            onPlus={() => {
              setAskRemove(false);
              edit({ kind: 'need', need: line.need + 1 });
            }}
            minusLabel={line.need > NEED_MIN ? 'Need one less' : 'Remove from list'}
            plusLabel="Need one more"
            minusIcon={Minus}
            plusIcon={Plus}
          />
        </View>
        {askRemove ? (
          <View style={styles.ask} accessibilityLiveRegion="polite">
            <Text variant="small" style={styles.flex}>
              Remove from list?
            </Text>
            <TextLink label="Keep it" onPress={() => setAskRemove(false)} />
            <TextLink label="Remove" onPress={() => onRemove(current.current)} />
          </View>
        ) : null}
        <View style={[styles.countRow, styles.divider]}>
          <Text variant="body-strong" style={styles.flex}>
            Packed
          </Text>
          <Stepper
            label={`Packed for ${line.name}`}
            value={`${line.packed} of ${line.need}`}
            canMinus={line.packed > 0}
            canPlus={line.packed < line.need}
            onMinus={() => edit({ kind: 'packed', packed: line.packed - 1 })}
            onPlus={() => edit({ kind: 'packed', packed: line.packed + 1 })}
            minusLabel="Packed one less"
            plusLabel="Packed one more"
            minusIcon={Minus}
            plusIcon={Plus}
          />
        </View>
      </View>

      <View style={styles.group}>
        <Text variant="label" tone="muted">
          Shopping
        </Text>
        <Segmented
          fill
          label="Shopping"
          options={SHOPPING_OPTIONS}
          value={line.shopping}
          onChange={(shopping) => edit({ kind: 'shopping', shopping })}
        />
      </View>

      <BagChips bags={bags} value={line.bag_id} onChange={(bagId) => edit({ kind: 'bag', bagId })} />

      <View style={styles.group}>
        <Text variant="label" tone="muted">
          Note
        </Text>
        <TextField
          accessibilityLabel="Note"
          placeholder="Add a note"
          value={note}
          onChangeText={setNote}
          onEndEditing={commitNote}
          maxLength={NOTE_MAX}
          returnKeyType="done"
        />
      </View>
    </Sheet>
  );
}

/** Bag: No bag yet, then each trip bag, in a row that scrolls sideways (S07, S07b). */
export function BagChips({ bags, value, onChange }: { bags: readonly Bag[]; value: string | null; onChange: (id: string | null) => void }) {
  return (
    <View style={styles.group}>
      <View style={styles.labelRow}>
        <Text variant="label" tone="muted" style={styles.flex}>
          Bag
        </Text>
        <Text variant="small" tone="muted">
          Optional
        </Text>
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.chipScroll}
        contentContainerStyle={styles.chips}
        keyboardShouldPersistTaps="handled"
        accessibilityRole="radiogroup"
        accessibilityLabel="Bag"
      >
        <Chip label="No bag yet" selected={value === null} onPress={() => onChange(null)} />
        {bags.map((b) => (
          <Chip key={b.id} label={b.name} selected={value === b.id} onPress={() => onChange(b.id)} />
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  headerText: { flex: 1, minWidth: 0, gap: spacing['1'] + 2 },
  kicker: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  name: { color: color.ink, padding: 0 },
  reason: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing['2'] },
  countRow: { minHeight: spacing.button, flexDirection: 'row', alignItems: 'center', gap: spacing['3'] },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.line },
  ask: { flexDirection: 'row', alignItems: 'center', gap: spacing['4'], paddingBottom: spacing['2'] },
  group: { gap: spacing['2'] },
  labelRow: { flexDirection: 'row', alignItems: 'center' },
  chipScroll: { marginHorizontal: -spacing['screen-edge'] },
  chips: { paddingHorizontal: spacing['screen-edge'], gap: spacing['2'] },
  footer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing['4'] },
});
