import { FACTS } from '../model/vocab';
import { askRequest, italyTrip } from './fixtures';
import { bankQuestion, fallbackQuestions, isKnown, MAX_QUESTIONS, SAFE_SKIPS, skipLabel, triggeredFacts } from './questions';
import { QuestionSchema } from './schema';
import { parse } from '../../lib/schema';

describe('the question bank (spec 4.1.3)', () => {
  it('lists the triggered facts in table order, by stop then person', () => {
    const facts = triggeredFacts(italyTrip()).map((f) => [f.key, f.about?.stop ?? f.about?.person ?? null]);
    expect(facts).toEqual([
      ['pull_ups', 'p3'],
      ['pull_ups', 'p4'],
      ['laundry', null],
      ['leg', 2],
      ['leg', 3],
      ['stay', 2],
      ['stay', 3],
      ['style', null],
      ['weather', 1],
      ['weather', 2],
      ['weather', 3],
      ['getting_around', 'p3'],
      ['getting_around', 'p4'],
      ['sleeping', 'p4'],
    ]);
  });

  it('never lists a fact the family already gave (S03-1)', () => {
    const trip = italyTrip();
    trip.facts.push({ key: 'laundry', value: ['weekly'], source: 'user' });
    trip.facts.push({ key: 'pull_ups', value: ['no'], about: { person: 'p3' }, source: 'memory' });
    trip.stops[1].arrive_by = 'train';
    const keys = triggeredFacts(trip);
    expect(keys.some((f) => f.key === 'laundry')).toBe(false);
    expect(keys.some((f) => f.key === 'pull_ups' && f.about?.person === 'p3')).toBe(false);
    expect(keys.some((f) => f.key === 'leg' && f.about?.stop === 2)).toBe(false);
  });

  it('asks again about a fact Scout only guessed', () => {
    const trip = italyTrip();
    trip.facts.push({ key: 'laundry', value: ['weekly'], source: 'assumed' });
    expect(isKnown(trip, 'laundry')).toBe(false);
  });

  it('skips the style question when the family has a default style', () => {
    expect(triggeredFacts(italyTrip(), { defaultStyle: 'light' }).some((f) => f.key === 'style')).toBe(false);
  });

  it('asks about car seats only when driving with a child under 8', () => {
    const trip = italyTrip();
    expect(triggeredFacts(trip).some((f) => f.key === 'car_seats')).toBe(false);
    trip.facts[0] = { key: 'getting_there', value: ['driving'], source: 'user' };
    expect(triggeredFacts(trip).some((f) => f.key === 'car_seats')).toBe(true);
  });

  it('builds the fallback set: at most 6, table order, none that change fewer than 2 lines', () => {
    const questions = fallbackQuestions(italyTrip(), askRequest().unknown_facts);
    expect(questions).toHaveLength(MAX_QUESTIONS);
    expect(questions.map((q) => q.fact)).toEqual(['pull_ups', 'pull_ups', 'laundry', 'leg', 'leg', 'stay']);
    const all = fallbackQuestions(italyTrip(), askRequest().unknown_facts, { max: 20 });
    expect(all.some((q) => q.fact === 'sleeping')).toBe(false);
  });

  it('fills in names and places, and every bank question passes the contract', () => {
    const trip = italyTrip();
    expect(bankQuestion(trip, 'pull_ups', { person: 'p3' })?.text).toBe('Does Ivy still need pull-ups?');
    expect(bankQuestion(trip, 'leg', { stop: 2 })?.text).toBe('How are you getting from Rome to Florence?');
    expect(bankQuestion(trip, 'leg', { stop: 2 })?.skip_value).toBe('flying');
    for (const u of triggeredFacts(trip)) {
      const q = bankQuestion(trip, u.key, u.about);
      expect(q).not.toBeNull();
      const parsed = parse(QuestionSchema, q);
      expect(parsed.ok ? [] : parsed.issues).toEqual([]);
    }
  });

  it('assumes no laundry up to 7 nights and weekly beyond', () => {
    const trip = italyTrip();
    expect(bankQuestion(trip, 'laundry')?.skip_value).toBe('weekly');
    trip.nights = 6;
    expect(bankQuestion(trip, 'laundry')?.skip_value).toBe('none');
  });

  it('every bank skip is a safe skip, and every safe skip is a value of its fact', () => {
    for (const u of triggeredFacts(italyTrip())) {
      const q = bankQuestion(italyTrip(), u.key, u.about)!;
      const safe = SAFE_SKIPS[q.fact];
      if (safe) expect(safe).toContain(q.skip_value);
    }
    for (const [fact, values] of Object.entries(SAFE_SKIPS)) {
      for (const v of values ?? []) expect(FACTS[fact as keyof typeof FACTS].values as readonly string[]).toContain(v);
    }
  });

  it('labels the skip with what will be assumed', () => {
    expect(skipLabel(bankQuestion(italyTrip(), 'pull_ups', { person: 'p3' })!)).toBe('Skip, I’ll assume nights only');
  });
});
