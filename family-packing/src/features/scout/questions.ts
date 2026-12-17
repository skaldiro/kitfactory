/**
 * Scout's questions on S03 (spec 4.1.3, 4.2.2): the example bank, which is
 * also the fallback set the phone asks when Scout fails, and the words the
 * screen shows around any question, Scout's or the bank's.
 *
 * - `triggeredFacts` lists the facts a trip still needs, in table order. The
 *   phone sends them to J2 as `unknown_facts`, with how many lines each one
 *   changes (impact.ts).
 * - `fallbackQuestions` turns those facts into the bank's questions, in table
 *   order, up to 6, leaving out any that change fewer than 2 lines. The
 *   function uses it to replace a question the validator rejects; the phone
 *   uses it when Scout fails.
 *
 * Relative imports only: the Edge Functions import this file too.
 */
import { FACT_SOURCES, FACTS, type AgeBand, type FactKey, type FactSource } from '../model/vocab.ts';
import type { AskRequest, PersonRef, Question, TripSummary } from './schema.ts';

export const MAX_QUESTIONS = 6;
/** A question whose answer changes fewer lines than this is not asked (spec 4.1.3). */
export const MIN_LINES_CHANGED = 2;

export type QuestionAbout = { stop?: number; person?: string };
export type UnknownFact = AskRequest['unknown_facts'][number];

/** The bank's rows, in table order (spec 4.1.3). Ties between Scout's questions follow it too. */
export const BANK_ORDER = [
  'pull_ups', // K1
  'car_seats', // K4
  'laundry', // L1
  'leg', // T1
  'stay', // A1
  'style', // S1
  'weather', // W1
  'getting_around', // K2
  'sleeping', // K3
  'dress_code', // E1
  'hikes', // H1
  'ski_gear', // X1
  'camping_gear', // G1
] as const satisfies readonly FactKey[];
export type BankFact = (typeof BANK_ORDER)[number];

/** Bank id per fact, recorded in `scout_runs.questions_asked` as the fact key. */
export const BANK_IDS: Record<BankFact, string> = {
  pull_ups: 'K1',
  car_seats: 'K4',
  laundry: 'L1',
  leg: 'T1',
  stay: 'A1',
  style: 'S1',
  weather: 'W1',
  getting_around: 'K2',
  sleeping: 'K3',
  dress_code: 'E1',
  hikes: 'H1',
  ski_gear: 'X1',
  camping_gear: 'G1',
};

// Words the screen shows ---------------------------------------------------------

/** The short key on an answered row (S03, S04). */
export const FACT_LABELS: Record<FactKey, string> = {
  getting_there: 'Getting there',
  staying_in: 'Staying in',
  laundry: 'Laundry',
  luggage: 'Luggage',
  doing: 'Doing',
  style: 'Style',
  car_seats: 'Car seats',
  dress_code: 'Dress',
  hikes: 'Hikes',
  ski_gear: 'Skis',
  camping_gear: 'Camping',
  leg: 'Leg',
  stay: 'Stay',
  weather: 'Weather',
  pull_ups: 'Pull-ups',
  getting_around: 'Around',
  sleeping: 'Sleep',
  travels_with: 'Gear',
};

/** Why the answer matters, under the question (S03 "sub" line). */
export const FACT_WHY: Partial<Record<FactKey, string>> = {
  pull_ups: 'So I can count them instead of guessing.',
  car_seats: 'Car seats go on the shared list, one per child.',
  laundry: 'It decides how many outfits each person packs.',
  leg: 'It decides what goes in the travel-day bag.',
  stay: 'A rental means no towels to pack. A hotel means no laundry kit.',
  style: 'It decides the extras, never the everyday counts.',
  weather: 'So the right layers go in.',
  getting_around: 'It changes the shared gear and the day bag.',
  sleeping: 'A travel crib and its sheets take real space.',
  dress_code: 'It decides the outfit and shoes for each person.',
  hikes: 'Trail shoes and day packs, or just good sneakers.',
  ski_gear: 'It decides whether the ski gear comes with you.',
  camping_gear: 'Tent, sleeping bags and the stove go on the shared list.',
};

/** One detail line per fact value, on the option cards. */
export const VALUE_DETAILS: Partial<Record<FactKey, Record<string, string>>> = {
  pull_ups: { nights: 'Packed for every night', day_and_night: 'Packed for days too', no: 'None packed' },
  car_seats: { bringing: 'On the shared list', renting: 'Booked with the car', not_needed: 'None packed' },
  laundry: { none: 'Clothes for every day', once: 'Clothes until the wash', weekly: 'A week of clothes', whenever: 'A few days of clothes' },
  leg: { flying: 'Liquids bag', driving: 'Car kit, car seats', train: 'Snacks, one bag each', ferry: 'Motion bands' },
  stay: { hotel: 'Towels there', rental: 'Kitchen, maybe a washer', family_friends: 'Guest basics', camping: 'Shared gear', cruise: 'A dressy night' },
  style: { light: 'Carry-ons only', balanced: 'One checked bag', ready: 'For anything' },
  weather: { warm: 'Shorts and sun', mild: 'Layers', cold: 'Coats and hats', mix: 'A bit of everything' },
  getting_around: { stroller: 'Stroller and its kit', carrier: 'Hands free on stairs', on_foot: 'Good shoes', mix: 'Stroller plus carrier' },
  sleeping: { crib_there: 'Nothing to bring', travel_crib: 'Crib, sheets, blackout shade', shares_bed: 'Nothing to bring' },
  dress_code: { formal: 'A formal outfit each', smart_casual: 'Something nice each', casual: 'Everyday clothes' },
  hikes: { short_walks: 'Sneakers are fine', day_hikes: 'Boots, packs, water' },
  ski_gear: { renting: 'Ski clothes only', own: 'Skis, boots, helmets', clothes_only: 'Ski clothes only' },
  camping_gear: { own: 'Tent, bags, mats, stove', provided: 'Bedding only' },
};

/**
 * Skip values that keep the items (spec 4.1.3: "skipping assumes the item
 * comes"). A Scout question whose skip value is not here is rejected. Facts
 * not listed take any value (a leg or a stay has no safer choice).
 */
export const SAFE_SKIPS: Partial<Record<FactKey, readonly string[]>> = {
  pull_ups: ['nights', 'day_and_night'],
  car_seats: ['bringing'],
  laundry: ['none', 'weekly'],
  luggage: ['one_checked', 'checked_as_needed'],
  style: ['balanced', 'ready'],
  weather: ['mix'],
  getting_around: ['stroller', 'mix'],
  sleeping: ['crib_there', 'travel_crib'],
  dress_code: ['smart_casual', 'formal'],
  hikes: ['day_hikes'],
  ski_gear: ['renting', 'own'],
  camping_gear: ['own'],
};

export function isSafeSkip(fact: FactKey, value: string): boolean {
  const safe = SAFE_SKIPS[fact];
  return safe ? safe.includes(value) : true;
}

const BAND_WORDS: Record<AgeBand, string> = {
  under1: 'under 1',
  '1to2': '1 or 2',
  '3to5': '3 to 5',
  '6to12': '6 to 12',
  '13to17': 'a teen',
  adult: 'an adult',
};

// What a trip still needs -----------------------------------------------------------

/** Sources that count as knowing a fact: a person said it, a memory or default, or the note (spec 4.1.1). */
const KNOWING: readonly FactSource[] = FACT_SOURCES.filter((s) => s !== 'assumed' && s !== 'rule_default');

const sameAbout = (a: QuestionAbout | undefined, b: QuestionAbout | undefined) =>
  (a?.stop ?? null) === (b?.stop ?? null) && (a?.person ?? null) === (b?.person ?? null);

/** True when the fact is known from a source higher than Scout's guess (spec 4.1.1). */
export function isKnown(trip: TripSummary, key: FactKey, about?: QuestionAbout): boolean {
  if (key === 'leg' && about?.stop !== undefined && trip.stops.find((s) => s.position === about.stop)?.arrive_by) return true;
  if (key === 'stay' && about?.stop !== undefined && trip.stops.find((s) => s.position === about.stop)?.stay) return true;
  // A trip fact is one subject: a laundry fact about Florence still answers "laundry on this trip".
  const trip_scope = FACTS[key].scope === 'trip';
  return trip.facts.some((f) => f.key === key && KNOWING.includes(f.source) && (trip_scope || sameAbout(f.about, about)));
}

function values(trip: TripSummary, key: FactKey): string[] {
  return trip.facts.filter((f) => f.key === key && KNOWING.includes(f.source)).flatMap((f) => f.value);
}

const isChild = (p: PersonRef) => p.age_band !== 'adult';
const bandIn = (p: PersonRef, bands: readonly AgeBand[]) => bands.includes(p.age_band);
const bringsGear = (p: PersonRef, gear: string) => p.travels_with?.includes(gear as never) ?? false;

/**
 * The bank's triggers (spec 4.1.3), as facts still unknown, in table order:
 * by bank row, then stop, then person. A fact known from a higher source is
 * never listed (S03-1).
 */
export function triggeredFacts(trip: TripSummary, opts: { defaultStyle?: string } = {}): { key: BankFact; about?: QuestionAbout }[] {
  const out: { key: BankFact; about?: QuestionAbout }[] = [];
  const add = (key: BankFact, about?: QuestionAbout) => {
    if (!isKnown(trip, key, about)) out.push(about ? { key, about } : { key });
  };
  const kids = trip.people.filter(isChild);
  const stops = [...trip.stops].sort((a, b) => a.position - b.position);
  const travel = new Set([
    ...values(trip, 'getting_there'),
    ...values(trip, 'leg'),
    ...stops.flatMap((s) => (s.arrive_by ? [s.arrive_by] : [])),
  ]);
  const stays = new Set([
    ...values(trip, 'staying_in'),
    ...values(trip, 'stay'),
    ...stops.flatMap((s) => (s.stay ? [s.stay] : [])),
  ]);
  const doing = new Set(values(trip, 'doing'));
  if (doing.size === 0) doing.add('sightseeing'); // the rule default (spec 4.1.2)
  if (stays.size === 0) stays.add('hotel');

  // K1: a child aged 2 to 5 (bands 1to2 and 3to5), unless the crew says pull-ups already.
  for (const p of kids) if (bandIn(p, ['1to2', '3to5']) && !bringsGear(p, 'pull_ups')) add('pull_ups', { person: p.ref });
  // K4: a child under 8 and driving.
  if (travel.has('driving') && kids.some((p) => bandIn(p, ['under1', '1to2', '3to5']) && !bringsGear(p, 'car_seat'))) add('car_seats');
  // L1: 5 or more nights.
  if (trip.nights >= 5) add('laundry');
  // T1: each leg after the first stop.
  for (const s of stops) if (s.position > 1) add('leg', { stop: s.position });
  // A1: 3 or more stops, or more than 7 nights; each stop after the first.
  if (stops.length >= 3 || trip.nights > 7) for (const s of stops) if (s.position > 1) add('stay', { stop: s.position });
  // S1: no default style, and 2 or more stops or flying.
  if (!opts.defaultStyle && (stops.length >= 2 || travel.has('flying'))) add('style');
  // W1: a stop with no usual weather.
  for (const s of stops) if (!s.climate) add('weather', { stop: s.position });
  // K2: a child under 5, and sightseeing, a theme park or hiking.
  if (['sightseeing', 'theme_park', 'hiking'].some((a) => doing.has(a))) {
    for (const p of kids) if (bandIn(p, ['under1', '1to2', '3to5']) && !bringsGear(p, 'stroller')) add('getting_around', { person: p.ref });
  }
  // K3: a child under 3, and a stay that is not camping.
  if ([...stays].some((s) => s !== 'camping')) {
    for (const p of kids) if (bandIn(p, ['under1', '1to2']) && !bringsGear(p, 'travel_crib')) add('sleeping', { person: p.ref });
  }
  if (doing.has('event')) add('dress_code');
  if (doing.has('hiking')) add('hikes');
  if (doing.has('skiing')) add('ski_gear');
  if (stays.has('camping')) add('camping_gear');
  return out;
}

/** Table order for any fact and subject: bank row, then stop, then person ref. */
export function bankRank(key: FactKey, about?: QuestionAbout): [number, number, number] {
  const row = (BANK_ORDER as readonly string[]).indexOf(key);
  const person = about?.person ? Number(about.person.slice(1)) : 0;
  return [row === -1 ? BANK_ORDER.length : row, about?.stop ?? 0, person];
}

export function byBankOrder<T extends { key?: FactKey; fact?: FactKey; about?: QuestionAbout }>(a: T, b: T): number {
  const ra = bankRank((a.key ?? a.fact) as FactKey, a.about);
  const rb = bankRank((b.key ?? b.fact) as FactKey, b.about);
  return ra[0] - rb[0] || ra[1] - rb[1] || ra[2] - rb[2];
}

// The bank's questions ----------------------------------------------------------------

const opt = (label: string, value: string) => ({ label, value });

/** The bank's question for one fact, names filled in; null when the subject isn't on the trip. */
export function bankQuestion(trip: TripSummary, key: FactKey, about?: QuestionAbout): Question | null {
  const person = about?.person ? trip.people.find((p) => p.ref === about.person) : undefined;
  const stops = [...trip.stops].sort((a, b) => a.position - b.position);
  const stop = about?.stop !== undefined ? stops.find((s) => s.position === about.stop) : undefined;
  const before = stop ? stops[stops.indexOf(stop) - 1] : undefined;
  const name = person?.first_name ?? '';
  const place = stop ? shortPlace(stop.label) : '';
  const q = (because: string, text: string, options: { label: string; value: string }[], skip: string): Question => ({
    fact: key,
    ...(about ? { about } : {}),
    because: clip(because, 100),
    text: clip(text, 120),
    options: options.map((o) => ({ ...o, label: clip(o.label, 40) })),
    skip_value: skip,
  });
  const travel = values(trip, 'getting_there');
  const stays = values(trip, 'staying_in');
  switch (key) {
    case 'pull_ups':
      if (!person) return null;
      return q(`${name} is ${BAND_WORDS[person.age_band]}`, `Does ${name} still need pull-ups?`, [opt('Nights only', 'nights'), opt('Day and night', 'day_and_night'), opt('Not anymore', 'no')], 'nights');
    case 'car_seats':
      return q('you’re driving with little ones', 'Car seats: bringing them or renting?', [opt('Bringing', 'bringing'), opt('Renting there', 'renting'), opt('Not needed', 'not_needed')], 'bringing');
    case 'laundry': {
      const longest = [...stops].sort((a, b) => nightsOf(b) - nightsOf(a))[0];
      const options = [opt('No', 'none'), opt('About once a week', 'weekly'), opt('Whenever we want', 'whenever')];
      if (longest) options.splice(1, 0, opt(`Once, at ${shortPlace(longest.label)}`, 'once'));
      return {
        ...q(`it’s ${trip.nights} nights`, 'Can you do laundry on this trip?', options, trip.nights > 7 ? 'weekly' : 'none'),
        ...(longest ? { about: { stop: longest.position } } : {}),
      };
    }
    case 'leg': {
      if (!stop || !before) return null;
      const skip = travel[0] ?? 'flying';
      return q(`you have ${stops.length} stops`, `How are you getting from ${shortPlace(before.label)} to ${place}?`, [opt('Flying', 'flying'), opt('Driving', 'driving'), opt('Train', 'train'), opt('Ferry', 'ferry')], skip);
    }
    case 'stay': {
      if (!stop) return null;
      const options = [opt('Hotel', 'hotel'), opt('Rental', 'rental'), opt('Family or friends', 'family_friends'), opt('Camping', 'camping')];
      const skip = options.some((o) => o.value === stays[0]) ? stays[0] : 'hotel';
      const because = stops.length >= 3 ? `you have ${stops.length} stops` : `it’s ${trip.nights} nights`;
      return q(because, `Staying somewhere different in ${place}?`, options, skip);
    }
    case 'style': {
      const because = stops.length >= 2 ? `you have ${stops.length} stops` : 'you’re flying';
      return q(because, 'How do you like to pack?', [opt('Light', 'light'), opt('Balanced', 'balanced'), opt('Ready', 'ready')], 'balanced');
    }
    case 'weather':
      if (!stop) return null;
      return q(`I don’t have the usual weather for ${place}`, `What weather are you expecting in ${place}?`, [opt('Warm', 'warm'), opt('Mild', 'mild'), opt('Cold', 'cold'), opt('A mix', 'mix')], 'mix');
    case 'getting_around':
      if (!person) return null;
      return q(`${name} is ${BAND_WORDS[person.age_band]}`, `How does ${name} get around on sightseeing days?`, [opt('Stroller', 'stroller'), opt('Carrier', 'carrier'), opt('On foot', 'on_foot'), opt('A mix', 'mix')], 'stroller');
    case 'sleeping':
      if (!person) return null;
      return q(`${name} is ${BAND_WORDS[person.age_band]}`, `Where will ${name} sleep?`, [opt('Crib there', 'crib_there'), opt('We bring a travel crib', 'travel_crib'), opt('Shares a bed', 'shares_bed')], 'crib_there');
    case 'dress_code':
      return q('you picked a wedding or event', 'What’s the dress code for the event?', [opt('Formal', 'formal'), opt('Smart casual', 'smart_casual'), opt('Casual', 'casual')], 'smart_casual');
    case 'hikes':
      return q('you picked hiking', 'What kind of hikes?', [opt('Short walks', 'short_walks'), opt('Day hikes', 'day_hikes')], 'day_hikes');
    case 'ski_gear':
      return q('you picked skiing', 'Renting ski gear there?', [opt('Renting skis and boots', 'renting'), opt('Bringing our own', 'own'), opt('Clothes only', 'clothes_only')], 'renting');
    case 'camping_gear':
      return q('you’re camping', 'Camping gear: bringing it or is it there?', [opt('Bringing our own', 'own'), opt('It’s provided', 'provided')], 'own');
    default:
      return null;
  }
}

/**
 * The fallback set: the triggered facts that change at least 2 lines, in
 * table order, as the bank's questions, up to `max` (spec 4.1.3). Facts in
 * `skip` (already asked) are left out.
 */
export function fallbackQuestions(
  trip: TripSummary,
  unknown: readonly UnknownFact[],
  opts: { max?: number; skip?: readonly { fact: FactKey; about?: QuestionAbout }[] } = {},
): Question[] {
  const max = opts.max ?? MAX_QUESTIONS;
  const taken = opts.skip ?? [];
  const out: Question[] = [];
  for (const u of [...unknown].sort(byBankOrder)) {
    if (out.length >= max) break;
    if (u.lines_changed < MIN_LINES_CHANGED || isKnown(trip, u.key, u.about)) continue;
    if (taken.some((t) => coversSame(t.fact, t.about, u.key, u.about))) continue;
    if (out.some((q) => coversSame(q.fact, q.about, u.key, u.about))) continue;
    const question = bankQuestion(trip, u.key, u.about);
    if (question) out.push(question);
  }
  return out;
}

/**
 * Two questions fill the same fact for the same subject. A trip fact is one
 * subject, whatever stop a laundry question names.
 */
export function coversSame(aKey: FactKey, aAbout: QuestionAbout | undefined, bKey: FactKey, bAbout: QuestionAbout | undefined): boolean {
  if (aKey !== bKey) return false;
  if (FACTS[aKey].scope === 'trip') return true;
  return sameAbout(aAbout, bAbout);
}

/** "Skip, I'll assume Nights only": the skip link under a question. */
export function skipLabel(question: Pick<Question, 'options' | 'skip_value' | 'fact'>): string {
  const option = question.options.find((o) => o.value === question.skip_value);
  const what = option?.label ?? VALUE_DETAILS[question.fact]?.[question.skip_value] ?? question.skip_value;
  return `Skip, I’ll assume ${lowerFirst(what)}`;
}

/** The value's words: the option label when there is one, else a plain reading of the value. */
export function valueLabel(question: Pick<Question, 'options'> | undefined, value: string): string {
  return question?.options.find((o) => o.value === value)?.label ?? humanize(value);
}

export function humanize(value: string): string {
  const words = value.replace(/_/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function lowerFirst(s: string): string {
  // Keep words that read as names (Once, at Florence) as they are after the first letter.
  return s.charAt(0).toLowerCase() + s.slice(1);
}

function clip(s: string, max: number): string {
  return s.length <= max ? s : `${s.slice(0, max - 1).trimEnd()}…`;
}

/** "Florence, Italy" reads as "Florence" in a question. */
export function shortPlace(label: string): string {
  return label.split(',')[0].trim() || label;
}

function nightsOf(stop: TripSummary['stops'][number]): number {
  return Math.round((Date.parse(stop.end_date) - Date.parse(stop.start_date)) / 86_400_000);
}
