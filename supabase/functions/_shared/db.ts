// Minimal PostgREST client using the project's secret (service role) key, which
// Supabase injects into every Edge Function. No supabase-js dependency, so the
// functions bundle into a single paste-able file.

import { env } from "./env.ts";

export function serviceKey(): string | undefined {
  const json = env("SUPABASE_SECRET_KEYS");
  if (json) {
    try {
      const parsed = JSON.parse(json) as Record<string, string>;
      if (parsed.default) return parsed.default;
      const first = Object.values(parsed)[0];
      if (first) return first;
    } catch { /* fall through to legacy key */ }
  }
  return env("SUPABASE_SERVICE_ROLE_KEY");
}

export function dbConfigured(): boolean {
  return Boolean(env("SUPABASE_URL") && serviceKey());
}

function headers(key: string): Record<string, string> {
  const h: Record<string, string> = { apikey: key, "Content-Type": "application/json" };
  // Legacy service_role keys are JWTs and go in Authorization too; new sb_secret_ keys only need apikey.
  if (key.startsWith("eyJ")) h.Authorization = `Bearer ${key}`;
  return h;
}

export type Fetcher = typeof fetch;
let fetcher: Fetcher = (...a) => fetch(...a);
export function setDbFetchForTests(f: Fetcher | null): void {
  fetcher = f ?? ((...a) => fetch(...a));
}

/** Call a Postgres function via /rest/v1/rpc. Throws on any failure. */
export async function rpc<T>(fn: string, args: Record<string, unknown>, timeoutMs = 3000): Promise<T> {
  const url = env("SUPABASE_URL");
  const key = serviceKey();
  if (!url || !key) throw new Error("db not configured");
  const res = await fetcher(`${url}/rest/v1/rpc/${fn}`, {
    method: "POST",
    headers: headers(key),
    body: JSON.stringify(args),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) {
    await res.body?.cancel();
    throw new Error(`rpc ${fn} failed with ${res.status}`);
  }
  return await res.json() as T;
}
