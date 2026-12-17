import { createStore, memoryBackend } from '../store/store';
import type { ScoutCall, ScoutCallResult } from '../scout/client';
import { isSafeSkip } from '../scout/questions';
import type { AskAnswer, ReadAnswer } from '../scout/schema';
import { caughtChips } from './caught';
import { createTripFromDraft, tripName } from './draft';
import type { DraftAsk, TripDraft } from './draftSchema';
import { DRAFT_NOW, readyDraft } from './fixtures';
import { answeredRows, currentIndex, pick, skip, skipRest } from './questionsFlow';
import { reviewFacts } from './reviewFacts';
import {
  askQuestions,
  changedChars,
  factChipId,
  readFromAnswer,
  readIsFresh,
  readRequestFor,
  shouldReadWhileTyping,
  tripSummaryFor,
  unknownFactsFor,
  withScout,
} from './scout';

const RUN = '5c000000-0000-4000-8000-0000000000aa';
const FLORENCE = '11111111-2222-4333-8444-555555555555';
const IVY = '66666666-7777-4888-8999-aaaaaaaaaaaa';

const washer: ReadAnswer = {
  facts: [{ key: 'laundry', value: ['once'], about: { stop: 2 }, evidence: 'Florence apartment has a washer' }],
  stops: [
    { position: 1, place_text: 'Rome', label: 'Rome, Italy', country: 'IT', lat: 41.9, lon: 12.5, confidence: 'high' },
    { position: 2, place_text: 'Florence', label: 'Florence, Italy', country: 'IT', lat: 43.77, lon: 11.25, confidence: 'low' },
  ],
  items: [{ owner: 'p3', name: 'bunny', need: 1 }],
};

function readDraft(): TripDraft {
  const draft = readyDraft();
  return withScout(draft, (s) => ({ ...s, read: readFromAnswer(draft, washer, RUN) }));
}

function respond(answer: AskAnswer | null, outcome: 'ok' | 'fallback' = 'ok'): ScoutCallResult<AskAnswer> {
  return {
    kind: 'response',
    response: {
      schema_version: 1,
      job: 'ask',
      run_id: RUN,
      outcome,
      reason: outcome === 'fallback' ? 'timeout' : null,
      lines_dropped: 0,
      answer,
    },
  };
}

const fakeCall = (ask: ScoutCallResult<AskAnswer>): ScoutCall => ({
  read: async () => ({ kind: 'unavailable', why: 'offline' }),
  ask: async () => ask,
});

describe('J1 read on S02', () => {
  it('sends refs and stop positions, and reads the places with no note', () => {
    const draft = { ...readyDraft(), note: '  ' };
    const request = readRequestFor(draft, DRAFT_NOW);
    expect(request.text).toBe('No note.');
    expect(request.people.map((p) => [p.ref, p.first_name, p.age_band])).toEqual([
      ['p1', 'Nadia', 'adult'],
      ['p2', 'Sam', 'adult'],
      ['p3', 'Ivy', '3to5'],
    ]);
    expect(request.stops).toEqual([
      { position: 1, place_text: 'Rome' },
      { position: 2, place_text: 'Florence' },
    ]);
  });

  it('keeps the reading in draft keys, with places only when Scout is sure', () => {
    const read = readDraft().scout!.read!;
    expect(read.facts).toEqual([{ key: 'laundry', value: ['once'], about: { stop_key: FLORENCE }, evidence: 'Florence apartment has a washer' }]);
    expect(read.places.map((p) => p.label)).toEqual(['Rome, Italy']);
    expect(read.items).toEqual([{ owner_key: IVY, name: 'bunny', category: null, need: 1 }]);
  });

  it('shows Scout caught chips, and a removed chip stays gone (S02-4)', () => {
    const draft = readDraft();
    expect(caughtChips(draft).map((c) => c.label)).toEqual(['Laundry in Florence', 'Bunny for Ivy']);
    const removed = withScout(draft, (s) => ({ ...s, dismissed: [factChipId(s.read!.facts[0])] }));
    expect(caughtChips(removed).map((c) => c.label)).toEqual(['Bunny for Ivy']);
    expect(removed.note).toBe(draft.note);
  });

  it('reads again only after enough of the note changed', () => {
    const draft = readDraft();
    expect(readIsFresh(draft)).toBe(true);
    expect(readIsFresh({ ...draft, note: `${draft.note} Ivy naps.` })).toBe(false);
    expect(shouldReadWhileTyping({ ...draft, note: `${draft.note} Ok.` })).toBe(false);
    expect(shouldReadWhileTyping({ ...draft, note: `${draft.note} Ivy naps in the stroller.` })).toBe(true);
    expect(changedChars('the apartment', 'the big apartment')).toBe(4);
  });
});

describe('J2 ask on S03', () => {
  it('sends S02 chips as the user’s facts and the reading as read', () => {
    const summary = tripSummaryFor(readDraft(), DRAFT_NOW);
    expect(summary.nights).toBe(6);
    expect(summary.stops[0]).toMatchObject({ position: 1, label: 'Rome, Italy', country: 'IT' });
    expect(summary.facts).toEqual([
      { key: 'getting_there', value: ['flying', 'train'], source: 'user' },
      { key: 'staying_in', value: ['hotel'], source: 'user' },
      { key: 'doing', value: ['sightseeing', 'museums'], source: 'user' },
      { key: 'laundry', value: ['once'], about: { stop: 2 }, source: 'read' },
    ]);
  });

  it('never lists a fact the note already gave, and counts what each changes', () => {
    const unknown = unknownFactsFor(readDraft(), tripSummaryFor(readDraft(), DRAFT_NOW), DRAFT_NOW);
    expect(unknown.some((u) => u.key === 'laundry')).toBe(false);
    const pullUps = unknown.find((u) => u.key === 'pull_ups');
    expect(pullUps?.about).toEqual({ person: 'p3' });
    for (const u of unknown) expect(Number.isInteger(u.lines_changed)).toBe(true);
    const withoutNote = unknownFactsFor(readyDraft(), tripSummaryFor(readyDraft(), DRAFT_NOW), DRAFT_NOW);
    expect(withoutNote.find((u) => u.key === 'laundry')?.lines_changed).toBeGreaterThanOrEqual(2);
  });

  it('keeps Scout’s questions, assumptions and names in draft keys', async () => {
    const answer: AskAnswer = {
      questions: [
        {
          fact: 'pull_ups',
          about: { person: 'p3' },
          because: 'Ivy is 3',
          text: 'Does Ivy still need pull-ups?',
          options: [
            { label: 'Nights only', value: 'nights' },
            { label: 'Not anymore', value: 'no' },
          ],
          skip_value: 'nights',
        },
      ],
      assumed_facts: [{ key: 'style', value: ['balanced'], reason: 'Most families pack balanced' }],
      trip_names: ['Italy', 'Rome to Florence'],
    };
    const { ask, why } = await askQuestions(readDraft(), fakeCall(respond(answer)), DRAFT_NOW);
    expect(why).toBeNull();
    expect(ask).toMatchObject({ source: 'scout', run_id: RUN, trip_names: ['Italy', 'Rome to Florence'] });
    expect(ask.questions[0]).toMatchObject({ fact: 'pull_ups', about: { person_key: IVY }, state: 'open', answer: null });
  });

  it('asks the fallback set when Scout can’t help, and keeps earlier answers (S03-5)', async () => {
    const { ask, why } = await askQuestions(readyDraft(), fakeCall({ kind: 'unavailable', why: 'offline' }), DRAFT_NOW);
    expect(why).toBe('offline');
    expect(ask.source).toBe('fallback');
    expect(ask.questions.length).toBeGreaterThan(0);
    expect(ask.questions.length).toBeLessThanOrEqual(6);
    // The bank's questions pass the contract (questions.test.ts); here, in draft keys, each keeps a safe skip.
    for (const q of ask.questions) {
      expect(q.options.length).toBeGreaterThanOrEqual(2);
      expect(isSafeSkip(q.fact, q.skip_value)).toBe(true);
    }
    const answered = withScout(readyDraft(), (s) => ({ ...s, ask: pick(ask, 0, ask.questions[0].options[1].value) }));
    const again = await askQuestions(answered, fakeCall(respond(null, 'fallback')), DRAFT_NOW);
    expect(again.ask.questions[0]).toMatchObject({ state: 'answered', answer: ask.questions[0].options[1].value });
  });
});

describe('S03 flow', () => {
  const ask = (): DraftAsk => ({
    basis: 'x',
    run_id: null,
    source: 'scout',
    questions: ['pull_ups', 'laundry', 'style'].map((fact) => ({
      fact: fact as 'pull_ups',
      ...(fact === 'pull_ups' ? { about: { person_key: IVY } } : {}),
      because: 'because',
      text: `About ${fact}?`,
      options: fact === 'pull_ups' ? [{ label: 'Nights only', value: 'nights' }, { label: 'Not anymore', value: 'no' }] : fact === 'laundry' ? [{ label: 'No', value: 'none' }, { label: 'About once a week', value: 'weekly' }] : [{ label: 'Light', value: 'light' }, { label: 'Balanced', value: 'balanced' }],
      skip_value: fact === 'pull_ups' ? 'nights' : fact === 'laundry' ? 'none' : 'balanced',
      state: 'open' as const,
      answer: null,
    })),
    assumed: [],
    trip_names: [],
  });

  it('asks one at a time; skip saves the assumption; Skip the rest finishes (S03-2, S03-6)', () => {
    let a = ask();
    expect(currentIndex(a, null)).toBe(0);
    a = skip(a, 0);
    expect(currentIndex(a, null)).toBe(1);
    a = skipRest(a);
    expect(currentIndex(a, null)).toBeNull();
    expect(a.questions.map((q) => q.state)).toEqual(['skipped', 'skipped', 'skipped']);
    const rows = answeredRows(readyDraft(), a, null);
    expect(rows[0]).toEqual({ index: 0, key: 'Pull-ups', value: 'Ivy · Nights only', assumed: true });
  });

  it('Change returns to the question with the answer kept (S03-3)', () => {
    let a = pick(ask(), 0, 'no');
    a = pick(a, 1, 'weekly');
    expect(currentIndex(a, 0)).toBe(0);
    expect(answeredRows(readyDraft(), a, 0).map((r) => r.index)).toEqual([1]);
    a = pick(a, 0, 'nights');
    expect(a.questions[0]).toMatchObject({ state: 'answered', answer: 'nights' });
    expect(a.questions[1].answer).toBe('weekly');
  });

  it('shows answers solid and guesses dashed on S04 (S04-2)', () => {
    const a = skip(pick(ask(), 2, 'light'), 1);
    const draft = withScout(readyDraft(), (s) => ({ ...s, ask: a }));
    const facts = Object.fromEntries(reviewFacts(draft).map((f) => [f.key, f]));
    expect(facts.Laundry).toMatchObject({ value: 'No', assumed: true, target: { kind: 'question', index: 1 } });
    expect(facts['Packing style']).toMatchObject({ value: 'Light', assumed: false });
    expect(facts.Luggage).toMatchObject({ value: 'Carry-ons only', assumed: false });
    expect(facts['Getting there']).toMatchObject({ value: 'Flying and train', assumed: false });
  });

  it('reads laundry from the note as Scout’s guess', () => {
    const facts = Object.fromEntries(reviewFacts(readDraft()).map((f) => [f.key, f]));
    expect(facts.Laundry).toMatchObject({ value: 'Once, in Florence', assumed: true });
  });
});

describe('creating the trip with what Scout read and asked', () => {
  it('saves facts, answers, places, note items and Scout’s name', async () => {
    const store = createStore(memoryBackend());
    let draft = readDraft();
    const { ask } = await askQuestions(draft, fakeCall({ kind: 'unavailable', why: 'offline' }), DRAFT_NOW);
    const answered = skip(pick(ask, 0, ask.questions[0].options[0].value), 1);
    draft = withScout(draft, (s) => ({ ...s, ask: { ...answered, trip_names: ['Italy'] } }));
    expect(tripName(draft)).toBe('Italy');

    const trip = await createTripFromDraft(store, draft, DRAFT_NOW);
    expect(trip).toMatchObject({ name: 'Italy', name_source: 'scout' });
    expect(trip.facts.find((f) => f.key === 'laundry')).toMatchObject({ source: 'read', about: { stop: 2 } });
    expect(trip.answers[0]).toMatchObject({ option: ask.questions[0].options[0].value, assumed: false, source: 'fallback' });
    expect(trip.answers[1]).toMatchObject({ option: null, assumed: true });
    expect(trip.facts.some((f) => f.source === 'assumed' && f.key === ask.questions[1].fact)).toBe(true);
    const ivy = (await store.list('people', (p) => p.first_name === 'Ivy'))[0];
    expect(trip.answers.find((a) => a.fact === 'pull_ups')?.about).toEqual({ person_id: ivy.id });

    const stops = await store.list('stops', (s) => s.trip_id === trip.id);
    expect(stops.find((s) => s.position === 1)?.place).toMatchObject({ country: 'IT', resolved_by: 'read' });
    expect(stops.find((s) => s.position === 2)?.place).toBeNull();
    const lines = await store.list('item_lines', (l) => l.trip_id === trip.id);
    expect(lines).toEqual([
      expect.objectContaining({ name: 'bunny', owner_person_id: ivy.id, source: 'scout', reason: 'From your note', scout_run_id: RUN }),
    ]);
  });

  it('keeps a parent’s pick over Scout’s reading of the same stop (W6-08)', async () => {
    const store = createStore(memoryBackend());
    // Scout read stop 1 as Rome, Italy; the parent picked Rome, Georgia.
    const draft = readDraft();
    const georgia = { label: 'Rome, Georgia, US', country: 'US', lat: 34.26, lon: -85.16, resolved_by: 'user' as const, kind: 'city' as const };
    const picked: TripDraft = {
      ...draft,
      stops: draft.stops.map((s, i) => (i === 0 ? { ...s, pick: { place: georgia, detail: 'City in Georgia, US', where_asked: true } } : s)),
    };
    const trip = await createTripFromDraft(store, picked, DRAFT_NOW);
    const stops = await store.list('stops', (s) => s.trip_id === trip.id);
    expect(stops.find((s) => s.position === 1)?.place).toEqual(georgia);
  });

  it('saves a trip from a draft made before W6-08, with no picks', async () => {
    const store = createStore(memoryBackend());
    const old = readyDraft();
    for (const stop of old.stops) expect('pick' in stop).toBe(false);
    await store.putDraft(old);
    const reopened = await store.getDraft();
    expect(reopened?.stops.map((s) => s.place)).toEqual(['Rome', 'Florence']);
    const trip = await createTripFromDraft(store, reopened!, DRAFT_NOW);
    expect((await store.list('stops', (s) => s.trip_id === trip.id)).map((s) => s.place)).toEqual([null, null]);
  });

  it('saves a trip from a draft made before W6-02, with no Scout block', async () => {
    const store = createStore(memoryBackend());
    const trip = await createTripFromDraft(store, readyDraft(), DRAFT_NOW);
    expect(trip).toMatchObject({ name: 'Rome', name_source: 'user', facts: [], answers: [] });
  });
});
