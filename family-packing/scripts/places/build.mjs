#!/usr/bin/env node
/**
 * Builds the bundled place file (W6-08, decision 43, issue #64):
 * assets/places/places.db, an SQLite file the place search opens on the phone
 * the first time the place field is used.
 *
 *   node scripts/places/build.mjs   # downloads GeoNames into scripts/places/.cache/ if missing
 *
 * To refresh GeoNames, delete .cache/ and run it again. The file's version
 * (src/features/places/version.ts) changes with its content, so phones copy
 * the new file in place of the old one.
 *
 * Sources:
 * - GeoNames (CC BY 4.0, credited in the app): countryInfo.txt,
 *   admin1CodesASCII.txt, admin2Codes.txt, cities1000.zip from
 *   https://download.geonames.org/export/dump/.
 * - vacation-places.tsv: the curated parks, islands, lakes, coasts, wine
 *   regions, ski areas and resorts, each checked against a GeoNames place or
 *   a Wikipedia page (column checked_against; see README.md).
 * - other-names.tsv: other names for well-known places ("NYC", "Firenze"),
 *   by the place's name, country, and region or kind when needed.
 *
 * Needs Node 22.13 or later (node:sqlite, and type stripping for normalize.ts).
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

import { indexKeys, nameKey, titleCase } from '../../src/features/places/normalize.ts';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '../..');
const cache = join(here, '.cache');
const out = join(root, 'assets/places/places.db');
const versionFile = join(root, 'src/features/places/version.ts');
const SOURCE = 'https://download.geonames.org/export/dump/';

/** The budget from issue #64: the file compressed, at most 5 MB. */
const BUDGET_BYTES = 5 * 1024 * 1024;

/** Towns that are parts of another town, or no longer there. */
const SKIP_FEATURES = new Set(['PPLX', 'PPLH', 'PPLQ', 'PPLW', 'PPLCH']);
/** Towns found by a later word of their name ("Vegas" in Las Vegas) from 50,000 people. */
const LATER_WORDS_MIN_RANK = 47;
/** Countries whose states and provinces US families search most: they rank higher. */
const REGION_NEAR_HOME = new Set(['US', 'CA', 'MX']);
/** Vacation places' ids start here, above every GeoNames id. */
const VACATION_ID_BASE = 900_000_000;
/** places.kind, as stored. The app reads the same list (src/features/places/kinds.ts). */
const KIND_CODES = { country: 1, region: 2, county: 3, city: 4, park: 10, island: 11, lake: 12, coast: 13, wine: 14, ski: 15, resort: 16, theme_park: 17, area: 18 };

/** What a curated vacation place can be (vacation-places.tsv, column kind). */
const VACATION_KINDS = ['park', 'island', 'lake', 'coast', 'wine', 'ski', 'resort', 'theme_park', 'area'];

// Reading the sources ---------------------------------------------------------

async function source(file) {
  mkdirSync(cache, { recursive: true });
  const path = join(cache, file);
  if (!existsSync(path)) {
    console.log(`Downloading ${file}`);
    const res = await fetch(SOURCE + file);
    if (!res.ok) throw new Error(`${file}: HTTP ${res.status}. Download it by hand into ${cache}`);
    writeFileSync(path, Buffer.from(await res.arrayBuffer()));
  }
  if (file.endsWith('.zip')) {
    return execFileSync('unzip', ['-p', path, file.replace('.zip', '.txt')], { maxBuffer: 1 << 30 }).toString('utf8');
  }
  return readFileSync(path, 'utf8');
}

function rows(text) {
  return text
    .split('\n')
    .filter((line) => line && !line.startsWith('#'))
    .map((line) => line.split('\t'));
}

/** A tab-separated file with a header row, as objects. Lines starting with # are notes. */
function table(path) {
  const lines = readFileSync(path, 'utf8')
    .split('\n')
    .filter((l) => l.trim() && !l.startsWith('#'));
  const head = lines[0].split('\t').map((h) => h.trim());
  return lines.slice(1).map((line, i) => {
    const cells = line.split('\t');
    const row = Object.fromEntries(head.map((h, j) => [h, (cells[j] ?? '').trim()]));
    row.line = i + 2;
    return row;
  });
}

const log10 = (n) => Math.log10(Math.max(1, n));

// Building -----------------------------------------------------------------------

async function build() {
  const problems = [];
  const countries = new Map(); // code -> { name, pop, geonameid }
  for (const r of rows(await source('countryInfo.txt'))) {
    countries.set(r[0], { name: r[4], pop: Number(r[7]) || 0, geonameid: r[16] });
  }

  const admin1 = new Map(); // 'IT.16' -> { name, geonameid }
  for (const r of rows(await source('admin1CodesASCII.txt'))) admin1.set(r[0], { name: r[1], geonameid: r[3] });
  const admin2 = new Map(); // 'US.CA.037' -> { name, geonameid }
  for (const r of rows(await source('admin2Codes.txt'))) admin2.set(r[0], { name: r[1], geonameid: r[3] });

  const cities = [];
  for (const r of rows(await source('cities1000.zip'))) {
    if (r[6] !== 'P' || SKIP_FEATURES.has(r[7])) continue;
    cities.push({
      id: Number(r[0]),
      name: r[1],
      lat: Number(r[4]),
      lon: Number(r[5]),
      feature: r[7],
      country: r[8],
      a1: r[10],
      a2: r[11],
      pop: Number(r[14]) || 0,
    });
  }

  // Region sizes and county centers come from their towns.
  const a1Pop = new Map();
  const a2Pop = new Map();
  const a2Center = new Map();
  for (const c of cities) {
    const k1 = `${c.country}.${c.a1}`;
    a1Pop.set(k1, (a1Pop.get(k1) ?? 0) + c.pop);
    if (c.a2) {
      const k2 = `${k1}.${c.a2}`;
      a2Pop.set(k2, (a2Pop.get(k2) ?? 0) + c.pop);
      const best = a2Center.get(k2);
      if (!best || c.pop > best.pop) a2Center.set(k2, c);
    }
  }

  const places = []; // { id, name, key, kind, country, a1, a2, lat, lon, rank, slug?, curated?: [name] }
  const byGeonameId = new Map();
  const add = (p) => {
    const place = { key: nameKey(p.name), ...p };
    places.push(place);
    byGeonameId.set(String(p.id), place);
    return place;
  };

  for (const [code, c] of countries) {
    add({ name: c.name, kind: 'country', country: code, a1: null, a2: null, lat: null, lon: null, rank: 75 + 2 * log10(c.pop), id: Number(c.geonameid) });
  }
  for (const [key, a] of admin1) {
    const [country, a1] = key.split('.');
    if (!countries.has(country)) continue;
    // States and provinces near home rank like big cities; regions farther away like
    // their biggest towns, so "Ro" finds Rome before Rostov (US families, decision 10).
    const base = REGION_NEAR_HOME.has(country) ? 30 : 15;
    add({ name: a.name, kind: 'region', country, a1, a2: null, lat: null, lon: null, rank: base + 6 * log10(a1Pop.get(key) ?? 0), id: Number(a.geonameid) });
  }
  for (const [key, a] of admin2) {
    const [country, a1, a2] = key.split('.');
    if (!countries.has(country)) continue;
    const center = a2Center.get(key);
    add({
      name: a.name,
      kind: 'county',
      country,
      a1,
      a2,
      lat: center?.lat ?? null,
      lon: center?.lon ?? null,
      rank: 10 * log10(a2Pop.get(key) ?? 0) - 5,
      id: Number(a.geonameid),
    });
  }
  for (const c of cities) {
    add({ name: c.name, kind: 'city', country: c.country, a1: c.a1 || null, a2: c.a2 || null, lat: c.lat, lon: c.lon, rank: 10 * log10(c.pop), id: c.id });
  }

  // Curated vacation places ------------------------------------------------------
  const vacation = table(join(here, 'vacation-places.tsv'));
  const seen = new Set();
  for (const v of vacation) {
    const where = `vacation-places.tsv line ${v.line} (${v.name})`;
    if (!v.id || seen.has(v.id)) problems.push(`${where}: missing or repeated id "${v.id}"`);
    seen.add(v.id);
    if (!VACATION_KINDS.includes(v.kind)) problems.push(`${where}: kind "${v.kind}" is not one of ${VACATION_KINDS.join(', ')}`);
    if (!countries.has(v.country)) problems.push(`${where}: unknown country "${v.country}"`);
    let a1 = null;
    if (v.region) {
      const match = [...admin1].find(([k, a]) => k.startsWith(`${v.country}.`) && nameKey(a.name) === nameKey(v.region));
      if (!match) problems.push(`${where}: no region "${v.region}" in ${v.country}`);
      else a1 = match[0].split('.')[1];
    }
    const lat = Number(v.lat);
    const lon = Number(v.lon);
    if (!v.lat || !v.lon || !(Math.abs(lat) <= 90) || !(Math.abs(lon) <= 180)) problems.push(`${where}: bad coordinates`);
    const fame = Number(v.fame);
    if (![1, 2, 3].includes(fame)) problems.push(`${where}: fame must be 1, 2 or 3`);
    if (!/^(geonames:\d+|https:\/\/\S+)$/.test(v.checked_against)) problems.push(`${where}: checked_against must be geonames:<id> or a link`);
    // Checked against a GeoNames place of the same name (Bali, the province; Palm Beach,
    // the town): this row replaces it, so the place shows once, as the vacation kind.
    const twin = v.checked_against.startsWith('geonames:') ? byGeonameId.get(v.checked_against.slice('geonames:'.length)) : undefined;
    const replaces = twin && twin.key === nameKey(v.name) ? twin : undefined;
    if (replaces) replaces.replaced = true;
    const place = add({ name: v.name, kind: v.kind, country: v.country, a1, a2: null, lat, lon, rank: Math.max(50 + 6 * fame, replaces?.rank ?? 0), id: VACATION_ID_BASE + v.line, slug: v.id });
    place.curated = v.other_names ? v.other_names.split(';').map((n) => n.trim()).filter(Boolean) : [];
  }

  for (let i = places.length - 1; i >= 0; i--) if (places[i].replaced) places.splice(i, 1);

  // Other names ------------------------------------------------------------------
  // A place by its name, country, and region or kind when the name alone is ambiguous.
  const byKey = new Map();
  for (const p of places) byKey.set(p.key, [...(byKey.get(p.key) ?? []), p]);
  for (const o of table(join(here, 'other-names.tsv'))) {
    const regionCode = o.region
      ? [...admin1].find(([k, a]) => k.startsWith(`${o.country}.`) && nameKey(a.name) === nameKey(o.region))?.[0].split('.')[1]
      : null;
    const matches = (byKey.get(nameKey(o.place)) ?? [])
      .filter((p) => p.country === o.country && (!o.region || p.a1 === regionCode) && (!o.kind || p.kind === o.kind))
      .sort((a, b) => b.rank - a.rank);
    if (!matches.length) {
      problems.push(`other-names.tsv line ${o.line}: no place "${o.place}" in ${o.country}${o.region ? `, ${o.region}` : ''}${o.kind ? ` (${o.kind})` : ''}`);
      continue;
    }
    const target = matches[0];
    target.curated = [...(target.curated ?? []), ...o.other_names.split(';').map((n) => n.trim()).filter(Boolean)];
  }

  if (problems.length) {
    console.error(problems.join('\n'));
    throw new Error(`${problems.length} problems in the curated files`);
  }

  // Writing -------------------------------------------------------------------------
  // Small on purpose (5 MB compressed): GeoNames ids are the row ids, kinds are
  // numbers, coordinates whole hundredths of a degree, ranks one byte, and a
  // name is stored only when its key doesn't spell it.
  mkdirSync(dirname(out), { recursive: true });
  const tmp = `${out}.tmp`;
  rmSync(tmp, { force: true });
  const db = new DatabaseSync(tmp);
  db.exec(`
    PRAGMA page_size = 4096;
    PRAGMA journal_mode = OFF;
    CREATE TABLE countries (code TEXT PRIMARY KEY, name TEXT NOT NULL) WITHOUT ROWID;
    -- First-level regions by country and code: ('IT', '16') is Tuscany.
    CREATE TABLE regions (country TEXT NOT NULL, a1 TEXT NOT NULL, name TEXT NOT NULL, PRIMARY KEY (country, a1)) WITHOUT ROWID;
    -- id: the GeoNames id, or above 900,000,000 for a vacation place (its slug is in vacation).
    -- name: null when its only key spells it in title case ("florence" is Florence).
    -- a2: for a US town, the id of its county's row. Abroad a town's second-level
    -- region is left out: it kept the file under budget, and the town and its
    -- first-level region say where it is. A county picked anywhere is its own.
    -- lat, lon: in hundredths of a degree (about 1 km).
    CREATE TABLE places (
      id INTEGER PRIMARY KEY,
      name TEXT,
      kind INTEGER NOT NULL,
      country TEXT NOT NULL,
      a1 TEXT,
      a2 INTEGER,
      lat INTEGER,
      lon INTEGER
    );
    CREATE TABLE vacation (id INTEGER PRIMARY KEY, slug TEXT NOT NULL);
    -- Every key a place is found by: its name, its name from a later word, its other names.
    -- The app tells which one matched from the name itself.
    CREATE TABLE names (
      key TEXT NOT NULL,
      rank INTEGER NOT NULL,
      place INTEGER NOT NULL,
      PRIMARY KEY (key, place)
    ) WITHOUT ROWID;
    CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL) WITHOUT ROWID;
  `);
  db.exec('BEGIN');
  const insCountry = db.prepare('INSERT INTO countries VALUES (?, ?)');
  for (const [code, c] of countries) insCountry.run(code, c.name);
  const insRegion = db.prepare('INSERT INTO regions VALUES (?, ?, ?)');
  for (const [code, a] of admin1) insRegion.run(...code.split('.'), a.name);

  const insPlace = db.prepare('INSERT INTO places VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
  const insVacation = db.prepare('INSERT INTO vacation VALUES (?, ?)');
  const insName = db.prepare('INSERT INTO names VALUES (?, ?, ?)');
  let nameRows = 0;
  const stats = { name: 0, 'later word': 0, other: 0 };
  const fixed = (n) => (n === null ? null : Math.round(n * 100));
  // A county named like its biggest town (most municipalities) is that town:
  // the town's row stands in for it, and the county isn't stored twice.
  const standIn = new Map(); // county geonameid -> town place
  for (const p of places) {
    if (p.kind !== 'city' || !p.a2) continue;
    const county = admin2.get(`${p.country}.${p.a1}.${p.a2}`);
    if (!county || nameKey(county.name) !== p.key) continue;
    const best = standIn.get(county.geonameid);
    if (!best || p.rank > best.rank) standIn.set(county.geonameid, p);
  }
  // Rows in GeoNames order keep a country's places together, which compresses best.
  places.forEach((p) => (p.row = p.id));
  let merged = 0;
  for (const p of places) {
    if (p.kind === 'county' && standIn.has(String(p.id))) {
      merged++;
      continue;
    }
    const gid = p.a2 ? admin2.get(`${p.country}.${p.a1}.${p.a2}`)?.geonameid : undefined;
    const county = gid ? (standIn.get(gid) ?? byGeonameId.get(String(gid))) : null;
    // Later words only for places people look up by them: not villages.
    const laterWords = p.kind === 'city' ? p.rank >= LATER_WORDS_MIN_RANK : p.kind !== 'county';
    const keys = new Set();
    const note = (name, words) => {
      for (const { key, pos } of indexKeys(name)) {
        if (key.length >= 2 && (pos === 0 || words) && !keys.has(key)) {
          keys.add(key);
          stats[pos === 0 && name === p.name ? 'name' : pos === 0 ? 'other' : 'later word']++;
        }
      }
    };
    note(p.name, laterWords);
    // Other names come from other-names.tsv: GeoNames' lists are mostly transliterations
    // ("Londen", "Florencja") and too big for the budget. They match from their start
    // only: "Universal Studios Florida" must not answer "Flor".
    for (const n of p.curated ?? []) note(n, false);

    // The app spells a missing name from the key it matched, so a name is left
    // out only when that key can be nothing else: the place's one key, spelled
    // in title case. US counties keep theirs: towns show them (a2).
    const spelled = keys.size === 1 && titleCase(p.key) === p.name && !(p.kind === 'county' && p.country === 'US');
    const usCounty = p.country === 'US' ? (county?.row ?? null) : null;
    insPlace.run(p.row, spelled ? null : p.name, KIND_CODES[p.kind], p.country, p.a1, usCounty, fixed(p.lat), fixed(p.lon));
    if (p.slug) insVacation.run(p.row, p.slug);
    // Half steps are plenty to order candidates, and compress better.
    const r = Math.max(0, Math.min(127, Math.round(p.rank / 2)));
    for (const key of keys) {
      insName.run(key, r, p.row);
      nameRows++;
    }
  }
  const meta = db.prepare('INSERT INTO meta VALUES (?, ?)');
  meta.run('source', 'GeoNames (geonames.org), CC BY 4.0; curated vacation places');
  db.exec('COMMIT');
  db.exec('VACUUM');
  db.close();

  // The content decides the version, so a new build replaces the phone's copy.
  const bytes = readFileSync(tmp);
  rmSync(out, { force: true });
  writeFileSync(out, bytes);
  rmSync(tmp, { force: true });
  const hash = createHash('sha256').update(bytes).digest('hex').slice(0, 12);
  // The phone compares this with version.ts to know when its copy is out of date (open.ts).
  const stamp = new DatabaseSync(out);
  stamp.prepare('INSERT INTO meta VALUES (?, ?)').run('version', hash);
  stamp.close();
  const gz = gzipSync(readFileSync(out), { level: 9 }).length;
  writeFileSync(
    versionFile,
    `/** Written by scripts/places/build.mjs: the bundled place file's version, from its content. */\nexport const PLACES_VERSION = '${hash}';\n`,
  );

  const kinds = {};
  for (const p of places) kinds[p.kind] = (kinds[p.kind] ?? 0) + 1;
  const mb = (n) => `${(n / 1024 / 1024).toFixed(2)} MB`;
  console.log(`places: ${places.length} (${Object.entries(kinds).map(([k, n]) => `${k} ${n}`).join(', ')})`);
  console.log(`names: ${nameRows} (${Object.entries(stats).map(([k, n]) => `${k} ${n}`).join(', ')}); counties stored as their town: ${merged}`);
  console.log(`file: ${mb(statSync(out).size)}, compressed ${mb(gz)} (budget ${mb(BUDGET_BYTES)}), version ${hash}`);
  if (gz > BUDGET_BYTES) throw new Error('Over the 5 MB compressed budget (issue #64)');
}

build().catch((err) => {
  console.error(err.message);
  process.exit(1);
});

