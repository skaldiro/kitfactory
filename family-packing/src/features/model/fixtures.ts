/**
 * Valid sample records for tests: a guest household with two adults and a
 * three-year-old on a two-stop trip. Override any field per test.
 */
import type { Household, ItemLine, Person, Stop, Trip } from './entities';

export const IDS = {
  household: '11111111-1111-4111-8111-111111111111',
  adultA: '22222222-2222-4222-8222-222222222222',
  adultB: '33333333-3333-4333-8333-333333333333',
  kid: '44444444-4444-4444-8444-444444444444',
  trip: '55555555-5555-4555-8555-555555555555',
  stop1: '66666666-6666-4666-8666-666666666666',
  stop2: '77777777-7777-4777-8777-777777777777',
  line: '88888888-8888-4888-8888-888888888888',
} as const;

const NOW = '2026-12-13T18:00:00Z';

export const household = (o: Partial<Household> = {}): Household => ({
  id: IDS.household,
  created_at: NOW,
  admin_adult_id: null,
  home_country: 'US',
  plan: 'free',
  ...o,
});

export const adultPerson = (o: Partial<Person> = {}): Person => ({
  id: IDS.adultA,
  household_id: IDS.household,
  kind: 'adult',
  first_name: 'Sam',
  color: 'blue',
  removed_at: null,
  ...o,
});

export const kidPerson = (o: Partial<Person> = {}): Person => ({
  id: IDS.kid,
  household_id: IDS.household,
  kind: 'child',
  first_name: 'Ivy',
  color: 'yellow',
  removed_at: null,
  age_years: 3,
  age_months: null,
  age_set_on: '2026-12-01',
  ...o,
});

export const trip = (o: Partial<Trip> = {}): Trip => ({
  id: IDS.trip,
  household_id: IDS.household,
  name: 'Italy in July',
  name_source: 'user',
  status: 'ready',
  created_by: null,
  created_at: NOW,
  updated_at: NOW,
  getting_there: ['flying'],
  staying_in: ['rental'],
  activities: ['sightseeing', 'beach'],
  note: 'The apartment in Florence has a washer.',
  style: 'balanced',
  facts: [{ key: 'laundry', value: ['once'], about: { stop: 2 }, source: 'read', confirmed: true }],
  answers: [
    {
      question: 'Does Ivy still need pull-ups?',
      fact: 'pull_ups',
      about: { person_id: IDS.kid },
      option: 'nights',
      assumed: false,
      source: 'scout',
    },
  ],
  people: [IDS.adultA, IDS.adultB, IDS.kid],
  from_trip_id: null,
  digest: null,
  d1_shown_on: null,
  ...o,
});

export const stop = (o: Partial<Stop> = {}): Stop => ({
  id: IDS.stop1,
  household_id: IDS.household,
  trip_id: IDS.trip,
  position: 1,
  place_text: 'Rome',
  place: { label: 'Rome, Italy', country: 'IT', lat: 41.9, lon: 12.5, resolved_by: 'read' },
  start_date: '2027-07-01',
  end_date: '2027-07-05',
  arrive_by: null,
  stay_type: null,
  climate: null,
  ...o,
});

export const line = (o: Partial<ItemLine> = {}): ItemLine => ({
  id: IDS.line,
  household_id: IDS.household,
  trip_id: IDS.trip,
  owner_person_id: IDS.kid,
  catalog_item_id: 'clothing-socks',
  name: 'Socks',
  renamed: false,
  category: 'clothing',
  need: 3,
  packed: 0,
  shopping: 'have',
  bag_id: null,
  note: '',
  source: 'rule',
  reason: null,
  scout_run_id: null,
  size_check: false,
  updated_at: NOW,
  updated_by: null,
  ...o,
});
