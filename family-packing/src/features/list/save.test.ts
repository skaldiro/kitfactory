import { adultPerson, household, IDS, kidPerson, stop, trip } from '../model/fixtures';
import { createStore, memoryBackend } from '../store/store';
import { buildAndSaveRuleList } from './save';

async function seeded() {
  const store = createStore(memoryBackend());
  await store.put('households', household());
  for (const p of [adultPerson(), adultPerson({ id: IDS.adultB, first_name: 'Alex' }), kidPerson()]) await store.put('people', p);
  await store.put('trips', trip({ status: 'building', facts: [], answers: [] }));
  await store.put('stops', stop());
  return store;
}

describe('buildAndSaveRuleList', () => {
  it('stores a list for every person and Shared, then marks the trip ready', async () => {
    const store = await seeded();
    const result = await buildAndSaveRuleList(store, IDS.trip, new Date('2026-12-14T12:00:00Z'));
    const stored = await store.list('item_lines', (l) => l.trip_id === IDS.trip);
    expect(stored).toHaveLength(result.lines.length);
    expect(new Set(stored.map((l) => l.owner_person_id))).toEqual(new Set([IDS.adultA, IDS.adultB, IDS.kid, null]));
    expect((await store.get('trips', IDS.trip))?.status).toBe('ready');
    expect(result.catalogVersion).toBe('v1.1');
  });

  it('runs again without duplicating or overwriting a line (S04b-2)', async () => {
    const store = await seeded();
    const first = await buildAndSaveRuleList(store, IDS.trip);
    const socks = first.lines.find((l) => l.catalog_item_id === 'clothing-socks' && l.owner_person_id === IDS.kid)!;
    await store.put('item_lines', { ...socks, packed: 2 });
    await store.put('trips', { ...first.trip, status: 'building' });

    const again = await buildAndSaveRuleList(store, IDS.trip);
    const stored = await store.list('item_lines', (l) => l.trip_id === IDS.trip);
    expect(stored).toHaveLength(first.lines.length);
    expect(again.lines).toHaveLength(first.lines.length);
    expect(stored.find((l) => l.id === socks.id)?.packed).toBe(2);
  });

  it('says so when the trip is gone', async () => {
    const store = createStore(memoryBackend());
    await expect(buildAndSaveRuleList(store, IDS.trip)).rejects.toThrow('no longer on this phone');
  });
});
