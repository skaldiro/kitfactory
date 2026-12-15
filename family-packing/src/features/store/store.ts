/**
 * On-phone storage for the household's records (spec 4.1.5, 4.3.5).
 *
 * Records are stored by table and id, validated on every write and read, in
 * exactly the shape the server will hold. A guest household is the same rows
 * with no adult; at sign-in `exportHousehold` hands them to the account
 * unchanged, ids included (R1).
 *
 * The store runs on any key-value backend with the AsyncStorage shape. On the
 * phone that is the SQLite file in `sqlite.ts`, opened through `openStore`
 * in `open.ts` (W3-02); `memoryBackend` is for tests.
 */
import { formatIssues, parse, type Schema } from '../../lib/schema';
import {
  AdultSchema,
  BagSchema,
  HouseholdSchema,
  ItemLineSchema,
  MemorySchema,
  PersonSchema,
  ScoutCardSchema,
  StopSchema,
  TripSchema,
  type Adult,
  type Bag,
  type Household,
  type ItemLine,
  type Memory,
  type Person,
  type ScoutCard,
  type Stop,
  type Trip,
} from '../model/entities';
import { TripDraftSchema, type TripDraft } from '../trip-draft/draftSchema';

export interface KeyValueBackend {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
  getAllKeys(): Promise<readonly string[]>;
}

export function memoryBackend(seed: Record<string, string> = {}): KeyValueBackend & { dump(): Record<string, string> } {
  const data = new Map(Object.entries(seed));
  return {
    async getItem(key) {
      return data.get(key) ?? null;
    },
    async setItem(key, value) {
      data.set(key, value);
    },
    async removeItem(key) {
      data.delete(key);
    },
    async getAllKeys() {
      return [...data.keys()];
    },
    dump: () => Object.fromEntries(data),
  };
}

/** Tables kept on the phone. Scout runs, usage counts, invites and app settings live only on the server. */
export const TABLES = {
  households: HouseholdSchema,
  adults: AdultSchema,
  people: PersonSchema,
  trips: TripSchema,
  stops: StopSchema,
  bags: BagSchema,
  item_lines: ItemLineSchema,
  memories: MemorySchema,
  scout_cards: ScoutCardSchema,
} as const;

export type TableName = keyof typeof TABLES;

export type Row<T extends TableName> = {
  households: Household;
  adults: Adult;
  people: Person;
  trips: Trip;
  stops: Stop;
  bags: Bag;
  item_lines: ItemLine;
  memories: Memory;
  scout_cards: ScoutCard;
}[T];

/** Bump when a stored shape changes, and add the step in `MIGRATIONS` (open.ts). */
export const STORE_VERSION = 1;
const PREFIX = `kitmunk/v${STORE_VERSION}/`;
const keyFor = (table: TableName, id: string) => `${PREFIX}${table}/${id}`;
/** Outside every table's prefix, so `list` and `exportHousehold` never see it. */
export const DRAFT_KEY = `${PREFIX}draft/new-trip`;
/** View settings on this phone; outside every table's prefix too. */
export const PREFS_PREFIX = `${PREFIX}prefs/`;

export class StoreError extends Error {}

export type HouseholdExport = { [T in TableName]: Row<T>[] };

export function createStore(backend: KeyValueBackend) {
  function validate<T extends TableName>(table: T, value: unknown, key: string): Row<T> {
    const result = parse(TABLES[table] as Schema<Row<T>>, value);
    if (!result.ok) throw new StoreError(`${key}: ${formatIssues(result.issues)}`);
    return result.value;
  }

  async function read<T extends TableName>(table: T, key: string): Promise<Row<T> | null> {
    const raw = await backend.getItem(key);
    if (raw === null) return null;
    let value: unknown;
    try {
      value = JSON.parse(raw);
    } catch {
      throw new StoreError(`${key}: not valid JSON`);
    }
    return validate(table, value, key);
  }

  const store = {
    /** Insert or replace a record. Throws StoreError, and writes nothing, if it is invalid. */
    async put<T extends TableName>(table: T, row: Row<T>): Promise<void> {
      const key = keyFor(table, row.id);
      validate(table, row, key);
      await backend.setItem(key, JSON.stringify(row));
    },

    async get<T extends TableName>(table: T, id: string): Promise<Row<T> | null> {
      return read(table, keyFor(table, id));
    },

    /** Every record in a table, optionally filtered. */
    async list<T extends TableName>(table: T, where?: (row: Row<T>) => boolean): Promise<Row<T>[]> {
      const prefix = `${PREFIX}${table}/`;
      const keys = (await backend.getAllKeys()).filter((k) => k.startsWith(prefix)).sort();
      const rows: Row<T>[] = [];
      for (const key of keys) {
        const row = await read(table, key);
        if (row && (!where || where(row))) rows.push(row);
      }
      return rows;
    },

    async remove(table: TableName, id: string): Promise<void> {
      await backend.removeItem(keyFor(table, id));
    },

    /**
     * The new-trip draft (S02 to S04): one per phone, never synced or exported
     * (spec 4.3.1). A damaged draft reads as none rather than blocking the form.
     */
    async getDraft(): Promise<TripDraft | null> {
      const raw = await backend.getItem(DRAFT_KEY);
      if (raw === null) return null;
      try {
        const result = parse(TripDraftSchema, JSON.parse(raw));
        return result.ok ? result.value : null;
      } catch {
        return null;
      }
    },

    async putDraft(draft: TripDraft): Promise<void> {
      const result = parse(TripDraftSchema, draft);
      if (!result.ok) throw new StoreError(`${DRAFT_KEY}: ${formatIssues(result.issues)}`);
      await backend.setItem(DRAFT_KEY, JSON.stringify(draft));
    },

    async clearDraft(): Promise<void> {
      await backend.removeItem(DRAFT_KEY);
    },

    /**
     * A small view setting kept on this phone only (never synced or exported),
     * for example which S06 categories are closed. A damaged value reads as none.
     */
    async getPref<V>(name: string): Promise<V | null> {
      const raw = await backend.getItem(`${PREFS_PREFIX}${name}`);
      if (raw === null) return null;
      try {
        return JSON.parse(raw) as V;
      } catch {
        return null;
      }
    },

    async putPref(name: string, value: unknown): Promise<void> {
      await backend.setItem(`${PREFS_PREFIX}${name}`, JSON.stringify(value));
    },

    /** Every record of one household, by table: what moves to the account at sign-in. */
    async exportHousehold(householdId: string): Promise<HouseholdExport> {
      const out = {} as HouseholdExport;
      for (const table of Object.keys(TABLES) as TableName[]) {
        const rows = await store.list(table, (r) =>
          table === 'households' ? r.id === householdId : (r as { household_id: string }).household_id === householdId,
        );
        (out as Record<TableName, unknown[]>)[table] = rows;
      }
      return out;
    },
  };
  return store;
}

export type Store = ReturnType<typeof createStore>;
