import { handler, sanitise } from "../sugar-label/mod.ts";
import { assert, assertEquals, baseEnv, chatResponse, jpegDataUrl, post, setup, teardown } from "./helpers.ts";

const GOOD = {
  sugars_per_100: 48.5, added_sugars_per_100: 45, unit: "g", serving_size: 25, pack_size: 100,
  product_name: "Test Bar", confidence: "high", notes: "",
};

Deno.test("sugar-label: happy path returns validated JSON with AI label", async () => {
  const calls: { url: string; body: Record<string, unknown>; auth: string }[] = [];
  setup(baseEnv({ GROQ_API_KEY: "gsk_one" }), async (input, init) => {
    calls.push({ url: String(input), body: JSON.parse(String(init?.body)), auth: new Headers(init?.headers).get("authorization") ?? "" });
    return chatResponse(GOOD);
  });
  try {
    const res = await handler(post({ image: jpegDataUrl() }));
    const json = await res.json();
    assertEquals(res.status, 200);
    assertEquals(json.ok, true);
    assertEquals(json.data.sugars_per_100, 48.5);
    assertEquals(json.meta.ai_generated, true);
    assertEquals(json.meta.provider, "groq");
    assertEquals(calls.length, 1);
    assert(calls[0].url.startsWith("https://api.groq.com/openai/v1/chat/completions"));
    assertEquals(calls[0].body.model, "qwen/qwen3.8-27b");
    assertEquals((calls[0].body.response_format as { type: string }).type, "json_schema");
    assertEquals(res.headers.get("access-control-allow-origin"), "https://dhayanithi-545.github.io");
  } finally {
    teardown();
  }
});

Deno.test("sugar-label: rotates to the next Groq key on 429 and never leaks provider text", async () => {
  const keys: string[] = [];
  setup(baseEnv({ GROQ_API_KEY: "k1", GROQ_API_KEY_2: "k2", GROQ_API_KEY_4: "k4" }), async (_i, init) => {
    const k = new Headers(init?.headers).get("authorization")!;
    keys.push(k);
    return k === "Bearer k1" ? chatResponse(null, 429, { "retry-after": "7" }) : chatResponse(GOOD);
  });
  try {
    const res = await handler(post({ image: jpegDataUrl() }));
    assertEquals(res.status, 200);
    assertEquals(keys, ["Bearer k1", "Bearer k2"]);
  } finally {
    teardown();
  }
});

Deno.test("sugar-label: all keys rate-limited -> 503 with retry_after, no provider details", async () => {
  setup(baseEnv({ GROQ_API_KEY: "k1", GROQ_API_KEY_2: "k2" }), async () => chatResponse(null, 429, { "retry-after": "9" }));
  try {
    const res = await handler(post({ image: jpegDataUrl() }));
    const text = await res.text();
    assertEquals(res.status, 503);
    assert(text.includes("upstream_unavailable"));
    assert(!text.includes("sk-should-not-leak"));
    assertEquals(res.headers.get("retry-after"), "9");
  } finally {
    teardown();
  }
});

Deno.test("sugar-label: invalid model output -> 502", async () => {
  setup(baseEnv({ GROQ_API_KEY: "k1" }), async () => chatResponse({ sugars_per_100: "lots" }));
  try {
    const res = await handler(post({ image: jpegDataUrl() }));
    assertEquals(res.status, 502);
  } finally {
    teardown();
  }
});

Deno.test("sugar-label: request validation, auth, origin, size, type", async () => {
  setup(baseEnv({ GROQ_API_KEY: "k1" }), async () => chatResponse(GOOD));
  try {
    assertEquals((await handler(post({ image: "data:image/png;base64,AAAA" }))).status, 400);
    assertEquals((await handler(post({ image: jpegDataUrl(), extra: 1 }))).status, 400);
    assertEquals((await handler(post({ image: jpegDataUrl() }, { apikey: "wrong" }))).status, 401);
    assertEquals((await handler(post({ image: jpegDataUrl() }, { origin: "https://evil.example" }))).status, 403);
    assertEquals((await handler(post("not json"))).status, 400);
    assertEquals((await handler(post({ image: jpegDataUrl() }, { "content-type": "text/plain" }))).status, 415);
    // GIF magic bytes inside a jpeg data URL
    const gif = `data:image/jpeg;base64,${btoa("GIF89a" + "x".repeat(200))}`;
    assertEquals((await handler(post({ image: gif }))).status, 415);
    const big = `data:image/jpeg;base64,${"A".repeat(2_100_000)}`;
    assertEquals((await handler(post({ image: big }))).status, 413);
    const pre = await handler(new Request("http://localhost/fn", { method: "OPTIONS", headers: { origin: "http://localhost:4321" } }));
    assertEquals(pre.status, 204);
    assertEquals(pre.headers.get("access-control-allow-origin"), "http://localhost:4321");
  } finally {
    teardown();
  }
});

Deno.test("sugar-label: no provider keys -> 503 not_configured", async () => {
  setup(baseEnv());
  try {
    const res = await handler(post({ image: jpegDataUrl() }));
    assertEquals(res.status, 503);
    assertEquals((await res.json()).error.code, "not_configured");
  } finally {
    teardown();
  }
});

Deno.test("sugar-label: sanitise drops impossible combos", () => {
  const r = sanitise({ ...GOOD, unit: "g", confidence: "high", added_sugars_per_100: 60, sugars_per_100: 40 } as never);
  assertEquals(r.added_sugars_per_100, null);
  assertEquals(r.confidence, "low");
});
