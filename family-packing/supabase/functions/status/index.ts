// Edge Function `status` (W5-02). Deno entry point; the logic is in
// handler.ts. Supabase sets SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY for
// every function; nothing is stored in the repo.
import { handleStatus, restSettingsReader } from './handler.ts';

const url = Deno.env.get('SUPABASE_URL') ?? '';
const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
const readSettings = restSettingsReader(url, serviceKey);

Deno.serve((req: Request) => handleStatus(req, readSettings));
