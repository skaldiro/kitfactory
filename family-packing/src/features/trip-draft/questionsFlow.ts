/**
 * S03's flow as plain functions (spec S03): which question is showing, and
 * what picking, skipping, Skip the rest and Change do to the draft's questions.
 */
import { FACT_LABELS, shortPlace, valueLabel } from '../scout/questions';
import type { DraftAsk, DraftQuestion, TripDraft } from './draftSchema';

/** The question on screen: the one being changed, else the first still open; null when done. */
export function currentIndex(ask: DraftAsk, editing: number | null): number | null {
  if (editing !== null && ask.questions[editing]) return editing;
  const open = ask.questions.findIndex((q) => q.state === 'open');
  return open === -1 ? null : open;
}

function setQuestion(ask: DraftAsk, index: number, change: Partial<DraftQuestion>): DraftAsk {
  return { ...ask, questions: ask.questions.map((q, i) => (i === index ? { ...q, ...change } : q)) };
}

/** Picking an option saves it as the user's answer. */
export function pick(ask: DraftAsk, index: number, value: string): DraftAsk {
  return setQuestion(ask, index, { state: 'answered', answer: value });
}

/** Skip saves Scout's stated assumption (the skip value), dashed (spec 4.1.3). */
export function skip(ask: DraftAsk, index: number): DraftAsk {
  return setQuestion(ask, index, { state: 'skipped', answer: null });
}

/** Skip the rest: every question still open is skipped, and S03 is done. */
export function skipRest(ask: DraftAsk): DraftAsk {
  return { ...ask, questions: ask.questions.map((q) => (q.state === 'open' ? { ...q, state: 'skipped', answer: null } : q)) };
}

export type AnsweredRow = { index: number; key: string; value: string; assumed: boolean };

/** Whose or where's question it is, for rows that would otherwise read the same ("Pull-ups"). */
export function subjectName(draft: TripDraft, q: Pick<DraftQuestion, 'about'>): string | null {
  const person = draft.people.find((p) => p.key === q.about?.person_key)?.name.trim();
  if (person) return person;
  const stop = draft.stops.find((s) => s.key === q.about?.stop_key);
  return stop ? shortPlace(stop.place.trim()) : null;
}

/** The answer's words: the option chosen, or the assumption a skip saved. */
export function answerWords(q: DraftQuestion): string {
  return valueLabel(q, q.state === 'answered' && q.answer !== null ? q.answer : q.skip_value);
}

/** The answered and skipped questions above the current one, in order (S03). */
export function answeredRows(draft: TripDraft, ask: DraftAsk, showing: number | null): AnsweredRow[] {
  return ask.questions.flatMap((q, index) => {
    if (q.state === 'open' || index === showing) return [];
    const who = q.fact === 'laundry' ? null : subjectName(draft, q);
    const words = answerWords(q);
    return [{ index, key: FACT_LABELS[q.fact], value: who ? `${who} · ${words}` : words, assumed: q.state === 'skipped' }];
  });
}
