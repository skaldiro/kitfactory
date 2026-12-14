import { parse, type JsonSchema, type Schema } from '../../lib/schema';
import { SCOUT_JOBS } from '../model/vocab';
import { healthWordIn } from './health';
import {
  ANSWER_SCHEMAS,
  SCOUT_SCHEMA_VERSION,
  answerJsonSchema,
  memoryProposalProblem,
  parseAnswer,
  parseRequest,
  parseResponse,
  type AskAnswer,
  type BuildAnswer,
  type ChangeAnswer,
  type ReadAnswer,
  type TripSummary,
} from './schema';

const RUN_ID = '99999999-9999-4999-8999-999999999999';

const trip: TripSummary = {
  nights: 9,
  stops: [
    { position: 1, label: 'Rome, Italy', country: 'IT', start_date: '2027-07-01', end_date: '2027-07-05' },
    { position: 2, label: 'Florence, Italy', start_date: '2027-07-05', end_date: '2027-07-10', arrive_by: 'train' },
  ],
  facts: [{ key: 'getting_there', value: ['flying'], source: 'user' }],
  people: [
    { ref: 'p1', first_name: 'Sam', age_band: 'adult' },
    { ref: 'p2', first_name: 'Ivy', age_band: '3to5', travels_with: ['stroller'] },
  ],
};

const read: ReadAnswer = {
  facts: [{ key: 'laundry', value: ['once'], about: { stop: 2 }, evidence: 'the apartment in Florence has a washer' }],
  items: [{ owner: 'p2', name: 'Bunny', need: 1 }],
};

const ask: AskAnswer = {
  questions: [
    {
      fact: 'pull_ups',
      about: { person: 'p2' },
      because: 'Asking because Ivy is 3',
      text: 'Does Ivy still need pull-ups?',
      options: [
        { label: 'Nights only', value: 'nights' },
        { label: 'Day and night', value: 'day_and_night' },
        { label: 'Not anymore', value: 'no' },
      ],
      skip_value: 'nights',
    },
  ],
  assumed_facts: [{ key: 'style', value: ['balanced'], reason: 'No default style yet' }],
  trip_names: ['Italy in July'],
};

const build: BuildAnswer = {
  additions: [
    { owner: 'p2', catalog_id: 'activities-swim-diapers', category: 'activities', need: 3, reason: 'Beach days with Ivy' },
  ],
  adjustments: [{ rule_line_ref: 'l4', need: 6, reason: 'Six because of a wash around day 5, plus a spare.' }],
  cards: [
    {
      title: 'Rain most days in Florence',
      body: 'Add a rain cover for the stroller?',
      changes: [
        { kind: 'add', owner: 'shared', custom_name: 'Stroller rain cover', category: 'other', need: 1, reason: 'Rain in Florence' },
      ],
      memory: { person: 'p2', kind: 'travels_with', text: 'Ivy travels with a stroller', item: 'stroller' },
    },
  ],
};

const change: ChangeAnswer = {
  changes: [
    { kind: 'change', line_ref: 'l12', need: 2, reason: 'You asked for fewer' },
    { kind: 'remove', line_ref: 'l13', reason: 'No swimming on this trip' },
  ],
};

const answers = { read, ask, build, change };

describe('every Scout answer validates against its schema', () => {
  it.each(SCOUT_JOBS)('%s: a good answer passes, as an object and as JSON text', (job) => {
    expect(parseAnswer(job, answers[job])).toEqual({ ok: true, value: answers[job] });
    expect(parseAnswer(job, JSON.stringify(answers[job])).ok).toBe(true);
  });

  it.each(SCOUT_JOBS)('%s: malformed JSON fails as a schema error', (job) => {
    const r = parseAnswer(job, '{"facts": [');
    expect(r).toEqual({ ok: false, issues: [{ path: '$', message: 'not valid JSON' }] });
  });

  it.each(SCOUT_JOBS)('%s: a non-object, an unknown field and a missing field fail', (job) => {
    expect(parseAnswer(job, []).ok).toBe(false);
    expect(parseAnswer(job, null).ok).toBe(false);
    expect(parseAnswer(job, { ...answers[job], extra: true }).ok).toBe(false);
    const required = { read: 'facts', ask: 'questions', build: 'additions', change: 'changes' }[job];
    const missing: Record<string, unknown> = { ...answers[job] };
    delete missing[required];
    const r = parseAnswer(job, missing);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.issues).toContainEqual({ path: `$.${required}`, message: 'is required' });
  });

  it.each(SCOUT_JOBS)('%s: the JSON Schema for the output format is closed', (job) => {
    const schema = answerJsonSchema(job);
    expect(schema.type).toBe('object');
    expect(schema.additionalProperties).toBe(false);
    const nested = JSON.stringify(schema);
    // Every object in it is closed too.
    const objects = nested.match(/"type":"object"/g)?.length ?? 0;
    const closed = nested.match(/"additionalProperties":false/g)?.length ?? 0;
    expect(closed).toBe(objects);
  });
});

describe('J1 Read', () => {
  it('rejects a fact value that is not a value of its fact', () => {
    const bad = { facts: [{ key: 'laundry', value: ['daily'], about: { stop: 2 }, evidence: 'daily washes' }] };
    expect(parseAnswer('read', bad).ok).toBe(false);
  });

  it('evidence is at most 60 characters', () => {
    const bad = { facts: [{ ...read.facts[0], evidence: 'x'.repeat(61) }] };
    expect(parseAnswer('read', bad).ok).toBe(false);
  });

  it('owners are per-call refs, never database ids', () => {
    const bad = { facts: [], items: [{ owner: '44444444-4444-4444-8444-444444444444', name: 'Bunny', need: 1 }] };
    expect(parseAnswer('read', bad).ok).toBe(false);
  });
});

describe('J2 Ask (spec 4.2.2)', () => {
  const q = ask.questions[0];

  it('allows up to 6 questions, and none', () => {
    expect(parseAnswer('ask', { ...ask, questions: Array(6).fill(q) }).ok).toBe(true);
    expect(parseAnswer('ask', { ...ask, questions: [] }).ok).toBe(true);
    expect(parseAnswer('ask', { ...ask, questions: Array(7).fill(q) }).ok).toBe(false);
  });

  it('every option maps to a value of its fact', () => {
    const bad = { ...q, options: [...q.options.slice(0, 2), { label: 'Sometimes', value: 'sometimes' }] };
    const r = parseAnswer('ask', { ...ask, questions: [bad] });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.issues[0].message).toMatch(/"sometimes" is not a value of pull_ups/);
  });

  it('2 to 4 options, no duplicates', () => {
    expect(parseAnswer('ask', { ...ask, questions: [{ ...q, options: q.options.slice(0, 1) }] }).ok).toBe(false);
    expect(parseAnswer('ask', { ...ask, questions: [{ ...q, options: [q.options[0], q.options[0]] }] }).ok).toBe(false);
  });

  it('needs a valid fact key, the right subject and a valid skip value', () => {
    expect(parseAnswer('ask', { ...ask, questions: [{ ...q, fact: 'allergies' }] }).ok).toBe(false);
    expect(parseAnswer('ask', { ...ask, questions: [{ ...q, about: undefined }] }).ok).toBe(false);
    expect(parseAnswer('ask', { ...ask, questions: [{ ...q, skip_value: 'maybe' }] }).ok).toBe(false);
  });

  it('suggests 1 to 3 trip names of up to 40 characters', () => {
    expect(parseAnswer('ask', { ...ask, trip_names: [] }).ok).toBe(false);
    expect(parseAnswer('ask', { ...ask, trip_names: ['a', 'b', 'c', 'd'] }).ok).toBe(false);
    expect(parseAnswer('ask', { ...ask, trip_names: ['x'.repeat(41)] }).ok).toBe(false);
  });
});

describe('J3 Build and J4 Change', () => {
  it('quantities are 1 to 99 and reasons 1 to 120 characters', () => {
    const add = build.additions[0];
    expect(parseAnswer('build', { ...build, additions: [{ ...add, need: 0 }] }).ok).toBe(false);
    expect(parseAnswer('build', { ...build, additions: [{ ...add, need: 100 }] }).ok).toBe(false);
    expect(parseAnswer('build', { ...build, additions: [{ ...add, reason: '' }] }).ok).toBe(false);
    expect(parseAnswer('build', { ...build, additions: [{ ...add, reason: 'x'.repeat(121) }] }).ok).toBe(false);
  });

  it('at most 3 Scout noticed cards', () => {
    expect(parseAnswer('build', { ...build, cards: Array(4).fill(build.cards[0]) }).ok).toBe(false);
  });

  it('a change has a known kind and the fields of that kind', () => {
    expect(parseAnswer('change', { changes: [{ kind: 'rename', line_ref: 'l1', reason: 'x' }] }).ok).toBe(false);
    expect(parseAnswer('change', { changes: [{ kind: 'remove', reason: 'x' }] }).ok).toBe(false);
  });

  it('no changes means a one-line reply, and the other way round', () => {
    expect(parseAnswer('change', { changes: [], no_change_reply: 'Your list already covers that.' }).ok).toBe(true);
    expect(parseAnswer('change', { changes: [] }).ok).toBe(false);
    expect(parseAnswer('change', { ...change, no_change_reply: 'Done' }).ok).toBe(false);
  });
});

describe('memory proposals never name health details (decision 39)', () => {
  it('drops a memory naming a condition or a medicine', () => {
    expect(memoryProposalProblem({ text: 'Leo has a peanut allergy' })).toMatch(/memory_blocklist/);
    expect(memoryProposalProblem({ text: 'Ivy always needs her inhaler' })).toMatch(/inhaler/);
    expect(memoryProposalProblem({ text: 'Always pack this for Leo', item: 'EpiPen' })).toMatch(/epipen/);
    expect(memoryProposalProblem({ text: 'Sam takes Tylenol for headaches' })).toMatch(/tylenol/);
    expect(memoryProposalProblem({ text: 'Ivy takes MEDS at night' })).toMatch(/meds/);
  });

  it('keeps ordinary memories', () => {
    expect(memoryProposalProblem({ text: 'Ivy: always pack Bunny', item: 'Bunny' })).toBeNull();
    expect(memoryProposalProblem({ text: 'Leo runs cold at night' })).toBeNull();
    expect(memoryProposalProblem({ text: 'We like air-conditioned rooms' })).toBeNull();
    expect(memoryProposalProblem({ text: 'Sam packs a dosa pan' })).toBeNull();
  });

  it('matches whole words only', () => {
    expect(healthWordIn('medicines')).toBe('medicine');
    expect(healthWordIn('comedy night')).toBeNull();
  });

  it('is a validator step, not a schema failure: the answer still parses', () => {
    const answer = { ...change, memory: { kind: 'habit', text: 'Leo has asthma' } };
    expect(parseAnswer('change', answer).ok).toBe(true);
    expect(memoryProposalProblem(answer.memory)).not.toBeNull();
  });
});

describe('requests', () => {
  it('accepts a well-formed request for each job', () => {
    expect(parseRequest('read', { mode: 'trip_note', text: 'Washer in Florence', people: trip.people, stops: [] }).ok).toBe(
      true,
    );
    expect(parseRequest('ask', { trip, unknown_facts: [{ key: 'laundry', lines_changed: 8 }], memories: [] }).ok).toBe(true);
    expect(
      parseRequest('build', {
        trip,
        memories: [{ ref: 'm1', person: 'p2', kind: 'always_pack', text: 'Ivy: always pack Bunny' }],
        past_trips: [],
        rule_list: [{ ref: 'l1', owner: 'p2', catalog_id: 'clothing-socks', need: 6 }],
        catalog_ids: ['clothing-socks'],
      }).ok,
    ).toBe(true);
    expect(
      parseRequest('change', {
        request: 'Fewer socks for Ivy',
        trip,
        memories: [],
        list: [{ ref: 'l1', name: 'Socks', owner: 'p2', category: 'clothing', need: 6, packed: 0 }],
        catalog_ids: [],
      }).ok,
    ).toBe(true);
  });

  it('a request never carries emails or database ids for people', () => {
    const withId = { ...trip, people: [{ ref: '44444444-4444-4444-8444-444444444444', first_name: 'Ivy', age_band: '3to5' }] };
    expect(parseRequest('ask', { trip: withId, unknown_facts: [], memories: [] }).ok).toBe(false);
    const withEmail = { ...trip, people: [{ ...trip.people[0], email: 'sam@example.com' }] };
    expect(parseRequest('ask', { trip: withEmail, unknown_facts: [], memories: [] }).ok).toBe(false);
  });
});

describe('the response to the phone has exactly one outcome', () => {
  const base = { schema_version: SCOUT_SCHEMA_VERSION, job: 'build', run_id: RUN_ID, reason: null, lines_dropped: 0 };

  it('ok and repaired carry a valid answer and dropped nothing', () => {
    expect(parseResponse({ ...base, outcome: 'ok', answer: build }).ok).toBe(true);
    expect(parseResponse({ ...base, outcome: 'repaired', answer: build }).ok).toBe(true);
    expect(parseResponse({ ...base, outcome: 'ok', answer: build, lines_dropped: 2 }).ok).toBe(false);
  });

  it('partial says how many lines were dropped', () => {
    expect(parseResponse({ ...base, outcome: 'partial', answer: build, lines_dropped: 2 }).ok).toBe(true);
    expect(parseResponse({ ...base, outcome: 'partial', answer: build }).ok).toBe(false);
  });

  it('a fallback names its reason and carries no answer', () => {
    expect(parseResponse({ ...base, outcome: 'fallback', reason: 'quality', answer: null }).ok).toBe(true);
    expect(parseResponse({ ...base, outcome: 'fallback', reason: null, answer: null }).ok).toBe(false);
    expect(parseResponse({ ...base, outcome: 'fallback', reason: 'timeout', answer: build }).ok).toBe(false);
    expect(parseResponse({ ...base, outcome: 'ok', reason: 'timeout', answer: build }).ok).toBe(false);
  });

  it("checks the answer against the job's schema", () => {
    expect(parseResponse({ ...base, outcome: 'ok', answer: { additions: 'lots' } }).ok).toBe(false);
    expect(parseResponse({ ...base, outcome: 'ok', answer: null }).ok).toBe(false);
  });

  it('a different schema version means the rule list', () => {
    const r = parseResponse({ ...base, schema_version: SCOUT_SCHEMA_VERSION + 1, outcome: 'ok', answer: build });
    expect(r.ok).toBe(false);
  });
});

it('the exported JSON Schemas are plain JSON', () => {
  for (const job of SCOUT_JOBS) {
    const schema: JsonSchema = answerJsonSchema(job);
    expect(JSON.parse(JSON.stringify(schema))).toEqual(schema);
    expect(parse(ANSWER_SCHEMAS[job] as Schema<unknown>, answers[job]).ok).toBe(true);
  }
});
