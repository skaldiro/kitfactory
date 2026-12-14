import {
  CATALOG_FORMAT,
  CATALOG_FORMAT_VERSION,
  conditionHolds,
  parseCatalog,
  styleIncludes,
  type CatalogItem,
  type Condition,
  type ConditionContext,
} from './format';

const socks: CatalogItem = {
  id: 'clothing-socks',
  name: 'Socks',
  category: 'clothing',
  scope: 'person',
  age_bands: ['1to2', '3to5', '6to12', '13to17', 'adult'],
  quantity: { rule: 'per_day' },
  style_min: 'light',
  tags: ['basics'],
};

const swimDiapers: CatalogItem = {
  id: 'activities-swim-diapers',
  name: 'Swim diapers',
  category: 'activities',
  scope: 'person',
  age_bands: ['under1', '1to2'],
  // The spec's example: activities has beach and age_band in [under1, 1to2].
  when: { all: [{ fact: 'doing', has: 'beach' }, { age_band: ['under1', '1to2'] }] },
  quantity: { rule: 'per_n_days', k: 2 },
  style_min: 'light',
  tags: ['beach', 'baby'],
};

const adapter: CatalogItem = {
  id: 'travel-plug-adapter',
  name: 'Plug adapter',
  category: 'travel_day',
  scope: 'shared',
  age_bands: ['under1', '1to2', '3to5', '6to12', '13to17', 'adult'],
  when: { abroad: true },
  quantity: { rule: 'per_person_shared', per: 2 },
  style_min: 'light',
  tags: ['abroad'],
};

const file = (items: unknown[]) => ({
  format: CATALOG_FORMAT,
  format_version: CATALOG_FORMAT_VERSION,
  catalog_version: 'v1',
  items,
});

describe('catalog file format', () => {
  it('accepts a valid file', () => {
    expect(parseCatalog(file([socks, swimDiapers, adapter])).ok).toBe(true);
  });

  it('rejects another format, version or an empty file', () => {
    expect(parseCatalog({ ...file([socks]), format: 'other' }).ok).toBe(false);
    expect(parseCatalog({ ...file([socks]), format_version: 2 }).ok).toBe(false);
    expect(parseCatalog(file([])).ok).toBe(false);
  });

  it('ids are unique, stable slugs', () => {
    expect(parseCatalog(file([socks, socks])).ok).toBe(false);
    expect(parseCatalog(file([{ ...socks, id: 'Socks!' }])).ok).toBe(false);
  });

  it('checks the category, the age bands and the quantity rule', () => {
    expect(parseCatalog(file([{ ...socks, category: 'shoes' }])).ok).toBe(false);
    expect(parseCatalog(file([{ ...socks, age_bands: [] }])).ok).toBe(false);
    expect(parseCatalog(file([{ ...socks, quantity: { rule: 'per_week' } }])).ok).toBe(false);
    expect(parseCatalog(file([{ ...socks, quantity: { rule: 'fixed', n: 0 } }])).ok).toBe(false);
  });

  it('per_person_shared is for shared items; per_night_child for kids only', () => {
    expect(parseCatalog(file([{ ...socks, quantity: { rule: 'per_person_shared' } }])).ok).toBe(false);
    const diapers = { ...swimDiapers, when: undefined, quantity: { rule: 'per_night_child', per_day: 6, per_night: 1 } };
    expect(parseCatalog(file([diapers])).ok).toBe(true);
    expect(parseCatalog(file([{ ...diapers, age_bands: ['1to2', 'adult'] }])).ok).toBe(false);
  });

  it('rejects unknown conditions, facts and values', () => {
    const bad = (when: unknown) => parseCatalog(file([{ ...socks, when }])).ok;
    expect(bad({ fact: 'weather_vibe', in: ['sunny'] })).toBe(false);
    expect(bad({ fact: 'doing', has: 'surfing' })).toBe(false);
    expect(bad({ fact: 'laundry', has: 'none' })).toBe(false); // one-valued facts use "in"
    expect(bad({ fact: 'laundry', in: ['none'] })).toBe(true);
    expect(bad({ all: [] })).toBe(false);
    expect(bad({ age_band: ['toddler'] })).toBe(false);
    expect(bad({ nights: { min: 8 } })).toBe(true);
    expect(bad({ nights: { from: 8 } })).toBe(false);
    expect(bad({ climate: ['cold'], abroad: true })).toBe(false);
  });
});

describe('conditions', () => {
  const ctx = (o: Partial<ConditionContext> = {}): ConditionContext => ({
    facts: { doing: ['beach', 'sightseeing'], laundry: ['none'] },
    ageBand: '1to2',
    climateBands: ['warm'],
    maxWetDaysPerWeek: 1,
    nights: 9,
    abroad: true,
    ...o,
  });

  it("the spec's example holds only for a beach trip and a little one", () => {
    const when = swimDiapers.when as Condition;
    expect(conditionHolds(when, ctx())).toBe(true);
    expect(conditionHolds(when, ctx({ ageBand: '6to12' }))).toBe(false);
    expect(conditionHolds(when, ctx({ facts: { doing: ['hiking'] } }))).toBe(false);
  });

  it('age band conditions are false for Shared lines', () => {
    expect(conditionHolds({ age_band: ['adult'] }, ctx({ ageBand: null }))).toBe(false);
  });

  it('any, not, climate, wet days, nights and abroad', () => {
    expect(conditionHolds({ any: [{ climate: ['cold'] }, { wet_days_per_week_min: 3 }] }, ctx())).toBe(false);
    expect(conditionHolds({ any: [{ climate: ['cold'] }, { wet_days_per_week_min: 1 }] }, ctx())).toBe(true);
    expect(conditionHolds({ not: { fact: 'laundry', in: ['none'] } }, ctx())).toBe(false);
    expect(conditionHolds({ nights: { min: 8 } }, ctx())).toBe(true);
    expect(conditionHolds({ nights: { max: 7 } }, ctx())).toBe(false);
    expect(conditionHolds({ abroad: true }, ctx({ abroad: false }))).toBe(false);
  });

  it('an unknown fact is never true', () => {
    expect(conditionHolds({ fact: 'ski_gear', in: ['renting'] }, ctx())).toBe(false);
  });
});

it('style_min: light items pack on every style; ready items only on ready', () => {
  expect(styleIncludes('light', 'light')).toBe(true);
  expect(styleIncludes('balanced', 'ready')).toBe(false);
  expect(styleIncludes('ready', 'balanced')).toBe(true);
});
