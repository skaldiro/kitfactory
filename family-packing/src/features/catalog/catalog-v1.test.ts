import raw from './catalog-v1.json';
import { parseCatalog } from './format';
import { loadCatalogV1 } from './v1';
import { CATEGORIES } from '../model/vocab';

// The Q20 trace of the 5 test trips runs through the list generator: src/features/list/trips.test.ts.

const catalog = loadCatalogV1();

describe('catalog v1 file', () => {
  it('passes the format check', () => {
    const result = parseCatalog(raw);
    expect(result.ok ? [] : result.issues).toEqual([]);
    expect(catalog.catalog_version).toBe('v1.1');
  });

  it('lists items in the S06 category order, ids prefixed by their category', () => {
    const order = catalog.items.map((i) => CATEGORIES.indexOf(i.category));
    expect(order).toEqual([...order].sort((a, b) => a - b));
    const prefix = { clothing: 'clothing-', toiletries: 'toiletries-', sleep_comfort: 'sleep-', activities: 'activities-', travel_day: 'travel-', other: 'other-' };
    for (const item of catalog.items) expect(item.id.startsWith(prefix[item.category])).toBe(true);
  });

  it('stays small enough for J3 (about 150 items at most) and every item has a tag', () => {
    expect(catalog.items.length).toBeLessThanOrEqual(150);
    for (const item of catalog.items) expect(item.tags.length).toBeGreaterThan(0);
  });

  it('never names a health condition (decision 39): only the generic "Personal medicines"', () => {
    const health = /\b(allerg|asthma|epipen|inhaler|insulin|diabet|adhd|prescription|antibiotic|ibuprofen|tylenol|benadryl)/i;
    for (const item of catalog.items) expect(item.name).not.toMatch(health);
  });
});
