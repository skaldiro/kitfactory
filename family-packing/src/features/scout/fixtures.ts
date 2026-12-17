/**
 * Test trips for Scout's J1 and J2 code (W6-02): the Rossi family's Italy
 * trip from the spec's examples. Test only.
 */
import type { AskAnswer, AskRequest, Question, ReadRequest, TripSummary } from './schema.ts';

export const italyTrip = (): TripSummary => ({
  nights: 10,
  stops: [
    { position: 1, label: 'Rome, Italy', country: 'IT', start_date: '2027-07-01', end_date: '2027-07-05' },
    { position: 2, label: 'Florence, Italy', country: 'IT', start_date: '2027-07-05', end_date: '2027-07-09' },
    { position: 3, label: 'Cinque Terre, Italy', country: 'IT', start_date: '2027-07-09', end_date: '2027-07-11' },
  ],
  facts: [
    { key: 'getting_there', value: ['flying'], source: 'user' },
    { key: 'staying_in', value: ['hotel'], source: 'user' },
    { key: 'doing', value: ['sightseeing'], source: 'user' },
  ],
  people: [
    { ref: 'p1', first_name: 'Ana', age_band: 'adult' },
    { ref: 'p2', first_name: 'Ben', age_band: 'adult' },
    { ref: 'p3', first_name: 'Ivy', age_band: '3to5' },
    { ref: 'p4', first_name: 'Leo', age_band: '1to2' },
  ],
});

export const askRequest = (trip: TripSummary = italyTrip()): AskRequest => ({
  trip,
  unknown_facts: [
    { key: 'pull_ups', about: { person: 'p3' }, lines_changed: 2 },
    { key: 'pull_ups', about: { person: 'p4' }, lines_changed: 2 },
    { key: 'laundry', lines_changed: 12 },
    { key: 'leg', about: { stop: 2 }, lines_changed: 3 },
    { key: 'leg', about: { stop: 3 }, lines_changed: 3 },
    { key: 'stay', about: { stop: 2 }, lines_changed: 4 },
    { key: 'stay', about: { stop: 3 }, lines_changed: 4 },
    { key: 'style', lines_changed: 6 },
    { key: 'weather', about: { stop: 1 }, lines_changed: 5 },
    { key: 'getting_around', about: { person: 'p3' }, lines_changed: 3 },
    { key: 'getting_around', about: { person: 'p4' }, lines_changed: 3 },
    { key: 'sleeping', about: { person: 'p4' }, lines_changed: 1 },
  ],
  memories: [],
});

export const readRequest = (text: string): ReadRequest => ({
  mode: 'trip_note',
  text,
  people: italyTrip().people,
  stops: [
    { position: 1, place_text: 'Rome' },
    { position: 2, place_text: 'Florence' },
    { position: 3, place_text: 'Cinque Terre' },
  ],
});

export const laundryQuestion = (): Question => ({
  fact: 'laundry',
  about: { stop: 2 },
  because: 'it’s 10 nights',
  text: 'Can you do laundry in Florence?',
  options: [
    { label: 'No', value: 'none' },
    { label: 'Once, in Florence', value: 'once' },
    { label: 'About once a week', value: 'weekly' },
  ],
  skip_value: 'weekly',
});

export const goodAskAnswer = (): AskAnswer => ({
  questions: [
    laundryQuestion(),
    {
      fact: 'leg',
      about: { stop: 2 },
      because: 'you have 3 stops',
      text: 'How are you getting from Rome to Florence?',
      options: [
        { label: 'Train', value: 'train' },
        { label: 'Driving', value: 'driving' },
      ],
      skip_value: 'train',
    },
  ],
  assumed_facts: [{ key: 'style', value: ['balanced'], reason: 'Most families pack balanced' }],
  trip_names: ['Italy', 'Rome to Cinque Terre'],
});
