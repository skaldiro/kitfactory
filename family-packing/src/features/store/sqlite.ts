/**
 * The durable backend: a key-value table in an SQLite file on the phone
 * (expo-sqlite, included in Expo Go). Survives closing the app and restarts;
 * removed only when the app is deleted (Q19).
 */
import { SQLiteStorage } from 'expo-sqlite/kv-store';

import type { KeyValueBackend } from './store';

export const DATABASE_NAME = 'kitmunk.db';

/** The slice of SQLiteStorage the store uses, so tests can pass a fake. */
export type SQLiteKeyValue = Pick<SQLiteStorage, 'getItemAsync' | 'setItemAsync' | 'removeItemAsync' | 'getAllKeysAsync'>;

export function sqliteBackend(storage: SQLiteKeyValue = new SQLiteStorage(DATABASE_NAME)): KeyValueBackend {
  return {
    getItem: (key) => storage.getItemAsync(key),
    setItem: (key, value) => storage.setItemAsync(key, value),
    async removeItem(key) {
      await storage.removeItemAsync(key);
    },
    getAllKeys: () => storage.getAllKeysAsync(),
  };
}
