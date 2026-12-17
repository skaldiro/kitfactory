/**
 * Scout in the new-trip flow (W6-02): the draft as Scout's J1 and J2
 * requests, Scout's answers back into the draft, and the phone's own
 * fallback when Scout can't help.
 *
 * Scout only sees per-call refs ("p1", stop 2); the draft keeps everything by
 * its own keys, so an answer still fits after a stop or person moves or goes.
 */
import { loadCatalogV1 } from '../catalog/v1';
import { buildRuleList, resolveTrip, type RuleLine } from '../list/generate';
import { ageBandOn, tripAgeDate } from '../model/age';
import type { Person, Stop, Trip, TripFact } from '../model/entities';
import { FACTS, type FactKey, type FactSource } from '../model/vocab';
import type { ScoutCall, ScoutUnavailable } from '../scout/client';
import {
  bankQuestion,
  fallbackQuestions,
  MAX_QUESTIONS,
  triggeredFacts,
  type QuestionAbout,
  type UnknownFact,
} from '../scout/questions';
import type { AskAnswer, AskRequest, PersonRef, Question, ReadAnswer, ReadRequest, TripSummary } from '../scout/schema';
import { todayOn } from './dates';
import {
  NO_SCOUT,
  type DraftAbout,
  type DraftAsk,
  type DraftQuestion,
  type DraftRead,
  type DraftScout,
  type TripDraft,
} from './draftSchema';

export function scoutOf(draft: TripDraft): DraftScout {
  return draft.scout ?? NO_SCOUT;
}

export function withScout(draft: TripDraft, change: (scout: DraftScout) => DraftScout): TripDraft {
  return { ...draft, scout: change(scoutOf(draft)) };
}

// Refs ----------------------------------------------------------------------------

/** Per-call refs for the draft's people and stops, both ways. */
type Refs = {
  personRef: Map<string, string>;
  personKey: Map<string, string>;
  stopKey: Map<number, string>;
  stopPosition: Map<string, number>;
};

function refsFor(draft: TripDraft): Refs {
  const people = draft.people.map((p, i) => [p.key, `p${i + 1}`] as const);
  const stops = draft.stops.map((s, i) => [s.key, i + 1] as const);
  return {
    personRef: new Map(people),
    personKey: new Map(people.map(([k, r]) => [r, k])),
    stopPosition: new Map(stops),
    stopKey: new Map(stops.map(([k, p]) => [p, k])),
  };
}

/** Scout's subject in draft keys; null when it names someone or somewhere not in the draft. */
function toDraftAbout(refs: Refs, about: QuestionAbout | undefined): DraftAbout | undefined | null {
  if (!about) return undefined;
  const out: DraftAbout = {};
  if (about.stop !== undefined) {
    const key = refs.stopKey.get(about.stop);
    if (!key) return null;
    out.stop_key = key;
  }
  if (about.person !== undefined) {
    const key = refs.personKey.get(about.person);
    if (!key) return null;
    out.person_key = key;
  }
  return out;
}

/** A draft subject as Scout's refs; null when its stop or person has since been removed. */
function toRefAbout(refs: Refs, about: DraftAbout | undefined): QuestionAbout | undefined | null {
  if (!about) return undefined;
  const out: QuestionAbout = {};
  if (about.stop_key !== undefined) {
    const position = refs.stopPosition.get(about.stop_key);
    if (position === undefined) return null;
    out.stop = position;
  }
  if (about.person_key !== undefined) {
    const ref = refs.personRef.get(about.person_key);
    if (!ref) return null;
    out.person = ref;
  }
  return out;
}

// Scout caught (S02) ------------------------------------------------------------------

/** A chip's id: stable across readings, so a removed chip stays removed. */
export function factChipId(f: { key: FactKey; value: readonly string[]; about?: DraftAbout }): string {
  return ['fact', f.key, f.about?.stop_key ?? '', f.about?.person_key ?? '', [...f.value].sort().join('+')].join('|');
}

export function itemChipId(i: { owner_key: string | null; name: string }): string {
  return ['item', i.owner_key ?? 'shared', i.name.trim().toLowerCase()].join('|');
}

/** The reading's facts and items the person kept (not removed with one tap). */
export function keptRead(draft: TripDraft): { facts: DraftRead['facts']; items: DraftRead['items'] } {
  const { read, dismissed } = scoutOf(draft);
  if (!read) return { facts: [], items: [] };
  const gone = new Set(dismissed);
  const people = new Set(draft.people.map((p) => p.key));
  const stops = new Set(draft.stops.map((s) => s.key));
  const here = (about?: DraftAbout) =>
    (about?.person_key === undefined || people.has(about.person_key)) && (about?.stop_key === undefined || stops.has(about.stop_key));
  return {
    facts: read.facts.filter((f) => !gone.has(factChipId(f)) && here(f.about)),
    items: read.items.filter((i) => !gone.has(itemChipId(i)) && (i.owner_key === null || people.has(i.owner_key))),
  };
}

// J1 Read ----------------------------------------------------------------------------

/** The note and stops as last read; a different one needs reading again. */
export function readIsFresh(draft: TripDraft): boolean {
  const { read } = scoutOf(draft);
  if (!read) return false;
  return read.note === draft.note.trim() && sameList(read.stops, draft.stops.map((s) => s.place.trim()));
}

const sameList = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((v, i) => v === b[i]);

/** Characters that differ between two texts: what changed between the common start and end. */
export function changedChars(before: string, after: string): number {
  let start = 0;
  while (start < before.length && start < after.length && before[start] === after[start]) start += 1;
  let end = 0;
  while (end < before.length - start && end < after.length - start && before[before.length - 1 - end] === after[after.length - 1 - end]) end += 1;
  return Math.max(before.length - start - end, after.length - start - end);
}

/** Read while typing after this much change since the last reading (S02: no read per keystroke). */
export const READ_AFTER_CHANGED_CHARS = 10;

export function shouldReadWhileTyping(draft: TripDraft): boolean {
  const note = draft.note.trim();
  if (note.length === 0) return false;
  const read = scoutOf(draft).read;
  return changedChars(read?.note ?? '', note) >= READ_AFTER_CHANGED_CHARS;
}

function personRefs(draft: TripDraft, now: Date): PersonRef[] {
  const { people, stops } = draftRecords(draft, now);
  const ageDate = tripAgeDate(stops);
  return people.map((p, i) => ({ ref: `p${i + 1}`, first_name: p.first_name || `Person ${i + 1}`, age_band: ageBandOn(p, ageDate) }));
}

export function readRequestFor(draft: TripDraft, now: Date): ReadRequest {
  return {
    mode: 'trip_note',
    // J1 also resolves the places, so it runs with no note too (spec 4.1.2, Per stop: place).
    text: draft.note.trim() || 'No note.',
    people: personRefs(draft, now),
    stops: draft.stops.map((s, i) => ({ position: i + 1, place_text: s.place.trim() || `Stop ${i + 1}` })),
  };
}

/** J1's validated answer, in draft keys. Places only when Scout is sure of them. */
export function readFromAnswer(draft: TripDraft, answer: ReadAnswer, runId: string): DraftRead {
  const refs = refsFor(draft);
  const facts: DraftRead['facts'] = [];
  for (const f of answer.facts) {
    const about = toDraftAbout(refs, f.about);
    if (about === null) continue;
    facts.push({ key: f.key, value: f.value, ...(about ? { about } : {}), evidence: f.evidence });
  }
  const places: DraftRead['places'] = [];
  for (const s of answer.stops ?? []) {
    const key = refs.stopKey.get(s.position);
    if (!key || s.confidence !== 'high') continue;
    const stop = draft.stops.find((d) => d.key === key);
    if (!stop) continue;
    places.push({ stop_key: key, place_text: stop.place.trim(), label: s.label, country: s.country, lat: s.lat, lon: s.lon });
  }
  const items: DraftRead['items'] = [];
  for (const item of answer.items ?? []) {
    const owner = item.owner === 'shared' ? null : refs.personKey.get(item.owner);
    if (owner === undefined) continue;
    items.push({ owner_key: owner, name: item.name, category: item.category ?? null, need: item.need });
  }
  return {
    note: draft.note.trim(),
    stops: draft.stops.map((s) => s.place.trim()),
    run_id: runId,
    facts,
    places,
    items,
  };
}

export type ReadOutcome = { kind: 'read'; read: DraftRead } | { kind: 'not_read'; why: ScoutUnavailable | 'fallback' };

/** Runs J1 on the draft as it is now. A fallback leaves the last reading in place. */
export async function readNote(draft: TripDraft, call: ScoutCall, now: Date): Promise<ReadOutcome> {
  const result = await call.read(readRequestFor(draft, now));
  if (result.kind === 'unavailable') return { kind: 'not_read', why: result.why };
  const { response } = result;
  if (response.outcome === 'fallback' || !response.answer) return { kind: 'not_read', why: 'fallback' };
  return { kind: 'read', read: readFromAnswer(draft, response.answer, response.run_id) };
}

// The trip as records, before it exists ------------------------------------------------

/**
 * The draft as the records `createTripFromDraft` would write, in memory, with
 * the draft's keys as ids: what the rule list reads to count each question's
 * effect. Stops without dates count as one night from today.
 */
export function draftRecords(draft: TripDraft, now: Date, extraFacts: TripFact[] = []): { trip: Trip; stops: Stop[]; people: Person[] } {
  const today = todayOn(now);
  const householdId = '00000000-0000-4000-8000-000000000000';
  const people: Person[] = draft.people.map((p) =>
    p.kind === 'adult'
      ? { id: p.key, household_id: householdId, kind: 'adult', first_name: p.name.trim(), color: p.color, removed_at: null }
      : {
          id: p.key,
          household_id: householdId,
          kind: 'child',
          first_name: p.name.trim(),
          color: p.color,
          removed_at: null,
          age_years: Math.floor(p.months / 12),
          age_months: p.months < 24 ? p.months : null,
          age_set_on: today,
          birth_month: null,
          birth_year: null,
        },
  );
  const places = placesForTrip(draft);
  const stops: Stop[] = draft.stops.map((s, i) => {
    return {
      id: s.key,
      household_id: householdId,
      trip_id: householdId,
      position: i + 1,
      place_text: s.place.trim(),
      place: places.get(s.key) ?? null,
      start_date: s.start ?? today,
      end_date: s.end ?? s.start ?? today,
      arrive_by: null,
      stay_type: null,
      climate: null,
    };
  });
  const stamp = now.toISOString();
  const trip: Trip = {
    id: householdId,
    household_id: householdId,
    name: 'Draft',
    name_source: 'user',
    status: 'building',
    created_by: null,
    created_at: stamp,
    updated_at: stamp,
    getting_there: [...draft.getting_there],
    staying_in: [...draft.staying_in],
    activities: [...draft.activities],
    note: '',
    style: null,
    facts: [...readFacts(draft), ...extraFacts],
    answers: [],
    people: people.map((p) => p.id),
    from_trip_id: null,
    digest: null,
    d1_shown_on: null,
  };
  return { trip, stops, people };
}

/** A draft subject as stored on the trip: stop position and person id (the draft key here). */
function storedAbout(draft: TripDraft, about: DraftAbout | undefined, personId: (key: string) => string | undefined = (k) => k) {
  if (!about) return undefined;
  const out: { stop?: number; person_id?: string } = {};
  if (about.stop_key !== undefined) {
    const i = draft.stops.findIndex((s) => s.key === about.stop_key);
    if (i === -1) return null;
    out.stop = i + 1;
  }
  if (about.person_key !== undefined) {
    const id = personId(about.person_key);
    if (!id) return null;
    out.person_id = id;
  }
  return out;
}

function factFrom(
  draft: TripDraft,
  f: { key: FactKey; value: readonly string[]; about?: DraftAbout },
  source: FactSource,
  personId?: (key: string) => string | undefined,
): TripFact | null {
  const about = storedAbout(draft, f.about, personId);
  if (about === null) return null;
  return { key: f.key, value: [...f.value], ...(about ? { about } : {}), source, confirmed: false };
}

function readFacts(draft: TripDraft, personId?: (key: string) => string | undefined): TripFact[] {
  return keptRead(draft).facts.flatMap((f) => factFrom(draft, f, 'read', personId) ?? []);
}

// J2 Ask -------------------------------------------------------------------------------

/** The trip as J2 sees it: S02's chips as the user's facts, the kept reading as `read`. */
export function tripSummaryFor(draft: TripDraft, now: Date): TripSummary {
  const refs = refsFor(draft);
  const { stops, people } = draftRecords(draft, now);
  const ageDate = tripAgeDate(stops);
  const kept = keptRead(draft).facts;

  const facts: TripSummary['facts'] = [];
  if (draft.getting_there.length) facts.push({ key: 'getting_there', value: [...draft.getting_there], source: 'user' });
  if (draft.staying_in.length) facts.push({ key: 'staying_in', value: [...draft.staying_in], source: 'user' });
  if (draft.activities.length) facts.push({ key: 'doing', value: [...draft.activities], source: 'user' });
  for (const f of kept) {
    const about = toRefAbout(refs, f.about);
    if (about === null) continue;
    facts.push({ key: f.key, value: [...f.value], ...(about ? { about } : {}), source: 'read' });
  }

  return {
    nights: Math.max(0, Math.round((Date.parse(stops[stops.length - 1].end_date) - Date.parse(stops[0].start_date)) / 86_400_000)),
    stops: stops.map((s) => ({
      position: s.position,
      label: s.place?.label ?? (s.place_text || `Stop ${s.position}`),
      ...(s.place ? { country: s.place.country } : {}),
      start_date: s.start_date,
      end_date: s.end_date,
    })),
    facts,
    people: people.map((p, i) => {
      const gear = kept
        .filter((f) => f.key === 'travels_with' && f.about?.person_key === p.id)
        .flatMap((f) => f.value) as PersonRef['travels_with'];
      return {
        ref: `p${i + 1}`,
        first_name: p.first_name || `Person ${i + 1}`,
        age_band: ageBandOn(p, ageDate),
        ...(gear && gear.length ? { travels_with: [...new Set(gear)] } : {}),
      };
    }),
  };
}

const lineKey = (l: RuleLine) => `${l.owner ?? 'shared'}|${l.catalogItemId}`;

/** How many list lines differ between two rule lists: added, removed or a different need. */
export function linesBetween(a: readonly RuleLine[], b: readonly RuleLine[]): number {
  const before = new Map(a.map((l) => [lineKey(l), l.need]));
  const after = new Map(b.map((l) => [lineKey(l), l.need]));
  let changed = 0;
  for (const [key, need] of after) if (before.get(key) !== need) changed += 1;
  for (const key of before.keys()) if (!after.has(key)) changed += 1;
  return changed;
}

/**
 * The facts the trip still needs (spec 4.1.3 triggers), each with the most
 * lines any of its values changes in the rule list (spec 4.1.3: fewer than 2
 * is not asked). Counted on the phone with the catalog, no network.
 */
export function unknownFactsFor(draft: TripDraft, summary: TripSummary, now: Date, catalog = loadCatalogV1()): UnknownFact[] {
  const refs = refsFor(draft);
  const listFor = (extra: TripFact[]) => {
    const { trip, stops, people } = draftRecords(draft, now, extra);
    return buildRuleList(catalog, resolveTrip({ trip, stops, people, homeCountry: 'US' }));
  };
  const baseline = listFor([]);
  const out: UnknownFact[] = [];
  for (const u of triggeredFacts(summary)) {
    const about = toDraftAbout(refs, u.about);
    if (about === null) continue;
    let most = 0;
    for (const value of FACTS[u.key].values) {
      // Laundry "once" names the stop: the bank's question uses the longest stop.
      const withStop =
        u.key === 'laundry' && value === 'once' ? { ...(about ?? {}), stop_key: longestStopKey(draft) } : about;
      const fact = factFrom(draft, { key: u.key, value: [value], about: withStop }, 'user');
      if (!fact) continue;
      most = Math.max(most, linesBetween(baseline, listFor([fact])));
    }
    out.push({ key: u.key, ...(u.about ? { about: u.about } : {}), lines_changed: most });
  }
  return out;
}

function longestStopKey(draft: TripDraft): string {
  const nights = (s: TripDraft['stops'][number]) => (s.start && s.end ? Date.parse(s.end) - Date.parse(s.start) : 0);
  return [...draft.stops].sort((a, b) => nights(b) - nights(a))[0].key;
}

export function askRequestFor(draft: TripDraft, now: Date, catalog = loadCatalogV1()): AskRequest {
  const trip = tripSummaryFor(draft, now);
  return { trip, unknown_facts: unknownFactsFor(draft, trip, now, catalog), memories: [] };
}

/** A short fingerprint of what the questions were asked for. */
export function basisOf(request: AskRequest): string {
  const text = JSON.stringify([request.trip, request.unknown_facts.map((u) => [u.key, u.about?.stop, u.about?.person])]);
  let hash = 5381;
  for (let i = 0; i < text.length; i += 1) hash = ((hash * 33) ^ text.charCodeAt(i)) >>> 0;
  return `${text.length}-${hash.toString(36)}`;
}

function toDraftQuestion(refs: Refs, q: Question): DraftQuestion | null {
  const about = toDraftAbout(refs, q.about);
  if (about === null) return null;
  return {
    fact: q.fact,
    ...(about ? { about } : {}),
    because: q.because,
    text: q.text,
    options: q.options,
    skip_value: q.skip_value,
    state: 'open',
    answer: null,
  };
}

/** Same fact for the same subject; a trip fact has one subject, whatever stop it names. */
function sameSubject(a: Pick<DraftQuestion, 'fact' | 'about'>, b: Pick<DraftQuestion, 'fact' | 'about'>): boolean {
  if (a.fact !== b.fact) return false;
  if (FACTS[a.fact].scope === 'trip') return true;
  return a.about?.stop_key === b.about?.stop_key && a.about?.person_key === b.about?.person_key;
}

/** Keeps the answers given before for questions about the same fact and subject (S03: Back keeps every answer). */
function carryAnswers(previous: DraftAsk | null, questions: DraftQuestion[]): DraftQuestion[] {
  if (!previous) return questions;
  return questions.map((q) => {
    const old = previous.questions.find((p) => p.state !== 'open' && sameSubject(p, q));
    if (!old) return q;
    const stillAnOption = old.answer === null || q.options.some((o) => o.value === old.answer);
    return stillAnOption ? { ...q, state: old.state, answer: old.answer } : q;
  });
}

export type AskOutcome = { ask: DraftAsk; why: ScoutUnavailable | 'fallback' | null };

/**
 * S03's questions: Scout's, or the fallback set when Scout fails or the phone
 * is offline (spec S03: the user is not told unless the questions change).
 */
export async function askQuestions(draft: TripDraft, call: ScoutCall, now: Date, catalog = loadCatalogV1()): Promise<AskOutcome> {
  const refs = refsFor(draft);
  const request = askRequestFor(draft, now, catalog);
  const basis = basisOf(request);
  const previous = scoutOf(draft).ask;
  const result = await call.ask(request);

  if (result.kind === 'response' && result.response.outcome !== 'fallback' && result.response.answer) {
    const answer: AskAnswer = result.response.answer;
    const questions = answer.questions.flatMap((q) => toDraftQuestion(refs, q) ?? []).slice(0, MAX_QUESTIONS);
    const assumed: DraftAsk['assumed'] = [];
    for (const f of answer.assumed_facts) {
      const about = toDraftAbout(refs, f.about);
      if (about === null) continue;
      assumed.push({ key: f.key, value: f.value, ...(about ? { about } : {}), reason: f.reason });
    }
    return {
      ask: {
        basis,
        run_id: result.response.run_id,
        source: 'scout',
        questions: carryAnswers(previous, questions),
        assumed,
        trip_names: answer.trip_names,
      },
      why: null,
    };
  }

  const questions = fallbackQuestions(request.trip, request.unknown_facts).flatMap((q) => toDraftQuestion(refs, q) ?? []);
  return {
    ask: {
      basis,
      run_id: result.kind === 'response' ? result.response.run_id : null,
      source: 'fallback',
      questions: carryAnswers(previous, questions),
      assumed: [],
      // Keep Scout's names from an earlier run of the same trip, if any.
      trip_names: previous?.trip_names ?? [],
    },
    why: result.kind === 'unavailable' ? result.why : 'fallback',
  };
}

/** True when the questions in the draft were asked for the trip as it is now. */
export function askIsFresh(draft: TripDraft, now: Date, catalog = loadCatalogV1()): boolean {
  const ask = scoutOf(draft).ask;
  return !!ask && ask.basis === basisOf(askRequestFor(draft, now, catalog));
}

/** The bank's question for a fact, in draft keys, to re-ask after Change made it relevant again. */
export function bankQuestionFor(draft: TripDraft, key: FactKey, about: DraftAbout | undefined, now: Date): DraftQuestion | null {
  const refs = refsFor(draft);
  const refAbout = toRefAbout(refs, about);
  if (refAbout === null) return null;
  const q = bankQuestion(tripSummaryFor(draft, now), key, refAbout);
  return q ? toDraftQuestion(refs, q) : null;
}

// What the trip saves ----------------------------------------------------------------------

/**
 * The facts S03 and J1 add to the trip: the reading (`read`), skipped
 * questions and unasked facts Scout assumed (`assumed`). Answered questions
 * are kept as answers, which count as the user's facts (spec 4.1.1).
 */
export function scoutFactsForTrip(draft: TripDraft, personId: (key: string) => string | undefined): TripFact[] {
  const ask = scoutOf(draft).ask;
  const facts = readFacts(draft, personId);
  for (const q of ask?.questions ?? []) {
    if (q.state === 'answered') continue;
    // An open question when the trip is created counts as skipped: the safe value comes.
    const fact = factFrom(draft, { key: q.fact, value: [q.skip_value], about: q.about }, 'assumed', personId);
    if (fact) facts.push(fact);
  }
  for (const a of ask?.assumed ?? []) {
    const fact = factFrom(draft, a, 'assumed', personId);
    if (fact) facts.push(fact);
  }
  return facts;
}

export function answersForTrip(draft: TripDraft, personId: (key: string) => string | undefined): Trip['answers'] {
  const ask = scoutOf(draft).ask;
  if (!ask) return [];
  return ask.questions.flatMap((q) => {
    const about = storedAbout(draft, q.about, personId);
    if (about === null) return [];
    const answered = q.state === 'answered' && q.answer !== null;
    return [
      {
        question: q.text,
        fact: q.fact,
        ...(about ? { about } : {}),
        option: answered ? q.answer : null,
        assumed: !answered,
        source: ask.source,
      },
    ];
  });
}

/**
 * Each stop's place, by stop key (passports, adapters and weather, spec 4.1.2):
 * the parent's pick always, else what J1 read for the stop's text as it is now
 * (W6-08: J1 never replaces a pick and only places stops nobody picked).
 */
export function placesForTrip(draft: TripDraft): Map<string, Stop['place']> {
  const out = new Map<string, Stop['place']>();
  for (const p of scoutOf(draft).read?.places ?? []) {
    const stop = draft.stops.find((s) => s.key === p.stop_key);
    if (stop && !stop.pick && stop.place.trim() === p.place_text) {
      out.set(p.stop_key, { label: p.label, country: p.country, lat: p.lat, lon: p.lon, resolved_by: 'read' });
    }
  }
  for (const stop of draft.stops) {
    if (stop.pick) out.set(stop.key, stop.pick.place);
  }
  return out;
}

/** Scout's trip name for S04, or null before Scout named it. */
export function scoutTripName(draft: TripDraft): string | null {
  const scout = scoutOf(draft);
  const names = scout.ask?.trip_names ?? [];
  if (names.length === 0) return null;
  return names[scout.name_pick % names.length];
}
