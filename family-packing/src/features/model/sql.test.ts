/**
 * The Postgres tables (supabase/migrations, W5-02) must accept exactly the
 * values the app's model does. Every fixed list in vocab.ts that a column
 * stores is compared with that column's check, and the seeded app settings
 * with DEFAULT_APP_SETTINGS. The access rules themselves are tested on a real
 * Postgres by `npm run test:db`.
 */
import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';

import { DEFAULT_APP_SETTINGS } from './entities';
import {
  ACTIVITIES,
  BAG_TYPES,
  CATEGORIES,
  CREW_COLORS,
  FALLBACK_REASONS,
  ITEM_SOURCES,
  MEMORY_KINDS,
  MEMORY_SOURCES,
  MEMORY_STATUSES,
  NEED_MAX,
  NEED_MIN,
  SCOUT_JOBS,
  SCOUT_OUTCOMES,
  SHOPPING,
  STAY_TYPES,
  STYLES,
  TRANSPORT,
  TRIP_STATUSES,
} from './vocab';

const dir = join(__dirname, '../../../supabase/migrations');
const migrations = readdirSync(dir)
  .filter((f) => f.endsWith('.sql'))
  .sort()
  .map((f) => readFileSync(join(dir, f), 'utf8'))
  .join('\n');

/** The text of `create table public.<name> ( ... );`. */
function tableBody(name: string): string {
  const start = migrations.indexOf(`create table public.${name} (`);
  if (start < 0) throw new Error(`no table ${name}`);
  return migrations.slice(start, migrations.indexOf('\n);', start));
}

/** The quoted values in a column's definition (its line and a check on the next line). */
function columnValues(table: string, column: string): string[] {
  const lines = tableBody(table).split('\n');
  const i = lines.findIndex((l) => new RegExp(`^\\s+${column}\\s`).test(l));
  if (i < 0) throw new Error(`no column ${table}.${column}`);
  let text = lines[i];
  if (lines[i + 1]?.trim().startsWith('check')) text += lines[i + 1];
  const check = text.slice(text.indexOf('check'));
  return [...check.matchAll(/'([^']*)'/g)].map((m) => m[1]);
}

const cases: [string, string, readonly string[]][] = [
  ['persons', 'color', CREW_COLORS],
  ['persons', 'kind', ['adult', 'child']],
  ['trips', 'name_source', ['scout', 'user']],
  ['trips', 'status', TRIP_STATUSES],
  ['trips', 'getting_there', TRANSPORT],
  ['trips', 'staying_in', STAY_TYPES],
  ['trips', 'activities', ACTIVITIES],
  ['trips', 'style', STYLES],
  ['stops', 'arrive_by', TRANSPORT],
  ['stops', 'stay_type', STAY_TYPES],
  ['bags', 'type', BAG_TYPES],
  ['item_lines', 'category', CATEGORIES],
  ['item_lines', 'shopping', SHOPPING],
  ['item_lines', 'source', ITEM_SOURCES],
  ['memories', 'kind', MEMORY_KINDS],
  ['memories', 'status', MEMORY_STATUSES],
  ['memories', 'source', MEMORY_SOURCES],
  ['scout_cards', 'state', ['open', 'accepted', 'declined']],
  ['scout_runs', 'job', SCOUT_JOBS],
  ['scout_runs', 'outcome', SCOUT_OUTCOMES],
  ['scout_runs', 'reason', FALLBACK_REASONS],
  ['scout_runs', 'effort', ['low', 'medium', 'high']],
];

describe('Postgres checks match the model (W5-02)', () => {
  it.each(cases)('%s.%s accepts the same values as vocab.ts', (table, column, values) => {
    expect(columnValues(table, column)).toEqual([...values]);
  });

  it('item line quantities use the model bounds', () => {
    expect(tableBody('item_lines')).toContain(`need between ${NEED_MIN} and ${NEED_MAX}`);
    expect(tableBody('item_lines')).toContain(`packed between 0 and ${NEED_MAX}`);
  });

  it('adult settings default to DEFAULT_ADULT_SETTINGS', () => {
    expect(tableBody('adults')).toContain(
      `'{"temp_unit": "F", "default_style": null, "suggest_memories": true, "email_on_join": true}'`,
    );
  });

  it('the seeded app settings, with every later update, equal DEFAULT_APP_SETTINGS', () => {
    const match = /insert into public\.app_settings \(id, settings\) values \(true, '([\s\S]*?)'\);/.exec(migrations);
    expect(match).not.toBeNull();
    const seeded = JSON.parse(match![1]) as Record<string, unknown>;
    // Later migrations change single values with jsonb_set(settings, '{a,b,c}', '<json>'), innermost first.
    const updates = [...migrations.matchAll(/update public\.app_settings[\s\S]*?;/g)].map((m) => m[0]);
    for (const update of updates) {
      const sets = [...update.matchAll(/'\{([\w,]+)\}',\s*'([^']*)'/g)];
      expect(sets.length).toBeGreaterThan(0);
      for (const [, path, value] of sets) {
        const keys = path.split(',');
        let node = seeded;
        for (const k of keys.slice(0, -1)) node = node[k] as Record<string, unknown>;
        expect(keys.at(-1)! in node).toBe(true);
        node[keys.at(-1)!] = JSON.parse(value);
      }
    }
    expect(seeded).toEqual(DEFAULT_APP_SETTINGS);
  });

  it('every table in the migrations turns row-level security on', () => {
    const tables = [...migrations.matchAll(/create table public\.(\w+) \(/g)].map((m) => m[1]);
    expect(tables.length).toBeGreaterThan(10);
    for (const t of tables) expect(migrations).toContain(`alter table public.${t} enable row level security;`);
  });
});
