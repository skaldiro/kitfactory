#!/usr/bin/env node
// Database and access tests (W5-02). Starts a throwaway local Postgres in a
// temporary folder, applies supabase/tests/setup/supabase-shim.sql (the small
// part of Supabase the migrations use), every migration in order, then the
// test helpers. Each supabase/tests/*.test.sql file then runs on the seed in
// its own transaction, rolled back after. Stops the server and deletes the
// folder at the end.
//
// Needs the Postgres programs (initdb, pg_ctl, psql) on the PATH or in
// PG_BIN, on macOS or Linux. Touches no Supabase project and needs no keys.
//
// Part of the gate (scripts/check.sh). In CI (the CI variable is set) the
// tests always run and a missing Postgres fails them. On a computer without
// Postgres, or on Windows, they are skipped with a notice, because CI runs
// them on every pull request (#77).
//
// Run from family-packing/: npm run test:db
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const supabase = join(root, 'supabase');

const inCI = Boolean(process.env.CI) && process.env.CI !== 'false';

function skipOrFail(reason) {
  if (inCI) {
    console.error(`test-db: ${reason}. CI must run the database tests.`);
    console.log('DB TESTS: FAIL');
    process.exit(1);
  }
  console.log(`test-db: skipped on this computer (${reason}). CI runs them on every pull request.`);
  console.log('DB TESTS: SKIPPED');
  process.exit(0);
}

if (process.platform === 'win32') skipOrFail('Windows is not supported by this script');

function findBin(name) {
  const dirs = [process.env.PG_BIN, ...(process.env.PATH ?? '').split(':'), '/opt/homebrew/bin', '/usr/local/bin'];
  // Debian and Ubuntu keep the server programs out of the PATH.
  if (existsSync('/usr/lib/postgresql')) {
    for (const v of readdirSync('/usr/lib/postgresql').sort().reverse()) dirs.push(`/usr/lib/postgresql/${v}/bin`);
  }
  for (const dir of dirs) if (dir && existsSync(join(dir, name))) return join(dir, name);
  return skipOrFail(`${name} not found; install Postgres or set PG_BIN`);
}

const initdb = findBin('initdb');
const pgCtl = findBin('pg_ctl');
const psql = findBin('psql');

const dir = mkdtempSync(join(tmpdir(), 'kitmunk-db-'));
const data = join(dir, 'data');
const port = String(54000 + Math.floor(Math.random() * 1000));
const env = { ...process.env, PGHOST: dir, PGPORT: port, PGUSER: 'postgres', PGDATABASE: 'postgres' };

function run(file, args, opts = {}) {
  return execFileSync(file, args, { env, stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8', ...opts });
}

/** Runs SQL through psql; returns { ok, output }. */
function sql(text) {
  const file = join(dir, 'run.sql');
  writeFileSync(file, text);
  const r = spawnSync(psql, ['-X', '-q', '-v', 'ON_ERROR_STOP=1', '-f', file], { env, encoding: 'utf8' });
  return { ok: r.status === 0, output: `${r.stdout}${r.stderr}` };
}

let failed = false;
try {
  run(initdb, ['-D', data, '-U', 'postgres', '--auth=trust', '-E', 'UTF8', '--locale=C']);
  run(pgCtl, ['-D', data, '-l', join(dir, 'log'), '-w', '-o', `-k ${dir} -p ${port} -c listen_addresses=''`, 'start']);

  const migrations = readdirSync(join(supabase, 'migrations')).filter((f) => f.endsWith('.sql')).sort();
  const setup = [
    readFileSync(join(supabase, 'tests/setup/supabase-shim.sql'), 'utf8'),
    ...migrations.map((f) => `-- ${f}\n${readFileSync(join(supabase, 'migrations', f), 'utf8')}`),
    readFileSync(join(supabase, 'tests/setup/helpers.sql'), 'utf8'),
  ].join('\n');
  const applied = sql(setup);
  if (!applied.ok) {
    console.error(`FAIL migrations did not apply:\n${applied.output}`);
    failed = true;
  } else {
    console.log(`ok - ${migrations.length} migrations applied: ${migrations.join(', ')}`);
    const seed = readFileSync(join(supabase, 'tests/setup/seed.sql'), 'utf8');
    const tests = readdirSync(join(supabase, 'tests')).filter((f) => f.endsWith('.test.sql')).sort();
    let passed = 0;
    for (const t of tests) {
      const body = readFileSync(join(supabase, 'tests', t), 'utf8');
      const r = sql(`set client_min_messages = notice;\nbegin;\n${seed}\n${body}\nrollback;\n`);
      const oks = r.output.split('\n').filter((l) => l.includes('NOTICE:  ok - '));
      passed += oks.length;
      if (r.ok) {
        console.log(`\n${t}: ${oks.length} passed`);
        for (const l of oks) console.log(`  ${l.slice(l.indexOf('ok - '))}`);
      } else {
        failed = true;
        console.log(`\n${t}: FAILED after ${oks.length} passed`);
        console.log(r.output.split('\n').filter((l) => !l.includes('NOTICE:  ok - ')).join('\n'));
      }
    }
    console.log(`\n${passed} database checks passed${failed ? ', and at least one failed' : ''}.`);
  }
} catch (e) {
  failed = true;
  console.error(`test-db: ${e.message}\n${e.stderr ?? ''}`);
} finally {
  spawnSync(pgCtl, ['-D', data, '-m', 'immediate', 'stop'], { env, stdio: 'ignore' });
  rmSync(dir, { recursive: true, force: true });
}

console.log(failed ? 'DB TESTS: FAIL' : 'DB TESTS: PASS');
process.exit(failed ? 1 : 0);
