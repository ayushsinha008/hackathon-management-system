import { createClient, type SupabaseClient } from "@supabase/supabase-js";

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing ${name}`);
  return value;
}

/**
 * Creates a client that acts as the signed-in caller. API routes deliberately
 * do not use the secret key for ordinary work: Postgres RLS and RPC checks see
 * the real user, so a route bug cannot silently become full database access.
 */
export function supabaseForRequest(request: Request): SupabaseClient {
  const authorization = request.headers.get("authorization") ?? "";
  return createClient(
    required("NEXT_PUBLIC_SUPABASE_URL"),
    required("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"),
    {
      global: { headers: authorization ? { Authorization: authorization } : {} },
      auth: { persistSession: false, autoRefreshToken: false },
    },
  );
}

/** Only the scheduled job endpoint uses this, after checking its own secret. */
export function supabaseForJobs(): SupabaseClient {
  return createClient(required("NEXT_PUBLIC_SUPABASE_URL"), required("SUPABASE_SECRET_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export function errorResponse(error: { message: string; code?: string }): Response {
  const status = error.code === "42501" ? 403 : error.code === "23505" ? 409 : 400;
  return Response.json({ error: error.message }, { status });
}
