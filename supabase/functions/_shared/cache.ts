// Response cache in the `ai_cache` table (supabase/ai_gateway.sql), accessed with
// the service role through two SQL functions. Every call is best-effort: a cache
// failure never fails the request.

import { rpc, dbConfigured } from "./db.ts";

export type CacheKind = "ss_label" | "gc_ai" | "tat_identify" | "tat_facts" | "tat_price";

export const TTL = {
  day: 86_400,
  week: 7 * 86_400,
  month: 30 * 86_400,
} as const;

export async function cacheGet<T>(kind: CacheKind, key: string): Promise<T | null> {
  if (!dbConfigured()) return null;
  try {
    const v = await rpc<T | null>("ai_cache_get", { p_kind: kind, p_key: key }, 2000);
    return v ?? null;
  } catch {
    return null;
  }
}

export async function cachePut(kind: CacheKind, key: string, value: unknown, ttlSeconds: number): Promise<void> {
  if (!dbConfigured()) return;
  try {
    await rpc("ai_cache_put", { p_kind: kind, p_key: key, p_value: value, p_ttl_seconds: Math.round(ttlSeconds) }, 2500);
  } catch {
    // ignore
  }
}
