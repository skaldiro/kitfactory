/**
 * S02 · Trip basics (spec 5, S02; design/source/Describe.dc.html). Where and
 * when, who's coming, the three chip groups and the note, in one scrolling
 * form, step 1 of 3. Built in W3-01; the "Rather just talk?" card waits for
 * W10-07 (R17). Since W6-02 Scout reads the note after 1 s of no typing and
 * shows what it caught as chips; the note itself never changes. Since W6-08
 * each stop's place is searched in the bundled place list (PlaceField).
 */
import { router, useNavigation, usePreventRemove } from 'expo-router';
import { ArrowRight, Calendar, Minus, Plus, Trash2, X } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View, type ScrollViewInstance } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/Button';
import { Chip } from '@/components/Chip';
import { Confirm } from '@/components/Confirm';
import { CrewAvatar } from '@/components/Crew';
import { Segmented, Stepper, TextField } from '@/components/Form';
import { ICON_STROKE } from '@/components/IconButton';
import { ScoutMark } from '@/components/Marks';
import { Toast } from '@/components/Sheet';
import { Text } from '@/components/Text';
import { ageLabel } from '@/features/model/age';
import { PlaceField } from '@/features/places/PlaceField';
import { ACTIVITIES, STAY_TYPES, TRANSPORT } from '@/features/model/vocab';
import { useAnnounce } from '@/lib/a11y';
import { archivo, color, iconSize, motion, radius, spacing } from '@/theme';

import { DatePickerSheet } from './DatePickerSheet';
import { dayLabel, nightsLabel, daysBetween, todayOn } from './dates';
import {
  ACTIVITY_LABELS,
  KID_MAX_MONTHS,
  NAME_MAX,
  NOTE_MAX,
  PLACE_MAX,
  STAY_LABELS,
  STOPS_MAX,
  TRANSPORT_LABELS,
  blankPerson,
  blankStop,
  isDated,
  missingForContinue,
  older,
  setStopDates,
  setStopPick,
  setStopText,
  tripCountries,
  tripDates,
  younger,
  type DraftPerson,
  type TripDraft,
} from './draft';
import { caughtChips } from './caught';
import { useDraft } from './DraftProvider';
import { QuietButton, Section, StepHeader } from './parts';
import { readNote, shouldReadWhileTyping, withScout } from './scout';

/** Scout reads the note after this long without typing (spec S02). */
export const READ_PAUSE_MS = 1000;

type ReadStatus = 'idle' | 'reading' | 'offline';

/**
 * Reads the note with Scout after a pause in typing, once enough of it
 * changed. A reading that comes back after more typing still applies: the
 * next pause reads again.
 */
function useNoteReader(now: () => Date): ReadStatus {
  const { draft, update, scout } = useDraft();
  const [status, setStatus] = useState<ReadStatus>('idle');
  const latest = useRef(draft);
  // Declared before the reading effect, so it runs first after each render.
  useEffect(() => {
    latest.current = draft;
  }, [draft]);
  const busy = useRef(false);
  const note = draft?.note;

  useEffect(() => {
    const current = latest.current;
    if (!current || busy.current || !shouldReadWhileTyping(current)) return;
    const timer = setTimeout(() => {
      const reading = latest.current;
      if (!reading || busy.current) return;
      busy.current = true;
      setStatus('reading');
      readNote(reading, scout, now())
        .then((outcome) => {
          if (outcome.kind === 'read') update((d) => withScout(d, (s) => ({ ...s, read: outcome.read })));
          setStatus(outcome.kind === 'not_read' && outcome.why === 'offline' ? 'offline' : 'idle');
        })
        .finally(() => {
          busy.current = false;
        });
    }, READ_PAUSE_MS);
    return () => clearTimeout(timer);
  }, [note, scout, update, now]);

  return status;
}

type Undo = { message: string; previous: TripDraft };

export function TripBasics({ now = () => new Date() }: { now?: () => Date }) {
  const { draft, error, update, discard, created } = useDraft();
  const reading = useNoteReader(now);
  const navigation = useNavigation();
  const [picking, setPicking] = useState<number | null>(null);
  const [missing, setMissing] = useState<string | null>(null);
  const [undo, setUndo] = useState<Undo | null>(null);
  type LeaveAction = Parameters<typeof navigation.dispatch>[0];
  // The back the parent tried, while C1 asks; then the same back, once confirmed.
  const [leaving, setLeaving] = useState<LeaveAction | null>(null);
  const [exit, setExit] = useState<LeaveAction | null>(null);
  const today = todayOn(now());
  const scroll = useRef<ScrollViewInstance>(null);
  // A place field moves to the top of the form, so its suggestions show above the keyboard.
  const reveal = (field: React.ComponentRef<typeof View>) => {
    const content = scroll.current?.getInnerViewRef();
    if (!content) return;
    field.measureLayout(content, (_x, y) => scroll.current?.scrollTo({ y: Math.max(0, y - spacing['4']), animated: true }));
  };

  // Back with any input asks first (R12, S02-6).
  usePreventRemove(!!draft?.touched && !created && !exit, ({ data }) => {
    setLeaving(data.action);
  });

  // Replays the back only after the render that turned the guard off,
  // or the guard would stop it again and reopen C1.
  useEffect(() => {
    if (exit) navigation.dispatch(exit);
  }, [exit, navigation]);

  // The undo window (R9): 5 seconds, then the removal stands.
  useEffect(() => {
    if (!undo) return;
    const timer = setTimeout(() => setUndo(null), motion['undo-window'].duration);
    return () => clearTimeout(timer);
  }, [undo]);

  // Once everything is filled in, the "what's missing" line goes away.
  const stillMissing = draft ? missingForContinue(draft) : null;
  const shownMissing = missing && stillMissing ? stillMissing : null;
  useAnnounce(shownMissing);

  if (!draft) {
    return (
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        <View style={styles.page}>
          <StepHeader step="New trip · step 1 of 3" />
          {error ? <Text tone="danger">{error.message}</Text> : null}
        </View>
      </SafeAreaView>
    );
  }

  const remove = (message: string, change: (d: TripDraft) => TripDraft) => {
    setUndo({ message, previous: draft });
    update(change);
  };

  const dates = tripDates(draft.stops);
  const people = draft.people.length;

  const onContinue = () => {
    if (stillMissing) {
      setMissing(stillMissing);
      return;
    }
    // S03 reads the note again if it changed since the last reading, then asks.
    router.push('/trips/new/questions');
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <KeyboardAvoidingView style={styles.page} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <StepHeader step="New trip · step 1 of 3" />
        <ScrollView
          ref={scroll}
          style={styles.flex}
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <Text variant="title" accessibilityRole="header" style={styles.title}>
            Tell me about your trip
          </Text>

          <Section label="Where and when" aside={dates ? `${dates.span} · ${nightsLabel(dates.nights)}` : undefined}>
            <View>
              {draft.stops.map((stop, i) => {
                const last = i === draft.stops.length - 1;
                const dated = isDated(stop);
                return (
                  <View key={stop.key} style={styles.stopRow}>
                    <View style={styles.rail} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                      <View style={styles.stopDisc}>
                        <Text variant="label" tone="mist" style={styles.stopNumber}>
                          {i + 1}
                        </Text>
                      </View>
                      <View style={[styles.railLine, { backgroundColor: last ? 'transparent' : color.line }]} />
                    </View>
                    <View style={styles.stopBody}>
                      <PlaceField
                        index={i}
                        text={stop.place}
                        pick={stop.pick}
                        tripCountries={tripCountries(draft, i)}
                        maxLength={PLACE_MAX}
                        onText={(text) => update((d) => setStopText(d, i, text))}
                        onPick={(text, pick) => update((d) => setStopPick(d, i, text, pick))}
                        onReveal={reveal}
                        trailing={
                          <RemoveButton
                            label={`Remove stop ${i + 1}`}
                            disabled={draft.stops.length === 1}
                            onPress={() =>
                              remove(`Removed ${stop.place.trim() || `stop ${i + 1}`}`, (d) => ({
                                ...d,
                                stops: d.stops.filter((_, j) => j !== i),
                              }))
                            }
                          />
                        }
                      />
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={
                          dated
                            ? `Dates for stop ${i + 1}: ${dayLabel(stop.start)} to ${dayLabel(stop.end)}, ${nightsLabel(daysBetween(stop.start, stop.end))}`
                            : `Add dates for stop ${i + 1}`
                        }
                        onPress={() => setPicking(i)}
                        style={[styles.dateButton, dated ? styles.dateSet : styles.dateEmpty]}
                      >
                        <Calendar size={iconSize.regular} color={color.ink} strokeWidth={ICON_STROKE} />
                        <Text variant="small" style={[styles.flex, styles.semibold]}>
                          {dated ? `${dayLabel(stop.start)} → ${dayLabel(stop.end)}` : 'Add dates for this stop'}
                        </Text>
                        {dated ? (
                          <Text variant="label" tone="muted" style={styles.plain}>
                            {nightsLabel(daysBetween(stop.start, stop.end))}
                          </Text>
                        ) : null}
                      </Pressable>
                    </View>
                  </View>
                );
              })}
            </View>
            {draft.stops.length < STOPS_MAX ? (
              <QuietButton
                label="Add a stop"
                icon={Plus}
                onPress={() => update((d) => ({ ...d, stops: [...d.stops, blankStop(d.stops[d.stops.length - 1])] }))}
              />
            ) : null}
            <Text variant="label" tone="muted" style={styles.plain}>
              Each stop gets its own dates, so Scout packs for the weather there.
            </Text>
          </Section>

          <Section label="Who's coming" aside={`${people} ${people === 1 ? 'person' : 'people'}`} gap={spacing['2']}>
            {draft.people.map((person, i) => (
              <PersonRow
                key={person.key}
                person={person}
                index={i}
                onChange={(change) =>
                  update((d) => ({ ...d, people: d.people.map((p) => (p.key === person.key ? change(p) : p)) }))
                }
                onRemove={() =>
                  remove(`Removed ${person.name.trim() || `person ${i + 1}`}`, (d) => ({
                    ...d,
                    people: d.people.filter((p) => p.key !== person.key),
                  }))
                }
              />
            ))}
            <QuietButton
              label="Add someone"
              icon={Plus}
              onPress={() => update((d) => ({ ...d, people: [...d.people, blankPerson(d.people)] }))}
            />
          </Section>

          <View style={[styles.card, styles.groups]}>
            <ChipGroup
              title="Getting there"
              hint="Pick all"
              values={TRANSPORT}
              labels={TRANSPORT_LABELS}
              selected={draft.getting_there}
              onToggle={(v) => update((d) => ({ ...d, getting_there: toggle(d.getting_there, v) }))}
            />
            <ChipGroup
              title="Staying in"
              hint="Pick all"
              values={STAY_TYPES}
              labels={STAY_LABELS}
              selected={draft.staying_in}
              onToggle={(v) => update((d) => ({ ...d, staying_in: toggle(d.staying_in, v) }))}
            />
            <ChipGroup
              title="What you'll do"
              hint="Pick any"
              values={ACTIVITIES}
              labels={ACTIVITY_LABELS}
              selected={draft.activities}
              onToggle={(v) => update((d) => ({ ...d, activities: toggle(d.activities, v) }))}
            />
          </View>

          <Section label="Anything else?" gap={spacing['2']}>
            <TextField
              bare
              multiline
              accessibilityLabel="Anything else?"
              accessibilityHint="Skip health details. Just list what to pack, like EpiPen."
              placeholder="Laundry, naps, a wedding, gear you rent there."
              maxLength={NOTE_MAX}
              value={draft.note}
              onChangeText={(note) => update((d) => ({ ...d, note }))}
            />
            <Text variant="label" tone="muted" style={styles.plain}>
              Skip health details. Just list what to pack, like &lsquo;EpiPen&rsquo;.
            </Text>
            <ScoutCaught
              draft={draft}
              status={reading}
              onRemove={(id, label) =>
                remove(`Removed ${label}`, (d) => withScout(d, (s) => ({ ...s, dismissed: [...s.dismissed, id] })))
              }
            />
          </Section>
        </ScrollView>

        <View style={styles.footer}>
          {shownMissing ? (
            <Text tone="danger" variant="small" accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.center}>
              {shownMissing}
            </Text>
          ) : null}
          {undo ? (
            <Toast
              message={undo.message}
              onUndo={() => {
                const previous = undo.previous;
                update(() => previous);
                setUndo(null);
              }}
            />
          ) : (
            <Button
              label="Continue"
              wide
              trailingIcon={ArrowRight}
              inactive={!!stillMissing}
              accessibilityHint={stillMissing ?? undefined}
              onPress={onContinue}
            />
          )}
        </View>
      </KeyboardAvoidingView>

      {picking !== null && draft.stops[picking] ? (
        <DatePickerSheet
          draft={draft}
          index={picking}
          today={today}
          onClose={() => setPicking(null)}
          onSet={(start, end) => {
            update((d) => setStopDates(d, picking, start, end));
            setPicking(null);
          }}
        />
      ) : null}

      <Confirm
        visible={leaving !== null}
        icon={Trash2}
        title="Discard this trip?"
        body="What you've entered so far will be lost."
        go="Discard"
        back="Keep editing"
        onBack={() => setLeaving(null)}
        onGo={() => {
          const action = leaving;
          setLeaving(null);
          void discard().finally(() => setExit(action));
        }}
      />
    </SafeAreaView>
  );
}

/**
 * What Scout read from the note, as dark chips under a Scout caught label.
 * One tap removes a chip and tells Scout to ignore it; the note stays as typed.
 */
function ScoutCaught({ draft, status, onRemove }: { draft: TripDraft; status: ReadStatus; onRemove: (id: string, label: string) => void }) {
  const chips = caughtChips(draft);
  if (status === 'offline' && draft.note.trim()) {
    return (
      <View style={styles.caught}>
        <Text variant="small" tone="muted">
          Scout will read this when you&rsquo;re back online.
        </Text>
      </View>
    );
  }
  if (chips.length === 0) return null;
  return (
    <View style={styles.caught}>
      <View style={styles.caughtLabel}>
        <ScoutMark size={iconSize.regular} />
        <Text variant="label" tone="scout-text">
          Scout caught
        </Text>
      </View>
      <View style={styles.caughtChips}>
        {chips.map((chip) => (
          <Pressable
            key={chip.id}
            accessibilityRole="button"
            accessibilityLabel={`Scout caught: ${chip.label}`}
            accessibilityHint="Removes it, and Scout ignores it"
            hitSlop={{ top: 8, bottom: 8, left: 2, right: 2 }}
            onPress={() => onRemove(chip.id, chip.label)}
            style={styles.caughtChip}
          >
            <Text variant="label" tone="mist" style={styles.plain}>
              {chip.label}
            </Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

function toggle<T>(list: readonly T[], value: T): T[] {
  return list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
}

function RemoveButton({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={styles.remove}
    >
      <X size={iconSize.regular} color={disabled ? color.line : color.muted} strokeWidth={ICON_STROKE} />
    </Pressable>
  );
}

function PersonRow({
  person,
  index,
  onChange,
  onRemove,
}: {
  person: DraftPerson;
  index: number;
  onChange: (change: (p: DraftPerson) => DraftPerson) => void;
  onRemove: () => void;
}) {
  const who = person.name.trim() || `person ${index + 1}`;
  const age = ageLabel(person.months);
  return (
    <View style={styles.person}>
      <View style={styles.inline}>
        <CrewAvatar name={person.name.trim() || '?'} crew={person.color} size={40} />
        <View style={styles.flex}>
          <TextField
            accessibilityLabel={`Name of person ${index + 1}`}
            placeholder="Name"
            value={person.name}
            maxLength={NAME_MAX}
            autoCapitalize="words"
            autoCorrect={false}
            textContentType="givenName"
            returnKeyType="done"
            onChangeText={(name) => onChange((p) => ({ ...p, name }))}
          />
        </View>
        <RemoveButton label={`Remove ${person.name.trim() || 'this person'}`} onPress={onRemove} />
      </View>
      <View style={styles.personControls}>
        <Segmented
          label={`${who}: adult or kid`}
          value={person.kind}
          options={[
            { value: 'adult', label: 'Adult' },
            { value: 'child', label: 'Kid' },
          ]}
          onChange={(kind) => onChange((p) => ({ ...p, kind }))}
        />
        {person.kind === 'child' ? (
          <Stepper
            label={`Age of ${who}`}
            value={age}
            canMinus={person.months > 0}
            canPlus={person.months < KID_MAX_MONTHS}
            minusLabel={`Younger, ${who} is ${age}`}
            plusLabel={`Older, ${who} is ${age}`}
            minusIcon={Minus}
            plusIcon={Plus}
            onMinus={() => onChange((p) => ({ ...p, months: younger(p.months) }))}
            onPlus={() => onChange((p) => ({ ...p, months: older(p.months) }))}
          />
        ) : null}
      </View>
    </View>
  );
}

function ChipGroup<T extends string>({
  title,
  hint,
  values,
  labels,
  selected,
  onToggle,
}: {
  title: string;
  hint: string;
  values: readonly T[];
  labels: Record<T, string>;
  selected: readonly T[];
  onToggle: (value: T) => void;
}) {
  return (
    <View style={styles.group}>
      <View style={styles.groupHead}>
        <Text variant="label" tone="muted" accessibilityRole="header">
          {title}
        </Text>
        <Text variant="label" tone="muted" style={styles.plain}>
          {hint}
        </Text>
      </View>
      <View style={styles.chips}>
        {values.map((value) => (
          <Chip key={value} label={labels[value]} selected={selected.includes(value)} onPress={() => onToggle(value)} />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  safe: { flex: 1, backgroundColor: color.mist },
  page: { flex: 1, paddingHorizontal: spacing['screen-edge'], paddingTop: spacing['2'], gap: spacing['3'] },
  scroll: { gap: spacing['3'], paddingBottom: spacing['4'] },
  title: { paddingHorizontal: spacing['1'] },
  card: { backgroundColor: color.card, borderRadius: radius.card, padding: spacing['4'] },
  plain: { textTransform: 'none', letterSpacing: 0 },
  semibold: { fontFamily: archivo('600') },
  center: { textAlign: 'center' },
  inline: { flexDirection: 'row', alignItems: 'center', gap: spacing['1'] },
  stopRow: { flexDirection: 'row', gap: spacing['3'] },
  rail: { width: spacing['4'] + spacing['1'], alignItems: 'center' },
  stopDisc: {
    marginTop: spacing['3'] + 2,
    width: spacing['4'] + spacing['1'],
    height: spacing['4'] + spacing['1'],
    borderRadius: radius.pill,
    backgroundColor: color.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stopNumber: { letterSpacing: 0 },
  railLine: { flex: 1, width: 2, marginVertical: spacing['1'] },
  stopBody: { flex: 1, paddingBottom: spacing['3'], gap: spacing['2'] - 2 },
  dateButton: {
    minHeight: spacing.touch,
    marginRight: spacing.input,
    borderRadius: radius.control,
    borderWidth: 1.5,
    paddingHorizontal: spacing['3'],
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing['2'],
  },
  dateSet: { backgroundColor: color.mist, borderColor: color.mist },
  dateEmpty: { backgroundColor: color.card, borderColor: color.edge, borderStyle: 'dashed' },
  remove: { width: spacing.touch, height: spacing.touch, alignItems: 'center', justifyContent: 'center' },
  person: {
    paddingTop: spacing['1'],
    paddingBottom: spacing['3'],
    borderBottomWidth: 1,
    borderBottomColor: color.divider,
    gap: spacing['2'],
  },
  personControls: { paddingLeft: spacing.input, flexDirection: 'row', alignItems: 'center', gap: spacing['2'], flexWrap: 'wrap' },
  groups: { gap: spacing['4'] },
  group: { gap: spacing['2'] },
  groupHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing['2'] },
  footer: { gap: spacing['2'], paddingBottom: spacing['2'] },
  caught: { paddingTop: spacing['2'] + 2, borderTopWidth: 1, borderTopColor: color.divider, gap: spacing['2'] },
  caughtLabel: { flexDirection: 'row', alignItems: 'center', gap: spacing['1'] + 2 },
  caughtChips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing['1'] + 2 },
  caughtChip: {
    height: 28,
    paddingHorizontal: spacing['2'] + 2,
    borderRadius: radius.tag,
    backgroundColor: color.ink,
    justifyContent: 'center',
  },
});
