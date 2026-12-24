// Token-bucket rate limiting.
// Primary store: the `ai_rate_limits` Postgres table, updated atomically by the
// `ai_rate_limit_take` SQL function (see supabase/ai_gateway.sql), called with the
// service role. Fallback: an in-memory bucket per isolate, used automatically when
// the table/function is missing or the database is slow (fails open to memory,
// never to "unlimited").

import { rpc, dbConfigured } from "./db.ts";

export type BucketSpec = { capacity: number; refillPerSec: number };
export type TakeResult = { allowed: boolean; remaining: number; retryAfterS: number; store: "postgres" | "memory" };
export type BucketState = { tokens: number; updatedMs: number };

/** Pure token-bucket step, shared by the memory store and the tests (mirrors the SQL). */
export function takeToken(state: BucketState | undefined, nowMs: number, spec: BucketSpec, cost = 1): { allowed: boolean; state: BucketState; retryAfterS: number } {
  const prev = state ?? { tokens: spec.capacity, updatedMs: nowMs };
  const elapsed = Math.max(0, (nowMs - prev.updatedMs) / 1000);
  const tokens = Math.min(spec.capacity, prev.tokens + elapsed * spec.refillPerSec);
  if (tokens >= cost) {
    return { allowed: true, state: { tokens: tokens - cost, updatedMs: nowMs }, retryAfterS: 0 };
  }
  const retryAfterS = spec.refillPerSec > 0 ? Math.ceil((cost - tokens) / spec.refillPerSec) : 3600;
  return { allowed: false, state: { tokens, updatedMs: nowMs }, retryAfterS };
}

export class MemoryStore {
  private buckets = new Map<string, BucketState>();
  constructor(private now: () => number = Date.now, private maxKeys = 5000) {}
  take(key: string, spec: BucketSpec, cost = 1): TakeResult {
    const r = takeToken(this.buckets.get(key), this.now(), spec, cost);
    if (this.buckets.size >= this.maxKeys && !this.buckets.has(key)) {
      // Drop the oldest entry (Map preserves insertion order).
      const oldest = this.buckets.keys().next().value;
      if (oldest !== undefined) this.buckets.delete(oldest);
    }
    this.buckets.delete(key);
    this.buckets.set(key, r.state);
    return { allowed: r.allowed, remaining: Math.floor(r.state.tokens), retryAfterS: r.retryAfterS, store: "memory" };
  }
}

const memory = new MemoryStore();

type RpcRow = { allowed: boolean; remaining: number; retry_after_s: number };

export type RateLimiter = (key: string, spec: BucketSpec, cost?: number) => Promise<TakeResult>;

export const defaultLimiter: RateLimiter = async (key, spec, cost = 1) => {
  if (dbConfigured()) {
    try {
      const rows = await rpc<RpcRow[] | RpcRow>("ai_rate_limit_take", {
        p_bucket: key,
        p_capacity: spec.capacity,
        p_refill_per_sec: spec.refillPerSec,
        p_cost: cost,
      }, 2500);
      const row = Array.isArray(rows) ? rows[0] : rows;
      if (row && typeof row.allowed === "boolean") {
        return { allowed: row.allowed, remaining: Number(row.remaining) || 0, retryAfterS: Number(row.retry_after_s) || 0, store: "postgres" };
      }
    } catch {
      // Table missing or DB unavailable: fall back to the per-isolate bucket.
    }
  }
  return memory.take(key, spec, cost);
};

/** Helper: "N per minute with a burst of B". */
export function perMinute(n: number, burst = n): BucketSpec {
  return { capacity: burst, refillPerSec: n / 60 };
}

/** Helper: "N per day" (used for global per-function budgets protecting provider quotas). */
export function perDay(n: number): BucketSpec {
  return { capacity: n, refillPerSec: n / 86_400 };
}
