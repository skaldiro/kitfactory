/**
 * S03 · Scout's questions (spec 5, S03; design/source/Clarify.dc.html), step 2
 * of 3. Built in W6-02: Scout reads the note again if it changed, then asks
 * up to 6 questions, one at a time, every one skippable. When Scout can't
 * help, the phone asks the fallback set (spec 4.1.3) without saying so. The
 * usual-weather card arrives with W6-03.
 */
import { router, useLocalSearchParams } from 'expo-router';
import { ArrowRight, ChevronLeft } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button, TextLink } from '@/components/Button';
import { IconButton } from '@/components/IconButton';
import { ScoutMark } from '@/components/Marks';
import { Assumed } from '@/components/Scout';
import { Text } from '@/components/Text';
import { FACT_WHY, skipLabel, VALUE_DETAILS } from '@/features/scout/questions';
import { useAnnounce } from '@/lib/a11y';
import { color, iconSize, radius, spacing } from '@/theme';

import type { DraftAsk, DraftQuestion } from './draftSchema';
import { useDraft } from './DraftProvider';
import { answeredRows, currentIndex, pick, skip, skipRest } from './questionsFlow';
import { askIsFresh, askQuestions, readIsFresh, readNote, scoutOf, withScout } from './scout';

export function TripQuestions({ now = () => new Date() }: { now?: () => Date }) {
  const { draft, error, update, scout } = useDraft();
  const params = useLocalSearchParams<{ change?: string }>();
  const fromReview = params.change !== undefined;
  const [editing, setEditing] = useState<number | null>(fromReview ? Number(params.change) : null);
  const [preparing, setPreparing] = useState(true);
  const started = useRef(false);
  const latest = useRef(draft);
  useEffect(() => {
    latest.current = draft;
  }, [draft]);

  // Once per visit: read the note if it changed, then ask, unless the questions still fit the trip.
  const loaded = draft !== null;
  useEffect(() => {
    if (!loaded || started.current) return;
    started.current = true;
    (async () => {
      let current = latest.current!;
      if (!readIsFresh(current)) {
        const outcome = await readNote(current, scout, now());
        if (outcome.kind === 'read') {
          current = withScout(current, (s) => ({ ...s, read: outcome.read }));
          update((d) => withScout(d, (s) => ({ ...s, read: outcome.read })));
        }
      }
      if (!askIsFresh(current, now())) {
        const { ask } = await askQuestions(current, scout, now());
        update((d) => withScout(d, (s) => ({ ...s, ask })));
      }
    })().finally(() => setPreparing(false));
  }, [loaded, scout, update, now]);

  const ask = draft ? scoutOf(draft).ask : null;
  const showing = ask && !preparing ? currentIndex(ask, editing) : null;
  const done = !!ask && !preparing && showing === null;
  useAnnounce(done ? 'That’s all I need.' : null);

  const back = () => (router.canGoBack() ? router.back() : router.replace('/trips/new'));

  if (!draft || preparing || !ask) {
    return (
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        <View style={styles.page}>
          <View style={styles.header}>
            <IconButton icon={ChevronLeft} label="Back to trip basics" onPress={back} />
          </View>
          {error ? (
            <Text tone="danger">{error.message}</Text>
          ) : (
            <View style={styles.working} accessibilityLiveRegion="polite">
              <ScoutMark size={iconSize.regular} />
              <Text variant="body-strong">I&rsquo;m reading your trip.</Text>
            </View>
          )}
        </View>
      </SafeAreaView>
    );
  }

  const change = (next: (a: DraftAsk) => DraftAsk) => update((d) => withScout(d, (s) => (s.ask ? { ...s, ask: next(s.ask) } : s)));
  const finishEdit = () => {
    setEditing(null);
    // Changing an answer from S04 returns there (spec S04: editing returns here).
    if (fromReview && router.canGoBack()) router.back();
  };
  const rows = answeredRows(draft, ask, showing);
  const total = ask.questions.length;
  const question = showing !== null ? ask.questions[showing] : null;

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <View style={styles.page}>
        <View style={styles.header}>
          <IconButton icon={ChevronLeft} label={fromReview ? 'Back to the trip review' : 'Back to trip basics'} onPress={back} />
          <Progress ask={ask} showing={showing} />
          {question && !fromReview ? (
            <TextLink label="Skip the rest" role="button" onPress={() => change(skipRest)} />
          ) : done ? (
            <Text variant="label" tone="muted">
              Done
            </Text>
          ) : null}
        </View>

        <ScrollView style={styles.flex} contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
          {rows.length > 0 ? (
            <View style={styles.answered}>
              {rows.map((row, i) => (
                <View key={row.index} style={[styles.row, i < rows.length - 1 && styles.rowLine]}>
                  <Text variant="label" tone="muted" style={styles.rowKey} numberOfLines={1}>
                    {row.key}
                  </Text>
                  <View style={styles.flex}>
                    {row.assumed ? (
                      <Assumed>{row.value}</Assumed>
                    ) : (
                      <Text variant="body-strong" numberOfLines={1}>
                        {row.value}
                      </Text>
                    )}
                  </View>
                  {row.assumed ? (
                    <Text variant="label" tone="scout-text" style={styles.plain}>
                      Assumed
                    </Text>
                  ) : null}
                  <TextLink
                    label="Change"
                    role="button"
                    accessibilityLabel={`Change ${row.key}, now ${row.value}${row.assumed ? ', assumed' : ''}`}
                    onPress={() => setEditing(row.index)}
                  />
                </View>
              ))}
            </View>
          ) : null}

          {question && showing !== null ? (
            <QuestionView
              key={showing}
              question={question}
              number={showing + 1}
              total={total}
              onPick={(value) => {
                change((a) => pick(a, showing, value));
                finishEdit();
              }}
              onSkip={() => {
                change((a) => skip(a, showing));
                finishEdit();
              }}
            />
          ) : (
            <View style={styles.doneCard}>
              <View style={styles.scoutLabel}>
                <ScoutMark size={iconSize.regular} />
                <Text variant="label" tone="scout-text">
                  Scout
                </Text>
              </View>
              <Text variant="title" accessibilityRole="header">
                That&rsquo;s all I need.
              </Text>
              <Text tone="muted">Underlined in orange means I guessed. You can change it next.</Text>
            </View>
          )}
        </ScrollView>

        {done ? (
          <View style={styles.footer}>
            <Button
              label="Review the trip"
              wide
              trailingIcon={ArrowRight}
              onPress={() => (fromReview && router.canGoBack() ? router.back() : router.push('/trips/new/review'))}
            />
          </View>
        ) : null}
      </View>
    </SafeAreaView>
  );
}

/** One segment per question: done in ink, the current one muted, the rest line (S03). */
function Progress({ ask, showing }: { ask: DraftAsk; showing: number | null }) {
  const answered = ask.questions.filter((q) => q.state !== 'open').length;
  const label = showing !== null ? `Question ${showing + 1} of ${ask.questions.length}` : 'All questions done';
  return (
    <View
      style={styles.progress}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityValue={{ min: 0, max: Math.max(1, ask.questions.length), now: answered }}
    >
      {ask.questions.map((q, i) => (
        <View
          key={i}
          style={[
            styles.segment,
            { backgroundColor: i === showing ? color.muted : q.state !== 'open' ? color.ink : color.line },
          ]}
        />
      ))}
    </View>
  );
}

function QuestionView({
  question,
  number,
  total,
  onPick,
  onSkip,
}: {
  question: DraftQuestion;
  number: number;
  total: number;
  onPick: (value: string) => void;
  onSkip: () => void;
}) {
  const why = FACT_WHY[question.fact];
  const details = VALUE_DETAILS[question.fact] ?? {};
  const odd = question.options.length % 2 === 1;
  return (
    <View style={styles.question}>
      <View style={styles.questionHead}>
        <Text variant="label" tone="muted">
          Question {number} of {total}
        </Text>
        <View style={styles.scoutLabel}>
          <ScoutMark size={iconSize.regular} />
          <Text variant="label" tone="scout-text" style={styles.flex}>
            Asking because {question.because}
          </Text>
        </View>
        <Text variant="title" accessibilityRole="header">
          {question.text}
        </Text>
        {why ? <Text tone="muted">{why}</Text> : null}
      </View>
      <View style={styles.options}>
        {question.options.map((option, i) => {
          const on = question.state === 'answered' && question.answer === option.value;
          const detail = details[option.value];
          const wide = odd && i === question.options.length - 1;
          return (
            <Pressable
              key={option.value}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              accessibilityLabel={detail ? `${option.label}. ${detail}` : option.label}
              onPress={() => onPick(option.value)}
              style={[styles.option, wide ? styles.optionWide : styles.optionHalf, on ? styles.optionOn : styles.optionOff]}
            >
              <Text variant="heading" tone={on ? 'mist' : 'ink'} numberOfLines={2}>
                {option.label}
              </Text>
              {detail ? (
                <Text variant="small" tone={on ? 'on-ink-soft' : 'muted'} numberOfLines={1}>
                  {detail}
                </Text>
              ) : null}
            </Pressable>
          );
        })}
      </View>
      <View style={styles.skip}>
        <TextLink label={skipLabel(question)} role="button" onPress={onSkip} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  safe: { flex: 1, backgroundColor: color.mist },
  page: { flex: 1, paddingHorizontal: spacing['screen-edge'], paddingTop: spacing['2'], gap: spacing['3'] },
  header: { minHeight: spacing.input, flexDirection: 'row', alignItems: 'center', gap: spacing['3'] },
  progress: { flex: 1, flexDirection: 'row', gap: spacing['1'] },
  segment: { flex: 1, height: 4, borderRadius: radius.pill },
  scroll: { gap: spacing['4'], paddingBottom: spacing['4'] },
  working: { flexDirection: 'row', alignItems: 'center', gap: spacing['2'], paddingTop: spacing['4'] },
  plain: { textTransform: 'none', letterSpacing: 0 },
  answered: { backgroundColor: color.card, borderRadius: radius.control, paddingLeft: spacing['4'], paddingRight: spacing['1'] },
  row: { minHeight: spacing.touch, flexDirection: 'row', alignItems: 'center', gap: spacing['2'] + 2 },
  rowLine: { borderBottomWidth: 1, borderBottomColor: color.divider },
  rowKey: { width: 72 },
  question: { gap: spacing['3'] + 2 },
  questionHead: { gap: spacing['2'] },
  scoutLabel: { flexDirection: 'row', alignItems: 'center', gap: spacing['2'] },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing['2'] + 2 },
  option: {
    minHeight: 88,
    borderRadius: radius.card,
    borderWidth: 1.5,
    paddingVertical: spacing['3'],
    paddingHorizontal: spacing['4'],
    justifyContent: 'flex-end',
    gap: spacing['1'],
  },
  optionHalf: { width: '48.5%', flexGrow: 1, flexBasis: '45%' },
  optionWide: { width: '100%' },
  optionOn: { backgroundColor: color.ink, borderColor: color.ink },
  optionOff: { backgroundColor: color.card, borderColor: color.edge },
  skip: { alignItems: 'center' },
  doneCard: { backgroundColor: color.card, borderRadius: radius.card, padding: spacing['4'] + spacing['1'], gap: spacing['2'] },
  footer: { paddingBottom: spacing['2'] },
});
