/** A filled-in new-trip draft for tests: two stops, two adults and a kid (W3-01's phone check). */
import { newDraft, type TripDraft } from './draft';

export const DRAFT_NOW = new Date('2026-12-13T18:00:00Z');

export function readyDraft(now: Date = DRAFT_NOW): TripDraft {
  const draft = newDraft([], now);
  const [a, b] = draft.people;
  return {
    ...draft,
    touched: true,
    stops: [
      { ...draft.stops[0], place: 'Rome', start: '2027-01-12', end: '2027-01-15' },
      { key: '11111111-2222-4333-8444-555555555555', place: 'Florence', start: '2027-01-15', end: '2027-01-18' },
    ],
    people: [
      { ...a, name: 'Nadia' },
      { ...b, name: 'Sam' },
      { key: '66666666-7777-4888-8999-aaaaaaaaaaaa', crew_id: null, name: 'Ivy', kind: 'child', months: 36, color: 'yellow' },
    ],
    getting_there: ['flying', 'train'],
    staying_in: ['hotel'],
    activities: ['sightseeing', 'museums'],
    note: 'The Florence apartment has a washer.',
  };
}
