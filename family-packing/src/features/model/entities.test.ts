import { parse } from '../../lib/schema';
import {
  AppSettingsSchema,
  DEFAULT_APP_SETTINGS,
  HouseholdSchema,
  ItemLineSchema,
  PersonSchema,
  ScoutRunSchema,
  StopSchema,
  TripFactSchema,
  TripSchema,
  type ScoutRun,
} from './entities';
import { IDS, adultPerson, household, kidPerson, line, stop, trip } from './fixtures';

const messages = (r: ReturnType<typeof parse>) => (r.ok ? [] : r.issues.map((i) => `${i.path}: ${i.message}`));

describe('records', () => {
  it('accepts the sample household, people, trip, stop and line', () => {
    expect(parse(HouseholdSchema, household()).ok).toBe(true);
    expect(parse(PersonSchema, adultPerson()).ok).toBe(true);
    expect(parse(PersonSchema, kidPerson()).ok).toBe(true);
    expect(parse(TripSchema, trip()).ok).toBe(true);
    expect(parse(StopSchema, stop()).ok).toBe(true);
    expect(parse(ItemLineSchema, line()).ok).toBe(true);
  });

  it('a guest household has no admin; an account household names one (decision 37)', () => {
    expect(parse(HouseholdSchema, household({ admin_adult_id: null })).ok).toBe(true);
    expect(parse(HouseholdSchema, household({ admin_adult_id: IDS.adultA })).ok).toBe(true);
  });

  it('rejects unknown fields and ids that are not UUIDs', () => {
    expect(messages(parse(HouseholdSchema, { ...household(), gender: 'x' }))).toContain('$.gender: is not allowed');
    expect(parse(HouseholdSchema, household({ id: '42' })).ok).toBe(false);
  });
});

describe('people (decision 13)', () => {
  it('adults have no age fields', () => {
    const r = parse(PersonSchema, adultPerson({ age_years: 4, age_set_on: '2026-12-01' }));
    expect(messages(r)).toEqual(
      expect.arrayContaining([expect.stringContaining('age_years: adults have no age')]),
    );
  });

  it('a kid needs an age and the date it was set', () => {
    const r = parse(PersonSchema, kidPerson({ age_years: undefined, age_set_on: undefined }));
    expect(messages(r).join()).toMatch(/age_years: required for a child/);
    expect(messages(r).join()).toMatch(/age_set_on: required for a child/);
  });

  it('a kid under 2 has months that agree with the years', () => {
    expect(parse(PersonSchema, kidPerson({ age_years: 1, age_months: 18 })).ok).toBe(true);
    expect(parse(PersonSchema, kidPerson({ age_years: 0, age_months: 18 })).ok).toBe(false);
    expect(parse(PersonSchema, kidPerson({ age_years: 1, age_months: null })).ok).toBe(false);
  });

  it('kids are 0 to 17', () => {
    expect(parse(PersonSchema, kidPerson({ age_years: 18 })).ok).toBe(false);
  });

  it('names are 1 to 30 characters', () => {
    expect(parse(PersonSchema, kidPerson({ first_name: ' ' })).ok).toBe(false);
    expect(parse(PersonSchema, kidPerson({ first_name: 'x'.repeat(31) })).ok).toBe(false);
  });
});

describe('trips and stops', () => {
  it('a fact value must belong to its fact', () => {
    const bad = { key: 'laundry', value: ['sometimes'], source: 'user', confirmed: true };
    expect(messages(parse(TripFactSchema, bad)).join()).toMatch(/"sometimes" is not a value of laundry/);
  });

  it('single-valued facts take one value; stop and person facts name their subject', () => {
    expect(parse(TripFactSchema, { key: 'style', value: ['light', 'ready'], source: 'user', confirmed: true }).ok).toBe(
      false,
    );
    expect(parse(TripFactSchema, { key: 'leg', value: ['train'], source: 'user', confirmed: true }).ok).toBe(false);
    expect(
      parse(TripFactSchema, { key: 'leg', value: ['train'], about: { stop: 2 }, source: 'user', confirmed: true }).ok,
    ).toBe(true);
    expect(parse(TripFactSchema, { key: 'pull_ups', value: ['nights'], source: 'user', confirmed: true }).ok).toBe(false);
  });

  it('laundry once names the stop where the wash is', () => {
    expect(parse(TripFactSchema, { key: 'laundry', value: ['once'], source: 'user', confirmed: true }).ok).toBe(false);
  });

  it('a trip keeps at most 6 answers and needs a person', () => {
    const answers = Array.from({ length: 7 }, () => trip().answers[0]);
    expect(parse(TripSchema, trip({ answers })).ok).toBe(false);
    expect(parse(TripSchema, trip({ people: [] })).ok).toBe(false);
  });

  it('a note is up to 2,000 characters', () => {
    expect(parse(TripSchema, trip({ note: 'a'.repeat(2000) })).ok).toBe(true);
    expect(parse(TripSchema, trip({ note: 'a'.repeat(2001) })).ok).toBe(false);
  });

  it('stops need both dates in order; the first has no leg before it', () => {
    expect(parse(StopSchema, stop({ end_date: '2027-06-30' })).ok).toBe(false);
    expect(parse(StopSchema, stop({ arrive_by: 'flying' })).ok).toBe(false);
    expect(parse(StopSchema, stop({ position: 2, arrive_by: 'flying' })).ok).toBe(true);
    expect(parse(StopSchema, stop({ start_date: '2027-13-01' })).ok).toBe(false);
  });
});

describe('item lines', () => {
  it('need is 1 to 99; packed is 0 to need', () => {
    expect(parse(ItemLineSchema, line({ need: 0 })).ok).toBe(false);
    expect(parse(ItemLineSchema, line({ need: 100 })).ok).toBe(false);
    expect(messages(parse(ItemLineSchema, line({ need: 2, packed: 3 })))).toContain('$: packed: more than need');
  });

  it('only Scout lines carry a reason of up to 120 characters', () => {
    expect(parse(ItemLineSchema, line({ source: 'scout', reason: 'Three because of a wash around day 5.' })).ok).toBe(
      true,
    );
    expect(parse(ItemLineSchema, line({ source: 'rule', reason: 'Why not' })).ok).toBe(false);
    expect(parse(ItemLineSchema, line({ source: 'scout', reason: 'x'.repeat(121) })).ok).toBe(false);
  });

  it('Shared lines have no owner', () => {
    expect(parse(ItemLineSchema, line({ owner_person_id: null })).ok).toBe(true);
  });
});

describe('scout_runs outcome rules', () => {
  const run = (o: Partial<ScoutRun> = {}): ScoutRun => ({
    id: IDS.line,
    household_id: IDS.household,
    trip_id: IDS.trip,
    job: 'build',
    prompt_version: 'build.v1',
    model: 'claude-sonnet-5-5',
    effort: 'medium',
    started_at: '2026-12-13T18:00:00Z',
    latency_ms: 9000,
    input_tokens: 4000,
    output_tokens: 900,
    cached_tokens: 12000,
    cost_usd: 0.03,
    outcome: 'ok',
    reason: null,
    lines_proposed: 20,
    lines_dropped: 0,
    drop_reasons: {},
    questions_asked: [],
    retry_count: 0,
    ...o,
  });

  it('accepts ok, partial with drops, and a fallback with its reason', () => {
    expect(parse(ScoutRunSchema, run()).ok).toBe(true);
    expect(parse(ScoutRunSchema, run({ outcome: 'partial', lines_dropped: 2, drop_reasons: { qty_range: 2 } })).ok).toBe(
      true,
    );
    expect(parse(ScoutRunSchema, run({ outcome: 'fallback', reason: 'timeout' })).ok).toBe(true);
  });

  it('a fallback is never silent: it names its reason', () => {
    expect(parse(ScoutRunSchema, run({ outcome: 'fallback', reason: null })).ok).toBe(false);
  });

  it('a trimmed result is never logged as ok', () => {
    expect(parse(ScoutRunSchema, run({ outcome: 'ok', lines_dropped: 3 })).ok).toBe(false);
    expect(parse(ScoutRunSchema, run({ outcome: 'partial', lines_dropped: 0 })).ok).toBe(false);
  });

  it('drop reasons use the validator rule names only', () => {
    expect(parse(ScoutRunSchema, run({ drop_reasons: { made_up: 1 } as never })).ok).toBe(false);
  });
});

describe('app settings', () => {
  it('the starting values are valid', () => {
    expect(parse(AppSettingsSchema, DEFAULT_APP_SETTINGS).ok).toBe(true);
    expect(DEFAULT_APP_SETTINGS.fallback_drop_share).toBe(0.2);
  });
});
