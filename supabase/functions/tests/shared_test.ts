import * as v from "../_shared/validate.ts";
import { MemoryStore, takeToken } from "../_shared/ratelimit.ts";
import { factVerified, numberAppears, parseNumberLoose, quoteAppears } from "../_shared/verify.ts";
import { checkUrl, isPrivateIPv4, isPrivateIPv6, safeFetchText } from "../_shared/safefetch.ts";
import { dropOutliers, priceSummary } from "../_shared/stats.ts";
import { parseInr } from "../_shared/search.ts";
import { parseChain, parseModelJson, withKeyRotation, resetKeyRotationForTests } from "../_shared/llm.ts";
import { ProviderError } from "../_shared/errors.ts";
import { isAllowedOrigin } from "../_shared/cors.ts";
import { setEnvForTests, keyPool } from "../_shared/env.ts";
import { assert, assertEquals } from "./helpers.ts";

// ---------------------------------------------------------------- validator

Deno.test("validate: object strict/optional/nullable/enum", () => {
  const S = v.object({ a: v.string({ max: 3 }), b: v.nullable(v.number({ min: 0 })), c: v.enumOf(["x", "y"] as const) }, { optional: ["c"] });
  assert(S.parse({ a: "abc", b: null }).ok);
  assert(S.parse({ a: "abc", b: 2, c: "Y" }).ok); // enum is case-insensitive, normalised
  assert(!S.parse({ a: "abcd", b: 1 }).ok);
  assert(!S.parse({ a: "a", b: -1 }).ok);
  assert(!S.parse({ a: "a", b: 1, z: 1 }).ok);
  assert(!S.parse([]).ok);
});

Deno.test("validate: lenient arrays drop bad items and truncate; numeric strings accepted", () => {
  const S = v.array(v.number(), { max: 2, lenient: true });
  const r = S.parse([1, "x", "3", 4]);
  assert(r.ok);
  assertEquals(r.ok && r.value, [1, 3]);
});

Deno.test("validate: jsonSchema is strict-mode shaped", () => {
  const S = v.object({ a: v.nullable(v.string()), b: v.array(v.enumOf(["p"] as const)) });
  assertEquals(S.jsonSchema(), {
    type: "object",
    properties: { a: { type: ["string", "null"] }, b: { type: "array", items: { type: "string", enum: ["p"] } } },
    required: ["a", "b"],
    additionalProperties: false,
  });
});

// ---------------------------------------------------------------- rate limiter

Deno.test("ratelimit: token bucket allows burst then refills", () => {
  let now = 0;
  const store = new MemoryStore(() => now);
  const spec = { capacity: 3, refillPerSec: 1 };
  assert(store.take("k", spec).allowed);
  assert(store.take("k", spec).allowed);
  assert(store.take("k", spec).allowed);
  const denied = store.take("k", spec);
  assert(!denied.allowed);
  assertEquals(denied.retryAfterS, 1);
  now = 1000;
  assert(store.take("k", spec).allowed);
  assert(!store.take("k", spec).allowed);
  assert(store.take("other", spec).allowed); // independent keys
});

Deno.test("ratelimit: takeToken caps at capacity", () => {
  const r = takeToken({ tokens: 0, updatedMs: 0 }, 1_000_000, { capacity: 5, refillPerSec: 1 });
  assertEquals(Math.round(r.state.tokens), 4);
});

Deno.test("ratelimit: memory store evicts oldest beyond maxKeys", () => {
  const store = new MemoryStore(() => 0, 2);
  const spec = { capacity: 1, refillPerSec: 0 };
  store.take("a", spec);
  store.take("b", spec);
  store.take("c", spec); // evicts a
  assert(store.take("a", spec).allowed);
});

// ---------------------------------------------------------------- llm helpers

Deno.test("llm: parseModelJson handles fences and think blocks", () => {
  assertEquals(parseModelJson('<think>hmm</think>```json\n{"a":1}\n```'), { a: 1 });
  assertEquals(parseModelJson('Sure! {"a":2} hope that helps'), { a: 2 });
});

Deno.test("llm: parseChain", () => {
  assertEquals(parseChain("Gemini, groq,bogus,groq", ["cloudflare"]), ["gemini", "groq"]);
  assertEquals(parseChain(undefined, ["cloudflare"]), ["cloudflare"]);
});

Deno.test("llm: withKeyRotation round-robins and fails over on 429/401 only", async () => {
  resetKeyRotationForTests();
  const seen: string[] = [];
  const r1 = await withKeyRotation("P", ["a", "b", "c"], async (k) => (seen.push(k), k));
  const r2 = await withKeyRotation("P", ["a", "b", "c"], async (k) => (seen.push(k), k));
  assertEquals([r1, r2], ["a", "b"]);
  const r3 = await withKeyRotation("P", ["a", "b", "c"], async (k) => {
    if (k === "c") throw new ProviderError("x", "rate_limited", "429");
    return k;
  });
  assertEquals(r3, "a");
  let threw = false;
  try {
    await withKeyRotation("Q", ["a", "b"], async () => {
      throw new ProviderError("x", "server", "500");
    });
  } catch {
    threw = true;
  }
  assert(threw);
});

Deno.test("env: keyPool reads NAME, NAME_2..NAME_9, skips gaps and duplicates", () => {
  setEnvForTests({ K: "1", K_2: "2", K_4: "4", K_9: "9", K_10: "10", K_3: "1" });
  try {
    assertEquals(keyPool("K"), ["1", "2", "4", "9"]);
  } finally {
    setEnvForTests(null);
  }
});

Deno.test("cors: allow-list", () => {
  setEnvForTests({});
  try {
    assert(isAllowedOrigin("https://dhayanithi-545.github.io"));
    assert(isAllowedOrigin("http://localhost:4321"));
    assert(isAllowedOrigin("http://127.0.0.1:8080"));
    assert(!isAllowedOrigin("https://dhayanithi-545.github.io.evil.com"));
    assert(!isAllowedOrigin("https://localhost:4321"));
    assert(!isAllowedOrigin("null"));
  } finally {
    setEnvForTests(null);
  }
});

// ---------------------------------------------------------------- verification

Deno.test("verify: number parsing incl. Indian formats", () => {
  assertEquals(parseNumberLoose("₹1,29,999"), 129999);
  assertEquals(parseNumberLoose("Rs. 1.3 lakh"), 130000);
  assertEquals(parseNumberLoose("2.5 crore"), 25000000);
  assertEquals(parseNumberLoose("12kg"), 12);
  assert(numberAppears("Net weight: 12.5 kg", 12.5));
  assert(!numberAppears("Net weight: 12.5 kg", 13));
});

Deno.test("verify: quote matching is whitespace/case tolerant and fuzzy for long quotes", () => {
  const page = "Specifications\nThe tank   weighs 18 kg and is made of food-grade LLDPE plastic with UV stabilisers. Warranty: 5 years.";
  assert(quoteAppears(page, "the tank weighs 18 kg and is made of food-grade LLDPE"));
  assert(quoteAppears(page, "The tank weighs 18 kg and is made of food grade LLDPE plastic with UV stabilisers (as per BIS)"));
  assert(!quoteAppears(page, "the tank weighs 25 kg"));
  assert(factVerified(page, { value: "18", quote: "weighs 18 kg and is made of food-grade" }));
  assert(!factVerified(page, { value: "25", quote: "weighs 18 kg and is made of food-grade" }));
});

// ---------------------------------------------------------------- SSRF

Deno.test("safefetch: blocks private and odd URLs", () => {
  for (const u of [
    "http://localhost/", "http://127.0.0.1/", "http://2130706433/", "http://0x7f.0.0.1/", "http://10.1.2.3/",
    "http://169.254.169.254/latest/meta-data", "http://[::1]/", "http://[::ffff:127.0.0.1]/", "http://[fd00::1]/",
    "ftp://example.com/", "file:///etc/passwd", "http://user:pw@example.com/", "http://example.com:8080/",
    "http://intranet/", "http://printer.local/", "http://metadata.google.internal/",
  ]) assertEquals(checkUrl(u), null, `should block ${u}`);
  assert(checkUrl("https://www.example.com/spec?x=1"));
  assert(checkUrl("http://example.com:80/"));
  assert(isPrivateIPv4("100.64.0.1"));
  assert(!isPrivateIPv4("8.8.8.8"));
  assert(isPrivateIPv6("fe80::1"));
  assert(!isPrivateIPv6("2606:4700::1111"));
});

Deno.test("safefetch: re-checks redirects and DNS answers", async () => {
  const fetcher = (async (input: RequestInfo | URL) => {
    const u = String(input);
    if (u.startsWith("https://good.example/")) return new Response(null, { status: 302, headers: { location: "http://127.0.0.1/admin" } });
    return new Response("<p>hello</p>", { headers: { "content-type": "text/html" } });
  }) as typeof fetch;
  const r1 = await safeFetchText("https://good.example/a", { fetcher, resolver: async () => ["93.184.216.34"] });
  assertEquals(r1.ok ? "ok" : r1.reason, "blocked-url");
  const r2 = await safeFetchText("https://rebind.example/", { fetcher, resolver: async () => ["10.0.0.5"] });
  assertEquals(r2.ok ? "ok" : r2.reason, "blocked-url");
  const r3 = await safeFetchText("https://fine.example/", { fetcher, resolver: async () => ["93.184.216.34"] });
  assert(r3.ok && r3.text === "hello");
  const pdf = (async () => new Response("%PDF", { headers: { "content-type": "application/pdf" } })) as typeof fetch;
  const r4 = await safeFetchText("https://fine.example/x.pdf", { fetcher: pdf, resolver: async () => null });
  assertEquals(r4.ok ? "ok" : r4.reason, "unsupported-content");
});

// ---------------------------------------------------------------- prices

Deno.test("stats: outliers dropped, summary computed", () => {
  const prices = [12999, 13499, 13999, 14250, 199, 15000, 89999];
  const kept = dropOutliers(prices);
  assert(!kept.includes(199));
  assert(!kept.includes(89999));
  const s = priceSummary(prices)!;
  assertEquals([s.low, s.median, s.high], [12999, 13999, 15000]);
  assertEquals(priceSummary([]), null);
});

Deno.test("search: parseInr", () => {
  assertEquals(parseInr("₹1,29,999.00"), 129999);
  assertEquals(parseInr("Rs. 499"), 499);
  assertEquals(parseInr("$19.99"), null);
  assertEquals(parseInr("free"), null);
});
