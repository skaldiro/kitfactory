/**
 * The phone's side of Scout (W6-02): a guest session and one call to the
 * `scout` Edge Function. The phone never talks to Claude (architecture.md).
 *
 * A guest gets an anonymous Supabase session (Q21) so Scout's limits and log
 * have someone to count. No supabase-js: two GoTrue calls over fetch, kept on
 * the phone with the store's prefs.
 *
 * Every call ends in a result the screens can act on. Nothing here throws:
 * no connection, no session or a server error becomes `unavailable`, and the
 * screen uses its rules, as a fallback answer from the function would.
 */
import type { ScoutJob } from '../model/vocab';
import type { Store } from '../store/store';
import { parseResponse, type AskAnswer, type AskRequest, type ReadAnswer, type ReadRequest, type ScoutResponse } from './schema';

/**
 * The development project (decision 44). The URL and the publishable key are
 * public by design: they only reach what row-level security and the
 * function's own checks allow. The secret keys never leave Supabase.
 */
export const SUPABASE_URL = 'https://qborgkgwopixzhonkpap.supabase.co';
export const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_nZSqcHDiWQJIX0_UrWVqEw_cuwJ8CEw';

/**
 * The phone waits about 2 seconds longer than the job's budget in app
 * settings (J1 4 s, J2 6 s since Dec 16), so the function's own timeout wins
 * and the run is logged. Raise these with the budgets.
 */
const PHONE_WAIT_MS: Record<'read' | 'ask', number> = { read: 6000, ask: 9000 };
const SESSION_PREF = 'scout_session';
/** Refresh a session this long before it runs out. */
const REFRESH_MARGIN_S = 60;

type Session = { access_token: string; refresh_token: string; expires_at: number };

export type ScoutUnavailable = 'offline' | 'no_session' | 'error';
export type ScoutCallResult<A> =
  | { kind: 'response'; response: ScoutResponse & { answer: A | null } }
  | { kind: 'unavailable'; why: ScoutUnavailable };

export type ScoutCall = {
  read(request: ReadRequest): Promise<ScoutCallResult<ReadAnswer>>;
  ask(request: AskRequest): Promise<ScoutCallResult<AskAnswer>>;
};

type Prefs = Pick<Store, 'getPref' | 'putPref'>;

export type ClientOptions = {
  prefs: Prefs;
  fetcher?: typeof fetch;
  now?: () => number;
  url?: string;
  key?: string;
};

class Offline extends Error {}

/** The live caller, with its session kept in the store's prefs. */
export function scoutClient({ prefs, fetcher = fetch, now = Date.now, url = SUPABASE_URL, key = SUPABASE_PUBLISHABLE_KEY }: ClientOptions): ScoutCall {
  let pending: Promise<Session | null> | null = null;

  const post = async (path: string, body: unknown, headers: Record<string, string> = {}, waitMs = 8000) => {
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), waitMs);
    try {
      return await fetcher(`${url}${path}`, {
        method: 'POST',
        headers: { apikey: key, 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify(body),
        signal: abort.signal,
      });
    } catch {
      // No connection, DNS failure or our own timeout.
      throw new Offline();
    } finally {
      clearTimeout(timer);
    }
  };

  const toSession = async (res: Response): Promise<Session | null> => {
    if (!res.ok) return null;
    const body = (await res.json()) as Partial<Session> & { expires_in?: number };
    if (!body.access_token || !body.refresh_token) return null;
    const expires = body.expires_at ?? Math.floor(now() / 1000) + (body.expires_in ?? 3600);
    const session = { access_token: body.access_token, refresh_token: body.refresh_token, expires_at: expires };
    await prefs.putPref(SESSION_PREF, session);
    return session;
  };

  const freshSession = async (): Promise<Session | null> => {
    const saved = await prefs.getPref<Session>(SESSION_PREF);
    const nowS = Math.floor(now() / 1000);
    if (saved && saved.expires_at - REFRESH_MARGIN_S > nowS) return saved;
    if (saved) {
      const refreshed = await toSession(await post('/auth/v1/token?grant_type=refresh_token', { refresh_token: saved.refresh_token }));
      if (refreshed) return refreshed;
    }
    // A new anonymous guest session (Q21). Fails while anonymous sign-ins are off.
    return toSession(await post('/auth/v1/signup', {}));
  };

  // One sign-in at a time, however many calls start together.
  const session = () => {
    pending ??= freshSession().finally(() => {
      pending = null;
    });
    return pending;
  };

  async function call<A>(job: 'read' | 'ask', request: unknown): Promise<ScoutCallResult<A>> {
    try {
      const s = await session();
      if (!s) return { kind: 'unavailable', why: 'no_session' };
      const res = await post(`/functions/v1/scout`, { job, request }, { Authorization: `Bearer ${s.access_token}` }, PHONE_WAIT_MS[job]);
      if (res.status === 401) {
        // The session ended on the server: forget it, so the next call starts a new one.
        await prefs.putPref(SESSION_PREF, null);
        return { kind: 'unavailable', why: 'no_session' };
      }
      if (!res.ok) return { kind: 'unavailable', why: 'error' };
      const parsed = parseResponse(await res.json());
      if (!parsed.ok || parsed.value.job !== (job as ScoutJob)) return { kind: 'unavailable', why: 'error' };
      return { kind: 'response', response: parsed.value as ScoutResponse & { answer: A | null } };
    } catch (e) {
      return { kind: 'unavailable', why: e instanceof Offline ? 'offline' : 'error' };
    }
  }

  return {
    read: (request) => call<ReadAnswer>('read', request),
    ask: (request) => call<AskAnswer>('ask', request),
  };
}

/** A caller that never reaches Scout: for tests and screens before the store opens. */
export const NO_SCOUT_CALL: ScoutCall = {
  read: async () => ({ kind: 'unavailable', why: 'offline' }),
  ask: async () => ({ kind: 'unavailable', why: 'offline' }),
};
