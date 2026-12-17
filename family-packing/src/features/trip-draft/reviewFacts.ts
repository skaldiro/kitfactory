/**
 * S04's "What Scout is using" rows (spec S04, 4.1.2): the six facts the list
 * needs, each from the most trusted place it is known (spec 4.1.1). What the
 * person said is solid; what Scout read or assumed is dashed until changed.
 */
import type { FactKey } from '../model/vocab';
import { shortPlace } from '../scout/questions';
import { ACTIVITY_LABELS, sentenceList, STAY_LABELS, TRANSPORT_LABELS } from './draft';
import type { DraftQuestion, TripDraft } from './draftSchema';
import { answerWords } from './questionsFlow';
import { keptRead, scoutOf } from './scout';

/** Where tapping the row goes: the S03 question that fills it, or S02's fields. */
export type FactTarget = { kind: 'question'; index: number } | { kind: 'basics' };

export type ReviewFact = { key: string; value: string | null; assumed: boolean; target: FactTarget };

const LAUNDRY_WORDS: Record<string, string> = { none: 'No', weekly: 'About once a week', whenever: 'Whenever we want' };
const LUGGAGE_WORDS: Record<string, string> = {
  carry_on_only: 'Carry-ons only',
  one_checked: 'One checked bag',
  checked_as_needed: 'Checked bags as needed',
};
const STYLE_WORDS: Record<string, string> = { light: 'Light', balanced: 'Balanced', ready: 'Ready' };
/** Luggage follows packing style (spec 4.1.2). */
const LUGGAGE_FOR_STYLE: Record<string, string> = { light: 'carry_on_only', balanced: 'one_checked', ready: 'checked_as_needed' };

type Known = { values: string[]; assumed: boolean; question: number | null; words?: string };

/** A fact from S03 (answer solid, skip dashed), else the note (dashed), else Scout's assumption (dashed). */
function scoutKnown(draft: TripDraft, key: FactKey): Known | null {
  const ask = scoutOf(draft).ask;
  const index = ask?.questions.findIndex((q) => q.fact === key) ?? -1;
  const q: DraftQuestion | undefined = index >= 0 ? ask!.questions[index] : undefined;
  if (q && q.state !== 'open') {
    const value = q.state === 'answered' && q.answer ? q.answer : q.skip_value;
    return { values: [value], assumed: q.state === 'skipped', question: index, words: answerWords(q) };
  }
  const read = keptRead(draft).facts.find((f) => f.key === key);
  if (read) return { values: read.value, assumed: true, question: q ? index : null };
  const assumed = ask?.assumed.find((f) => f.key === key);
  if (assumed) return { values: assumed.value, assumed: true, question: q ? index : null };
  return q ? { values: [], assumed: true, question: index } : null;
}

function laundryWords(draft: TripDraft, known: Known): string {
  if (known.words) return known.words;
  const value = known.values[0];
  if (value !== 'once') return LAUNDRY_WORDS[value] ?? value;
  const stop = draft.stops.find((s) => s.key === keptRead(draft).facts.find((f) => f.key === 'laundry')?.about?.stop_key);
  return stop ? `Once, in ${shortPlace(stop.place.trim())}` : 'Once';
}

/** S02's chips are the person's own (solid); a value only the note gave is dashed. */
function chipsOrRead<T extends string>(
  draft: TripDraft,
  chips: readonly T[],
  labels: Record<T, string>,
  keys: FactKey[],
): { value: string | null; assumed: boolean } {
  if (chips.length > 0) return { value: sentenceList(chips.map((c) => labels[c])), assumed: false };
  const read = [...new Set(keptRead(draft).facts.filter((f) => keys.includes(f.key)).flatMap((f) => f.value))] as T[];
  if (read.length === 0) return { value: null, assumed: false };
  return { value: sentenceList(read.map((v) => labels[v] ?? v)), assumed: true };
}

export function reviewFacts(draft: TripDraft): ReviewFact[] {
  const basics: FactTarget = { kind: 'basics' };
  const target = (known: Known | null): FactTarget =>
    known?.question !== null && known?.question !== undefined ? { kind: 'question', index: known.question } : basics;

  const laundry = scoutKnown(draft, 'laundry');
  const style = scoutKnown(draft, 'style');
  const luggageRead = keptRead(draft).facts.find((f) => f.key === 'luggage');
  const styleValue = style && style.values.length > 0 ? style.values[0] : null;
  const luggage = luggageRead
    ? { value: LUGGAGE_WORDS[luggageRead.value[0]] ?? null, assumed: true }
    : styleValue
      ? { value: LUGGAGE_WORDS[LUGGAGE_FOR_STYLE[styleValue]] ?? null, assumed: style!.assumed }
      : { value: null, assumed: false };

  return [
    { key: 'Getting there', ...chipsOrRead(draft, draft.getting_there, TRANSPORT_LABELS, ['getting_there', 'leg']), target: basics },
    { key: 'Staying in', ...chipsOrRead(draft, draft.staying_in, STAY_LABELS, ['staying_in', 'stay']), target: basics },
    {
      key: 'Laundry',
      value: laundry && laundry.values.length > 0 ? laundryWords(draft, laundry) : null,
      assumed: !!laundry?.assumed,
      target: target(laundry),
    },
    { key: 'Luggage', ...luggage, target: target(style) },
    { key: 'Doing', ...chipsOrRead(draft, draft.activities, ACTIVITY_LABELS, ['doing']), target: basics },
    {
      key: 'Packing style',
      value: styleValue ? (style!.words ?? STYLE_WORDS[styleValue] ?? styleValue) : null,
      assumed: !!style?.assumed,
      target: target(style),
    },
  ];
}
