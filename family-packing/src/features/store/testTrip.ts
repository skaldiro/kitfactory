/**
 * A stand-in for the trip form until W3-01 builds it: saves a small trip with
 * the household's crew, so the W3-02 phone check (create, close, reopen in
 * airplane mode) can run today. Delete with the test-trip panel when S02 lands.
 */
import { newId } from '../../lib/id';
import type { Person, Stop, Trip } from '../model/entities';
import { ensureHousehold } from './open';
import type { Store } from './store';

const DAY = 24 * 60 * 60 * 1000;
const isoDate = (d: Date) => d.toISOString().slice(0, 10);

/** The household's current crew, starting with 2 adults on a phone that has none (decision 14). */
export async function ensureCrew(store: Store, householdId: string): Promise<Person[]> {
  const crew = await store.list('people', (p) => p.household_id === householdId && p.removed_at === null);
  if (crew.length > 0) return crew;
  const adults: Person[] = [
    { id: newId(), household_id: householdId, kind: 'adult', first_name: 'Sam', color: 'blue', removed_at: null },
    { id: newId(), household_id: householdId, kind: 'adult', first_name: 'Alex', color: 'mint', removed_at: null },
  ];
  for (const adult of adults) await store.put('people', adult);
  return adults;
}

export async function createTestTrip(store: Store, now: Date = new Date()): Promise<Trip> {
  const household = await ensureHousehold(store, () => now);
  const crew = await ensureCrew(store, household.id);
  const count = (await store.list('trips', (t) => t.household_id === household.id)).length;
  const stamp = now.toISOString();
  const trip: Trip = {
    id: newId(),
    household_id: household.id,
    name: `Test trip ${count + 1}`,
    name_source: 'user',
    status: 'draft',
    created_by: null,
    created_at: stamp,
    updated_at: stamp,
    getting_there: ['driving'],
    staying_in: ['rental'],
    activities: [],
    note: '',
    style: 'balanced',
    facts: [],
    answers: [],
    people: crew.map((p) => p.id),
    from_trip_id: null,
    digest: null,
    d1_shown_on: null,
  };
  const stop: Stop = {
    id: newId(),
    household_id: household.id,
    trip_id: trip.id,
    position: 1,
    place_text: 'Lake Tahoe',
    place: null,
    start_date: isoDate(new Date(now.getTime() + 30 * DAY)),
    end_date: isoDate(new Date(now.getTime() + 34 * DAY)),
    arrive_by: null,
    stay_type: null,
    climate: null,
  };
  // The trip first: a stop never exists without its trip, even if the app is closed in between.
  await store.put('trips', trip);
  await store.put('stops', stop);
  return trip;
}
