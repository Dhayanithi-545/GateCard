// Shared request pipeline for every gateway function:
// CORS allow-list -> method -> publishable-key check -> content type -> body size
// -> JSON parse -> input schema -> per-IP rate limit -> Turnstile (optional)
// -> run (with deadline) -> output schema -> JSON envelope.

import { corsHeaders, isAllowedOrigin } from "./cors.ts";
import { env, envBool } from "./env.ts";
import { HttpError } from "./errors.ts";
import { formatIssues, type Schema } from "./validate.ts";
import { defaultLimiter, perDay, type BucketSpec, type RateLimiter } from "./ratelimit.ts";
import { turnstileEnabled, verifyTurnstile } from "./turnstile.ts";
import { safeEqual, sha256Hex } from "./crypto.ts";
import { log, providerConfigured, type ProviderName } from "./llm.ts";
import { rpc, dbConfigured } from "./db.ts";

export const DISCLAIMER = "AI-generated suggestion. It can be wrong: verify before relying on it.";

export type RunContext = {
  requestId: string;
  ipHash: string;
  /** Spend one unit of this function's global daily provider budget; throws 503 when exhausted. */
  chargeBudget(cost?: number): Promise<void>;
};

export type RunResult<O> = {
  data: O;
  provider?: string | null;
  model?: string | null;
  cached?: boolean;
  /** false for purely non-AI results (e.g. shopping prices). Defaults to true. */
  aiGenerated?: boolean;
  extraMeta?: Record<string, unknown>;
};

export type HandlerConfig<I, O> = {
  name: string;
  maxBodyBytes: number;
  timeoutMs: number;
  perIp: BucketSpec;
  /** Global calls per day for this function (protects shared free-tier quotas). */
  dailyBudget: number;
  input: Schema<I>;
  output: Schema<O>;
  run(input: I, ctx: RunContext): Promise<RunResult<O>>;
  /** Extra provider-ish health flags for GET. */
  health?: () => Record<string, boolean>;
  limiter?: RateLimiter;
  turnstileFetch?: typeof fetch;
};

function json(body: unknown, status: number, headers: Record<string, string>): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...headers, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } });
}

function errorResponse(e: HttpError, cors: Record<string, string>, requestId: string): Response {
  const h: Record<string, string> = { ...cors, "x-request-id": requestId };
  if (e.retryAfterS) h["retry-after"] = String(e.retryAfterS);
  return json({
    ok: false,
    error: { code: e.code, message: e.message, ...(e.retryAfterS ? { retry_after_s: e.retryAfterS } : {}), ...(e.details?.length ? { details: e.details } : {}) },
    request_id: requestId,
  }, e.status, h);
}

export function clientIp(req: Request): string {
  const xff = req.headers.get("x-forwarded-for");
  if (xff) return xff.split(",")[0].trim();
  return req.headers.get("cf-connecting-ip") ?? req.headers.get("x-real-ip") ?? "unknown";
}

/** Publishable keys the project accepts (injected by Supabase). Empty -> check skipped. */
export function knownPublishableKeys(): string[] {
  const keys: string[] = [];
  const json = env("SUPABASE_PUBLISHABLE_KEYS");
  if (json) {
    try {
      keys.push(...Object.values(JSON.parse(json) as Record<string, string>).filter((v) => typeof v === "string" && v));
    } catch { /* ignore */ }
  }
  for (const n of ["SUPABASE_PUBLISHABLE_KEY", "SUPABASE_ANON_KEY"]) {
    const v = env(n);
    if (v) keys.push(v);
  }
  return [...new Set(keys)];
}

function presentedKey(req: Request): string | null {
  const apikey = req.headers.get("apikey");
  if (apikey) return apikey.trim();
  const auth = req.headers.get("authorization");
  if (auth?.toLowerCase().startsWith("bearer ")) return auth.slice(7).trim();
  return null;
}

async function readBody(req: Request, max: number): Promise<string> {
  const len = Number(req.headers.get("content-length") ?? "0");
  if (len > max) throw new HttpError("payload_too_large", `Request body is larger than ${max} bytes.`);
  if (!req.body) return "";
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > max) {
      await reader.cancel().catch(() => {});
      throw new HttpError("payload_too_large", `Request body is larger than ${max} bytes.`);
    }
    chunks.push(value);
  }
  const buf = new Uint8Array(total);
  let off = 0;
  for (const c of chunks) {
    buf.set(c, off);
    off += c.byteLength;
  }
  return new TextDecoder().decode(buf);
}

function withDeadline<T>(p: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const t = new Promise<never>((_, rej) => {
    timer = setTimeout(() => rej(new HttpError("timeout", "The request took too long. Try again.")), ms);
  });
  return Promise.race([p, t]).finally(() => clearTimeout(timer));
}

function maybeCleanup(): void {
  if (!dbConfigured() || Math.random() > 0.01) return;
  const p = rpc("ai_gateway_cleanup", {}, 5000).catch(() => {});
  // deno-lint-ignore no-explicit-any
  const er = (globalThis as any).EdgeRuntime;
  if (er?.waitUntil) er.waitUntil(p);
}

export function createHandler<I, O>(cfg: HandlerConfig<I, O>): (req: Request) => Promise<Response> {
  const limiter = cfg.limiter ?? defaultLimiter;
  return async (req: Request): Promise<Response> => {
    const requestId = crypto.randomUUID();
    const origin = req.headers.get("origin");
    const cors = corsHeaders(origin);
    const started = Date.now();
    try {
      if (origin && !isAllowedOrigin(origin)) throw new HttpError("forbidden_origin", "This origin is not allowed.");
      if (!origin && !envBool("ALLOW_NO_ORIGIN", true)) throw new HttpError("forbidden_origin", "Browser origin required.");
      if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });

      if (req.method === "GET") {
        const providers: Record<ProviderName, boolean> = {
          groq: providerConfigured("groq"),
          gemini: providerConfigured("gemini"),
          cloudflare: providerConfigured("cloudflare"),
        };
        return json({
          ok: true,
          function: cfg.name,
          providers,
          ...(cfg.health ? { services: cfg.health() } : {}),
          turnstile_required: turnstileEnabled(),
          rate_limit_store: dbConfigured() ? "postgres (memory fallback)" : "memory",
          max_body_bytes: cfg.maxBodyBytes,
        }, 200, { ...cors, "x-request-id": requestId });
      }
      if (req.method !== "POST") throw new HttpError("method_not_allowed", "Use POST.");

      if (envBool("REQUIRE_APIKEY", true)) {
        const known = knownPublishableKeys();
        const key = presentedKey(req);
        if (known.length && (!key || !known.some((k) => safeEqual(k, key)))) {
          throw new HttpError("unauthorized", "Missing or invalid apikey header (use the project's publishable key).");
        }
      }

      const ctype = req.headers.get("content-type") ?? "";
      if (!ctype.toLowerCase().includes("application/json")) throw new HttpError("unsupported_media_type", "Send Content-Type: application/json.");

      const raw = await readBody(req, cfg.maxBodyBytes);
      let body: unknown;
      try {
        body = JSON.parse(raw);
      } catch {
        throw new HttpError("bad_request", "Body is not valid JSON.");
      }

      let turnstileToken = req.headers.get("x-turnstile-token");
      if (body && typeof body === "object" && !Array.isArray(body) && "turnstile_token" in body) {
        const rec = body as Record<string, unknown>;
        if (typeof rec.turnstile_token === "string") turnstileToken ??= rec.turnstile_token;
        delete rec.turnstile_token;
      }

      const parsed = cfg.input.parse(body);
      if (!parsed.ok) throw new HttpError("bad_request", `Invalid request: ${formatIssues(parsed.issues)}`, undefined, parsed.issues.slice(0, 10).map((i) => `${i.path}: ${i.message}`));

      const ip = clientIp(req);
      const ipHash = (await sha256Hex(`${env("RATE_LIMIT_SALT") ?? env("SUPABASE_URL") ?? "ai-gateway"}|${ip}`)).slice(0, 32);
      const rl = await limiter(`${cfg.name}:ip:${ipHash}`, cfg.perIp);
      if (!rl.allowed) {
        throw new HttpError("rate_limited", "Too many requests. Please wait and try again.", Math.max(1, rl.retryAfterS));
      }

      if (turnstileEnabled() && !(await verifyTurnstile(turnstileToken, ip === "unknown" ? null : ip, cfg.turnstileFetch))) {
        throw new HttpError("turnstile_failed", "Human verification failed. Reload the page and try again.");
      }

      const ctx: RunContext = {
        requestId,
        ipHash,
        chargeBudget: async (cost = 1) => {
          const g = await limiter(`${cfg.name}:global`, perDay(cfg.dailyBudget), cost);
          if (!g.allowed) throw new HttpError("upstream_unavailable", "Today's free AI budget for this app is used up. Try again later.", Math.max(60, g.retryAfterS));
        },
      };

      const result = await withDeadline(cfg.run(parsed.value, ctx), cfg.timeoutMs);
      const out = cfg.output.parse(result.data);
      if (!out.ok) {
        log({ evt: "output_invalid", fn: cfg.name, issues: formatIssues(out.issues, 3) });
        throw new HttpError("upstream_invalid_output", "The answer failed validation. Try again.");
      }
      maybeCleanup();
      const aiGenerated = result.aiGenerated ?? true;
      log({ evt: "ok", fn: cfg.name, ms: Date.now() - started, provider: result.provider ?? null, cached: Boolean(result.cached) });
      return json({
        ok: true,
        data: out.value,
        meta: {
          function: cfg.name,
          ai_generated: aiGenerated,
          ...(aiGenerated ? { label: "AI suggestion", disclaimer: DISCLAIMER } : {}),
          provider: result.provider ?? null,
          model: result.model ?? null,
          cached: Boolean(result.cached),
          request_id: requestId,
          ...(result.extraMeta ?? {}),
        },
      }, 200, { ...cors, "x-request-id": requestId, "x-ratelimit-remaining": String(rl.remaining) });
    } catch (e) {
      const he = e instanceof HttpError ? e : new HttpError("internal", "Something went wrong.");
      if (!(e instanceof HttpError)) log({ evt: "unhandled", fn: cfg.name, err: String((e as Error)?.message ?? e).slice(0, 200) });
      else log({ evt: "error", fn: cfg.name, code: he.code, ms: Date.now() - started });
      return errorResponse(he, cors, requestId);
    }
  };
}
