/**
 * Every prompt version the function can run, by the name app settings use
 * (`jobs.<job>.prompt_version`). A version stays here until its successor
 * passes the eval (scout-design.md, Versioning).
 */
import type { ScoutJob } from '../../../../src/features/model/vocab.ts';
import { ASK_V1 } from './ask.v1.ts';
import { ASK_V2 } from './ask.v2.ts';
import { READ_V1 } from './read.v1.ts';
import { RULES_V1 } from './rules.v1.ts';

type Prompt = { job: ScoutJob; system: string[] };

export const PROMPTS: Record<string, Prompt> = {
  'read.v1': { job: 'read', system: [RULES_V1, READ_V1] },
  'ask.v1': { job: 'ask', system: [RULES_V1, ASK_V1] },
  'ask.v2': { job: 'ask', system: [RULES_V1, ASK_V2] },
};

/** The system prompt for a job's version, or null when this build doesn't have it. */
export function promptFor(job: ScoutJob, version: string): string[] | null {
  const prompt = PROMPTS[version];
  return prompt && prompt.job === job ? prompt.system : null;
}
