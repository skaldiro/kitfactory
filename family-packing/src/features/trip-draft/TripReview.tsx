/**
 * S04 · Trip ticket review (spec 5, S04; design/source/Review.dc.html), step 3
 * of 3. Built in W3-01 without Scout: the name is the first stop's place until
 * Scout names trips, usual weather arrives with W6-03, and the facts S03 asks
 * (laundry, luggage, packing style) read "Not sure" until W6-02.
 */
import { router } from 'expo-router';
import { ArrowRight, ChevronRight } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button, TextLink } from '@/components/Button';
import { Contours } from '@/components/Contours';
import { CrewAvatar } from '@/components/Crew';
import { ICON_STROKE } from '@/components/IconButton';
import { Text } from '@/components/Text';
import { ageLabel, wholeMonthsBetween } from '@/features/model/age';
import { useAnnounce } from '@/lib/a11y';
import { archivo, color, iconSize, MAX_FONT_SCALE, radius, spacing, type } from '@/theme';

import { dayLabel, daysBetween, nightsLabel, stopRange, todayOn } from './dates';
import {
  ACTIVITY_LABELS,
  STAY_LABELS,
  TRANSPORT_LABELS,
  TRIP_NAME_MAX,
  defaultTripName,
  isDated,
  sentenceList,
  tripDates,
  tripName,
} from './draft';
import { useDraft } from './DraftProvider';
import { SectionLabel, StepHeader } from './parts';

type Fact = { key: string; value: string | null; edit: boolean };

export function TripReview({ now = () => new Date() }: { now?: () => Date }) {
  const { draft, error, update, create } = useDraft();
  const [renaming, setRenaming] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  useAnnounce(problem);
  const [ticketWidth, setTicketWidth] = useState(0);

  if (!draft) {
    return (
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        <View style={styles.page}>
          <StepHeader step="New trip · step 3 of 3" />
          {error ? <Text tone="danger">{error.message}</Text> : null}
        </View>
      </SafeAreaView>
    );
  }

  const editBasics = () => router.back();
  const dates = tripDates(draft.stops);
  const today = todayOn(now());
  const ageDate = dates?.start ?? today;

  const facts: Fact[] = [
    { key: 'Getting there', value: listOf(draft.getting_there, TRANSPORT_LABELS), edit: true },
    { key: 'Staying in', value: listOf(draft.staying_in, STAY_LABELS), edit: true },
    { key: 'Laundry', value: null, edit: false },
    { key: 'Luggage', value: null, edit: false },
    { key: 'Doing', value: listOf(draft.activities, ACTIVITY_LABELS), edit: true },
    { key: 'Packing style', value: null, edit: false },
  ];
  const covered = facts.filter((f) => f.value !== null).length;

  const onCreate = () => {
    setProblem(null);
    create().then(
      (trip) => {
        // Leave the whole new-trip flow, so Back from S04b doesn't reopen the form.
        if (router.canDismiss()) router.dismissAll();
        router.replace({ pathname: '/trips/new/generating', params: { trip: trip.id } });
      },
      (e: unknown) => setProblem(e instanceof Error ? e.message : String(e)),
    );
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <View style={styles.page}>
        <StepHeader
          step="New trip · step 3 of 3"
          backLabel="Back to trip basics"
          onBack={editBasics}
          right={<TextLink label="Edit" onPress={editBasics} />}
        />
        <ScrollView style={styles.flex} contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
          <Text variant="title" accessibilityRole="header" style={styles.title}>
            Here&apos;s the trip I&apos;m packing for
          </Text>

          <View>
            <View style={styles.ticketTop} onLayout={(e) => setTicketWidth(e.nativeEvent.layout.width)}>
              {ticketWidth > 0 ? (
                <Contours width={ticketWidth} height={170} rings={[{ x: ticketWidth - 58, y: 40, scales: [0.5, 1.1, 1.8, 2.6] }]} />
              ) : null}
              <Text variant="label" tone="on-ink-label">
                Trip name · tap to rename
              </Text>
              {renaming ? (
                <TextInput maxFontSizeMultiplier={MAX_FONT_SCALE}
                  autoFocus
                  accessibilityLabel="Trip name"
                  defaultValue={tripName(draft)}
                  maxLength={TRIP_NAME_MAX}
                  returnKeyType="done"
                  selectionColor={color.flare}
                  style={[type.display, styles.nameInput]}
                  onEndEditing={(e) => {
                    const name = e.nativeEvent.text.trim();
                    update((d) => ({ ...d, name: name && name !== defaultTripName(d) ? name : null }));
                    setRenaming(false);
                  }}
                />
              ) : (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Trip name, ${tripName(draft)}`}
                  accessibilityHint="Rename the trip"
                  onPress={() => setRenaming(true)}
                >
                  <Text variant="display" tone="mist">
                    {tripName(draft)}
                  </Text>
                </Pressable>
              )}
            </View>

            <Perforation />

            <View style={styles.ticketBottom}>
              <View style={styles.ticketHead}>
                <Text variant="label" tone="muted">
                  {draft.stops.length} {draft.stops.length === 1 ? 'stop' : 'stops'}
                </Text>
                {dates ? (
                  <Text variant="small" style={styles.semibold}>
                    {dates.start === dates.end ? dayLabel(dates.start) : `${dayLabel(dates.start)} – ${dayLabel(dates.end)}`} ·{' '}
                    {nightsLabel(dates.nights)}
                  </Text>
                ) : null}
              </View>
              {draft.stops.map((stop, i) => (
                <View key={stop.key} style={styles.stopRow}>
                  <View style={styles.stopDisc}>
                    <Text variant="label" tone="mist" style={styles.plain}>
                      {i + 1}
                    </Text>
                  </View>
                  <View style={styles.flex}>
                    <Text variant="body-strong">{stop.place.trim()}</Text>
                    {isDated(stop) ? (
                      <Text variant="label" tone="muted" style={styles.plain}>
                        {stopRange(stop.start, stop.end)} · {nightsLabel(daysBetween(stop.start, stop.end))}
                      </Text>
                    ) : null}
                  </View>
                </View>
              ))}
            </View>
          </View>

          <View style={styles.card}>
            <View style={styles.cardHead}>
              <SectionLabel label={`Who's coming · ${draft.people.length}`} />
              <TextLink label="Edit" onPress={editBasics} />
            </View>
            <View style={styles.crew}>
              {draft.people.map((person) => {
                // A kid's age as it will be on the first day of the trip (spec 4.1.2).
                const months = person.kind === 'child' ? person.months + Math.max(0, wholeMonthsBetween(today, ageDate)) : null;
                return (
                  <View key={person.key} style={styles.crewMember} accessible accessibilityLabel={`${person.name}, ${ageLabel(months)}`}>
                    <CrewAvatar name={person.name} crew={person.color} size={48} />
                    <Text variant="small" style={styles.semibold} numberOfLines={1}>
                      {person.name}
                    </Text>
                    <Text variant="label" tone="muted" style={styles.plain}>
                      {ageLabel(months)}
                    </Text>
                  </View>
                );
              })}
            </View>
          </View>

          <View style={[styles.card, styles.factsCard]}>
            <View style={styles.factsHead}>
              <SectionLabel label="What Scout is using" />
              <Text variant="label" tone={covered === facts.length ? 'done' : 'muted'} style={styles.plain}>
                {covered === facts.length ? `All ${facts.length} covered` : `${covered} of ${facts.length} covered`}
              </Text>
            </View>
            {facts.map((fact) => (
              <FactRow key={fact.key} fact={fact} onPress={fact.edit ? editBasics : undefined} />
            ))}
          </View>

          {covered < facts.length ? (
            <View style={styles.legend}>
              <DashedRule width={spacing['4'] + spacing['1']} />
              <Text variant="small" tone="muted">
                Dashed means not sure yet.
              </Text>
            </View>
          ) : null}
        </ScrollView>

        <View style={styles.footer}>
          {problem ? (
            <Text variant="small" tone="danger" accessibilityRole="alert" style={styles.center}>
              {problem}
            </Text>
          ) : null}
          <Button label="Create our packing list" variant="scout" wide trailingIcon={ArrowRight} onPress={onCreate} />
        </View>
      </View>
    </SafeAreaView>
  );
}

function listOf<T extends string>(values: readonly T[], labels: Record<T, string>): string | null {
  return values.length === 0 ? null : sentenceList(values.map((v) => labels[v]));
}

function FactRow({ fact, onPress }: { fact: Fact; onPress?: () => void }) {
  const content = (
    <>
      <Text variant="small" tone="muted" style={styles.factKey}>
        {fact.key}
      </Text>
      <View style={styles.flex}>
        {fact.value ? (
          <Text variant="small" style={styles.semibold}>
            {fact.value}
          </Text>
        ) : (
          <View style={styles.unsure}>
            <Text variant="small" style={styles.semibold}>
              Not sure
            </Text>
            <DashedRule />
          </View>
        )}
      </View>
      {onPress ? <ChevronRight size={iconSize.regular} color={color.edge} strokeWidth={ICON_STROKE} /> : null}
    </>
  );
  if (!onPress) {
    return (
      <View style={styles.fact} accessible accessibilityLabel={`${fact.key}: ${fact.value ?? 'not sure yet'}`}>
        {content}
      </View>
    );
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${fact.key}: ${fact.value ?? 'not sure yet'}`}
      accessibilityHint="Change it in trip basics"
      onPress={onPress}
      style={styles.fact}
    >
      {content}
    </Pressable>
  );
}

/** A dashed flare rule: Scout isn't sure (R14). Drawn as the top edge of a dashed box, as Assumed does. */
function DashedRule({ width }: { width?: number }) {
  const weight = 2;
  return (
    <View style={{ height: weight, overflow: 'hidden', width }}>
      <View style={{ height: weight * 4, borderWidth: weight, borderStyle: 'dashed', borderColor: color.flare }} />
    </View>
  );
}

/** The tear line between the ticket's ink top and white bottom. */
function Perforation() {
  const notch = spacing['4'] + spacing['1'] + 2;
  return (
    <View style={[styles.perforation, { height: notch }]}>
      <View style={[styles.notch, { width: notch, height: notch, left: -notch / 2 }]} />
      <View style={[styles.notch, { width: notch, height: notch, right: -notch / 2 }]} />
      <View style={styles.tear}>
        <View style={styles.tearLine} />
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
  plain: { textTransform: 'none', letterSpacing: 0 },
  semibold: { fontFamily: archivo('600') },
  center: { textAlign: 'center' },
  ticketTop: {
    overflow: 'hidden',
    backgroundColor: color.ink,
    borderTopLeftRadius: radius.card,
    borderTopRightRadius: radius.card,
    paddingTop: spacing['4'] + 2,
    paddingHorizontal: spacing['4'] + spacing['1'],
    paddingBottom: spacing['4'],
    gap: spacing['2'],
  },
  nameInput: { color: color.mist, padding: 0, borderBottomWidth: 2, borderBottomColor: color['on-ink-border'] },
  perforation: { backgroundColor: color.card, overflow: 'hidden' },
  notch: { position: 'absolute', top: 0, borderRadius: radius.pill, backgroundColor: color.mist },
  tear: { position: 'absolute', left: spacing['4'] + spacing['1'], right: spacing['4'] + spacing['1'], top: 10, height: 2, overflow: 'hidden' },
  tearLine: { height: 8, borderWidth: 2, borderStyle: 'dashed', borderColor: color.line },
  ticketBottom: {
    backgroundColor: color.card,
    borderBottomLeftRadius: radius.card,
    borderBottomRightRadius: radius.card,
    paddingHorizontal: spacing['4'],
    paddingBottom: spacing['2'],
  },
  ticketHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    paddingHorizontal: spacing['1'],
    paddingBottom: spacing['2'],
    gap: spacing['2'],
  },
  stopRow: {
    minHeight: spacing.button,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing['3'],
    paddingVertical: spacing['2'] - 2,
    paddingHorizontal: spacing['1'],
    borderTopWidth: 1,
    borderTopColor: color.divider,
  },
  stopDisc: {
    width: spacing['6'],
    height: spacing['6'],
    borderRadius: radius.pill,
    backgroundColor: color.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  card: { backgroundColor: color.card, borderRadius: radius.card, paddingHorizontal: spacing['4'], paddingTop: spacing['3'], paddingBottom: spacing['3'] + 2 },
  cardHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  crew: { flexDirection: 'row', flexWrap: 'wrap', rowGap: spacing['3'] },
  crewMember: { width: '25%', alignItems: 'center', gap: spacing['1'], paddingHorizontal: spacing['1'] },
  factsCard: { paddingRight: spacing['2'], paddingBottom: spacing['2'] - 2 },
  factsHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', paddingRight: spacing['2'], paddingBottom: spacing['2'] - 2 },
  fact: {
    minHeight: spacing.input + spacing['1'],
    paddingVertical: spacing['2'] - 2,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing['3'] - 2,
    borderTopWidth: 1,
    borderTopColor: color.divider,
    paddingRight: spacing['2'] - 2,
  },
  factKey: { width: 108 },
  unsure: { alignSelf: 'flex-start', gap: 2 },
  legend: { flexDirection: 'row', alignItems: 'center', gap: spacing['2'], marginHorizontal: spacing['1'] },
  footer: { gap: spacing['2'], paddingBottom: spacing['2'] },
});
