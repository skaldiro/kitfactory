/**
 * Opens the bundled place file on the phone (W6-08, issue #64): the first
 * time the place field is used, never at app launch. expo-sqlite copies it
 * from the app's assets into the phone's database folder once; a new app
 * version with a new file replaces that copy (version.ts, written by
 * scripts/places/build.mjs).
 */
import { importDatabaseFromAssetAsync, openDatabaseAsync, type SQLiteDatabase } from 'expo-sqlite';

import type { PlaceDb } from './search';
import { PLACES_VERSION } from './version';

const NAME = 'places.db';

let opening: Promise<PlaceDb> | null = null;

async function copyAndOpen(): Promise<PlaceDb> {
  // Metro bundles .db files as assets (metro.config.js).
  const asset = { assetId: require('../../../assets/places/places.db') as number };
  await importDatabaseFromAssetAsync(NAME, asset);
  let db: SQLiteDatabase = await openDatabaseAsync(NAME);
  const stamp = await db.getFirstAsync<{ value: string }>("SELECT value FROM meta WHERE key = 'version'").catch(() => null);
  if (stamp?.value !== PLACES_VERSION) {
    await db.closeAsync();
    await importDatabaseFromAssetAsync(NAME, { ...asset, forceOverwrite: true });
    db = await openDatabaseAsync(NAME);
  }
  return { all: (sql, params) => db.getAllAsync(sql, params) };
}

/** The place file, opened once per app run. A failure is retried on the next call. */
export function openPlaces(): Promise<PlaceDb> {
  if (!opening) {
    opening = copyAndOpen().catch((err: unknown) => {
      opening = null;
      throw err;
    });
  }
  return opening;
}
