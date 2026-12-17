/**
 * Place search on the bundled file (W6-08, issue #64): real destinations are
 * found, every eval/trips stop can be picked or added, and a picked or added
 * place gives the right passports and adapters on the Shared list, offline
 * and with Scout off. Runs on assets/places/places.db as built.
 */
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

import { buildAndSaveRuleList } from '../list/save';
import { placeFlags } from '../list/generate';
import { createStore, memoryBackend } from '../store/store';
import { createTripFromDraft, setStopPick, setStopText, tripCountries, unplacedStops, type TripDraft } from '../trip-draft/draft';
import { readyDraft, DRAFT_NOW } from '../trip-draft/fixtures';
import { nameKey } from './normalize';
import { needsWhere, ownPlace, pickedLine, placeFromHit, withWhere } from './pick';
import { MAX_SUGGESTIONS, placeLabel, searchPlaces, type PlaceDb, type PlaceHit } from './search';

jest.mock('./open', () => ({ openPlaces: jest.fn() }));

const file = new DatabaseSync(join(__dirname, '../../../assets/places/places.db'), { readOnly: true });
const db: PlaceDb = { all: async (sql, params) => file.prepare(sql).all(...(params as never[])) as never };

afterAll(() => file.close());

const top = (text: string, options?: Parameters<typeof searchPlaces>[2]) => searchPlaces(db, text, { limit: 5, ...options });

/** The first hit in `country` whose name matches, or the plain name typed. */
function found(hits: PlaceHit[], country: string, name?: RegExp, text = ''): PlaceHit | undefined {
  return hits.find((h) => h.country === country && (name ? name.test(h.name) : nameKey(h.name).includes(nameKey(text))));
}

// Query, country, and the name when it differs from what was typed.
type Destination = [string, string, RegExp?];
/** As named rows: an array row shorter than the test's parameters would make Jest pass `done`. */
const rows = (list: Destination[]) => list.map(([text, country, name]) => ({ text, country, name }));

/** The 20 the issue names; every one must be in the top 5. */
const NAMED: Destination[] = [
  ['Lake Tahoe', 'US'],
  ['Maui', 'US'],
  ['Yosemite', 'US'],
  ['Walt Disney World', 'US'],
  ['Outer Banks', 'US'],
  ['Cape Cod', 'US'],
  ['Aspen', 'US'],
  ['Park City', 'US'],
  ['Banff', 'CA'],
  ['Tuscany', 'IT'],
  ['Positano', 'IT'],
  ['Santorini', 'GR'],
  ['Cinque Terre', 'IT'],
  ['Bali', 'ID'],
  ['Lake Como', 'IT'],
  ['Crete', 'GR'],
  ['Cappadocia', 'TR'],
  ['Jackson', 'US', /^Jackson( Hole)?$/],
  ['Tulum', 'MX'],
  ['Fiji', 'FJ'],
];

/** Where US families go, typed the way a parent would. */
const MORE: Destination[] = [
  ['Orlando', 'US'],
  ['Honolulu', 'US'],
  ['Waikiki', 'US', /Honolulu/],
  ['Las Vegas', 'US'],
  ['NYC', 'US', /New York/],
  ['San Diego', 'US'],
  ['Grand Canyon', 'US'],
  ['Yellowstone', 'US'],
  ['Zion', 'US'],
  ['Nashville', 'US'],
  ['New Orleans', 'US'],
  ['Myrtle Beach', 'US'],
  ['Destin', 'US'],
  ['Gatlinburg', 'US'],
  ['Sedona', 'US'],
  ['Key West', 'US'],
  ['Miami', 'US'],
  ['Chicago', 'US'],
  ['Boston', 'US'],
  ['Washington DC', 'US', /^Washington/],
  ['Breckenridge', 'US'],
  ['Vail', 'US'],
  ["Martha's Vineyard", 'US'],
  ['Nantucket', 'US'],
  ['Branson', 'US'],
  ['Hilton Head', 'US'],
  ['Napa', 'US'],
  ['San Francisco', 'US'],
  ['Seattle', 'US'],
  ['Kauai', 'US'],
  ['Big Sur', 'US'],
  ['Acadia', 'US'],
  ['Mackinac Island', 'US'],
  ['Lake George', 'US'],
  ['South Lake Tahoe', 'US'],
  ['Disneyland', 'US'],
  ['Whistler', 'CA'],
  ['Toronto', 'CA'],
  ['Montreal', 'CA', /Montr/],
  ['Quebec City', 'CA', /Qu.bec/],
  ['Cancun', 'MX', /Canc/],
  ['Cabo', 'MX', /Cabo San Lucas/],
  ['Puerto Vallarta', 'MX'],
  ['Guadalajara', 'MX'],
  ['Punta Cana', 'DO'],
  ['Aruba', 'AW'],
  ['Jamaica', 'JM'],
  ['Nassau', 'BS'],
  ['Puerto Rico', 'PR'],
  ['Turks and Caicos', 'TC'],
  ['St Thomas', 'VI', /Thomas/],
  ['Rome', 'IT'],
  ['Florence', 'IT'],
  ['Venice', 'IT'],
  ['Amalfi Coast', 'IT'],
  ['Paris', 'FR'],
  ['London', 'GB'],
  ['Barcelona', 'ES'],
  ['Athens', 'GR'],
  ['Mykonos', 'GR', /M[yý]konos/],
  ['Dublin', 'IE'],
  ['Lisbon', 'PT'],
  ['Reykjavik', 'IS', /Reykjav/],
  ['Amsterdam', 'NL'],
  ['Edinburgh', 'GB'],
  ['Dubrovnik', 'HR'],
  ['Zermatt', 'CH'],
  ['Istanbul', 'TR'],
  ['Cesme', 'TR', /^[CÇ]e[sş]me/],
  ['Tokyo', 'JP'],
  ['Kyoto', 'JP'],
  ['Osaka', 'JP'],
  ['Bora Bora', 'PF'],
  ['Sydney', 'AU'],
  ['Costa Rica', 'CR'],
  ['Machu Picchu', 'PE'],
  ['Galapagos', 'EC', /Gal.pagos/],
  ['Phuket', 'TH'],
  ['Maldives', 'MV'],
  ['Barranquilla', 'CO'],
  ['Dubai', 'AE'],
];

describe('real destinations are in the top 5 (issue #64: 70 or more, 95% or better)', () => {
  it.each(rows(NAMED))('$text ($country)', async ({ text, country, name }) => {
    expect(found(await top(text), country, name, text)).toBeDefined();
  });

  it('and across all of them', async () => {
    const all = [...NAMED, ...MORE];
    expect(all.length).toBeGreaterThanOrEqual(70);
    const missed: string[] = [];
    for (const [text, country, name] of all) {
      const hits = await top(text);
      if (!found(hits, country, name, text)) missed.push(`${text} (${country}): ${hits.map((h) => `${h.name} ${h.country}`).join(', ')}`);
    }
    expect(missed.length / all.length).toBeLessThanOrEqual(0.05);
    // Not a failure yet, but say which, so a regression is visible.
    if (missed.length) console.info(`Missed:\n${missed.join('\n')}`);
  });
});

describe('suggestions', () => {
  it('start at 2 letters, at most 6, and find a place while it is still being typed', async () => {
    expect(await searchPlaces(db, 'T')).toEqual([]);
    expect((await searchPlaces(db, 'Ta')).length).toBe(MAX_SUGGESTIONS);
    expect(found(await top('Tah'), 'US', /Lake Tahoe/)).toBeDefined();
  });

  it('put the island first for "Bali", not a town of the same name', async () => {
    expect((await top('Bali'))[0]).toMatchObject({ name: 'Bali', country: 'ID', kind: 'island' });
  });

  it('ignore accents and case either way', async () => {
    expect(found(await top('cancun'), 'MX', /Cancún/)).toBeDefined();
    expect(found(await top('ZÜRICH'), 'CH', /Zurich|Zürich/)).toBeDefined();
    expect(found(await top('Firenze'), 'IT', /Florence/)).toBeDefined();
  });

  it('say what and where each one is, so the Florences can be told apart', async () => {
    const florences = (await searchPlaces(db, 'Florence')).filter((h) => h.name === 'Florence');
    expect(florences[0]).toMatchObject({ country: 'IT', detail: 'City in Tuscany, Italy' });
    expect(florences.length).toBeGreaterThan(2);
    expect(new Set(florences.map((h) => h.detail)).size).toBe(florences.length);
    expect(florences.some((h) => /^City in .+, US$/.test(h.detail))).toBe(true);
  });

  it('rank places in the trip’s countries higher', async () => {
    const plain = await searchPlaces(db, 'Florence');
    const inUs = await searchPlaces(db, 'Florence', { tripCountries: ['US'] });
    expect(plain[0].country).toBe('IT');
    expect(inUs[0].country).toBe('US');
    // But not over a capital.
    expect((await searchPlaces(db, 'Paris', { tripCountries: ['US'] }))[0]).toMatchObject({ name: 'Paris', country: 'FR' });
  });

  it('answer "Where in Italy?" with points in Italy only', async () => {
    const hits = await searchPlaces(db, 'Flor', { within: { country: 'IT' }, pointsOnly: true });
    expect(hits[0]).toMatchObject({ name: 'Florence', country: 'IT' });
    expect(hits.every((h) => h.country === 'IT' && h.lat !== null)).toBe(true);
  });

  it('come back fast enough to show while typing', async () => {
    const start = performance.now();
    for (const text of ['Ta', 'Tah', 'Taho', 'Flo', 'Flor', 'Rom', 'Lake', 'San ']) await searchPlaces(db, text);
    // The phone budget is 150 ms each; on a laptop all 8 take well under that.
    expect(performance.now() - start).toBeLessThan(1200);
  });
});

describe('every eval/trips stop can be picked or added', () => {
  const STOPS: Destination[] = [
    ['Guadalajara', 'MX'],
    ['South Lake Tahoe', 'US'],
    ['Tokyo', 'JP'],
    ['Kyoto', 'JP'],
    ['Osaka', 'JP'],
    ['Fiji', 'FJ'],
    ['Istanbul', 'TR'],
    ['Athens', 'GR'],
    ['Cesme', 'TR', /^[CÇ]e[sş]me/],
    ['Cappadocia', 'TR'],
    ['Miami', 'US'],
    ['Barranquilla', 'CO'],
  ];
  it.each(rows(STOPS))('$text', async ({ text, country, name }) => {
    expect(found(await top(text), country, name, text)).toBeDefined();
  });

  it('and the two with no town: a ryokan near Kyoto, a Greek island village', async () => {
    const kyoto = found(await top('Kyoto'), 'JP', /^Kyoto$/);
    const ryokan = ownPlace('Ryokan near Kyoto', kyoto!);
    expect(ryokan).toMatchObject({ kind: 'own', country: 'JP', resolved_by: 'user' });
    expect(needsWhere(ryokan)).toBe(false);
    const greece = found(await top('Greece'), 'GR', /^Greece$/);
    const village = ownPlace('Island village for the wedding', greece!);
    expect(village).toMatchObject({ kind: 'own', country: 'GR', lat: null, lon: null });
  });
});

describe('passports and adapters from the place a parent picks (issue #64, #67)', () => {
  const flags = async (text: string, country: string) => placeFlags([placeFromHit(found(await top(text), country, undefined, text)!).country], 'US');

  it('Guadalajara: passports, no adapter', async () => {
    expect(await flags('Guadalajara', 'MX')).toEqual({ abroad: true, foreignPlugs: false });
  });
  it('Rome: both', async () => {
    expect(await flags('Rome', 'IT')).toEqual({ abroad: true, foreignPlugs: true });
  });
  it('Puerto Rico: neither', async () => {
    expect(await flags('Puerto Rico', 'PR')).toEqual({ abroad: false, foreignPlugs: false });
  });
  it('an added place with Rome as its nearest town: both', async () => {
    const rome = found(await top('Rome'), 'IT', /^Rome$/)!;
    const farm = ownPlace("Grandma's farm", rome);
    expect(farm).toMatchObject({ label: "Grandma's farm", kind: 'own', country: 'IT', region: 'Lazio', near: 'Rome, Lazio, Italy' });
    expect(placeFlags([farm.country], 'US')).toEqual({ abroad: true, foreignPlugs: true });
  });
});

describe('a big area', () => {
  it('has no coordinates until "Where in Italy?" is answered', async () => {
    const italy = placeFromHit(found(await top('Italy'), 'IT', /^Italy$/)!);
    expect(italy).toMatchObject({ kind: 'country', country: 'IT', lat: null, lon: null });
    expect(needsWhere(italy)).toBe(true);
    const florence = found(await searchPlaces(db, 'Florence', { within: { country: 'IT' }, pointsOnly: true }), 'IT', /^Florence$/)!;
    const exact = withWhere(italy, florence);
    expect(exact).toMatchObject({ label: 'Italy', country: 'IT', region: 'Tuscany', near: 'Florence, Tuscany, Italy' });
    expect(needsWhere(exact)).toBe(false);
    expect(pickedLine({ place: exact, detail: 'Country', where_asked: true })).toBe('Country · around Florence');
  });
});

describe('the draft keeps the pick', () => {
  const pick = async (draft: TripDraft, i: number, text: string, country: string) => {
    const hit = found(await top(text), country, undefined, text)!;
    return setStopPick(draft, i, hit.name, { place: placeFromHit(hit), detail: hit.detail, where_asked: true });
  };

  it('typing clears it, and the other stops’ countries rank higher', async () => {
    let draft = await pick(readyDraft(), 0, 'Rome', 'IT');
    expect(draft.stops[0].pick?.place).toMatchObject({ label: 'Rome, Lazio, Italy', country: 'IT', resolved_by: 'user', source_id: expect.stringMatching(/^geonames:\d+$/) });
    expect(tripCountries(draft, 1)).toEqual(['IT']);
    draft = setStopText(draft, 0, 'Rome!');
    expect(draft.stops[0].pick).toBeNull();
  });

  it('a stop nobody placed is listed for S04', async () => {
    const draft = setStopText(await pick(readyDraft(), 1, 'Florence', 'IT'), 0, "Grandma's farm");
    expect(unplacedStops(draft).map((s) => s.place)).toEqual(["Grandma's farm"]);
    expect(unplacedStops(await pick(draft, 0, 'Rome', 'IT'))).toEqual([]);
  });

  it('a trip to Rome gets passports and adapters on the Shared list, offline and with Scout off', async () => {
    const store = createStore(memoryBackend());
    const trip = await createTripFromDraft(store, await pick(readyDraft(), 0, 'Rome', 'IT'), DRAFT_NOW);
    const saved = (await store.list('stops')).find((s) => s.position === 1)!;
    expect(saved.place).toMatchObject({ country: 'IT', kind: 'city', resolved_by: 'user' });
    const { lines } = await buildAndSaveRuleList(store, trip.id, DRAFT_NOW);
    const shared = lines.filter((l) => l.owner_person_id === null).map((l) => l.catalog_item_id);
    expect(shared).toEqual(expect.arrayContaining(['travel-passports', 'travel-plug-adapter']));
  });

  it('labels stay short', async () => {
    const hit = found(await top('Llanfair'), 'GB', /Llanfair/);
    if (hit) expect(placeLabel(hit).length).toBeLessThanOrEqual(80);
  });
});
