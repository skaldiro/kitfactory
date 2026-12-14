import { newId } from '../../lib/id';
import { IDS, adultPerson, household, kidPerson, line, stop, trip } from '../model/fixtures';
import { StoreError, createStore, memoryBackend } from './store';

async function seeded() {
  const backend = memoryBackend();
  const store = createStore(backend);
  await store.put('households', household());
  await store.put('people', adultPerson());
  await store.put('people', adultPerson({ id: IDS.adultB, first_name: 'Alex', color: 'mint' }));
  await store.put('people', kidPerson());
  await store.put('trips', trip());
  await store.put('stops', stop());
  await store.put('item_lines', line());
  return { backend, store };
}

describe('on-phone store', () => {
  it('reads back what it wrote, validated', async () => {
    const { store } = await seeded();
    expect(await store.get('trips', IDS.trip)).toEqual(trip());
    expect(await store.get('people', IDS.kid)).toEqual(kidPerson());
    expect(await store.get('trips', newId())).toBeNull();
  });

  it('lists and filters a table', async () => {
    const { store } = await seeded();
    const kids = await store.list('people', (p) => p.kind === 'child');
    expect(kids.map((p) => p.first_name)).toEqual(['Ivy']);
    expect(await store.list('people')).toHaveLength(3);
  });

  it('refuses an invalid record and writes nothing', async () => {
    const { backend, store } = await seeded();
    const before = backend.dump();
    await expect(store.put('item_lines', line({ need: 2, packed: 5 }))).rejects.toThrow(StoreError);
    await expect(store.put('people', adultPerson({ age_years: 4 }))).rejects.toThrow(/adults have no age/);
    expect(backend.dump()).toEqual(before);
  });

  it('reports a damaged stored record instead of returning it', async () => {
    const { backend, store } = await seeded();
    const key = Object.keys(backend.dump()).find((k) => k.endsWith(IDS.line))!;
    await backend.setItem(key, '{ not json');
    await expect(store.get('item_lines', IDS.line)).rejects.toThrow(/not valid JSON/);
    await backend.setItem(key, JSON.stringify({ ...line(), need: 0 }));
    await expect(store.get('item_lines', IDS.line)).rejects.toThrow(StoreError);
  });

  it('removes a record (undo re-inserts it with the same id)', async () => {
    const { store } = await seeded();
    const saved = await store.get('item_lines', IDS.line);
    await store.remove('item_lines', IDS.line);
    expect(await store.get('item_lines', IDS.line)).toBeNull();
    await store.put('item_lines', saved!);
    expect(await store.get('item_lines', IDS.line)).toEqual(line());
  });

  it("keeps households apart: an export holds only that household's rows", async () => {
    const { store } = await seeded();
    const other = newId();
    await store.put('households', household({ id: other }));
    await store.put('people', kidPerson({ id: newId(), household_id: other, first_name: 'Max' }));
    const exported = await store.exportHousehold(IDS.household);
    expect(exported.people.map((p) => p.first_name).sort()).toEqual(['Alex', 'Ivy', 'Sam']);
    expect(exported.households).toEqual([household()]);
  });

  it('a guest household moves to an account unchanged: same ids, same rows (R1)', async () => {
    const { store } = await seeded();
    const guest = await store.exportHousehold(IDS.household);
    expect(guest.households[0].admin_adult_id).toBeNull();

    // At sign-in the server keeps the phone's ids; loading the export elsewhere reproduces it exactly.
    const server = createStore(memoryBackend());
    for (const [table, rows] of Object.entries(guest)) {
      for (const row of rows) await server.put(table as keyof typeof guest, row as never);
    }
    expect(await server.exportHousehold(IDS.household)).toEqual(guest);
    expect(guest.item_lines[0]).toEqual(line());
  });
});

describe('ids', () => {
  it('are version 4 UUIDs and do not repeat', () => {
    const ids = Array.from({ length: 500 }, newId);
    for (const id of ids) expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
