import { adultPerson, household, IDS, kidPerson, line, stop, trip } from '../model/fixtures';
import { loadTrip, packLine } from '../pack/data';
import { createStore, memoryBackend } from '../store/store';
import { archiveTrip, deleteTrip, loadTrips, markDoneShown, putBack, putTrip, restoreTrip } from './actions';
import { sortTrips } from './trips';

const LINE2 = '99999999-9999-4999-8999-999999999999';
const BAG = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const MEMORY = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';

async function seeded() {
  const store = createStore(memoryBackend());
  await store.put('households', household());
  await store.put('people', adultPerson());
  await store.put('people', adultPerson({ id: IDS.adultB, first_name: 'Nadia', color: 'mint' }));
  await store.put('people', kidPerson());
  await store.put('trips', trip());
  await store.put('stops', stop());
  await store.put('bags', {
    id: BAG,
    household_id: IDS.household,
    trip_id: IDS.trip,
    name: 'Big blue',
    type: 'checked',
    position: 1,
  });
  await store.put('item_lines', line({ need: 3, packed: 2, shopping: 'bought', bag_id: BAG }));
  await store.put('item_lines', line({ id: LINE2, name: 'Hat', catalog_item_id: null, need: 1, packed: 0 }));
  return store;
}

const today = '2026-12-15';

describe('archive and restore (M1-2, S01e-1)', () => {
  it('archive moves the trip off home; restore brings it back with every check mark intact', async () => {
    const store = await seeded();
    const before = await loadTrip(store, IDS.trip);

    await archiveTrip(store, IDS.trip, new Date('2026-12-15T10:00:00Z'));
    let lists = sortTrips(await loadTrips(store), today);
    expect(lists.upcoming).toHaveLength(0);
    expect(lists.archived.map((s) => s.trip.id)).toEqual([IDS.trip]);

    await restoreTrip(store, IDS.trip);
    lists = sortTrips(await loadTrips(store), today);
    expect(lists.upcoming.map((s) => s.trip.id)).toEqual([IDS.trip]);
    const after = await loadTrip(store, IDS.trip);
    expect(after!.lines).toEqual(before!.lines);
    expect(after!.bags).toEqual(before!.bags);
  });

  it('restores a trip as ready', async () => {
    const store = await seeded();
    await archiveTrip(store, IDS.trip);
    const change = await restoreTrip(store, IDS.trip);
    expect(change!.after.status).toBe('ready');
  });

  it('undo puts the trip back exactly as it was', async () => {
    const store = await seeded();
    const original = await store.get('trips', IDS.trip);
    const change = await archiveTrip(store, IDS.trip);
    await putTrip(store, change!.before);
    expect(await store.get('trips', IDS.trip)).toEqual(original);
  });

  it('archives the stored trip, keeping a check mark tapped just before', async () => {
    const store = await seeded();
    const data = await loadTrip(store, IDS.trip);
    packLine(store, data!.lines[1], 1);
    await archiveTrip(store, IDS.trip);
    expect((await loadTrip(store, IDS.trip))!.lines.find((l) => l.id === LINE2)!.packed).toBe(1);
  });

  it('keeps the day D1 was shown, set after the screen loaded the trip', async () => {
    const store = await seeded();
    await markDoneShown(store, IDS.trip, today);
    await archiveTrip(store, IDS.trip);
    expect((await store.get('trips', IDS.trip))!.d1_shown_on).toBe(today);
  });
});

describe('delete (C1 Delete trip, spec 4.4.6)', () => {
  it('removes the trip and its stops, bags and lines, and keeps the crew and memories', async () => {
    const store = await seeded();
    await store.put('memories', {
      id: MEMORY,
      household_id: IDS.household,
      person_id: IDS.kid,
      kind: 'travels_with',
      text: 'Ivy sleeps with the bunny',
      item_ref: null,
      status: 'confirmed',
      source: 's08_prompt',
      source_trip_id: IDS.trip,
      created_by: null,
      confirmed_at: '2026-12-13T18:00:00Z',
      last_used_trip_id: null,
      use_count: 0,
      trips_since_used: 0,
    });

    const snapshot = await deleteTrip(store, IDS.trip);
    expect(snapshot!.lines).toHaveLength(2);
    expect(await store.get('trips', IDS.trip)).toBeNull();
    expect(await store.list('stops')).toHaveLength(0);
    expect(await store.list('bags')).toHaveLength(0);
    expect(await store.list('item_lines')).toHaveLength(0);
    expect(await store.list('people')).toHaveLength(3);
    expect(await store.list('memories')).toHaveLength(1);
  });

  it('undo within the window puts every row back as it was', async () => {
    const store = await seeded();
    const before = await loadTrip(store, IDS.trip);
    const snapshot = await deleteTrip(store, IDS.trip);
    await putBack(store, snapshot!);
    expect(await loadTrip(store, IDS.trip)).toEqual(before);
  });

  it('does nothing for a trip that is not on the phone', async () => {
    const store = await seeded();
    expect(await deleteTrip(store, LINE2)).toBeNull();
    expect(await archiveTrip(store, LINE2)).toBeNull();
  });
});
