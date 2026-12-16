import { handleStatus, restSettingsReader, type ReadSettings } from './handler';

const get = () => new Request('https://example.supabase.co/functions/v1/status', { method: 'GET' });
const settings: ReadSettings = async () => ({ updated_at: '2026-12-15T00:00:00+00:00' });

describe('status function (W5-02)', () => {
  it('answers ok with when the settings last changed', async () => {
    const res = await handleStatus(get(), settings);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      ok: true,
      service: 'kitmunk',
      database: 'ok',
      settings_updated_at: '2026-12-15T00:00:00+00:00',
    });
    expect(res.headers.get('Cache-Control')).toBe('no-store');
  });

  it('says the database is unreachable when the read fails, without the error text', async () => {
    const res = await handleStatus(get(), async () => {
      throw new Error('connection refused at db.internal:5432');
    });
    expect(res.status).toBe(503);
    const body = await res.json();
    expect(body).toEqual({ ok: false, service: 'kitmunk', database: 'unreachable' });
    expect(JSON.stringify(body)).not.toContain('db.internal');
  });

  it('says so when the settings row is missing', async () => {
    const res = await handleStatus(get(), async () => null);
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ ok: false, service: 'kitmunk', database: 'no_settings' });
  });

  it('answers only GET and the CORS preflight', async () => {
    const post = await handleStatus(new Request('https://x/status', { method: 'POST', body: '{}' }), settings);
    expect(post.status).toBe(405);
    const preflight = await handleStatus(new Request('https://x/status', { method: 'OPTIONS' }), settings);
    expect(preflight.status).toBe(204);
    expect(preflight.headers.get('Access-Control-Allow-Methods')).toBe('GET, OPTIONS');
  });

  it('reads app_settings over REST with the service key and never the settings values', async () => {
    const calls: { url: string; headers: Record<string, string> }[] = [];
    const fetcher = (async (url: string, init: RequestInit) => {
      calls.push({ url, headers: init.headers as Record<string, string> });
      return new Response(JSON.stringify([{ updated_at: '2026-12-15T00:00:00+00:00' }]), { status: 200 });
    }) as unknown as typeof fetch;
    const row = await restSettingsReader('https://p.supabase.co', 'service-key', fetcher)();
    expect(row).toEqual({ updated_at: '2026-12-15T00:00:00+00:00' });
    expect(calls[0].url).toBe('https://p.supabase.co/rest/v1/app_settings?select=updated_at&id=eq.true');
    expect(calls[0].headers).toEqual({ apikey: 'service-key', Authorization: 'Bearer service-key' });
  });

  it('treats an error answer from the database as unreachable', async () => {
    const fetcher = (async () => new Response('{}', { status: 500 })) as unknown as typeof fetch;
    const res = await handleStatus(get(), restSettingsReader('https://p.supabase.co', 'k', fetcher));
    expect(res.status).toBe(503);
  });
});
