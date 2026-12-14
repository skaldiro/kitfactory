import { IDS, household, trip } from '../model/fixtures';
import { MIGRATIONS, VERSION_KEY, ensureHousehold, migrate, openStore } from './open';
import { sqliteBackend, type SQLiteKeyValue } from './sqlite';
import { STORE_VERSION, StoreError, createStore, memoryBackend } from './store';
import { createTestTrip, ensureCrew } from './testTrip';

jest.mock('expo-sqlite/kv-store', () => ({ SQLiteStorage: jest.fn() }));

const NOW = new Date('2026-12-13T18:00:00Z');

/** A fake of expo-sqlite's key-value table, kept across "restarts" like the file on the phone. */
function fakeSqlite(): SQLiteKeyValue & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItemAsync: async (k) => data.get(k) ?? null,
    setItemAsync: async (k, v) => {
      data.set(k, typeof v === 'function' ? v(data.get(k) ?? null) : v);
    },
    removeItemAsync: async (k) => data.delete(k),
    getAllKeysAsync: async () => [...data.keys()],
  };
}

describe('opening the store', () => {
  it('marks a fresh install with the current version', async () => {
    const backend = memoryBackend();
    await openStore(backend);
    expect(await backend.getItem(VERSION_KEY)).toBe(String(STORE_VERSION));
  });

  it('runs each missing step in order and records the version after each', async () => {
    const backend = memoryBackend({ [VERSION_KEY]: '1' });
    const seen: string[] = [];
    const steps = {
      1: async () => void seen.push(`1->2 at ${await backend.getItem(VERSION_KEY)}`),
      2: async () => void seen.push(`2->3 at ${await backend.getItem(VERSION_KEY)}`),
    };
    expect(await migrate(backend, 3, steps)).toBe(3);
    expect(seen).toEqual(['1->2 at 1', '2->3 at 2']);
    expect(await backend.getItem(VERSION_KEY)).toBe('3');
  });

  it('resumes after a step that was cut off, without redoing the finished ones', async () => {
    const backend = memoryBackend({ [VERSION_KEY]: '1' });
    let calls = 0;
    const failing = {
      1: async () => void calls++,
      2: async () => {
        throw new Error('app closed');
      },
    };
    await expect(migrate(backend, 3, failing)).rejects.toThrow('app closed');
    expect(await backend.getItem(VERSION_KEY)).toBe('2');
    await migrate(backend, 3, { ...failing, 2: async () => undefined });
    expect(calls).toBe(1);
  });

  it('refuses data from a newer app instead of reading or overwriting it', async () => {
    const backend = memoryBackend({ [VERSION_KEY]: String(STORE_VERSION + 1), 'kitmunk/v2/trips/x': '{}' });
    await expect(openStore(backend)).rejects.toThrow(/Update the app/);
    expect(backend.dump()['kitmunk/v2/trips/x']).toBe('{}');
  });

  it('refuses a damaged version or a missing step', async () => {
    await expect(migrate(memoryBackend({ [VERSION_KEY]: 'abc' }))).rejects.toThrow(StoreError);
    await expect(migrate(memoryBackend({ [VERSION_KEY]: '1' }), 2, {})).rejects.toThrow(/No migration from store version 1/);
  });

  it('has a step for every version below the current one', () => {
    for (let v = 1; v < STORE_VERSION; v++) expect(MIGRATIONS[v]).toBeDefined();
  });
});

describe('the household on this phone', () => {
  it('is created once as a guest household and reused after that', async () => {
    const store = createStore(memoryBackend());
    const first = await ensureHousehold(store, () => NOW);
    expect(first).toMatchObject({ admin_adult_id: null, home_country: 'US', plan: 'free', created_at: NOW.toISOString() });
    expect(await ensureHousehold(store)).toEqual(first);
    expect(await store.list('households')).toHaveLength(1);
  });

  it('keeps the oldest household when the phone holds more than one', async () => {
    const store = createStore(memoryBackend());
    await store.put('households', household({ id: IDS.trip, created_at: '2026-12-14T00:00:00Z' }));
    await store.put('households', household());
    expect((await ensureHousehold(store)).id).toBe(IDS.household);
  });

  it('starts the crew with 2 adults and keeps the crew it has (decision 14)', async () => {
    const store = createStore(memoryBackend());
    const { id } = await ensureHousehold(store);
    const crew = await ensureCrew(store, id);
    expect(crew.map((p) => [p.kind, p.first_name])).toEqual([
      ['adult', 'Sam'],
      ['adult', 'Alex'],
    ]);
    expect((await ensureCrew(store, id)).map((p) => p.id).sort()).toEqual(crew.map((p) => p.id).sort());
  });
});

describe('trips and crew survive closing the app', () => {
  it('reads back a saved trip, its stop and its crew from a new store on the same SQLite file', async () => {
    const file = fakeSqlite();
    const before = await openStore(sqliteBackend(file));
    const saved = await createTestTrip(before, NOW);

    // Closing the app drops every object in memory; only the file is left.
    const after = await openStore(sqliteBackend(file));
    expect(await after.get('trips', saved.id)).toEqual(saved);
    const stops = await after.list('stops', (s) => s.trip_id === saved.id);
    expect(stops).toHaveLength(1);
    expect(stops[0]).toMatchObject({ place_text: 'Lake Tahoe', start_date: '2027-01-12', end_date: '2027-01-16' });
    const crew = await after.list('people');
    expect(crew.map((p) => p.id).sort()).toEqual([...saved.people].sort());
    expect(await after.exportHousehold(saved.household_id)).toMatchObject({
      trips: [saved],
      people: expect.arrayContaining(crew),
    });
  });

  it('numbers test trips and reuses the household and crew', async () => {
    const store = await openStore(memoryBackend());
    const a = await createTestTrip(store, NOW);
    const b = await createTestTrip(store, NOW);
    expect([a.name, b.name]).toEqual(['Test trip 1', 'Test trip 2']);
    expect(b.household_id).toBe(a.household_id);
    expect([...b.people].sort()).toEqual([...a.people].sort());
    expect(await store.list('people')).toHaveLength(2);
  });

  it('stores the same shape the server will hold (R1)', async () => {
    const file = fakeSqlite();
    const store = await openStore(sqliteBackend(file));
    await store.put('households', household());
    await store.put('trips', trip({ people: [IDS.adultA] }));
    const raw = file.data.get(`kitmunk/v${STORE_VERSION}/trips/${IDS.trip}`);
    expect(JSON.parse(raw!)).toEqual(trip({ people: [IDS.adultA] }));
  });

  it('removes through the SQLite adapter', async () => {
    const file = fakeSqlite();
    const store = await openStore(sqliteBackend(file));
    const saved = await createTestTrip(store, NOW);
    await store.remove('trips', saved.id);
    expect(await store.get('trips', saved.id)).toBeNull();
  });
});
