import { adultPerson, household, IDS, kidPerson, line, stop, trip } from '../model/fixtures';
import { createStore, memoryBackend, type KeyValueBackend } from '../store/store';
import { loadTrip, packLine, settled } from './data';

async function seeded(backend: KeyValueBackend = memoryBackend()) {
  const store = createStore(backend);
  await store.put('households', household());
  await store.put('people', adultPerson());
  await store.put('people', adultPerson({ id: IDS.adultB, first_name: 'Nadia', color: 'mint' }));
  await store.put('people', kidPerson());
  await store.put('trips', trip());
  await store.put('stops', stop());
  await store.put('item_lines', line({ need: 5, packed: 0 }));
  return store;
}

describe('packing writes (R10)', () => {
  it('a check mark survives closing and reopening the app, and undo restores it exactly', async () => {
    const backend = memoryBackend();
    const store = await seeded(backend);
    const before = (await loadTrip(store, IDS.trip))!.lines[0];

    const packed = packLine(store, before, before.need);
    expect(packed.packed).toBe(5);
    expect(packed.shopping).toBe(before.shopping);

    // "Kill the app": a new store over the same stored data.
    await settled(store);
    const reopened = createStore(backend);
    expect((await loadTrip(reopened, IDS.trip))!.lines[0].packed).toBe(5);

    packLine(reopened, packed, before.packed);
    expect((await loadTrip(reopened, IDS.trip))!.lines[0].packed).toBe(0);
  });

  it('keeps a partial count on reload (the S06-1 data path)', async () => {
    const store = await seeded();
    const l = (await loadTrip(store, IDS.trip))!.lines[0];
    packLine(store, l, 3);
    expect((await loadTrip(store, IDS.trip))!.lines[0].packed).toBe(3);
  });

  it('writes in tap order, and a load waits for them', async () => {
    const store = await seeded();
    const l = (await loadTrip(store, IDS.trip))!.lines[0];
    packLine(store, l, 5);
    packLine(store, l, 0);
    packLine(store, l, 2);
    expect((await loadTrip(store, IDS.trip))!.lines[0].packed).toBe(2);
  });

  it('retries a failed write and keeps going after one that never lands', async () => {
    const backend = memoryBackend();
    const store = await seeded(backend);
    const l = (await loadTrip(store, IDS.trip))!.lines[0];
    const realSet = backend.setItem;
    let failures = 2;
    backend.setItem = async (k, v) => {
      if (failures-- > 0) throw new Error('disk busy');
      return realSet(k, v);
    };
    packLine(store, l, 5);
    expect((await loadTrip(store, IDS.trip))!.lines[0].packed).toBe(5);

    failures = 99;
    packLine(store, l, 1);
    await settled(store);
    failures = 0;
    packLine(store, l, 4);
    expect((await loadTrip(store, IDS.trip))!.lines[0].packed).toBe(4);
  });

  it('returns null for a trip that is not on this phone', async () => {
    const store = await seeded();
    expect(await loadTrip(store, IDS.stop1)).toBeNull();
  });
});
