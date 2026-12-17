import { readRequest } from './fixtures';
import { scoutClient } from './client';

const NOW = Date.parse('2026-12-16T15:00:00Z');
const okRead = {
  schema_version: 1,
  job: 'read',
  run_id: '5c000000-0000-4000-8000-0000000000aa',
  outcome: 'ok',
  reason: null,
  lines_dropped: 0,
  answer: { facts: [] },
};

function prefs(initial: Record<string, unknown> = {}) {
  const saved: Record<string, unknown> = { ...initial };
  return {
    saved,
    getPref: async <V,>(name: string) => (saved[name] ?? null) as V | null,
    putPref: async (name: string, value: unknown) => {
      saved[name] = value;
    },
  };
}

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

describe('Scout client', () => {
  it('starts a guest session, then calls the function with it', async () => {
    const p = prefs();
    const calls: [string, RequestInit][] = [];
    const fetcher = (async (url: string, init: RequestInit) => {
      calls.push([url, init]);
      if (url.endsWith('/auth/v1/signup')) return json(200, { access_token: 'tok', refresh_token: 'ref', expires_in: 3600 });
      return json(200, okRead);
    }) as typeof fetch;
    const result = await scoutClient({ prefs: p, fetcher, now: () => NOW, url: 'https://x' }).read(readRequest('note'));
    expect(result).toMatchObject({ kind: 'response', response: { outcome: 'ok' } });
    expect(calls.map(([u]) => u)).toEqual(['https://x/auth/v1/signup', 'https://x/functions/v1/scout']);
    expect((calls[1][1].headers as Record<string, string>).Authorization).toBe('Bearer tok');
    expect(JSON.parse(calls[1][1].body as string)).toMatchObject({ job: 'read' });
    expect(p.saved.scout_session).toMatchObject({ access_token: 'tok', expires_at: NOW / 1000 + 3600 });
  });

  it('reuses a live session and refreshes one about to run out', async () => {
    const live = prefs({ scout_session: { access_token: 'a', refresh_token: 'r', expires_at: NOW / 1000 + 600 } });
    const urls: string[] = [];
    const fetcher = (async (url: string) => {
      urls.push(url);
      if (url.includes('grant_type=refresh_token')) return json(200, { access_token: 'b', refresh_token: 'r2', expires_in: 3600 });
      return json(200, okRead);
    }) as typeof fetch;
    await scoutClient({ prefs: live, fetcher, now: () => NOW, url: 'https://x' }).read(readRequest('note'));
    expect(urls).toEqual(['https://x/functions/v1/scout']);

    const ending = prefs({ scout_session: { access_token: 'a', refresh_token: 'r', expires_at: NOW / 1000 + 30 } });
    urls.length = 0;
    await scoutClient({ prefs: ending, fetcher, now: () => NOW, url: 'https://x' }).read(readRequest('note'));
    expect(urls[0]).toBe('https://x/auth/v1/token?grant_type=refresh_token');
    expect(ending.saved.scout_session).toMatchObject({ access_token: 'b' });
  });

  it('says no_session while guest sign-ins are off, and offline with no connection', async () => {
    const refused = (async () => json(422, { error_code: 'anonymous_provider_disabled' })) as unknown as typeof fetch;
    expect(await scoutClient({ prefs: prefs(), fetcher: refused, now: () => NOW }).read(readRequest('n'))).toEqual({
      kind: 'unavailable',
      why: 'no_session',
    });
    const down = (async () => {
      throw new TypeError('Network request failed');
    }) as unknown as typeof fetch;
    expect(await scoutClient({ prefs: prefs(), fetcher: down, now: () => NOW }).read(readRequest('n'))).toEqual({
      kind: 'unavailable',
      why: 'offline',
    });
  });

  it('forgets a session the server refuses, and refuses an answer that breaks the contract', async () => {
    const p = prefs({ scout_session: { access_token: 'a', refresh_token: 'r', expires_at: NOW / 1000 + 600 } });
    const refused = (async () => json(401, { error: 'sign_in_needed' })) as unknown as typeof fetch;
    expect(await scoutClient({ prefs: p, fetcher: refused, now: () => NOW }).read(readRequest('n'))).toMatchObject({ why: 'no_session' });
    expect(p.saved.scout_session).toBeNull();

    const live = prefs({ scout_session: { access_token: 'a', refresh_token: 'r', expires_at: NOW / 1000 + 600 } });
    const broken = (async () => json(200, { ...okRead, outcome: 'ok', answer: null })) as unknown as typeof fetch;
    expect(await scoutClient({ prefs: live, fetcher: broken, now: () => NOW }).read(readRequest('n'))).toMatchObject({ why: 'error' });
  });
});
