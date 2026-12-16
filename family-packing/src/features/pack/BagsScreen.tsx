/**
 * S10 Bags and S10b Bag setup (spec section 6, W5-03). Manual only: no Scout
 * bag sort and no Scout bag suggestion (both Later). One card per bag with its
 * type, packed count, crew color mix and expandable rows; then No bag yet.
 * Checking a row packs it exactly like S06. Removing a bag in S10b moves its
 * items to No bag yet, with Undo instead of a confirm (R9).
 */
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import {
  Backpack,
  Briefcase,
  ChevronDown,
  ChevronLeft,
  Luggage,
  Plus,
  ShoppingBag,
  TextAlignStart,
  X,
  type LucideIcon,
} from 'lucide-react-native';
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, TextLink } from '@/components/Button';
import { PackCheck } from '@/components/Crew';
import { TextField } from '@/components/Form';
import { IconButton, ICON_STROKE } from '@/components/IconButton';
import { packState } from '@/components/ItemRow';
import { Sheet, Toast } from '@/components/Sheet';
import { Text } from '@/components/Text';
import { LoadError } from '@/components/LoadError';
import type { Bag, ItemLine } from '@/features/model/entities';
import { isDone } from '@/features/model/progress';
import type { BagType } from '@/features/model/vocab';
import type { Store } from '@/features/store/store';
import { todayOn } from '@/features/trip-draft/dates';
import { useAllPackedOpensDone } from '@/features/trips/useAllPacked';
import { archivo, color, components, crewColors, iconSize, motion, radius, spacing } from '@/theme';

import {
  BAG_NAME_MAX,
  BAG_TYPE_LABEL,
  bagCards,
  bagName,
  bagsKicker,
  byPosition,
  looseText,
  moreText,
  newBag,
  nextBagType,
  ownerTag,
  removedBagText,
  ROWS_SHOWN,
  unbagLines,
  type BagCard as BagCardData,
} from './bags';
import { deleteBag, packLine, saveBag, saveLine, useTrip, type TripData } from './data';
import { TripMissing } from './TripMissing';
import { checkLabel, nextPacked, ownerKey, ownersOf, toastText, type Owner } from './workspace';

const BAG_ICON: Record<BagType, LucideIcon> = { checked: Luggage, carry_on: Briefcase, backpack: Backpack, tote: ShoppingBag };

export function BagsScreen({ tripId }: { tripId: string | undefined }) {
  const { state, store, replaceLines, apply, retry } = useTrip(tripId);
  if (state.kind === 'missing') return <TripMissing />;
  if (state.kind === 'error') return <LoadError onRetry={retry} />;
  if (state.kind === 'loading' || !store) return <View style={styles.screen} />;
  return (
    <Bags
      store={store}
      data={state.data}
      pack={(line, packed) => replaceLines([packLine(store, line, packed)])}
      putBag={(bag) => {
        apply({ bags: [bag] });
        saveBag(store, bag);
      }}
      removeBag={(bag, lines) => {
        apply({ removedBags: [bag.id], lines });
        for (const l of lines) saveLine(store, l);
        deleteBag(store, bag.id);
      }}
      restoreBag={(bag, lines) => {
        apply({ bags: [bag], lines });
        saveBag(store, bag);
        for (const l of lines) saveLine(store, l);
      }}
    />
  );
}

type Change = { lineId: string; text: string; undo: () => void };

function Bags({
  store,
  data,
  pack,
  putBag,
  removeBag,
  restoreBag,
}: {
  store: Store;
  data: TripData;
  pack: (line: ItemLine, packed: number) => void;
  putBag: (bag: Bag) => void;
  /** Deletes the bag and writes its lines, already moved to No bag yet. */
  removeBag: (bag: Bag, lines: ItemLine[]) => void;
  /** Puts a removed bag back with its lines as they were. */
  restoreBag: (bag: Bag, lines: ItemLine[]) => void;
}) {
  const insets = useSafeAreaInsets();
  const today = todayOn(new Date());
  const { trip, people, lines, bags } = data;
  // Packing the last line here opens D1 too (W5-04).
  useAllPackedOpensDone(store, trip.id, trip.d1_shown_on, lines);
  const owners = useMemo(() => ownersOf(trip, people, lines, today), [trip, people, lines, today]);
  const cards = useMemo(() => bagCards(bags, lines, owners), [bags, lines, owners]);
  const loose = lines.filter((l) => l.bag_id === null).length;
  const [expanded, setExpanded] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [change, setChange] = useState<Change | null>(null);

  useEffect(() => {
    if (!change) return;
    const t = setTimeout(() => setChange(null), motion['undo-window'].duration);
    return () => clearTimeout(t);
  }, [change]);

  // Same rule and toast as S06; read through refs so only the tapped row redraws.
  const latest = useRef({ lines, owners, pack });
  useLayoutEffect(() => {
    latest.current = { lines, owners, pack };
  });
  const toggle = useCallback((id: string) => {
    const { lines: now, owners: os, pack: p } = latest.current;
    const line = now.find((l) => l.id === id);
    if (!line) return;
    const packed = nextPacked(line);
    p(line, packed);
    const prev = line.packed;
    const name = os.find((o) => o.key === ownerKey(line))?.name ?? '';
    setChange({
      lineId: id,
      text: toastText(line, packed > 0, name),
      undo: () => {
        const current = latest.current.lines.find((l) => l.id === id);
        if (current) latest.current.pack(current, prev);
      },
    });
  }, [setChange]);

  const back = () => {
    if (router.canGoBack()) router.back();
    else router.replace({ pathname: '/trips/[id]/pack', params: { id: trip.id } });
  };

  return (
    <View style={styles.screen}>
      <StatusBar style="dark" />
      <ScrollView contentContainerStyle={[styles.content, { paddingTop: insets.top + spacing['3'], paddingBottom: insets.bottom + spacing['6'] + spacing.toast }]}>
        <View style={styles.header}>
          <IconButton icon={ChevronLeft} label="Back to packing" onPress={back} />
          <View style={styles.titles}>
            <Text variant="title" accessibilityRole="header">
              Bags
            </Text>
            <Text variant="label" tone="muted" numberOfLines={1}>
              {bagsKicker(trip, bags.length)}
            </Text>
          </View>
          <TextLink label="Edit bags" onPress={() => setEditing(true)} />
        </View>

        {cards.length === 0 ? (
          <View style={styles.emptyCard}>
            <Text variant="body-strong">Add bags if you want them</Text>
            <Text variant="small" tone="muted">
              Name your bags, then choose a bag for each item in its item sheet.
            </Text>
          </View>
        ) : (
          cards.map((card) => (
            <BagCard
              key={card.bag.id}
              card={card}
              owners={owners}
              open={expanded === card.bag.id}
              onToggle={() => setExpanded((cur) => (cur === card.bag.id ? null : card.bag.id))}
              recentId={change?.lineId ?? null}
              onToggleLine={toggle}
            />
          ))
        )}

        <View style={styles.loose} accessible accessibilityLabel={`No bag yet: ${looseText(loose)}`}>
          <View style={styles.iconTile}>
            <TextAlignStart size={iconSize.regular} color={color.muted} strokeWidth={ICON_STROKE} />
          </View>
          <View style={styles.flex}>
            <Text variant="body-strong">No bag yet</Text>
            <Text variant="label" tone="muted" style={styles.plain}>
              {looseText(loose)}
            </Text>
          </View>
          <Text variant="small" tone="muted" style={styles.count}>
            {loose}
          </Text>
        </View>
      </ScrollView>

      {change ? (
        <View style={[styles.toast, { bottom: insets.bottom + spacing['3'] }]}>
          <Toast
            message={change.text}
            onUndo={() => {
              change.undo();
              setChange(null);
            }}
          />
        </View>
      ) : null}

      {editing ? (
        <BagSetupSheet
          trip={trip}
          bags={bags}
          lines={lines}
          putBag={putBag}
          removeBag={removeBag}
          restoreBag={restoreBag}
          onClose={() => setEditing(false)}
        />
      ) : null}
    </View>
  );
}

const BagCard = memo(function BagCard({
  card,
  owners,
  open,
  onToggle,
  recentId,
  onToggleLine,
}: {
  card: BagCardData;
  owners: readonly Owner[];
  open: boolean;
  onToggle: () => void;
  recentId: string | null;
  onToggleLine: (id: string) => void;
}) {
  const [all, setAll] = useState(false);
  const Icon = BAG_ICON[card.bag.type];
  const shown = all ? card.lines : card.lines.slice(0, ROWS_SHOWN);
  const more = moreText(card.lines.length, shown.length);
  const count = `${card.progress.done} of ${card.progress.total}`;
  return (
    <View style={styles.card}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${card.bag.name}, ${card.typeLabel}, ${count} packed`}
        accessibilityState={{ expanded: open }}
        onPress={onToggle}
        style={styles.cardHeader}
      >
        <View style={styles.iconTile}>
          <Icon size={iconSize.large} color={color.ink} strokeWidth={ICON_STROKE} />
        </View>
        <View style={styles.flex}>
          <Text variant="body-strong" numberOfLines={1}>
            {card.bag.name}
          </Text>
          <Text variant="small" tone="muted">
            {card.typeLabel}
          </Text>
        </View>
        <Text variant="small" tone="muted" style={styles.count}>
          {count}
        </Text>
        <View style={open ? styles.chevronOpen : undefined}>
          <ChevronDown size={iconSize.regular} color={color.muted} strokeWidth={ICON_STROKE} />
        </View>
      </Pressable>

      {card.mix.length ? (
        <View style={styles.mix} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {card.mix.map((m) => (
            <View key={m.key} style={[styles.mixPart, { flex: m.n, backgroundColor: crewColors(m.crew).fill }]} />
          ))}
        </View>
      ) : (
        <Text variant="small" tone="muted">
          Nothing in this bag yet.
        </Text>
      )}

      {open ? (
        <View>
          {shown.map((l) => (
            <BagRow
              key={l.id}
              line={l}
              owner={owners.find((o) => o.key === ownerKey(l))}
              highlighted={l.id === recentId}
              onToggleLine={onToggleLine}
            />
          ))}
          {card.note ? (
            <View style={styles.note}>
              <Text variant="small">{card.note}</Text>
            </View>
          ) : null}
          {more ? (
            <Pressable accessibilityRole="button" onPress={() => setAll(true)} style={styles.more}>
              <Text variant="label" tone="muted" style={styles.plain}>
                {more}
              </Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </View>
  );
});

const BagRow = memo(function BagRow({
  line,
  owner,
  highlighted,
  onToggleLine,
}: {
  line: ItemLine;
  owner: Owner | undefined;
  highlighted: boolean;
  onToggleLine: (id: string) => void;
}) {
  const done = isDone(line);
  const crew = owner?.crew ?? 'shared';
  return (
    <View style={[styles.row, highlighted && { backgroundColor: color['row-highlight'] }]}>
      <PackCheck state={packState(line.packed, line.need)} crew={crew} label={checkLabel(line)} onPress={() => onToggleLine(line.id)} />
      <Text numberOfLines={1} tone={done ? 'muted' : 'ink'} style={[styles.flex, done && styles.struck]}>
        {line.name}
      </Text>
      {owner ? (
        <View style={styles.owner}>
          <View style={[styles.dot, { backgroundColor: crewColors(crew).fill }]} />
          <Text variant="label" tone="muted" style={styles.plain}>
            {ownerTag(owner)}
            {line.shopping === 'to_buy' ? ' · to buy' : ''}
          </Text>
        </View>
      ) : null}
    </View>
  );
});

// S10b ----------------------------------------------------------------------

function BagSetupSheet({
  trip,
  bags,
  lines,
  putBag,
  removeBag,
  restoreBag,
  onClose,
}: {
  trip: TripData['trip'];
  bags: readonly Bag[];
  lines: readonly ItemLine[];
  putBag: (bag: Bag) => void;
  removeBag: (bag: Bag, lines: ItemLine[]) => void;
  restoreBag: (bag: Bag, lines: ItemLine[]) => void;
  onClose: () => void;
}) {
  const sorted = useMemo(() => [...bags].sort(byPosition), [bags]);
  // What each field shows while typing; the stored name follows on every change.
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [removed, setRemoved] = useState<{ bag: Bag; lines: ItemLine[]; text: string } | null>(null);

  useEffect(() => {
    if (!removed) return;
    const t = setTimeout(() => setRemoved(null), motion['undo-window'].duration);
    return () => clearTimeout(t);
  }, [removed]);

  const rename = (bag: Bag, text: string) => {
    setTyped((t) => ({ ...t, [bag.id]: text }));
    const name = bagName(text, bag.type);
    if (name !== bag.name) putBag({ ...bag, name });
  };

  const remove = (bag: Bag) => {
    const before = lines.filter((l) => l.bag_id === bag.id);
    removeBag(bag, unbagLines(lines, bag.id));
    setRemoved({ bag, lines: before, text: removedBagText(bag) });
  };

  return (
    <Sheet
      visible
      title="Your bags"
      onClose={onClose}
      header={
        <View style={styles.flex}>
          <Text variant="title" accessibilityRole="header">
            Your bags
          </Text>
          <Text variant="small" tone="muted">
            Name them the way you do.
          </Text>
        </View>
      }
      overlay={
        removed ? (
          <Toast
            message={removed.text}
            onUndo={() => {
              restoreBag(removed.bag, removed.lines);
              setRemoved(null);
            }}
          />
        ) : null
      }
      footer={<Button label="Done" wide onPress={onClose} />}
    >
      {sorted.map((bag, i) => (
        <View key={bag.id} style={styles.setupRow}>
          <TextField
            grow
            accessibilityLabel={`Name of bag ${i + 1}`}
            placeholder="Bag name"
            value={typed[bag.id] ?? bag.name}
            onChangeText={(t) => rename(bag, t)}
            onEndEditing={() => setTyped(({ [bag.id]: _, ...rest }) => rest)}
            maxLength={BAG_NAME_MAX}
            returnKeyType="done"
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Bag type: ${BAG_TYPE_LABEL[bag.type]}. Tap to change`}
            onPress={() => {
              const type = nextBagType(bag.type);
              // A bag still named for its type follows the new type.
              const name = bag.name === BAG_TYPE_LABEL[bag.type] ? BAG_TYPE_LABEL[type] : bag.name;
              putBag({ ...bag, type, name });
            }}
            style={styles.typeChip}
          >
            <Text variant="small" style={styles.typeText}>
              {BAG_TYPE_LABEL[bag.type]}
            </Text>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel={`Remove ${bag.name}`} onPress={() => remove(bag)} style={styles.removeHit}>
            <X size={iconSize.regular} color={color.muted} strokeWidth={ICON_STROKE} />
          </Pressable>
        </View>
      ))}
      <Pressable accessibilityRole="button" onPress={() => putBag(newBag(trip, bags))} style={styles.addBag}>
        <Plus size={iconSize.regular} color={color.ink} strokeWidth={ICON_STROKE} />
        <Text variant="small" style={styles.typeText}>
          Add a bag
        </Text>
      </Pressable>
      <Text variant="small" tone="muted">
        Removing a bag never removes what&apos;s in it.
      </Text>
    </Sheet>
  );
}

const input = components.input;

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.mist },
  flex: { flex: 1, minWidth: 0 },
  plain: { textTransform: 'none', letterSpacing: 0 },
  content: { paddingHorizontal: spacing['screen-edge'], gap: spacing['3'] },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing['3'], marginBottom: spacing['2'] },
  titles: { flex: 1, minWidth: 0 },
  card: { backgroundColor: color.card, borderRadius: radius.card, paddingHorizontal: spacing['4'], paddingVertical: 14, gap: spacing['3'] },
  cardHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing['3'], minHeight: spacing.touch },
  iconTile: {
    width: spacing.touch,
    height: spacing.touch,
    borderRadius: radius.control,
    backgroundColor: color.mist,
    alignItems: 'center',
    justifyContent: 'center',
  },
  count: { fontFamily: archivo('600') },
  chevronOpen: { transform: [{ rotate: '180deg' }] },
  mix: { height: 6, flexDirection: 'row', gap: 2 },
  mixPart: { borderRadius: radius.pill },
  row: {
    minHeight: spacing.touch,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing['1'],
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: color.line,
  },
  struck: { textDecorationLine: 'line-through' },
  owner: { flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 0 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  note: { marginTop: spacing['1'], padding: spacing['3'], borderRadius: radius.control, backgroundColor: color.mist },
  more: { minHeight: spacing.touch, justifyContent: 'center' },
  emptyCard: { backgroundColor: color.card, borderRadius: radius.card, padding: spacing['4'], gap: spacing['2'] },
  loose: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing['3'],
    borderRadius: radius.card,
    borderWidth: components.chip.borderWidth,
    borderColor: color.line,
    paddingHorizontal: spacing['4'],
    paddingVertical: 14,
  },
  toast: { position: 'absolute', left: spacing['screen-edge'], right: spacing['screen-edge'] },
  setupRow: { flexDirection: 'row', alignItems: 'center', gap: spacing['3'] },
  typeChip: {
    minWidth: 96,
    paddingHorizontal: spacing['2'],
    minHeight: input.height,
    borderRadius: radius.control,
    backgroundColor: color.mist,
    alignItems: 'center',
    justifyContent: 'center',
  },
  typeText: { fontFamily: archivo('600') },
  removeHit: { width: spacing.touch, height: input.height, alignItems: 'center', justifyContent: 'center' },
  addBag: {
    minHeight: spacing.input,
    borderRadius: radius.control,
    backgroundColor: color.mist,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing['2'],
  },
});
