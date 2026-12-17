/**
 * Place search over the bundled place file (W6-08, decision 43, issue #64).
 * Offline: the file ships with the app and opens on first use (open.ts).
 *
 * Ranking, in order: how the name matches (the whole name, then the name from
 * its start, then a later word or another name), then vacation places and
 * larger places (the rank stored per place), with a boost for countries
 * already on the trip. Two places with the same name are both shown with
 * where they are; nothing is ever picked for the parent.
 */
import { countryShort, isArea, KIND_BY_CODE, placeDetail, type PlaceKind } from './kinds.ts';
import { nameKey, queryKey, titleCase } from './normalize.ts';

/** The slice of a database the search needs: expo-sqlite on the phone, node:sqlite in tests. */
export interface PlaceDb {
  all<T>(sql: string, params: (string | number)[]): Promise<T[]>;
}

/** Suggestions start at 2 characters (issue #64). */
export const MIN_QUERY = 2;
/** Rows shown under the field, before "Add your own". */
export const MAX_SUGGESTIONS = 6;
/** Candidates read per query, best stored rank first; the ranking below picks from them. */
const CANDIDATES = 150;

/** One suggestion, and everything a stop keeps when it's picked. */
export type PlaceHit = {
  /** The row in the place file. */
  id: number;
  /** "geonames:3176959", or "kitmunk:lake-tahoe" for a curated vacation place. */
  sourceId: string;
  name: string;
  kind: PlaceKind;
  /** ISO 3166-1 alpha-2. */
  country: string;
  countryName: string;
  /** First-level region ("Tuscany"); null for a country. */
  region: string | null;
  /** Second-level region: a US town's county, or the county itself. */
  subregion: string | null;
  /** Null for a country, a region or a county: they have no single point. */
  lat: number | null;
  lon: number | null;
  /** "City in Tuscany, Italy". */
  detail: string;
};

type Candidate = { key: string; rank: number; place: number };
type Row = {
  id: number;
  name: string | null;
  kind: number;
  country: string;
  a1: string | null;
  a2: number | null;
  lat: number | null;
  lon: number | null;
  country_name: string;
  region: string | null;
  sub_name: string | null;
  slug: string | null;
};

/** The highest key that still starts with `prefix`. */
function upper(prefix: string): string {
  return `${prefix}￿`;
}

/** How well a key matched what was typed; added to the place's stored rank. */
/**
 * Places in a country already on the trip: enough to lift a town of 40,000
 * over a famous namesake abroad (Florence, Alabama over Florence, Italy on a
 * trip through the South), not enough to bury a capital (Paris, France still
 * beats Paris, Texas).
 */
const TRIP_COUNTRY_BONUS = 8;

/** Shortest later word that counts as typed in full. */
const LATER_WORD_EXACT_MIN = 5;

function matchBonus(query: string, key: string, mainKey: string, vacation: boolean): number {
  const exact = key === query;
  if (key === mainKey) return exact ? 12 : 4;
  // A later word of the name, typed in full: "vegas" in Las Vegas, "san sebastian" in Donostia / San Sebastián.
  // Under 5 letters it is more likely the start of another name ("flor" in Vila Flor, not Florence).
  // Vacation places already rank on fame: "paris" is Paris before Disneyland Paris.
  if (mainKey.endsWith(` ${key}`)) return exact ? (query.length >= LATER_WORD_EXACT_MIN && !vacation ? 10 : 2) : 0;
  // Another name: "nyc", "firenze", "disney world".
  return exact ? 11 : 3;
}

/** Stored ranks are in half steps (build.mjs); a town under 10,000 people ranks below 20. */
const TOWN_RANK = 20;

function hitFrom(row: Row, key: string, rank: number): PlaceHit {
  const kind = KIND_BY_CODE[row.kind] ?? 'area';
  // A null name is the matched key spelled out (build.mjs leaves it out only then).
  const name = row.name ?? titleCase(key);
  const region = kind === 'country' ? null : (row.region ?? null);
  const subregion = kind === 'county' ? name : row.sub_name ? row.sub_name : null;
  return {
    id: row.id,
    sourceId: row.slug ? `kitmunk:${row.slug}` : `geonames:${row.id}`,
    name,
    kind,
    country: row.country,
    countryName: row.country_name,
    region: kind === 'region' ? name : region,
    subregion,
    lat: isArea(kind) || row.lat === null ? null : row.lat / 100,
    lon: isArea(kind) || row.lon === null ? null : row.lon / 100,
    detail: placeDetail({ kind, country: row.country, countryName: row.country_name, region, town: kind === 'city' && rank < TOWN_RANK }),
  };
}

const DETAILS = `
  SELECT p.id, p.name, p.kind, p.country, p.a1, p.a2, p.lat, p.lon,
         c.name AS country_name, r.name AS region, s.name AS sub_name, v.slug
  FROM places p
  JOIN countries c ON c.code = p.country
  LEFT JOIN regions r ON r.country = p.country AND r.a1 = p.a1
  LEFT JOIN places s ON s.id = p.a2
  LEFT JOIN vacation v ON v.id = p.id
  WHERE p.id IN `;

export type SearchOptions = {
  /** Countries already on the trip rank higher (issue #64). */
  tripCountries?: readonly string[];
  /** Only places in this country, and this region in it: "Where in Italy?" */
  within?: { country: string; region?: string | null };
  /** Leave out countries, regions and counties: the answer must be a point. */
  pointsOnly?: boolean;
  limit?: number;
};

/** Suggestions for what the parent typed, best first. Fewer than 2 characters: none. */
export async function searchPlaces(db: PlaceDb, text: string, options: SearchOptions = {}): Promise<PlaceHit[]> {
  const query = queryKey(text);
  if (query.replace(/ /g, '').length < MIN_QUERY) return [];
  const { tripCountries = [], within, pointsOnly = false, limit = MAX_SUGGESTIONS } = options;

  const range = [query, upper(query)];
  const queries: Promise<Candidate[]>[] = [
    db.all<Candidate>('SELECT key, rank, place FROM names WHERE key = ?', [query]),
    db.all<Candidate>('SELECT key, rank, place FROM names WHERE key >= ? AND key < ? ORDER BY rank DESC LIMIT ?', [...range, CANDIDATES]),
  ];
  // Places in the trip's countries, or in the country asked about, even when they rank low.
  const countries = within ? [within.country] : [...new Set(tripCountries)];
  if (countries.length) {
    const marks = countries.map(() => '?').join(', ');
    queries.push(
      db.all<Candidate>(
        `SELECT n.key, n.rank, n.place FROM names n JOIN places p ON p.id = n.place
         WHERE n.key >= ? AND n.key < ? AND p.country IN (${marks}) ORDER BY n.rank DESC LIMIT ?`,
        [...range, ...countries, CANDIDATES],
      ),
    );
  }
  const best = new Map<number, Candidate>();
  for (const c of (await Promise.all(queries)).flat()) {
    const seen = best.get(c.place);
    if (!seen || seen.key.length > c.key.length) best.set(c.place, c);
  }
  if (best.size === 0) return [];

  const ids = [...best.keys()];
  const rows = await db.all<Row>(`${DETAILS}(${ids.map(() => '?').join(', ')})`, ids);
  const boosted = new Set(tripCountries);
  const scored: { hit: PlaceHit; score: number }[] = [];
  for (const row of rows) {
    const c = best.get(row.id);
    if (!c) continue;
    const hit = hitFrom(row, c.key, c.rank);
    if (within && (hit.country !== within.country || (within.region && hit.region !== within.region))) continue;
    if (within && (hit.kind === 'country' || (within.region && hit.kind === 'region'))) continue;
    if (pointsOnly && hit.lat === null) continue;
    const mainKey = nameKey(hit.name);
    const score = c.rank + matchBonus(query, c.key, mainKey, hit.sourceId.startsWith('kitmunk:')) + (boosted.has(hit.country) ? TRIP_COUNTRY_BONUS : 0);
    scored.push({ hit, score });
  }
  scored.sort((a, b) => b.score - a.score || a.hit.name.localeCompare(b.hit.name) || a.hit.id - b.hit.id);
  return scored.slice(0, limit).map((s) => s.hit);
}

/** A place by its row, for tests and for reopening a pick. */
export async function placeById(db: PlaceDb, id: number): Promise<PlaceHit | null> {
  const rows = await db.all<Row>(`${DETAILS}(?)`, [id]);
  const row = rows[0];
  if (!row) return null;
  // Named rows don't need a key; an unnamed one is its only key.
  const key = row.name ? nameKey(row.name) : ((await db.all<{ key: string }>('SELECT key FROM names WHERE place = ? LIMIT 1', [id]))[0]?.key ?? '');
  return hitFrom(row, key, TOWN_RANK);
}

/** "Florence, Tuscany, Italy" or "Lake Tahoe, California, US": a stop's place label (max 80). */
export function placeLabel(hit: Pick<PlaceHit, 'name' | 'kind' | 'region' | 'country' | 'countryName'>): string {
  const country = countryShort(hit.country, hit.countryName);
  const parts = hit.kind === 'country' ? [hit.name] : [hit.name, hit.kind === 'region' ? null : hit.region, country];
  const seen = new Set<string>();
  const label = parts.filter((p): p is string => !!p && !seen.has(p) && !!seen.add(p)).join(', ');
  return label.length <= 80 ? label : label.slice(0, 80).trimEnd();
}
