/**
 * Builds a saved trip's rule list on the phone and stores it (W4-01, the
 * rule-list step of S04b). Scout's additions come on top in W7-01.
 */
import { newId } from '../../lib/id';
import { loadCatalogV1 } from '../catalog/v1';
import type { ItemLine, Trip } from '../model/entities';
import type { Store } from '../store/store';
import { buildRuleList, resolveTrip, toItemLines } from './generate';

export type RuleListResult = { trip: Trip; lines: ItemLine[]; catalogVersion: string };

/**
 * Builds and saves the rule list for a trip, then marks the trip ready.
 *
 * Safe to run again, for example after the app was closed mid-build
 * (S04b-2): a catalog item that already has a line for the same owner is
 * kept as it is, never duplicated or overwritten, and nothing is deleted.
 * Writes the lines before the trip's status, so a ready trip always has its list.
 */
export async function buildAndSaveRuleList(store: Store, tripId: string, now: Date = new Date()): Promise<RuleListResult> {
  const trip = await store.get('trips', tripId);
  if (!trip) throw new Error('That trip is no longer on this phone');
  const household = await store.get('households', trip.household_id);
  const stops = await store.list('stops', (s) => s.trip_id === tripId);
  const people = await store.list('people', (p) => trip.people.includes(p.id));
  const catalog = loadCatalogV1();

  const input = resolveTrip({ trip, stops, people, homeCountry: household?.home_country ?? 'US' });
  const existing = await store.list('item_lines', (l) => l.trip_id === tripId);
  const have = new Set(existing.map((l) => `${l.owner_person_id ?? 'shared'}|${l.catalog_item_id}`));
  const fresh = buildRuleList(catalog, input).filter((l) => !have.has(`${l.owner ?? 'shared'}|${l.catalogItemId}`));

  const lines = toItemLines(fresh, trip, now, newId);
  for (const line of lines) await store.put('item_lines', line);

  const ready: Trip = trip.status === 'building' ? { ...trip, status: 'ready', updated_at: now.toISOString() } : trip;
  if (ready !== trip) await store.put('trips', ready);
  return { trip: ready, lines: [...existing, ...lines], catalogVersion: catalog.catalog_version };
}
