/**
 * Opening the on-phone store (W3-02): the durable backend, the store version
 * and its migrations, and the guest household every record hangs off (R1).
 *
 * Nothing here talks to a server. Everything works in airplane mode (R11).
 */
import { newId } from '../../lib/id';
import type { Household } from '../model/entities';
import { STORE_VERSION, StoreError, createStore, type KeyValueBackend, type Store } from './store';

/** Where the stored shape's version lives. Outside the versioned prefix, so every version can read it. */
export const VERSION_KEY = 'kitmunk/meta/store_version';

/**
 * One step per version: `MIGRATIONS[n]` moves stored records from version n
 * to n + 1. Empty while version 1 is the only shape. A step must leave the
 * data readable by the next step even if the app is closed halfway, so write
 * the new keys before removing the old ones.
 */
export type Migration = (backend: KeyValueBackend) => Promise<void>;
export const MIGRATIONS: Record<number, Migration> = {};

/**
 * Brings stored records up to `target`, one step at a time, recording the
 * version after each step. A phone with no version yet is a fresh install.
 * A stored version newer than this app (an older build reopened) refuses to
 * open rather than read or overwrite records it doesn't understand.
 */
export async function migrate(
  backend: KeyValueBackend,
  target: number = STORE_VERSION,
  steps: Record<number, Migration> = MIGRATIONS,
): Promise<number> {
  const raw = await backend.getItem(VERSION_KEY);
  let version = raw === null ? target : Number(raw);
  if (!Number.isInteger(version) || version < 1) throw new StoreError(`${VERSION_KEY}: not a version (${raw})`);
  if (version > target) {
    throw new StoreError(`Stored data is version ${version}; this app reads up to ${target}. Update the app.`);
  }
  while (version < target) {
    const step = steps[version];
    if (!step) throw new StoreError(`No migration from store version ${version}`);
    await step(backend);
    version += 1;
    await backend.setItem(VERSION_KEY, String(version));
  }
  if (raw === null) await backend.setItem(VERSION_KEY, String(version));
  return version;
}

/** Migrates, then returns the store. */
export async function openStore(backend: KeyValueBackend): Promise<Store> {
  await migrate(backend);
  return createStore(backend);
}

/**
 * The household on this phone, created on first use. A guest household has
 * no admin yet; at sign-in it moves to the account with this id (R1).
 * With more than one household on the phone (after a join, Q6) the oldest wins.
 */
export async function ensureHousehold(store: Store, now: () => Date = () => new Date()): Promise<Household> {
  const existing = await store.list('households');
  if (existing.length > 0) return [...existing].sort((a, b) => a.created_at.localeCompare(b.created_at))[0];
  const household: Household = {
    id: newId(),
    created_at: now().toISOString(),
    admin_adult_id: null,
    home_country: 'US',
    plan: 'free',
  };
  await store.put('households', household);
  return household;
}
