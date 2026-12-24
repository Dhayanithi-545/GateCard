// LLM provider chain: Groq, Gemini and Cloudflare Workers AI behind one call.
// - Every provider is optional: a provider whose secret is missing is skipped.
// - Each provider has a key pool (NAME, NAME_2, NAME_3): round-robin per isolate,
//   and on 429/401 the next key is tried before moving to the next provider.
// - Model output is parsed as JSON and validated against the caller's schema;
//   invalid output moves on to the next provider.
// - Provider error bodies are never returned to clients or logged in full.

import { env, envBool, keyPool } from "./env.ts";
import { HttpError, ProviderError } from "./errors.ts";
import { formatIssues, type Schema } from "./validate.ts";

export type ProviderName = "groq" | "gemini" | "cloudflare";
export type Tier = "fast" | "strong" | "vision";
export type ImageInput = { mime: string; base64: string };

export type LlmRequest<T> = {
  system: string;
  user: string;
  image?: ImageInput;
  schema: Schema<T>;
  schemaName: string;
  tier: Tier;
  maxTokens?: number;
  temperature?: number;
  timeoutMs?: number;
};

export type LlmResult<T> = { data: T; provider: ProviderName; model: string };

// ---------------------------------------------------------------- config

/** Model ids verified against provider docs on 2026-12-24; override with secrets. */
export const DEFAULT_MODELS: Record<ProviderName, Record<Tier, string>> = {
  groq: {
    fast: "openai/gpt-oss-20b",
    strong: "openai/gpt-oss-120b",
    vision: "qwen/qwen3.8-27b",
  },
  gemini: {
    fast: "gemini-3.1-flash-lite",
    strong: "gemini-3.1-flash-lite",
    vision: "gemini-3.1-flash-lite",
  },
  cloudflare: {
    fast: "@cf/meta/llama-4-scout-17b-16e-instruct",
    strong: "@cf/meta/llama-4-scout-17b-16e-instruct",
    vision: "@cf/meta/llama-4-scout-17b-16e-instruct",
  },
};

const MODEL_ENV: Record<ProviderName, string> = { groq: "GROQ_MODEL", gemini: "GEMINI_MODEL", cloudflare: "CF_AI_MODEL" };

export function modelFor(p: ProviderName, tier: Tier): string {
  const base = MODEL_ENV[p];
  return env(`${base}_${tier.toUpperCase()}`) ?? (p === "groq" ? undefined : env(base)) ?? DEFAULT_MODELS[p][tier];
}

const POOL: Record<ProviderName, string> = { groq: "GROQ_API_KEY", gemini: "GEMINI_API_KEY", cloudflare: "CF_AI_TOKEN" };

export function providerConfigured(p: ProviderName): boolean {
  if (p === "cloudflare") return keyPool(POOL.cloudflare).length > 0 && Boolean(env("CF_ACCOUNT_ID"));
  return keyPool(POOL[p]).length > 0;
}

/** Parse "gemini,cloudflare,groq" style chain config; unknown names are dropped. */
export function parseChain(value: string | undefined, fallback: ProviderName[]): ProviderName[] {
  if (!value) return fallback;
  const names = value.split(",").map((s) => s.trim().toLowerCase()).filter((s): s is ProviderName => s === "groq" || s === "gemini" || s === "cloudflare");
  return names.length ? [...new Set(names)] : fallback;
}

// ---------------------------------------------------------------- fetch injection (tests)

let llmFetch: typeof fetch = (...a) => fetch(...a);
export function setLlmFetchForTests(f: typeof fetch | null): void {
  llmFetch = f ?? ((...a) => fetch(...a));
}

// ---------------------------------------------------------------- key rotation

const rr = new Map<string, number>();

export function resetKeyRotationForTests(): void {
  rr.clear();
}

/** Round-robin over a key pool; on rate limit / auth failure try the next key. */
export async function withKeyRotation<T>(poolName: string, keys: string[], fn: (key: string, index: number) => Promise<T>): Promise<T> {
  if (!keys.length) throw new ProviderError(poolName, "auth", "no keys configured");
  const start = (rr.get(poolName) ?? 0) % keys.length;
  rr.set(poolName, start + 1);
  let last: unknown;
  for (let i = 0; i < keys.length; i++) {
    const idx = (start + i) % keys.length;
    try {
      return await fn(keys[idx], idx);
    } catch (e) {
      last = e;
      if (e instanceof ProviderError && (e.kind === "rate_limited" || e.kind === "auth")) {
        log({ evt: "key_failover", pool: poolName, key_index: idx + 1, reason: e.kind });
        continue;
      }
      throw e;
    }
  }
  throw last;
}

// ---------------------------------------------------------------- helpers

export function log(fields: Record<string, unknown>): void {
  try {
    console.log(JSON.stringify({ t: new Date().toISOString(), ...fields }));
  } catch { /* ignore */ }
}

function classify(provider: string, status: number, retryAfter: string | null): ProviderError {
  const ra = retryAfter ? Number(retryAfter) : undefined;
  if (status === 429) return new ProviderError(provider, "rate_limited", "rate limited", Number.isFinite(ra) ? ra : undefined);
  if (status === 401 || status === 403) return new ProviderError(provider, "auth", `auth failed (${status})`);
  if (status >= 400 && status < 500) return new ProviderError(provider, "bad_request", `request rejected (${status})`);
  return new ProviderError(provider, "server", `server error (${status})`);
}

async function post(provider: string, url: string, headers: Record<string, string>, body: unknown, timeoutMs: number): Promise<unknown> {
  let res: Response;
  try {
    res = await llmFetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...headers },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (e) {
    const name = (e as Error)?.name;
    if (name === "TimeoutError" || name === "AbortError") throw new ProviderError(provider, "timeout", "timed out");
    throw new ProviderError(provider, "network", "network error");
  }
  if (!res.ok) {
    await res.body?.cancel().catch(() => {});
    throw classify(provider, res.status, res.headers.get("retry-after"));
  }
  try {
    return await res.json();
  } catch {
    throw new ProviderError(provider, "invalid_output", "non-JSON response");
  }
}

/** Extract a JSON object from model text (handles code fences and <think> blocks). */
export function parseModelJson(text: string): unknown {
  let t = text.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
  const fence = t.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) t = fence[1].trim();
  try {
    return JSON.parse(t);
  } catch { /* try to locate the outermost object */ }
  const a = t.indexOf("{");
  const b = t.lastIndexOf("}");
  if (a >= 0 && b > a) {
    try {
      return JSON.parse(t.slice(a, b + 1));
    } catch { /* fallthrough */ }
  }
  throw new Error("no JSON object in model output");
}

function schemaInstruction(req: LlmRequest<unknown>): string {
  return `\n\nRespond with ONE JSON object only (no prose, no markdown) that matches this JSON Schema:\n${JSON.stringify(req.schema.jsonSchema())}`;
}

function dataUrl(img: ImageInput): string {
  return `data:${img.mime};base64,${img.base64}`;
}

function openAiMessages(req: LlmRequest<unknown>, system: string) {
  const user = req.image
    ? [{ type: "text", text: req.user }, { type: "image_url", image_url: { url: dataUrl(req.image) } }]
    : req.user;
  return [{ role: "system", content: system }, { role: "user", content: user }];
}

// ---------------------------------------------------------------- providers

type Adapter = (req: LlmRequest<unknown>, model: string, key: string, timeoutMs: number) => Promise<string>;

const groq: Adapter = async (req, model, key, timeoutMs) => {
  const strict = envBool("GROQ_STRICT_JSON", true);
  const base: Record<string, unknown> = {
    model,
    messages: openAiMessages(req, req.system + schemaInstruction(req)),
    temperature: req.temperature ?? 0.2,
    max_completion_tokens: req.maxTokens ?? 1200,
  };
  if (model.startsWith("openai/gpt-oss")) base.reasoning_effort = "low";
  const url = "https://api.groq.com/openai/v1/chat/completions";
  const headers = { Authorization: `Bearer ${key}` };
  let json: unknown;
  try {
    json = await post("groq", url, headers, {
      ...base,
      response_format: strict
        ? { type: "json_schema", json_schema: { name: req.schemaName, strict: true, schema: req.schema.jsonSchema() } }
        : { type: "json_object" },
    }, timeoutMs);
  } catch (e) {
    // A model/schema combination that rejects strict mode: retry once in JSON-object mode.
    if (strict && e instanceof ProviderError && e.kind === "bad_request") {
      json = await post("groq", url, headers, { ...base, response_format: { type: "json_object" } }, timeoutMs);
    } else throw e;
  }
  const content = (json as { choices?: { message?: { content?: string } }[] })?.choices?.[0]?.message?.content;
  if (typeof content !== "string") throw new ProviderError("groq", "invalid_output", "empty content");
  return content;
};

const gemini: Adapter = async (req, model, key, timeoutMs) => {
  const parts: unknown[] = [{ text: req.user }];
  if (req.image) parts.push({ inline_data: { mime_type: req.image.mime, data: req.image.base64 } });
  const json = await post("gemini", `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, { "x-goog-api-key": key }, {
    systemInstruction: { parts: [{ text: req.system + schemaInstruction(req) }] },
    contents: [{ role: "user", parts }],
    generationConfig: {
      responseMimeType: "application/json",
      temperature: req.temperature ?? 0.2,
      maxOutputTokens: req.maxTokens ?? 1200,
    },
  }, timeoutMs);
  const cand = (json as { candidates?: { content?: { parts?: { text?: string }[] } }[] })?.candidates?.[0];
  const text = cand?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
  if (!text) throw new ProviderError("gemini", "invalid_output", "empty content");
  return text;
};

const cloudflare: Adapter = async (req, model, key, timeoutMs) => {
  const account = env("CF_ACCOUNT_ID");
  if (!account) throw new ProviderError("cloudflare", "auth", "account id missing");
  const json = await post("cloudflare", `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(account)}/ai/v1/chat/completions`, { Authorization: `Bearer ${key}` }, {
    model,
    messages: openAiMessages(req, req.system + schemaInstruction(req)),
    temperature: req.temperature ?? 0.2,
    max_tokens: req.maxTokens ?? 1200,
  }, timeoutMs);
  const content = (json as { choices?: { message?: { content?: string } }[] })?.choices?.[0]?.message?.content;
  if (typeof content !== "string" || !content) throw new ProviderError("cloudflare", "invalid_output", "empty content");
  return content;
};

const ADAPTERS: Record<ProviderName, Adapter> = { groq, gemini, cloudflare };

// ---------------------------------------------------------------- chain

export async function callChain<T>(chain: ProviderName[], req: LlmRequest<T>): Promise<LlmResult<T>> {
  const available = chain.filter(providerConfigured);
  if (!available.length) throw new HttpError("not_configured", "AI is not configured on the server yet.");
  const errors: ProviderError[] = [];
  for (const p of available) {
    const model = modelFor(p, req.tier);
    const started = Date.now();
    try {
      const data = await withKeyRotation(POOL[p], keyPool(POOL[p]), async (key) => {
        const text = await ADAPTERS[p](req as LlmRequest<unknown>, model, key, req.timeoutMs ?? 25_000);
        let raw: unknown;
        try {
          raw = parseModelJson(text);
        } catch {
          throw new ProviderError(p, "invalid_output", "unparseable JSON");
        }
        const parsed = req.schema.parse(raw);
        if (!parsed.ok) throw new ProviderError(p, "invalid_output", `schema mismatch: ${formatIssues(parsed.issues, 3)}`);
        return parsed.value;
      });
      log({ evt: "llm_ok", provider: p, model, ms: Date.now() - started });
      return { data, provider: p, model };
    } catch (e) {
      const pe = e instanceof ProviderError ? e : new ProviderError(p, "server", "unexpected adapter error");
      log({ evt: "llm_fail", provider: p, model, kind: pe.kind, msg: pe.message.slice(0, 160), ms: Date.now() - started });
      errors.push(pe);
    }
  }
  if (errors.every((e) => e.kind === "rate_limited")) {
    const ra = Math.min(...errors.map((e) => e.retryAfterS ?? 60));
    throw new HttpError("upstream_unavailable", "The AI providers are at their free-tier limit. Try again later.", Math.max(1, Math.min(ra, 3600)));
  }
  if (errors.every((e) => e.kind === "invalid_output")) {
    throw new HttpError("upstream_invalid_output", "The AI returned an answer that failed validation. Try again.");
  }
  if (errors.every((e) => e.kind === "timeout")) {
    throw new HttpError("timeout", "The AI took too long to answer. Try again.");
  }
  throw new HttpError("upstream_unavailable", "The AI service is temporarily unavailable.", 30);
}
