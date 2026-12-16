/**
 * The first Edge Function (W5-02): proves the phone-to-server path works.
 * A GET answers whether the function can reach the database and read the
 * app settings that every Scout job will read (spec 4.1.5, Q32).
 *
 * The answer holds no household data, no keys and no settings values; only
 * when the settings last changed. The handler takes its database read as a
 * parameter, so jest tests it without Deno or a network (status.test.ts).
 */

export type SettingsRow = { updated_at: string };

/** Reads the one app_settings row; throws if the database can't be reached. */
export type ReadSettings = () => Promise<SettingsRow | null>;

export type StatusBody =
  | { ok: true; service: 'kitmunk'; database: 'ok'; settings_updated_at: string }
  | { ok: false; service: 'kitmunk'; database: 'unreachable' | 'no_settings' }
  | { ok: false; error: 'method_not_allowed' };

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
};

function json(status: number, body: StatusBody): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}

export async function handleStatus(req: Request, readSettings: ReadSettings): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (req.method !== 'GET') return json(405, { ok: false, error: 'method_not_allowed' });

  let row: SettingsRow | null;
  try {
    row = await readSettings();
  } catch {
    return json(503, { ok: false, service: 'kitmunk', database: 'unreachable' });
  }
  if (!row) return json(503, { ok: false, service: 'kitmunk', database: 'no_settings' });
  return json(200, { ok: true, service: 'kitmunk', database: 'ok', settings_updated_at: row.updated_at });
}

/**
 * Reads app_settings through the project's own REST API with the service
 * key, which Supabase gives every Edge Function as an environment variable.
 * No client library, so the function has no dependencies.
 */
export function restSettingsReader(
  url: string,
  serviceKey: string,
  fetcher: typeof fetch = fetch,
): ReadSettings {
  return async () => {
    const res = await fetcher(`${url}/rest/v1/app_settings?select=updated_at&id=eq.true`, {
      headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` },
    });
    if (!res.ok) throw new Error(`app_settings read failed: ${res.status}`);
    const rows = (await res.json()) as SettingsRow[];
    return rows[0] ?? null;
  };
}
