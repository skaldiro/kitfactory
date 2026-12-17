/**
 * The one place Scout calls the Claude API (architecture.md: only Edge
 * Functions talk to Claude). One request, a JSON output format from the
 * job's answer schema, the fixed system prompt cached, no SDK retries: the
 * handler decides retries inside the job's latency budget.
 */
import Anthropic from '@anthropic-ai/sdk';
import { jsonSchemaOutputFormat } from '@anthropic-ai/sdk/helpers/json-schema';

import type { JsonSchema } from '../../../src/lib/schema.ts';

export type Effort = 'low' | 'medium' | 'high';

export type Usage = { input_tokens: number; output_tokens: number; cache_read_tokens: number; cache_write_tokens: number };

export const NO_USAGE: Usage = { input_tokens: 0, output_tokens: 0, cache_read_tokens: 0, cache_write_tokens: 0 };

export type ModelCall = {
  model: string;
  effort: Effort;
  /** False for the short jobs: no reasoning before the answer, so it comes back inside the latency budget. */
  thinking: boolean;
  /** Fixed blocks first (rules, job instructions): the last one carries the cache breakpoint. */
  system: string[];
  messages: { role: 'user' | 'assistant'; content: string }[];
  schema: JsonSchema;
  maxTokens: number;
  timeoutMs: number;
};

export type ModelResult =
  | { kind: 'answer'; text: string; usage: Usage }
  /** Hit max_tokens: the JSON is cut off, so it goes to the repair step. */
  | { kind: 'cut_off'; text: string; usage: Usage }
  | { kind: 'refusal'; usage: Usage }
  | { kind: 'timeout' }
  /** A 429, a 5xx or a dropped connection: worth one retry if time remains. */
  | { kind: 'retryable'; status: number | null }
  | { kind: 'error'; status: number | null };

export type CallModel = (call: ModelCall) => Promise<ModelResult>;

function usageOf(u: Anthropic.Usage): Usage {
  return {
    input_tokens: u.input_tokens,
    output_tokens: u.output_tokens,
    cache_read_tokens: u.cache_read_input_tokens ?? 0,
    cache_write_tokens: u.cache_creation_input_tokens ?? 0,
  };
}

/** A caller backed by the Anthropic SDK. The key comes from Supabase secrets, never the repo. */
export function anthropicCaller(apiKey: string): CallModel {
  const client = new Anthropic({ apiKey, maxRetries: 0 });
  return async (call) => {
    // The SDK helper moves constraints the API doesn't take (lengths, ranges)
    // into descriptions; the validator still checks every one of them.
    const format = jsonSchemaOutputFormat(call.schema as { type: 'object' });
    try {
      const res = await client.messages.create(
        {
          model: call.model,
          max_tokens: call.maxTokens,
          system: call.system.map((text, i) => ({
            type: 'text' as const,
            text,
            ...(i === call.system.length - 1 ? { cache_control: { type: 'ephemeral' as const } } : {}),
          })),
          messages: call.messages,
          thinking: call.thinking ? { type: 'adaptive' } : { type: 'disabled' },
          output_config: { effort: call.effort, format: { type: 'json_schema', schema: format.schema } },
        },
        { timeout: Math.max(1, call.timeoutMs) },
      );
      const usage = usageOf(res.usage);
      if (res.stop_reason === 'refusal') return { kind: 'refusal', usage };
      const text = res.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('');
      if (res.stop_reason === 'max_tokens') return { kind: 'cut_off', text, usage };
      return { kind: 'answer', text, usage };
    } catch (e) {
      if (e instanceof Anthropic.APIConnectionTimeoutError) return { kind: 'timeout' };
      if (e instanceof Anthropic.RateLimitError) return { kind: 'retryable', status: 429 };
      if (e instanceof Anthropic.InternalServerError) return { kind: 'retryable', status: e.status ?? null };
      if (e instanceof Anthropic.APIConnectionError) return { kind: 'retryable', status: null };
      if (e instanceof Anthropic.APIError) return { kind: 'error', status: e.status ?? null };
      return { kind: 'error', status: null };
    }
  };
}

/**
 * Prices per million tokens (Claude pricing, Nov 2026), used for
 * `scout_runs.cost_usd`. Cache reads and 5-minute cache writes have their
 * own price. Update when models or prices change (scout-design.md, Cost model).
 */
export const PRICES_PER_MTOK: Record<string, { input: number; output: number; cache_read: number; cache_write: number }> = {
  'claude-haiku-5-5': { input: 0.1, output: 0.5, cache_read: 0.01, cache_write: 0.125 },
  'claude-sonnet-5-5': { input: 2, output: 10, cache_read: 0.1, cache_write: 2.5 },
  'claude-opus-5-5': { input: 4, output: 20, cache_read: 0.2, cache_write: 5 },
};

/** Cost in dollars; an unknown model is priced as Opus so the spend stop errs on the safe side. */
export function costUsd(model: string, usage: Usage): number {
  const p = PRICES_PER_MTOK[model] ?? PRICES_PER_MTOK['claude-opus-5-5'];
  const dollars =
    (usage.input_tokens * p.input +
      usage.output_tokens * p.output +
      usage.cache_read_tokens * p.cache_read +
      usage.cache_write_tokens * p.cache_write) /
    1_000_000;
  return Math.round(dollars * 1_000_000) / 1_000_000;
}

export function addUsage(a: Usage, b: Usage): Usage {
  return {
    input_tokens: a.input_tokens + b.input_tokens,
    output_tokens: a.output_tokens + b.output_tokens,
    cache_read_tokens: a.cache_read_tokens + b.cache_read_tokens,
    cache_write_tokens: a.cache_write_tokens + b.cache_write_tokens,
  };
}
