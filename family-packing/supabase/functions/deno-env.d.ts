// Types for the few Deno globals the Edge Functions use, so the app's type
// check covers supabase/functions too. Deno itself never reads this file.
declare const Deno: {
  env: { get(name: string): string | undefined };
  serve(handler: (req: Request) => Response | Promise<Response>): unknown;
};
