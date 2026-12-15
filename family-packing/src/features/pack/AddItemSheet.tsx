/**
 * S07b Add an item (spec section 6, W5-03). As the person types, the text is
 * read on the phone into name, quantity, owner and category; Scout takes the
 * reading over in W8-02 and these rules stay its fallback. A chip or the
 * stepper the person touches wins until the text changes. Adding an item
 * already on that list raises its Need instead (S07b-2). Quick adds: Later.
 */
import { Minus, Plus } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/Button';
import { Chip } from '@/components/Chip';
import { Segmented, Stepper, TextField } from '@/components/Form';
import { ScoutMark } from '@/components/Marks';
import { Sheet } from '@/components/Sheet';
import { Text } from '@/components/Text';
import type { Bag, ItemLine } from '@/features/model/entities';
import { NEED_MAX, NEED_MIN } from '@/features/model/vocab';
import { SCOUT_NAME } from '@/lib/app';
import { components, padding, spacing } from '@/theme';

import { BagChips } from './ItemSheet';
import { addLabel, matchingLine, readItemText, type AddChoice } from './items';
import { CATEGORY_NAMES, type Owner } from './workspace';

type Props = {
  owners: readonly Owner[];
  lines: readonly ItemLine[];
  bags: readonly Bag[];
  /** The person selected in S06: the owner when the text names no one. */
  defaultOwner: string;
  onAdd: (choice: AddChoice) => void;
  onClose: () => void;
};

const SHOPPING_ADD = [
  { value: 'have', label: 'Have it' },
  { value: 'to_buy', label: 'To buy' },
] as const;

export function AddItemSheet({ owners, lines, bags, defaultOwner, onAdd, onClose }: Props) {
  const [text, setText] = useState('');
  const [owner, setOwner] = useState<string | null>(null);
  const [quantity, setQuantity] = useState<number | null>(null);
  const [shopping, setShopping] = useState<AddChoice['shopping']>('have');
  const [bagId, setBagId] = useState<string | null>(null);

  const reading = useMemo(() => readItemText(text, owners), [text, owners]);
  const who = owner ?? reading.owner ?? defaultOwner;
  const qty = quantity ?? reading.quantity ?? 1;
  const whoName = owners.find((o) => o.key === who)?.name ?? '';
  const match = matchingLine(lines, who, reading);
  const ready = reading.name.length > 0;

  const changeText = (t: string) => {
    setText(t);
    // A new reading replaces what the person picked by hand (spec S07b rules).
    setOwner(null);
    setQuantity(null);
  };

  const add = () => {
    if (!ready) return;
    onAdd({ reading, owner: who, quantity: qty, shopping, bagId });
  };

  return (
    <Sheet
      visible
      title="Add to the list"
      onClose={onClose}
      footer={<Button label={addLabel({ owner: who, quantity: qty }, whoName, match)} wide disabled={!ready} onPress={add} />}
    >
      <TextField
        accessibilityLabel="What to add"
        placeholder="2 binoculars for Leo"
        value={text}
        onChangeText={changeText}
        autoFocus
        returnKeyType="done"
        onSubmitEditing={add}
        maxLength={120}
      />

      {ready ? (
        <View style={[styles.reading, readingBox]}>
          <View style={styles.flex}>
            <View style={styles.readLabel}>
              <ScoutMark size={spacing['4']} />
              <Text variant="label" tone="scout-text">
                {SCOUT_NAME} read it as
              </Text>
            </View>
            <Text variant="subhead" numberOfLines={2}>
              {reading.name}
            </Text>
            <Text variant="small" tone="muted">
              {CATEGORY_NAMES[match?.category ?? reading.category]}
            </Text>
          </View>
          <Stepper
            label={`How many ${reading.name}`}
            value={`${qty}`}
            canMinus={qty > NEED_MIN}
            canPlus={qty < NEED_MAX}
            onMinus={() => setQuantity(qty - 1)}
            onPlus={() => setQuantity(qty + 1)}
            minusLabel="One less"
            plusLabel="One more"
            minusIcon={Minus}
            plusIcon={Plus}
          />
        </View>
      ) : null}

      <View style={styles.group}>
        <Text variant="label" tone="muted">
          For
        </Text>
        <View style={styles.wrap} accessibilityRole="radiogroup" accessibilityLabel="For">
          {owners.map((o) => (
            <Chip key={o.key} label={o.name} crew={o.crew} selected={o.key === who} onPress={() => setOwner(o.key)} />
          ))}
        </View>
      </View>

      <BagChips bags={bags} value={bagId} onChange={setBagId} />

      <View style={styles.group}>
        <Text variant="label" tone="muted">
          Shopping
        </Text>
        <Segmented fill label="Shopping" options={SHOPPING_ADD} value={shopping} onChange={setShopping} />
      </View>
    </Sheet>
  );
}

const card = components['scout-card'];
const readingBox = {
  ...padding(card.padding),
  backgroundColor: card.backgroundColor,
  borderColor: card.borderColor,
  borderStyle: card.borderStyle as 'dashed',
  borderWidth: card.borderWidth,
  borderRadius: card.rounded,
};

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0, gap: 2 },
  reading: { flexDirection: 'row', alignItems: 'center', gap: spacing['3'] },
  readLabel: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: spacing['1'] },
  group: { gap: spacing['2'] },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing['2'] },
});
