import { newId } from '../../lib/id';
import { kidPerson, adultPerson, household } from '../model/fixtures';
import { ensureHousehold } from '../store/open';
import { createStore, memoryBackend, DRAFT_KEY } from '../store/store';
import { dayLabel, monthGrid, stopRange, todayOn, tripSpan } from './dates';
import {
  blankStop,
  checkStopDates,
  createTripFromDraft,
  missingForContinue,
  newDraft,
  older,
  sentenceList,
  setStopDates,
  tripDates,
  tripName,
  younger,
  type TripDraft,
} from './draft';
import { DRAFT_NOW, readyDraft } from './fixtures';

describe('dates (R16 wording)', () => {
  it('words a trip and a stop', () => {
    expect(tripSpan('2026-11-20', '2026-11-29')).toBe('Nov 20–29');
    expect(tripSpan('2026-11-28', '2026-12-03')).toBe('Nov 28–Dec 3');
    expect(stopRange('2026-11-23', '2026-11-26')).toBe('Nov 23 → 26');
    expect(stopRange('2026-11-30', '2026-12-02')).toBe('Nov 30 → Dec 2');
    expect(dayLabel('2026-11-20')).toBe('Fri Nov 20');
  });

  it('lays out a month Sunday first', () => {
    // Nov 1 2026 is a Sunday: no blanks. Dec 1 2026 is a Tuesday: two.
    const november = monthGrid(2026, 10);
    expect(november[0]).toBe('2026-11-01');
    expect(november).toHaveLength(30);
    expect(monthGrid(2026, 11).slice(0, 3)).toEqual([null, null, '2026-12-01']);
  });

  it("reads today in the phone's own time zone", () => {
    expect(todayOn(new Date(2026, 11, 13, 23, 59))).toBe('2026-12-13');
  });
});

describe('a new draft', () => {
  it('starts a phone with no crew with 2 adults to name (decision 14)', () => {
    const draft = newDraft([], DRAFT_NOW);
    expect(draft.people.map((p) => [p.kind, p.name])).toEqual([
      ['adult', ''],
      ['adult', ''],
    ]);
    expect(new Set(draft.people.map((p) => p.color)).size).toBe(2);
    expect(draft.stops).toHaveLength(1);
    expect(draft.touched).toBe(false);
  });

  it('starts a returning household with its whole current crew (spec S02)', () => {
    const gone = adultPerson({ id: newId(), first_name: 'Max', removed_at: '2026-12-01T00:00:00Z' });
    const draft = newDraft([adultPerson(), kidPerson(), gone], DRAFT_NOW);
    expect(draft.people.map((p) => p.name)).toEqual(['Sam', 'Ivy']);
    expect(draft.people[1].kind).toBe('child');
  });
});

describe("a kid's age stepper (S02-8)", () => {
  it('goes 22 mos, 23 mos, 2 yrs on plus and back on minus', () => {
    expect([older(22), older(23)]).toEqual([23, 24]);
    expect([younger(24), younger(23)]).toEqual([23, 22]);
    expect(younger(36)).toBe(24);
    expect(older(24)).toBe(36);
  });

  it('stays between 0 months and 17 years', () => {
    expect(younger(0)).toBe(0);
    expect(older(17 * 12)).toBe(17 * 12);
  });

  it('steps an age that aged forward to whole years', () => {
    expect(younger(30)).toBe(24);
    expect(older(30)).toBe(36);
  });
});

describe('stop dates', () => {
  const twoStops = (): TripDraft => readyDraft();

  it('moves the next stop to start the day this one ends (S02-2)', () => {
    const draft = setStopDates(twoStops(), 0, '2027-01-12', '2027-01-14');
    expect(draft.stops[1]).toMatchObject({ start: '2027-01-14', end: '2027-01-18' });
    expect(checkStopDates(twoStops(), 0, '2027-01-12', '2027-01-14')).toEqual({ kind: 'ok', movesNext: 'Florence' });
  });

  it('asks before covering the next stop, then moves it keeping its nights', () => {
    expect(checkStopDates(twoStops(), 0, '2027-01-12', '2027-01-20')).toEqual({ kind: 'swallows', next: 'Florence' });
    const draft = setStopDates(twoStops(), 0, '2027-01-12', '2027-01-20');
    expect(draft.stops[1]).toMatchObject({ start: '2027-01-20', end: '2027-01-23' });
  });

  it("won't let a stop start before the previous one ends", () => {
    expect(checkStopDates(twoStops(), 1, '2027-01-13', '2027-01-18')).toMatchObject({ kind: 'before-previous', previous: 'Rome' });
  });

  it('gives a new stop the previous end as its start', () => {
    expect(blankStop(twoStops().stops[1])).toMatchObject({ start: '2027-01-18', end: null });
  });

  it('spans the trip from first arrive to last leave', () => {
    expect(tripDates(twoStops().stops)).toEqual({ start: '2027-01-12', end: '2027-01-18', nights: 6, span: 'Jan 12–18' });
  });
});

describe('Continue (S02-3)', () => {
  it('says what is missing, in the order the form reads', () => {
    const draft = newDraft([], DRAFT_NOW);
    expect(missingForContinue(draft)).toBe('Add where you’re going.');
    const placed = { ...draft, stops: [{ ...draft.stops[0], place: 'Rome' }] };
    expect(missingForContinue(placed)).toBe('Add dates for Rome.');
    const dated = setStopDates(placed, 0, '2027-01-12', '2027-01-15');
    expect(missingForContinue(dated)).toBe('Add a name for person 1.');
    expect(missingForContinue({ ...dated, people: [] })).toBe('Add someone who’s coming.');
    expect(missingForContinue(readyDraft())).toBeNull();
  });
});

describe('creating the trip (S02-1, S04)', () => {
  it('saves the trip, its stops and its people with the household', async () => {
    const store = createStore(memoryBackend());
    const trip = await createTripFromDraft(store, readyDraft(), DRAFT_NOW);
    expect(trip).toMatchObject({
      name: 'Rome',
      status: 'building',
      getting_there: ['flying', 'train'],
      staying_in: ['hotel'],
      activities: ['sightseeing', 'museums'],
      note: 'The Florence apartment has a washer.',
    });
    const people = await store.list('people');
    expect(people.map((p) => [p.first_name, p.kind]).sort()).toEqual([
      ['Ivy', 'child'],
      ['Nadia', 'adult'],
      ['Sam', 'adult'],
    ]);
    expect(people.find((p) => p.first_name === 'Ivy')).toMatchObject({ age_years: 3, age_months: null, age_set_on: '2026-12-13' });
    const stops = await store.list('stops', (s) => s.trip_id === trip.id);
    expect(stops.map((s) => [s.position, s.place_text]).sort()).toEqual([
      [1, 'Rome'],
      [2, 'Florence'],
    ]);
  });

  it('keeps months for a kid under 2', async () => {
    const store = createStore(memoryBackend());
    const draft = readyDraft();
    draft.people[2] = { ...draft.people[2], months: 18 };
    await createTripFromDraft(store, draft, DRAFT_NOW);
    const ivy = (await store.list('people')).find((p) => p.first_name === 'Ivy');
    expect(ivy).toMatchObject({ age_years: 1, age_months: 18 });
  });

  it("updates a crew kid's age and its date only when it changed (decision 13)", async () => {
    const store = createStore(memoryBackend());
    await store.put('households', household());
    const ivy = kidPerson();
    await store.put('people', ivy);
    await ensureHousehold(store);
    const draft = newDraft([ivy], DRAFT_NOW);
    const ready = { ...readyDraft(), people: draft.people };
    await createTripFromDraft(store, ready, DRAFT_NOW);
    expect(await store.get('people', ivy.id)).toEqual(ivy);

    const older1 = { ...ready, people: [{ ...draft.people[0], months: older(draft.people[0].months) }] };
    await createTripFromDraft(store, older1, DRAFT_NOW);
    expect(await store.get('people', ivy.id)).toMatchObject({ id: ivy.id, age_set_on: '2026-12-13' });
  });

  it('uses a renamed trip name', () => {
    expect(tripName({ ...readyDraft(), name: 'Italy' })).toBe('Italy');
    expect(tripName({ ...readyDraft(), name: null })).toBe('Rome');
  });

  it('refuses a draft that is not ready', async () => {
    const store = createStore(memoryBackend());
    await expect(createTripFromDraft(store, newDraft([], DRAFT_NOW), DRAFT_NOW)).rejects.toThrow(/isn't ready/);
    expect(await store.list('trips')).toEqual([]);
  });
});

describe('the draft on the phone (S01a-3)', () => {
  it('reads back a saved draft, and forgets it', async () => {
    const backend = memoryBackend();
    const store = createStore(backend);
    const draft = readyDraft();
    await store.putDraft(draft);
    // A new store on the same backend, as after the app is killed.
    expect(await createStore(backend).getDraft()).toEqual(draft);
    await store.clearDraft();
    expect(await store.getDraft()).toBeNull();
  });

  it('never exports the draft with the household', async () => {
    const store = createStore(memoryBackend());
    const trip = await createTripFromDraft(store, readyDraft(), DRAFT_NOW);
    await store.putDraft({ ...readyDraft(), note: 'Only in the draft' });
    const exported = await store.exportHousehold(trip.household_id);
    expect(JSON.stringify(exported)).not.toContain('Only in the draft');
  });

  it('reads a damaged draft as none', async () => {
    const backend = memoryBackend();
    await backend.setItem(DRAFT_KEY, '{ not json');
    expect(await createStore(backend).getDraft()).toBeNull();
  });
});

describe('words', () => {
  it('lists chips as a sentence', () => {
    expect(sentenceList(['Flying'])).toBe('Flying');
    expect(sentenceList(['Flying', 'Train'])).toBe('Flying and train');
    expect(sentenceList(['Sightseeing', 'Museums', 'Hiking'])).toBe('Sightseeing, museums and hiking');
  });
});
