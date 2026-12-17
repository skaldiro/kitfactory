/**
 * The line-level validator for J1 (read) and J2 (ask), after the `schema`
 * step (scout-design.md, Validator). It drops what breaks a rule, counts each
 * drop by rule name, and never fails the whole answer: the Edge Function
 * decides the outcome from the counts (decision 32).
 *
 * Relative imports only: the Edge Functions import this file.
 */
import { FACTS, type DropRule, type FactKey } from '../model/vocab.ts';
import { conditionWordIn, healthWordIn } from './health.ts';
import {
  coversSame,
  fallbackQuestions,
  isKnown,
  isSafeSkip,
  MAX_QUESTIONS,
  MIN_LINES_CHANGED,
  shortPlace,
  type QuestionAbout,
} from './questions.ts';
import type { AskAnswer, AskRequest, Question, ReadAnswer, ReadRequest } from './schema.ts';

export type DropCounts = Partial<Record<DropRule, number>>;

export type Validated<A> = {
  answer: A;
  /** Lines in Scout's answer before the validator. */
  proposed: number;
  /** Lines the validator dropped, every rule counted. */
  dropped: number;
  /** Lines dropped by rules that count toward the fallback threshold (all but `duplicate`). */
  droppedForThreshold: number;
  drops: DropCounts;
  /** J2: fact keys of the questions returned, in order. */
  questionsAsked: FactKey[];
};

class Drops {
  counts: DropCounts = {};
  add(rule: DropRule): void {
    this.counts[rule] = (this.counts[rule] ?? 0) + 1;
  }
  get total(): number {
    return Object.values(this.counts).reduce((s, n) => s + (n ?? 0), 0);
  }
  get forThreshold(): number {
    return this.total - (this.counts.duplicate ?? 0);
  }
}

// Personal details Scout must never keep (spec 4.1.4) ------------------------------

const EMAIL = /[^\s@]+@[^\s@]+\.[^\s@]+/;
const PHONE = /\+?\d[\d\s().-]{7,}\d/;
const ADDRESS = /\b\d{1,6}\s+(?:[a-z]+\s+){0,3}(?:street|st|avenue|ave|road|rd|boulevard|blvd|lane|ln|drive|dr|court|ct|way)\b/i;

/** An email, a phone number or a street address. */
export function personalDetailIn(text: string): boolean {
  return EMAIL.test(text) || PHONE.test(text) || ADDRESS.test(text);
}

// J1 Read ------------------------------------------------------------------------

/**
 * J1's rules: no health condition, email, phone or address in a fact, item
 * or removal (`forbidden_fact`); people and stops only from the request
 * (`unknown_owner`, `scope`); one fact per subject (`duplicate`). Medicine
 * names stay allowed as items: "Leo needs his EpiPen" packs the EpiPen
 * (decision 39), and the condition is never kept.
 */
export function validateRead(request: ReadRequest, answer: ReadAnswer): Validated<ReadAnswer> {
  const drops = new Drops();
  const people = new Set(request.people.map((p) => p.ref));
  const stops = new Set(request.stops.map((s) => s.position));
  const okOwner = (owner: string | undefined) => owner === undefined || owner === 'shared' || people.has(owner);
  const forbidden = (text: string) => personalDetailIn(text) || conditionWordIn(text) !== null;

  const facts: ReadAnswer['facts'] = [];
  for (const f of answer.facts) {
    if (forbidden(f.evidence) || f.value.some(forbidden)) drops.add('forbidden_fact');
    else if (f.about?.person !== undefined && !people.has(f.about.person)) drops.add('unknown_owner');
    else if (f.about?.stop !== undefined && !stops.has(f.about.stop)) drops.add('scope');
    else if (facts.some((k) => coversSameRead(k, f))) drops.add('duplicate');
    else facts.push(f);
  }

  const stopAnswers: NonNullable<ReadAnswer['stops']> = [];
  for (const s of answer.stops ?? []) {
    // Trip notes resolve the stops already typed; only voice may add stops (W10-07).
    if (request.mode !== 'voice' && !stops.has(s.position)) drops.add('scope');
    else if (forbidden(s.label)) drops.add('forbidden_fact');
    else if (stopAnswers.some((k) => k.position === s.position)) drops.add('duplicate');
    else stopAnswers.push(s);
  }

  const items: NonNullable<ReadAnswer['items']> = [];
  for (const item of answer.items ?? []) {
    if (forbidden(item.name)) drops.add('forbidden_fact');
    else if (!okOwner(item.owner)) drops.add('unknown_owner');
    else if (items.some((k) => k.owner === item.owner && k.name.toLowerCase() === item.name.toLowerCase())) drops.add('duplicate');
    else items.push(item);
  }

  const removals: NonNullable<ReadAnswer['removals']> = [];
  for (const r of answer.removals ?? []) {
    if (forbidden(r.name)) drops.add('forbidden_fact');
    else if (!okOwner(r.owner)) drops.add('unknown_owner');
    else removals.push(r);
  }

  const voicePeople: NonNullable<ReadAnswer['people']> = [];
  for (const p of answer.people ?? []) {
    if (request.mode !== 'voice') drops.add('scope');
    else if (personalDetailIn(p.first_name)) drops.add('forbidden_fact');
    else voicePeople.push(p);
  }

  const proposed =
    answer.facts.length + (answer.stops?.length ?? 0) + (answer.items?.length ?? 0) + (answer.removals?.length ?? 0) + (answer.people?.length ?? 0);
  return {
    answer: {
      facts,
      ...(answer.stops ? { stops: stopAnswers } : {}),
      ...(answer.people && request.mode === 'voice' ? { people: voicePeople } : {}),
      ...(answer.items ? { items } : {}),
      ...(answer.removals ? { removals } : {}),
    },
    proposed,
    dropped: drops.total,
    droppedForThreshold: drops.forThreshold,
    drops: drops.counts,
    questionsAsked: [],
  };
}

function coversSameRead(a: { key: FactKey; about?: QuestionAbout }, b: { key: FactKey; about?: QuestionAbout }): boolean {
  if (a.key !== b.key) return false;
  // A many-valued trip fact can come twice (flying and driving); a single one can't.
  if (FACTS[a.key].scope === 'trip') return !FACTS[a.key].multi;
  return (a.about?.stop ?? null) === (b.about?.stop ?? null) && (a.about?.person ?? null) === (b.about?.person ?? null);
}

// J2 Ask -------------------------------------------------------------------------

const healthyText = (q: Question) => [q.text, q.because, ...q.options.map((o) => o.label)].every((t) => healthWordIn(t) === null);

/**
 * J2's rules (spec 4.2.2): a question about someone or somewhere not on the
 * trip (`unknown_owner`, `scope`), about a fact already known from a higher
 * source (`override`), with an unsafe skip, too little impact or health
 * wording (`bank`, `forbidden_fact`), a laundry "once" with no stop
 * (`bank`), or filling the same fact twice
 * (`duplicate`) is dropped and replaced from the fallback order. Assumed
 * facts that override a known fact are dropped. Trip names never carry
 * personal or health words; with none left, the first stop names the trip.
 */
export function validateAsk(request: AskRequest, answer: AskAnswer): Validated<AskAnswer> {
  const drops = new Drops();
  const trip = request.trip;
  const people = new Set(trip.people.map((p) => p.ref));
  const stops = new Set(trip.stops.map((s) => s.position));
  const impact = (q: Pick<Question, 'fact' | 'about'>) =>
    request.unknown_facts.find((u) => coversSame(u.key, u.about, q.fact, q.about))?.lines_changed;

  const kept: Question[] = [];
  for (const q of answer.questions) {
    const lines = impact(q);
    if (q.about?.person !== undefined && !people.has(q.about.person)) drops.add('unknown_owner');
    else if (q.about?.stop !== undefined && !stops.has(q.about.stop)) drops.add('scope');
    else if (isKnown(trip, q.fact, q.about)) drops.add('override');
    else if (!healthyText(q)) drops.add('forbidden_fact');
    else if (!isSafeSkip(q.fact, q.skip_value)) drops.add('bank');
    // Laundry "once" names the stop where the wash happens; without it the answer can't be saved as a fact.
    else if (q.fact === 'laundry' && q.about?.stop === undefined && q.options.some((o) => o.value === 'once')) drops.add('bank');
    else if (lines !== undefined && lines < MIN_LINES_CHANGED) drops.add('bank');
    else if (kept.some((k) => coversSame(k.fact, k.about, q.fact, q.about))) drops.add('duplicate');
    else kept.push(q);
  }
  // Rejected questions are replaced from the fallback order (spec 4.2.2).
  const rejected = answer.questions.length - kept.length;
  const replacements =
    rejected > 0
      ? fallbackQuestions(trip, request.unknown_facts, { max: Math.min(rejected, MAX_QUESTIONS - kept.length), skip: kept })
      : [];
  const questions = [...kept, ...replacements];

  const assumed: AskAnswer['assumed_facts'] = [];
  for (const f of answer.assumed_facts) {
    if (f.about?.person !== undefined && !people.has(f.about.person)) drops.add('unknown_owner');
    else if (f.about?.stop !== undefined && !stops.has(f.about.stop)) drops.add('scope');
    else if (isKnown(trip, f.key, f.about)) drops.add('override');
    else if (healthWordIn(f.reason) !== null || personalDetailIn(f.reason)) drops.add('forbidden_fact');
    else if (assumed.some((k) => coversSame(k.key, k.about, f.key, f.about))) drops.add('duplicate');
    else assumed.push(f);
  }

  const names = answer.trip_names.filter((n) => {
    const bad = healthWordIn(n) !== null || personalDetailIn(n);
    if (bad) drops.add('forbidden_fact');
    return !bad;
  });
  const first = [...trip.stops].sort((a, b) => a.position - b.position)[0];
  const tripNames = names.length > 0 ? names : [shortPlace(first.label).slice(0, 40)];

  return {
    answer: { questions, assumed_facts: assumed, trip_names: tripNames },
    proposed: answer.questions.length + answer.assumed_facts.length + answer.trip_names.length,
    dropped: drops.total,
    droppedForThreshold: drops.forThreshold,
    drops: drops.counts,
    questionsAsked: questions.map((q) => q.fact),
  };
}
