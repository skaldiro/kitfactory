/**
 * Edge Function `scout` (W6-02): Scout's jobs behind one entry point
 * (scout-design.md). Today it runs J1 Read and J2 Ask; J3 and J4 arrive in
 * W7-01 and W8-01.
 *
 * Every call that reaches a job ends in exactly one outcome, logged in
 * `scout_runs` and returned to the phone (architecture.md, failure table):
 *   ok, repaired, partial, or fallback with its reason (timeout, schema,
 *   quality, empty, limit, error).
 * No path returns an empty or trimmed answer as a success: a fallback
 * carries no answer, and the phone uses its rules (S03's fallback set, no
 * Scout caught chips).
 *
 * The handler takes its store, model and clock as parameters, so jest tests
 * it without Deno, a network or a key (scout.test.ts).
 */
import { DEFAULT_APP_SETTINGS, type AppSettings, type ScoutRun } from '../../../src/features/model/entities.ts';
import type { DropRule, FallbackReason, ScoutJob, ScoutOutcome } from '../../../src/features/model/vocab.ts';
import {
  answerJsonSchema,
  parseAnswer,
  parseRequest,
  SCOUT_SCHEMA_VERSION,
  type AskAnswer,
  type AskRequest,
  type PersonRef,
  type ReadAnswer,
  type ReadRequest,
  type ScoutResponse,
} from '../../../src/features/scout/schema.ts';
import { validateAsk, validateRead, type Validated } from '../../../src/features/scout/validate.ts';
import { formatIssues } from '../../../src/lib/schema.ts';
import { addUsage, costUsd, NO_USAGE, type CallModel, type Effort, type ModelResult, type Usage } from './model.ts';
import { promptFor } from './prompts/index.ts';
import type { ScoutStore } from './store.ts';

/** The jobs this build runs. */
const JOBS_HERE = ['read', 'ask'] as const;
type JobHere = (typeof JOBS_HERE)[number];

/** Output room per job: enough for the largest valid answer, never a cut-off. */
const MAX_TOKENS: Record<JobHere, number> = { read: 4000, ask: 4000 };
/** Retries inside the budget (spec 4.2.1): J1 none, J2 once. */
const RETRIES: Record<JobHere, number> = { read: 0, ask: 1 };
/**
 * Thinking per job. J1 and J2 are short, bounded answers with 2 and 4 second
 * budgets; measured on Dec 16 with thinking on, J2 took about 9 seconds.
 */
const THINKING: Record<JobHere, boolean> = { read: false, ask: false };
/** A retry or repair starts only with at least this much of the budget left. */
const MIN_RETRY_MS = 700;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type ScoutDeps = {
  store: ScoutStore;
  /** Null when ANTHROPIC_API_KEY is not set: every run is a logged fallback. */
  callModel: CallModel | null;
  now: () => number;
  newId: () => string;
  log?: (message: string) => void;
};

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}

// Who is calling -------------------------------------------------------------

type Caller = { kind: 'guest' | 'adult'; id: string };

/**
 * The caller from the access token. The platform checks the token's
 * signature before the function runs (verify_jwt); this reads its claims.
 * Only a signed-in session counts: an anonymous guest session (Q21) or an
 * adult. The bare public key is refused.
 */
export function callerFrom(req: Request): Caller | null {
  const token = req.headers.get('authorization')?.match(/^Bearer\s+(.+)$/i)?.[1];
  const payload = token?.split('.')[1];
  if (!payload) return null;
  try {
    const text = atob(payload.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(payload.length / 4) * 4, '='));
    const claims = JSON.parse(text) as { role?: string; sub?: string; is_anonymous?: boolean };
    if (claims.role !== 'authenticated' || !claims.sub || !UUID.test(claims.sub)) return null;
    return { kind: claims.is_anonymous ? 'guest' : 'adult', id: claims.sub };
  } catch {
    return null;
  }
}

// The data part of each prompt ----------------------------------------------------

/** Text from the family goes inside its tag; a closing tag inside it can't end the tag early. */
const inTag = (tag: string, text: string) => `<${tag}>\n${text.split(`</${tag}>`).join(`<\\/${tag}>`)}\n</${tag}>`;

function readMessage(r: ReadRequest): string {
  const people = r.people.map((p) => ({ ref: p.ref, first_name: p.first_name, age_band: p.age_band }));
  return [
    `Mode: ${r.mode}`,
    `People on the trip: ${JSON.stringify(people)}`,
    `Stops the parent typed: ${JSON.stringify(r.stops)}`,
    inTag('trip_note', r.text),
  ].join('\n\n');
}

function askMessage(r: AskRequest): string {
  return [
    `Trip: ${JSON.stringify(r.trip)}`,
    `Facts still unknown, with lines changed: ${JSON.stringify(r.unknown_facts)}`,
    `Default packing style: ${r.default_style ?? 'none'}`,
    inTag('memory', JSON.stringify(r.memories)),
  ].join('\n\n');
}

// What is kept for debugging (spec 4.2.6, Q26) ---------------------------------------

/** Role tokens ("adult_1", "child_2") for the people on the trip, by ref. */
function roleTokens(people: readonly Pick<PersonRef, 'ref' | 'age_band'>[]): Map<string, string> {
  const counts = { adult: 0, child: 0 };
  return new Map(
    people.map((p) => {
      const role = p.age_band === 'adult' ? 'adult' : 'child';
      counts[role] += 1;
      return [p.ref, `${role}_${counts[role]}`];
    }),
  );
}

function withoutNames(text: string, people: readonly PersonRef[], tokens: Map<string, string>): string {
  let out = text;
  for (const p of people) {
    const name = p.first_name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    out = out.replace(new RegExp(`\\b${name}\\b`, 'gi'), tokens.get(p.ref) ?? 'person');
  }
  return out;
}

/**
 * The validated answer as it may be kept: no names (role tokens instead), no
 * note text or evidence, no item names typed by the family.
 */
export function redactedOutput(job: JobHere, request: ReadRequest | AskRequest, answer: ReadAnswer | AskAnswer): unknown {
  if (job === 'read') {
    const a = answer as ReadAnswer;
    const tokens = roleTokens((request as ReadRequest).people);
    const who = (ref: string | undefined) => (ref && ref !== 'shared' ? (tokens.get(ref) ?? 'person') : ref);
    return {
      facts: a.facts.map((f) => ({ key: f.key, value: f.value, about: f.about?.person ? { person: who(f.about.person) } : f.about })),
      stops: (a.stops ?? []).map((s) => ({ position: s.position, country: s.country, confidence: s.confidence })),
      items: (a.items ?? []).map((i) => ({ owner: who(i.owner), category: i.category ?? null, need: i.need })),
      removals: (a.removals ?? []).length,
      people: (a.people ?? []).length,
    };
  }
  const r = request as AskRequest;
  const a = answer as AskAnswer;
  const tokens = roleTokens(r.trip.people);
  const clean = (t: string) => withoutNames(t, r.trip.people, tokens);
  const about = (x?: { stop?: number; person?: string }) =>
    x?.person ? { ...x, person: tokens.get(x.person) ?? 'person' } : x;
  return {
    questions: a.questions.map((q) => ({
      fact: q.fact,
      about: about(q.about),
      because: clean(q.because),
      text: clean(q.text),
      options: q.options.map((o) => ({ label: clean(o.label), value: o.value })),
      skip_value: q.skip_value,
    })),
    assumed_facts: a.assumed_facts.map((f) => ({ key: f.key, value: f.value, about: about(f.about), reason: clean(f.reason) })),
    trip_names: a.trip_names.map(clean),
  };
}

// One run ------------------------------------------------------------------

type Ending = {
  outcome: ScoutOutcome;
  reason: FallbackReason | null;
  validated: Validated<ReadAnswer | AskAnswer> | null;
  usage: Usage;
  retries: number;
};

const fallback = (reason: FallbackReason, usage: Usage = NO_USAGE, retries = 0): Ending => ({
  outcome: 'fallback',
  reason,
  validated: null,
  usage,
  retries,
});

export async function handleScout(req: Request, deps: ScoutDeps): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' });

  const caller = callerFrom(req);
  if (!caller) return json(401, { error: 'sign_in_needed' });

  let body: { job?: unknown; trip_id?: unknown; request?: unknown };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return json(400, { error: 'bad_json' });
  }
  if (!JOBS_HERE.includes(body.job as JobHere)) return json(400, { error: 'job_not_available' });
  const job = body.job as JobHere;
  const tripId = typeof body.trip_id === 'string' && UUID.test(body.trip_id) ? body.trip_id : null;
  const parsed = parseRequest(job, body.request);
  if (!parsed.ok) return json(400, { error: 'bad_request', issues: formatIssues(parsed.issues).slice(0, 500) });
  const request = parsed.value as ReadRequest | AskRequest;

  const log = deps.log ?? (() => {});
  const started = deps.now();
  const runId = deps.newId();

  let householdId = caller.id;
  if (caller.kind === 'adult') {
    const household = await deps.store.householdOf(caller.id).catch(() => null);
    if (!household) return json(403, { error: 'no_household' });
    householdId = household;
  }

  let settings: AppSettings;
  let settingsOk = true;
  try {
    settings = await deps.store.readSettings();
  } catch (e) {
    log(`scout: settings unreadable, using defaults: ${String(e)}`);
    settings = DEFAULT_APP_SETTINGS;
    settingsOk = false;
  }
  const jobSettings = settings.jobs[job];

  const ending = await (async (): Promise<Ending> => {
    if (!settingsOk) return fallback('error');
    // Limits first: no model call over a limit (architecture.md).
    try {
      const minuteAgo = new Date(started - 60_000).toISOString();
      if ((await deps.store.recentReadAsk(householdId, minuteAgo)) >= settings.guest_limits.read_ask_per_minute) {
        return fallback('limit');
      }
      const midnight = new Date(started);
      midnight.setUTCHours(0, 0, 0, 0);
      if ((await deps.store.spendSince(midnight.toISOString())) >= settings.daily_spend_stop_usd) return fallback('limit');
    } catch (e) {
      log(`scout: limit check failed: ${String(e)}`);
      return fallback('error');
    }
    const system = promptFor(job, jobSettings.prompt_version);
    if (!system || !deps.callModel) return fallback('error');
    return runJob(job, request, deps.callModel, system, jobSettings, settings.fallback_drop_share, started, deps.now);
  })();

  const latency = Math.max(0, deps.now() - started);
  // Decision 32: past the job's latency budget is a failed run, whatever came back.
  const final: Ending =
    ending.outcome !== 'fallback' && latency > jobSettings.latency_budget_ms
      ? fallback('timeout', ending.usage, ending.retries)
      : ending;

  const validated = final.validated;
  const run: ScoutRun = {
    id: runId,
    household_id: householdId,
    trip_id: tripId,
    job,
    prompt_version: jobSettings.prompt_version,
    model: jobSettings.model,
    effort: jobSettings.effort,
    started_at: new Date(started).toISOString(),
    latency_ms: Math.round(latency),
    input_tokens: final.usage.input_tokens + final.usage.cache_write_tokens,
    output_tokens: final.usage.output_tokens,
    cached_tokens: final.usage.cache_read_tokens,
    cost_usd: costUsd(jobSettings.model, final.usage),
    outcome: final.outcome,
    reason: final.reason,
    lines_proposed: validated?.proposed ?? 0,
    // A quality fallback keeps its drop count: it is what decision 32 measures.
    lines_dropped: validated?.dropped ?? 0,
    drop_reasons: (validated?.drops ?? {}) as Record<DropRule, number>,
    questions_asked: final.outcome === 'fallback' ? [] : (validated?.questionsAsked ?? []),
    retry_count: Math.min(1, final.retries),
  };
  const output = final.outcome !== 'fallback' && validated ? redactedOutput(job, request, validated.answer) : null;
  try {
    await deps.store.writeRun(run, output);
  } catch (e) {
    // The phone still gets its answer; the failed write shows in the function logs.
    log(`scout: run ${runId} not logged: ${String(e)}`);
  }

  const response: ScoutResponse = {
    schema_version: SCOUT_SCHEMA_VERSION,
    job,
    run_id: runId,
    outcome: final.outcome,
    reason: final.reason,
    lines_dropped: run.lines_dropped,
    answer: final.outcome === 'fallback' ? null : (validated?.answer ?? null),
  };
  return json(200, response);
}

async function runJob(
  job: JobHere,
  request: ReadRequest | AskRequest,
  callModel: CallModel,
  system: string[],
  settings: { model: string; effort: Effort; latency_budget_ms: number },
  dropShare: number,
  started: number,
  now: () => number,
): Promise<Ending> {
  const deadline = started + settings.latency_budget_ms;
  const user = job === 'read' ? readMessage(request as ReadRequest) : askMessage(request as AskRequest);
  const schema = answerJsonSchema(job);
  let usage = NO_USAGE;
  let extraCalls = 0;

  const call = (messages: { role: 'user' | 'assistant'; content: string }[]): Promise<ModelResult> =>
    callModel({
      model: settings.model,
      effort: settings.effort,
      thinking: THINKING[job],
      system,
      messages,
      schema,
      maxTokens: MAX_TOKENS[job],
      timeoutMs: deadline - now(),
    });

  // The call, with J2's one retry on a timeout or a server error (spec 4.2.1).
  let result = await call([{ role: 'user', content: user }]);
  while ((result.kind === 'retryable' || result.kind === 'timeout') && extraCalls < RETRIES[job] && deadline - now() >= MIN_RETRY_MS) {
    extraCalls += 1;
    result = await call([{ role: 'user', content: user }]);
  }
  if (result.kind === 'timeout') return fallback('timeout', usage, extraCalls);
  if (result.kind === 'retryable' || result.kind === 'error') return fallback('error', usage, extraCalls);
  usage = addUsage(usage, result.usage);
  if (result.kind === 'refusal') return fallback('empty', usage, extraCalls);
  if (result.text.trim() === '') return fallback('empty', usage, extraCalls);

  let answer = parseAnswer(job, result.text);
  let repaired = false;
  if (!answer.ok) {
    // One repair call with the validation error, if no retry was used and time remains.
    if (extraCalls > 0 || deadline - now() < MIN_RETRY_MS) return fallback('schema', usage, extraCalls);
    extraCalls += 1;
    const fix = await call([
      { role: 'user', content: user },
      { role: 'assistant', content: result.text },
      {
        role: 'user',
        content: `That answer does not match the format: ${formatIssues(answer.issues).slice(0, 800)}. Send the whole answer again, corrected.`,
      },
    ]);
    if (fix.kind === 'timeout') return fallback('timeout', usage, extraCalls);
    if (fix.kind !== 'answer') {
      if (fix.kind === 'cut_off' || fix.kind === 'refusal') usage = addUsage(usage, fix.usage);
      return fallback('schema', usage, extraCalls);
    }
    usage = addUsage(usage, fix.usage);
    answer = parseAnswer(job, fix.text);
    if (!answer.ok) return fallback('schema', usage, extraCalls);
    repaired = true;
  }

  const validated =
    job === 'read'
      ? validateRead(request as ReadRequest, answer.value as ReadAnswer)
      : validateAsk(request as AskRequest, answer.value as AskAnswer);
  // Decision 32: more than the drop share of Scout's lines dropped is a failed run.
  if (validated.proposed > 0 && validated.droppedForThreshold / validated.proposed > dropShare) {
    return { ...fallback('quality', usage, extraCalls), validated };
  }
  const outcome: ScoutOutcome = validated.dropped > 0 ? 'partial' : repaired ? 'repaired' : 'ok';
  return { outcome, reason: null, validated, usage, retries: extraCalls };
}
