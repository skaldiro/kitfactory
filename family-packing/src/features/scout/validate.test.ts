import { askRequest, goodAskAnswer, laundryQuestion, readRequest } from './fixtures';
import type { ReadAnswer } from './schema';
import { personalDetailIn, validateAsk, validateRead } from './validate';

describe('J1 read validator', () => {
  it('keeps facts, stops and items that follow the rules', () => {
    const answer: ReadAnswer = {
      facts: [
        { key: 'laundry', value: ['once'], about: { stop: 2 }, evidence: 'apartment has a washer' },
        { key: 'travels_with', value: ['stroller'], about: { person: 'p4' }, evidence: 'Leo naps in the stroller' },
      ],
      stops: [
        { position: 2, place_text: 'Florence', label: 'Florence, Italy', country: 'IT', lat: 43.77, lon: 11.25, confidence: 'high' },
      ],
      items: [{ owner: 'p3', name: 'bunny', need: 1 }],
    };
    const result = validateRead(readRequest('The apartment in Florence has a washer. Ivy needs bunny.'), answer);
    expect(result.dropped).toBe(0);
    expect(result.proposed).toBe(4);
    expect(result.answer).toEqual(answer);
  });

  it('never keeps a health condition, and keeps the medicine as an item (decision 39)', () => {
    const answer: ReadAnswer = {
      facts: [{ key: 'doing', value: ['beach'], evidence: 'Leo has asthma, beach days' }],
      items: [
        { owner: 'p4', name: 'inhaler', need: 1 },
        { owner: 'p4', name: 'asthma spacer', need: 1 },
      ],
    };
    const result = validateRead(readRequest('Leo has asthma, beach days, pack the inhaler'), answer);
    expect(result.answer.facts).toEqual([]);
    expect(result.answer.items).toEqual([{ owner: 'p4', name: 'inhaler', need: 1 }]);
    expect(result.drops).toEqual({ forbidden_fact: 2 });
  });

  it('drops emails, phone numbers and addresses', () => {
    expect(personalDetailIn('call nonna on +39 055 123 4567')).toBe(true);
    expect(personalDetailIn('email ana@example.com')).toBe(true);
    expect(personalDetailIn('staying at 12 Via Roma Street')).toBe(true);
    expect(personalDetailIn('3 swimsuits')).toBe(false);
  });

  it('drops people and stops not on the trip', () => {
    const answer: ReadAnswer = {
      facts: [{ key: 'pull_ups', value: ['nights'], about: { person: 'p9' }, evidence: 'pull-ups at night' }],
      stops: [{ position: 5, place_text: 'Venice', label: 'Venice, Italy', country: 'IT', lat: 45.4, lon: 12.3, confidence: 'high' }],
      items: [{ owner: 'p7', name: 'kite', need: 1 }],
      people: [{ first_name: 'Mia' }],
    };
    const result = validateRead(readRequest('note'), answer);
    expect(result.answer).toEqual({ facts: [], stops: [], items: [] });
    expect(result.drops).toEqual({ unknown_owner: 2, scope: 2 });
    expect(result.droppedForThreshold).toBe(4);
  });

  it('keeps one fact per subject, and duplicates don’t count toward the fallback share', () => {
    const fact = { key: 'laundry' as const, value: ['weekly'], evidence: 'wash weekly' };
    const result = validateRead(readRequest('wash weekly'), { facts: [fact, fact] });
    expect(result.answer.facts).toHaveLength(1);
    expect(result.drops).toEqual({ duplicate: 1 });
    expect(result.droppedForThreshold).toBe(0);
  });
});

describe('J2 ask validator (spec 4.2.2)', () => {
  it('passes a good answer untouched', () => {
    const result = validateAsk(askRequest(), goodAskAnswer());
    expect(result.dropped).toBe(0);
    expect(result.answer).toEqual(goodAskAnswer());
    expect(result.questionsAsked).toEqual(['laundry', 'leg']);
  });

  it('rejects a question about a known fact and replaces it from the fallback order', () => {
    const request = askRequest();
    request.trip.facts.push({ key: 'laundry', value: ['none'], source: 'user' });
    const result = validateAsk(request, goodAskAnswer());
    expect(result.drops).toEqual({ override: 1 });
    expect(result.answer.questions.map((q) => [q.fact, q.about])).toEqual([
      ['leg', { stop: 2 }],
      ['pull_ups', { person: 'p3' }],
    ]);
    expect(result.answer.questions[1].text).toBe('Does Ivy still need pull-ups?');
  });

  it('rejects an unsafe skip', () => {
    const answer = goodAskAnswer();
    answer.questions = [{ ...laundryQuestion(), skip_value: 'whenever', options: [...laundryQuestion().options, { label: 'Any time', value: 'whenever' }] }];
    const result = validateAsk(askRequest(), answer);
    expect(result.drops).toEqual({ bank: 1 });
    expect(result.answer.questions[0].fact).toBe('pull_ups');
  });

  it('rejects laundry "once" with no stop and replaces it from the fallback order', () => {
    const answer = goodAskAnswer();
    const { about: _stop, ...noStop } = laundryQuestion();
    answer.questions = [{ ...noStop, options: noStop.options.map((o) => (o.value === 'once' ? { ...o, label: 'Once at a stop' } : o)) }];
    const result = validateAsk(askRequest(), answer);
    expect(result.drops).toEqual({ bank: 1 });
    expect(result.answer.questions.map((q) => q.fact)).toEqual(['pull_ups']);
  });

  it('rejects health wording', () => {
    const answer = goodAskAnswer();
    answer.questions[0] = { ...laundryQuestion(), text: 'Does Leo’s eczema mean extra laundry?' };
    const result = validateAsk(askRequest(), answer);
    expect(result.drops).toEqual({ forbidden_fact: 1 });
    expect(JSON.stringify(result.answer)).not.toMatch(/eczema/i);
  });

  it('rejects a question that changes fewer than 2 lines', () => {
    const answer = goodAskAnswer();
    answer.questions = [
      {
        fact: 'sleeping',
        about: { person: 'p4' },
        because: 'Leo is 1 or 2',
        text: 'Where will Leo sleep?',
        options: [
          { label: 'Crib there', value: 'crib_there' },
          { label: 'Travel crib', value: 'travel_crib' },
        ],
        skip_value: 'crib_there',
      },
    ];
    expect(validateAsk(askRequest(), answer).drops).toEqual({ bank: 1 });
  });

  it('keeps one question per fact and subject', () => {
    const answer = goodAskAnswer();
    answer.questions.push({ ...laundryQuestion(), about: { stop: 3 } });
    const result = validateAsk(askRequest(), answer);
    expect(result.drops).toEqual({ duplicate: 1 });
    expect(result.answer.questions.filter((q) => q.fact === 'laundry')).toHaveLength(1);
  });

  it('drops assumptions over known facts, and names the trip from the first stop when no name is clean', () => {
    const request = askRequest();
    request.trip.facts.push({ key: 'style', value: ['light'], source: 'user' });
    const answer = { ...goodAskAnswer(), trip_names: ['Leo’s allergy trip'] };
    const result = validateAsk(request, answer);
    expect(result.answer.assumed_facts).toEqual([]);
    expect(result.answer.trip_names).toEqual(['Rome']);
    expect(result.drops).toEqual({ override: 1, forbidden_fact: 1 });
  });

  it('never returns more than 6 questions', () => {
    const answer = goodAskAnswer();
    answer.questions = Array.from({ length: 6 }, () => laundryQuestion());
    const result = validateAsk(askRequest(), answer);
    expect(result.answer.questions.length).toBeLessThanOrEqual(6);
  });
});
