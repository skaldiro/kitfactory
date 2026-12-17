// Edge Function `scout` (W6-02). Deno entry point; the logic is in
// handler.ts. Supabase sets SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY for
// every function; ANTHROPIC_API_KEY is a Supabase secret set by a founder.
// Nothing is stored in the repo.
import { handleScout } from './handler.ts';
import { anthropicCaller } from './model.ts';
import { restStore } from './store.ts';

const url = Deno.env.get('SUPABASE_URL') ?? '';
const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
const apiKey = Deno.env.get('ANTHROPIC_API_KEY') ?? '';

const deps = {
  store: restStore(url, serviceKey),
  // No key: every run is logged as a fallback with reason "error", and the phone uses its rules.
  callModel: apiKey ? anthropicCaller(apiKey) : null,
  now: () => Date.now(),
  newId: () => crypto.randomUUID(),
  log: (message: string) => console.error(message),
};

Deno.serve((req: Request) => handleScout(req, deps));
