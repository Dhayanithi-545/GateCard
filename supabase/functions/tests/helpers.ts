import { setEnvForTests } from "../_shared/env.ts";
import { setLlmFetchForTests, resetKeyRotationForTests } from "../_shared/llm.ts";
import { setDbFetchForTests } from "../_shared/db.ts";
import { setSearchFetchForTests } from "../_shared/search.ts";

export const ORIGIN = "https://dhayanithi-545.github.io";
export const PUB = "sb_publishable_test123";

export function baseEnv(extra: Record<string, string> = {}): Record<string, string> {
  return { SUPABASE_PUBLISHABLE_KEYS: JSON.stringify({ default: PUB }), ...extra };
}

export function setup(env: Record<string, string>, llm?: typeof fetch, search?: typeof fetch): void {
  setEnvForTests(env);
  resetKeyRotationForTests();
  setLlmFetchForTests(llm ?? (() => Promise.reject(new Error("no llm fetch in test"))));
  setSearchFetchForTests(search ?? (() => Promise.reject(new Error("no search fetch in test"))));
  setDbFetchForTests(() => Promise.reject(new Error("no db in test")));
}

export function teardown(): void {
  setEnvForTests(null);
  setLlmFetchForTests(null);
  setSearchFetchForTests(null);
  setDbFetchForTests(null);
}

export function post(body: unknown, headers: Record<string, string> = {}): Request {
  return new Request("http://localhost/fn", {
    method: "POST",
    headers: { origin: ORIGIN, apikey: PUB, "content-type": "application/json", "x-forwarded-for": `10.0.0.${Math.floor(Math.random() * 250)}`, ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

/** OpenAI-style chat completion response carrying `content`. */
export function chatResponse(content: unknown, status = 200, headers: Record<string, string> = {}): Response {
  if (status !== 200) return new Response(JSON.stringify({ error: { message: "secret provider detail sk-should-not-leak" } }), { status, headers });
  return new Response(JSON.stringify({ choices: [{ message: { content: typeof content === "string" ? content : JSON.stringify(content) } }] }), { status: 200, headers: { "content-type": "application/json" } });
}

/** Minimal valid JPEG-looking data URL (magic bytes + padding). */
export function jpegDataUrl(size = 400): string {
  const b = new Uint8Array(size);
  b.set([0xff, 0xd8, 0xff, 0xe0]);
  let s = "";
  for (const x of b) s += String.fromCharCode(x);
  return `data:image/jpeg;base64,${btoa(s)}`;
}

// Tiny asserts (jsr:@std/assert is not reachable from every network).
export function assert(cond: unknown, msg = "assertion failed"): asserts cond {
  if (!cond) throw new Error(msg);
}
export function assertEquals(actual: unknown, expected: unknown, msg?: string): void {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) throw new Error(msg ?? `expected ${e}, got ${a}`);
}
