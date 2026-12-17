/**
 * The scout function's reads and writes, through the project's own REST API
 * with the service key Supabase gives every Edge Function. No client
 * library, like the status function. Only server-only tables are touched,
 * plus the adults table to find a signed-in adult's household.
 */
import { AppSettingsSchema, type AppSettings, type ScoutRun } from '../../../src/features/model/entities.ts';
import { formatIssues, parse } from '../../../src/lib/schema.ts';

export type ScoutStore = {
  readSettings(): Promise<AppSettings>;
  /** Read and ask runs logged for a household (or guest session) since a moment. */
  recentReadAsk(householdId: string, sinceIso: string): Promise<number>;
  /** Scout's whole cost since a moment, in dollars. */
  spendSince(sinceIso: string): Promise<number>;
  /** The household of a signed-in adult, or null. */
  householdOf(adultId: string): Promise<string | null>;
  /** One scout_runs row and, when there is one, the saved answer (names already replaced). */
  writeRun(run: ScoutRun, output: unknown | null): Promise<void>;
};

export function restStore(url: string, serviceKey: string, fetcher: typeof fetch = fetch): ScoutStore {
  const headers = { apikey: serviceKey, Authorization: `Bearer ${serviceKey}`, 'Content-Type': 'application/json' };
  const rest = (path: string, init: RequestInit = {}) =>
    fetcher(`${url}/rest/v1/${path}`, { ...init, headers: { ...headers, ...(init.headers ?? {}) } });
  const ok = async (res: Response, what: string) => {
    if (!res.ok) throw new Error(`${what} failed: ${res.status}`);
    return res;
  };

  return {
    async readSettings() {
      const res = await ok(await rest('app_settings?select=settings&id=eq.true'), 'app_settings read');
      const rows = (await res.json()) as { settings: unknown }[];
      if (!rows[0]) throw new Error('app_settings row missing');
      const parsed = parse(AppSettingsSchema, rows[0].settings);
      if (!parsed.ok) throw new Error(`app_settings invalid: ${formatIssues(parsed.issues)}`);
      return parsed.value;
    },

    async recentReadAsk(householdId, sinceIso) {
      const query = `scout_runs?select=id&household_id=eq.${householdId}&job=in.(read,ask)&started_at=gte.${encodeURIComponent(sinceIso)}`;
      const res = await ok(await rest(query, { method: 'HEAD', headers: { Prefer: 'count=exact' } }), 'scout_runs count');
      // Content-Range: 0-4/5, or */0 when there are none.
      const total = res.headers.get('content-range')?.split('/')[1];
      return total ? Number(total) : 0;
    },

    async spendSince(sinceIso) {
      const res = await ok(
        await rest('rpc/scout_spend_since', { method: 'POST', body: JSON.stringify({ since: sinceIso }) }),
        'scout_spend_since',
      );
      return Number(await res.json());
    },

    async householdOf(adultId) {
      const res = await ok(await rest(`adults?select=household_id&id=eq.${adultId}`), 'adults read');
      const rows = (await res.json()) as { household_id: string }[];
      return rows[0]?.household_id ?? null;
    },

    async writeRun(run, output) {
      await ok(
        await rest('scout_runs', { method: 'POST', body: JSON.stringify(run), headers: { Prefer: 'return=minimal' } }),
        'scout_runs insert',
      );
      if (output !== null) {
        await ok(
          await rest('scout_run_outputs', {
            method: 'POST',
            body: JSON.stringify({ run_id: run.id, output }),
            headers: { Prefer: 'return=minimal' },
          }),
          'scout_run_outputs insert',
        );
      }
    },
  };
}
