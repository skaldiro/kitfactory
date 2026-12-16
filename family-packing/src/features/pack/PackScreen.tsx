/**
 * S06 Packing workspace and S06b collapsed header (spec section 6, W4-02).
 *
 * The big header (title, progress, crew rail, filters) scrolls away; past
 * about 170 points a compact bar with the trip name and mini rings fades in on
 * a smoothstep tied to scroll (S06-5). Check boxes pack or unpack the whole
 * line with a 5-second toast and Undo (R9); partial counts come from S07.
 * Tapping a row opens the item sheet (S07); the add button opens S07b. Every
 * change shows the same toast with Undo.
 */
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ChevronDown, ChevronLeft, Ellipsis } from 'lucide-react-native';
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Animated, Pressable, StyleSheet, View, type ScrollViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { IconButton, ICON_STROKE } from '@/components/IconButton';
import { ItemRow } from '@/components/ItemRow';
import { ScoutBar } from '@/components/Scout';
import { Toast } from '@/components/Sheet';
import { Text } from '@/components/Text';
import { LoadError } from '@/components/LoadError';
import type { Bag, ItemLine } from '@/features/model/entities';
import { progressByOwner } from '@/features/model/progress';
import type { Store } from '@/features/store/store';
import { todayOn } from '@/features/trip-draft/dates';
import { goHomeWith, TripMenu } from '@/features/trips/TripMenu';
import { canArchive, tripSpanOf } from '@/features/trips/trips';
import { useAllPackedOpensDone } from '@/features/trips/useAllPacked';
import { archivo, color, components, iconSize, motion, radius, spacing, type } from '@/theme';

import { AddItemSheet } from './AddItemSheet';
import { byPosition } from './bags';
import { CrewRail, MiniRail } from './CrewRail';
import { deleteLine, packLine, saveLine, useTrip, type TripData } from './data';
import { ItemSheet } from './ItemSheet';
import { addedText, addToList, lineChanged, removedText, updatedText, type AddChoice } from './items';
import { TripMissing } from './TripMissing';
import {
  defaultOwner,
  FILTERS,
  filterCounts,
  groupsFor,
  leftLabel,
  nextPacked,
  ownerKey,
  ownersOf,
  packHeader,
  toastText,
  type Filter,
  type Group,
  type Owner,
} from './workspace';

type Props = { tripId: string | undefined; person?: string; filter?: Filter };

export function PackScreen({ tripId, person, filter }: Props) {
  const { state, store, replaceLines, apply, retry } = useTrip(tripId);
  const writes = useMemo<Writes | null>(
    () =>
      store && {
        pack: (line, packed) => replaceLines([packLine(store, line, packed)]),
        save: (line) => {
          apply({ lines: [line] });
          saveLine(store, line);
        },
        remove: (line) => {
          apply({ removedLines: [line.id] });
          deleteLine(store, line.id);
        },
      },
    [store, replaceLines, apply],
  );
  if (state.kind === 'missing') return <TripMissing />;
  if (state.kind === 'error') return <LoadError onRetry={retry} />;
  if (state.kind === 'loading' || !store || !writes) return <View style={styles.screen} />;
  return <Workspace store={store} data={state.data} person={person} initialFilter={filter ?? null} writes={writes} />;
}

/** What the workspace may change; each updates the screen at once and queues the write. */
type Writes = {
  pack: (line: ItemLine, packed: number) => void;
  /** Insert or replace a line (S07 edits, S07b adds, undo). */
  save: (line: ItemLine) => void;
  remove: (line: ItemLine) => void;
};

// Collapse --------------------------------------------------------------

/** The header starts to give way after 60 points and is gone by 170 (design S06b). */
const COLLAPSE_FROM = 60;
const COLLAPSE_TO = 170;
const STEPS = 10;
const smooth = (t: number) => t * t * (3 - 2 * t);
const COLLAPSE_INPUT = Array.from({ length: STEPS + 1 }, (_, i) => COLLAPSE_FROM + ((COLLAPSE_TO - COLLAPSE_FROM) * i) / STEPS);
const COLLAPSE_OUTPUT = Array.from({ length: STEPS + 1 }, (_, i) => smooth(i / STEPS));
const BAR_HEIGHT = spacing.touch + spacing['6'] - spacing['1'];
/** An added line is scrolled to about a third of the way down, under the collapsed bar. */
const REVEAL_FROM_TOP = 260;

/** The last change, for the toast and the row highlight; `packed` keeps the row under To pack (S06-3). */
type Change = { lineId: string; text: string; packed: boolean; undo: () => void };

type Open = { kind: 'item'; line: ItemLine } | { kind: 'add' } | null;

function Workspace({
  store,
  data,
  person,
  initialFilter,
  writes,
}: {
  store: Store;
  data: TripData;
  person?: string;
  initialFilter: Filter | null;
  writes: Writes;
}) {
  const insets = useSafeAreaInsets();
  const today = todayOn(new Date());
  const { trip, stops, people, lines, bags } = data;

  const owners = useMemo(() => ownersOf(trip, people, lines, today), [trip, people, lines, today]);
  const [selected, setSelected] = useState(() => defaultOwner(owners, lines, person));
  const [filter, setFilter] = useState<Filter | null>(initialFilter);
  const [change, setChange] = useState<Change | null>(null);
  const [closed, setClosed] = useState<Record<string, boolean>>({});
  const [collapsed, setCollapsed] = useState(false);
  const [open, setOpen] = useState<Open>(null);
  const [menu, setMenu] = useState(false);
  // Packing the last line of the trip opens D1 (W5-04).
  useAllPackedOpensDone(store, trip.id, trip.d1_shown_on, lines);
  // S07b shows the line it added: where the list and each category card sit, and the line to bring into view.
  const scroller = useRef<ScrollViewInstance>(null);
  const listY = useRef(0);
  const cardY = useRef(new Map<string, number>());
  const [reveal, setReveal] = useState<string | null>(null);
  const closedPref = `closed-categories/${trip.id}`;

  // Category open or closed is remembered per trip and person on this phone.
  useEffect(() => {
    let live = true;
    store.getPref<Record<string, boolean>>(closedPref).then((v) => live && v && setClosed(v));
    return () => {
      live = false;
    };
  }, [store, closedPref]);

  // The undo window: the toast and the row highlight last 5 seconds (R9).
  useEffect(() => {
    if (!change) return;
    const t = setTimeout(() => setChange(null), motion['undo-window'].duration);
    return () => clearTimeout(t);
  }, [change]);

  const progress = useMemo(() => progressByOwner(lines), [lines]);
  const owner = owners.find((o) => o.key === selected) ?? owners[0];
  const mine = progress.get(owner.key) ?? { done: 0, total: 0 };
  const counts = filterCounts(lines, owner.key);
  const recentId = change?.packed ? change.lineId : null;
  const groups = groupsFor(lines, owner.key, filter, recentId);
  const bagNames = useMemo(() => new Map(bags.map((b) => [b.id, b.name])), [bags]);
  const sortedBags = useMemo<Bag[]>(() => [...bags].sort(byPosition), [bags]);
  const ownerName = useMemo(() => new Map(owners.map((o) => [o.key, o.name])), [owners]);

  // Read through refs so `toggle` never changes and only the tapped row redraws (S06-8).
  const latest = useRef({ lines, ownerName, writes });
  useLayoutEffect(() => {
    latest.current = { lines, ownerName, writes };
  });

  // After the list has drawn the added line, scroll so it sits in the middle of the screen.
  useEffect(() => {
    if (!reveal) return;
    const t = setTimeout(() => {
      const line = latest.current.lines.find((l) => l.id === reveal);
      setReveal(null);
      if (!line) return;
      const key = `${ownerKey(line)}:${line.category}`;
      const group = groupsFor(latest.current.lines, ownerKey(line), null).find((g) => g.category === line.category);
      const y = cardY.current.get(key);
      if (!group || y === undefined) return;
      const row = group.lines.findIndex((l) => l.id === line.id);
      const top = listY.current + y + spacing.input + row * components['item-row'].height;
      scroller.current?.scrollTo({ y: Math.max(0, top - REVEAL_FROM_TOP), animated: true });
    }, motion.sheet.duration);
    return () => clearTimeout(t);
  }, [reveal]);

  const toggle = useCallback((id: string) => {
    const { lines: now, ownerName: names, writes: w } = latest.current;
    const line = now.find((l) => l.id === id);
    if (!line) return;
    const packed = nextPacked(line);
    w.pack(line, packed);
    const prev = line.packed;
    setChange({
      lineId: line.id,
      packed: packed > 0,
      text: toastText(line, packed > 0, names.get(ownerKey(line)) ?? ''),
      undo: () => {
        const current = latest.current.lines.find((l) => l.id === id);
        if (current) latest.current.writes.pack(current, prev);
      },
    });
  }, []);

  const openLine = useCallback((id: string) => {
    const line = latest.current.lines.find((l) => l.id === id);
    if (line) setOpen({ kind: 'item', line });
  }, []);

  const undo = useCallback(() => {
    change?.undo();
    setChange(null);
  }, [change]);

  // S07 closed: one toast for everything changed while it was open; Undo puts the line back as it was.
  const closeItem = (before: ItemLine) => {
    setOpen(null);
    const after = latest.current.lines.find((l) => l.id === before.id);
    if (!after || !lineChanged(before, after)) return;
    setChange({
      lineId: after.id,
      packed: false,
      text: updatedText(after, ownerName.get(ownerKey(after)) ?? ''),
      undo: () => latest.current.writes.save({ ...before, updated_at: new Date().toISOString() }),
    });
  };

  const removeItem = (line: ItemLine) => {
    setOpen(null);
    writes.remove(line);
    setChange({
      lineId: line.id,
      packed: false,
      text: removedText(line, ownerName.get(ownerKey(line)) ?? ''),
      undo: () => latest.current.writes.save(line),
    });
  };

  // S07b: close, select the owner, show the new line and the toast.
  const addItem = (choice: AddChoice) => {
    const { line, previous } = addToList(lines, choice, { householdId: trip.household_id, tripId: trip.id, updatedBy: null });
    writes.save(line);
    setOpen(null);
    setSelected(choice.owner);
    setFilter(null);
    const category = `${choice.owner}:${line.category}`;
    if (closed[category]) toggleCategory(category);
    setReveal(line.id);
    setChange({
      lineId: line.id,
      packed: false,
      text: addedText(line, previous, ownerName.get(choice.owner) ?? ''),
      undo: () => (previous ? latest.current.writes.save(previous) : latest.current.writes.remove(line)),
    });
  };

  const pick = useCallback((key: string) => {
    setSelected(key);
    setFilter(null);
  }, []);

  const toggleCategory = (key: string) => {
    const next = { ...closed, [key]: !closed[key] };
    setClosed(next);
    void store.putPref(closedPref, next).catch(() => undefined);
  };

  const [scrollY] = useState(() => new Animated.Value(0));
  const ease = scrollY.interpolate({ inputRange: COLLAPSE_INPUT, outputRange: COLLAPSE_OUTPUT, extrapolate: 'clamp' });
  const onScroll = useMemo(
    () =>
      Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], {
        useNativeDriver: true,
        listener: (e: { nativeEvent: { contentOffset: { y: number } } }) => {
          const y = e.nativeEvent.contentOffset.y;
          const half = COLLAPSE_FROM + (COLLAPSE_TO - COLLAPSE_FROM) / 2;
          setCollapsed((was) => (was ? y > half - spacing['2'] : y > half));
        },
      }),
    [scrollY],
  );

  const footer = components['scout-bar'].height + spacing['3'] * 2 + insets.bottom;
  const header = packHeader(stops, lines, today);

  return (
    <View style={styles.screen}>
      <StatusBar style="dark" />
      <Animated.ScrollView
        ref={scroller}
        onScroll={onScroll}
        scrollEventThrottle={16}
        contentContainerStyle={{ paddingTop: insets.top + spacing['3'], paddingBottom: footer + spacing['6'] + spacing.toast }}
      >
        <Animated.View
          style={[
            styles.top,
            {
              opacity: ease.interpolate({ inputRange: [0, 1], outputRange: [1, 0.4] }),
              transform: [{ translateY: ease.interpolate({ inputRange: [0, 1], outputRange: [0, spacing['3']] }) }],
            },
          ]}
        >
          <View style={styles.header}>
            <IconButton icon={ChevronLeft} label="Trip home" onPress={() => goHome(trip.id)} />
            <View style={styles.titles}>
              <Text variant="heading" numberOfLines={1} accessibilityRole="header" style={styles.title}>
                {trip.name}
              </Text>
              <Text variant="label" tone="muted" numberOfLines={1}>
                {header}
              </Text>
            </View>
            <IconButton icon={Ellipsis} label="Trip menu" onPress={() => setMenu(true)} />
          </View>
          <CrewRail owners={owners} progress={progress} selected={owner.key} onPick={pick} />
          <View style={styles.filters}>
            {FILTERS.map((f) => (
              <FilterPill
                key={f.key}
                label={f.label}
                count={counts[f.key]}
                on={filter === f.key}
                onPress={() => setFilter((cur) => (cur === f.key ? null : f.key))}
              />
            ))}
          </View>
        </Animated.View>

        <View style={styles.list} onLayout={(e) => (listY.current = e.nativeEvent.layout.y)}>
          {mine.total > 0 && mine.done === mine.total && filter === null ? <AllPacked owner={owner} /> : null}
          {groups.map((g) => {
            const key = `${owner.key}:${g.category}`;
            return (
              <CategoryCard
                key={key}
                onY={(y) => cardY.current.set(key, y)}
                group={g}
                open={!closed[key]}
                onToggle={() => toggleCategory(key)}
                owner={owner}
                bagNames={bagNames}
                recentId={change?.lineId ?? null}
                onToggleLine={toggle}
                onOpenLine={openLine}
              />
            );
          })}
          {filter !== null && groups.length === 0 ? (
            <View style={styles.empty}>
              <Text variant="small" tone="muted" style={styles.center}>
                Nothing here. Tap the filter again to see everything.
              </Text>
            </View>
          ) : null}
        </View>
      </Animated.ScrollView>

      {/* Content scrolls under the status bar, never into the clock. */}
      <View pointerEvents="none" style={[styles.statusBack, { height: insets.top }]} />

      <Animated.View
        pointerEvents={collapsed ? 'auto' : 'none'}
        accessibilityElementsHidden={!collapsed}
        importantForAccessibility={collapsed ? 'auto' : 'no-hide-descendants'}
        style={[styles.bar, { paddingTop: insets.top, height: insets.top + BAR_HEIGHT, opacity: ease }]}
      >
        <Pressable accessibilityRole="button" accessibilityLabel="Trip home" onPress={() => goHome(trip.id)} style={styles.barBack}>
          <ChevronLeft size={iconSize.regular} color={color.ink} strokeWidth={ICON_STROKE} />
        </Pressable>
        <Animated.View
          style={[
            styles.barTitle,
            { transform: [{ translateY: ease.interpolate({ inputRange: [0, 1], outputRange: [spacing['2'], 0] }) }] },
          ]}
        >
          <Text variant="heading" numberOfLines={1} style={styles.title}>
            {trip.name}
          </Text>
        </Animated.View>
        <Animated.View
          style={[
            styles.barRail,
            { transform: [{ translateX: ease.interpolate({ inputRange: [0, 1], outputRange: [spacing['4'], 0] }) }] },
          ]}
        >
          <MiniRail owners={owners} progress={progress} selected={owner.key} onPick={pick} />
        </Animated.View>
      </Animated.View>

      {change ? (
        <View style={[styles.toast, { bottom: footer + spacing['3'] }]}>
          <Toast message={change.text} onUndo={undo} />
        </View>
      ) : null}

      <View style={[styles.footer, { paddingBottom: insets.bottom + spacing['3'] }]}>
        {/* Ask Scout (S08a) is built in W8-01. */}
        <ScoutBar onAdd={() => setOpen({ kind: 'add' })} />
      </View>

      {open?.kind === 'item' ? (
        <ItemSheet
          line={open.line}
          owner={owners.find((o) => o.key === ownerKey(open.line)) ?? owner}
          bags={sortedBags}
          onChange={writes.save}
          onRemove={removeItem}
          onClose={() => closeItem(open.line)}
        />
      ) : null}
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
      {open?.kind === 'add' ? (
        <AddItemSheet
          owners={owners}
          lines={lines}
          bags={sortedBags}
          defaultOwner={owner.key}
          onAdd={addItem}
          onClose={() => setOpen(null)}
        />
      ) : null}
    </View>
  );
}

function goHome(tripId: string) {
  if (router.canGoBack()) router.back();
  else router.replace({ pathname: '/trips/[id]', params: { id: tripId } });
}

// Pieces ------------------------------------------------------------------

function FilterPill({ label, count, on, onPress }: { label: string; count: number; on: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label}, ${count}`}
      accessibilityState={{ selected: on }}
      onPress={onPress}
      style={styles.pillHit}
    >
      <View style={[styles.pill, on ? styles.pillOn : styles.pillOff]}>
        <Text variant="small" style={[styles.pillLabel, { color: on ? color.mist : color.ink }]}>
          {label}
        </Text>
        <Text variant="small" style={{ color: on ? color.mist : color.ink }}>
          {count}
        </Text>
      </View>
    </Pressable>
  );
}

function AllPacked({ owner }: { owner: Owner }) {
  return (
    <View style={styles.allPacked}>
      <Text variant="body-strong">{owner.name === 'Shared' ? 'Shared is all packed.' : `${owner.name} is all packed.`}</Text>
    </View>
  );
}

const CategoryCard = memo(function CategoryCard({
  group,
  open,
  onToggle,
  owner,
  bagNames,
  recentId,
  onToggleLine,
  onOpenLine,
  onY,
}: {
  onY: (y: number) => void;
  group: Group;
  open: boolean;
  onToggle: () => void;
  owner: Owner;
  bagNames: ReadonlyMap<string, string>;
  recentId: string | null;
  onToggleLine: (id: string) => void;
  onOpenLine: (id: string) => void;
}) {
  return (
    <View style={styles.card} onLayout={(e) => onY(e.nativeEvent.layout.y)}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${group.name}, ${leftLabel(group.left)}`}
        accessibilityState={{ expanded: open }}
        onPress={onToggle}
        style={styles.cardHeader}
      >
        <Text variant="body-strong" style={styles.flex}>
          {group.name}
        </Text>
        <Text variant="small" tone="muted">
          {leftLabel(group.left)}
        </Text>
        <View style={open ? styles.chevronOpen : undefined}>
          <ChevronDown size={iconSize.regular} color={color.muted} strokeWidth={ICON_STROKE} />
        </View>
      </Pressable>
      {open
        ? group.lines.map((l) => (
            <Row
              key={l.id}
              line={l}
              crew={owner.crew}
              bag={l.bag_id ? bagNames.get(l.bag_id) : undefined}
              highlighted={l.id === recentId}
              onToggleLine={onToggleLine}
              onOpenLine={onOpenLine}
            />
          ))
        : null}
    </View>
  );
});

const Row = memo(function Row({
  line,
  crew,
  bag,
  highlighted,
  onToggleLine,
  onOpenLine,
}: {
  line: ItemLine;
  crew: Owner['crew'];
  bag: string | undefined;
  highlighted: boolean;
  onToggleLine: (id: string) => void;
  onOpenLine: (id: string) => void;
}) {
  const onToggle = useCallback(() => onToggleLine(line.id), [onToggleLine, line.id]);
  const onPress = useCallback(() => onOpenLine(line.id), [onOpenLine, line.id]);
  return (
    <ItemRow
      name={line.name}
      crew={crew}
      need={line.need}
      packed={line.packed}
      shopping={line.shopping === 'to_buy' ? 'to-buy' : line.shopping}
      bag={bag}
      highlighted={highlighted}
      onToggle={onToggle}
      onPress={onPress}
    />
  );
});

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.mist },
  flex: { flex: 1 },
  center: { textAlign: 'center' },
  top: { paddingHorizontal: spacing['screen-edge'], gap: spacing['2'] + 2 },
  header: { minHeight: spacing.input, flexDirection: 'row', alignItems: 'center', gap: spacing['2'] + 2 },
  titles: { flex: 1, minWidth: 0, gap: 2 },
  title: { lineHeight: type.heading.fontSize },
  filters: { flexDirection: 'row', gap: spacing['2'] },
  pillHit: { minHeight: spacing.touch, justifyContent: 'center' },
  pill: {
    minHeight: spacing.touch - spacing['2'],
    paddingHorizontal: 14,
    borderRadius: radius.pill,
    borderWidth: components.chip.borderWidth,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  pillOff: { backgroundColor: color.card, borderColor: color.edge },
  pillOn: { backgroundColor: color.ink, borderColor: color.ink },
  pillLabel: { fontFamily: archivo('600') },
  list: { paddingHorizontal: spacing['screen-edge'], gap: spacing['3'], marginTop: spacing['1'] },
  card: { backgroundColor: color.card, borderRadius: radius.card, overflow: 'hidden' },
  cardHeader: {
    minHeight: spacing.input,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing['2'],
    paddingLeft: spacing['4'],
    paddingRight: spacing['3'],
  },
  chevronOpen: { transform: [{ rotate: '180deg' }] },
  empty: {
    padding: spacing['4'] + spacing['1'],
    borderRadius: radius.card,
    borderWidth: components.chip.borderWidth,
    borderColor: color.line,
  },
  allPacked: {
    backgroundColor: color.card,
    borderRadius: radius.card,
    paddingHorizontal: spacing['4'],
    paddingVertical: spacing['3'],
  },
  bar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: spacing['3'],
    backgroundColor: color.mist,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: color.line,
  },
  statusBack: { position: 'absolute', top: 0, left: 0, right: 0, backgroundColor: color.mist },
  barBack: { width: spacing.touch, height: spacing.touch, alignItems: 'center', justifyContent: 'center' },
  barTitle: { flexShrink: 1, flexGrow: 1, minWidth: 0 },
  barRail: { flexShrink: 1 },
  toast: { position: 'absolute', left: spacing['screen-edge'], right: spacing['screen-edge'] },
  footer: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingTop: spacing['3'] - 2,
    paddingHorizontal: spacing['screen-edge'],
    backgroundColor: color.mist,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: color.line,
  },
});
