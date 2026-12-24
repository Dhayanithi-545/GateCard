import { handler as gatecard } from "../gatecard-ai/mod.ts";
import { cleanRelatives } from "../gatecard-ai/tasks.ts";
import { handler as identify } from "../tat-identify/mod.ts";
import { handler as price, buildPriceResult } from "../tat-price/mod.ts";
import { verifyFacts } from "../tat-facts/mod.ts";
import { handler as facts } from "../tat-facts/mod.ts";
import { assert, assertEquals, baseEnv, chatResponse, jpegDataUrl, post, setup, teardown } from "./helpers.ts";

// ---------------------------------------------------------------- gatecard-ai

const EXPLAIN = { explanation: "It catches water from air.", analogy: "Like a sponge.", key_words: [{ word: "MOF", meaning: "a crystal sponge" }] };

Deno.test("gatecard-ai: explain-like-10 uses the fast model and returns task + result", async () => {
  let model = "";
  setup(baseEnv({ GROQ_API_KEY: "k" }), async (_i, init) => {
    model = JSON.parse(String(init?.body)).model;
    return chatResponse(EXPLAIN);
  });
  try {
    const res = await gatecard(post({ task: "explain-like-10", input: { title: "Dew Jar", text: "A jar that harvests water from desert air at night." } }));
    const j = await res.json();
    assertEquals(res.status, 200);
    assertEquals(j.data.task, "explain-like-10");
    assertEquals(j.data.result.analogy, "Like a sponge.");
    assertEquals(model, "openai/gpt-oss-20b");
    assertEquals(j.meta.label, "AI suggestion");
  } finally {
    teardown();
  }
});

Deno.test("gatecard-ai: rejects unknown task and bad per-task input", async () => {
  setup(baseEnv({ GROQ_API_KEY: "k" }), async () => chatResponse(EXPLAIN));
  try {
    assertEquals((await gatecard(post({ task: "hack", input: {} }))).status, 400);
    assertEquals((await gatecard(post({ task: "quiz", input: { title: "x" } }))).status, 400);
    assertEquals((await gatecard(post({ task: "quiz", input: { title: "Dew Jar", text: "A jar that harvests water from desert air.", count: 50 } }))).status, 400);
  } finally {
    teardown();
  }
});

Deno.test("gatecard-ai: quiz output validated (4 distinct choices)", async () => {
  const bad = { questions: [{ question: "Q?", choices: ["a", "a", "b", "c"], answer_index: 0, explanation: "e" }] };
  setup(baseEnv({ GROQ_API_KEY: "k" }), async () => chatResponse(bad));
  try {
    const res = await gatecard(post({ task: "quiz", input: { title: "Dew Jar", text: "A jar that harvests water from desert air." } }));
    assertEquals(res.status, 502); // lenient array drops the bad question, then min:1 fails
  } finally {
    teardown();
  }
});

Deno.test("gatecard-ai: relatives drop unsure / non-https URLs", () => {
  const out = cleanRelatives({
    relatives: [
      { name: "A", kind: "product", why_related: "", search_terms: [], url: "https://en.wikipedia.org/wiki/Dew", url_confidence: "sure" },
      { name: "B", kind: "research", why_related: "", search_terms: [], url: "https://made.up/paper", url_confidence: "unsure" },
      { name: "C", kind: "fiction", why_related: "", search_terms: [], url: "http://insecure.example", url_confidence: "sure" },
    ],
  });
  assertEquals(out.relatives.map((r) => r.url), ["https://en.wikipedia.org/wiki/Dew", null, null]);
});

// ---------------------------------------------------------------- tat-identify

const IDENT = {
  product_name: "Sintex 1000 L water tank", brand: "Sintex", category_guess: "water storage tank",
  industry_keywords: ["plastics"], key_specs: [{ name: "capacity", value: "1000", unit: "L" }],
  materials_guess: [{ material: "LLDPE", share_pct_guess: 80 }, { material: "pigment", share_pct_guess: 40 }],
  typical_price_inr_guess: { low: 9000, high: 6000 }, confidence: "medium", search_queries: ["sintex 1000 litre price"],
};

Deno.test("tat-identify: chain skips missing providers, falls back gemini -> groq, sanitises", async () => {
  const hosts: string[] = [];
  setup(baseEnv({ GEMINI_API_KEY: "g", GROQ_API_KEY: "k" }), async (input) => {
    const u = new URL(String(input));
    hosts.push(u.hostname);
    if (u.hostname.includes("googleapis")) return new Response("{}", { status: 503 });
    return chatResponse(IDENT);
  });
  try {
    const res = await identify(post({ query: "sintex tank 1000 litre", image: jpegDataUrl() }));
    const j = await res.json();
    assertEquals(res.status, 200);
    assertEquals(hosts, ["generativelanguage.googleapis.com", "api.groq.com"]);
    assertEquals(j.data.typical_price_inr_guess, { low: 6000, high: 9000 });
    assertEquals(j.data.materials_guess[0].share_pct_guess, null); // shares summed > 100
    assertEquals(j.data.is_ai_guess, true);
  } finally {
    teardown();
  }
});

Deno.test("tat-identify: needs query, image or barcode", async () => {
  setup(baseEnv({ GROQ_API_KEY: "k" }));
  try {
    assertEquals((await identify(post({}))).status, 400);
    assertEquals((await identify(post({ barcode: "12ab" }))).status, 400);
  } finally {
    teardown();
  }
});

Deno.test("tat-identify: gemini request shape", async () => {
  let body: Record<string, unknown> = {};
  let key = "";
  setup(baseEnv({ GEMINI_API_KEY: "g1" }), async (_i, init) => {
    body = JSON.parse(String(init?.body));
    key = new Headers(init?.headers).get("x-goog-api-key") ?? "";
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(IDENT) }] } }] }));
  });
  try {
    const res = await identify(post({ query: "sintex tank" }));
    assertEquals(res.status, 200);
    assertEquals(key, "g1");
    assertEquals((body.generationConfig as { responseMimeType: string }).responseMimeType, "application/json");
  } finally {
    teardown();
  }
});

// ---------------------------------------------------------------- tat-price

Deno.test("tat-price: serper shopping -> summary, outliers dropped, not AI", async () => {
  const shopping = [
    { title: "Tank A", price: "₹6,499.00", source: "Shop1", link: "https://s1.example/a" },
    { title: "Tank B", price: "₹7,200.00", source: "Shop2", link: "https://s2.example/b" },
    { title: "Tank C", price: "₹6,950.00", source: "Shop3", link: "https://s3.example/c" },
    { title: "Tap", price: "₹299.00", source: "Shop4", link: "https://s4.example/d" },
    { title: "Tank D", price: "₹7,000.00", source: "Shop5", link: "https://s5.example/e" },
  ];
  let called = "";
  setup(baseEnv({ SERPER_API_KEY: "s" }), undefined, async (input, init) => {
    called = String(input);
    assertEquals(JSON.parse(String(init?.body)).gl, "in");
    return new Response(JSON.stringify({ shopping }));
  });
  try {
    const res = await price(post({ query: "sintex 1000 litre tank" }));
    const j = await res.json();
    assertEquals(res.status, 200);
    assertEquals(called, "https://google.serper.dev/shopping");
    assertEquals(j.data.low, 6499);
    assertEquals(j.data.high, 7200);
    assertEquals(j.data.outliers_dropped, 1);
    assertEquals(j.data.currency, "INR");
    assertEquals(j.meta.ai_generated, false);
  } finally {
    teardown();
  }
});

Deno.test("tat-price: falls back to SerpApi; 503 when nothing configured", async () => {
  setup(baseEnv({ SERPER_API_KEY: "s", SERPAPI_KEY: "p" }), undefined, async (input) => {
    if (String(input).includes("serper")) return new Response("{}", { status: 403 });
    return new Response(JSON.stringify({ shopping_results: [{ title: "X", price: "₹100", extracted_price: 100, source: "M", product_link: "https://m.example/x" }] }));
  });
  try {
    const j = await (await price(post({ query: "thing" }))).json();
    assertEquals(j.data.source, "serpapi");
    assertEquals(j.data.median, 100);
  } finally {
    teardown();
  }
  setup(baseEnv());
  try {
    assertEquals((await price(post({ query: "thing" }))).status, 503);
  } finally {
    teardown();
  }
});

Deno.test("tat-price: buildPriceResult ignores offers without price or link", () => {
  const r = buildPriceResult("q", [{ title: "a", price: null, source: "", link: "https://x" }, { title: "b", price: 5, source: "", link: "" }], "serper");
  assertEquals(r.low, null);
  assertEquals(r.offers.length, 0);
});

// ---------------------------------------------------------------- tat-facts

Deno.test("tat-facts: verifyFacts marks verified only when quote+value are on the page", async () => {
  const page = "<html><body><p>Capacity: 1000 litres. Weight: 18 kg. Material: LLDPE.</p></body></html>";
  const fetcher = (async () => new Response(page, { headers: { "content-type": "text/html" } })) as typeof fetch;
  const out = await verifyFacts([
    { fact: "weight", value: "18", unit: "kg", source_url: "https://ok.example/p", quote: "Weight: 18 kg" },
    { fact: "weight", value: "25", unit: "kg", source_url: "https://ok.example/p", quote: "Weight: 25 kg" },
    { fact: "origin", value: "India", unit: null, source_url: "https://not-in-search.example/", quote: "Made in India" },
  ], new Set(["https://ok.example/p"]), { fetcher, resolver: async () => ["93.184.216.34"] });
  assertEquals(out.length, 2);
  assertEquals(out[0].verified, true);
  assertEquals(out[0].check, "matched-on-page");
  assertEquals(out[1].verified, false);
  assertEquals(out[0].source_domain, "ok.example");
});

Deno.test("tat-facts: not configured without a search key", async () => {
  setup(baseEnv({ GROQ_API_KEY: "k" }));
  try {
    const res = await facts(post({ product: "Sintex tank" }));
    assertEquals(res.status, 503);
    assertEquals((await res.json()).error.code, "not_configured");
  } finally {
    teardown();
  }
});

Deno.test("tat-facts: tavily search -> llm extraction (urls restricted to search results)", async () => {
  setup(
    baseEnv({ GROQ_API_KEY: "k", TAVILY_API_KEY: "t" }),
    async () => chatResponse({ facts: [{ fact: "weight", value: "18", unit: "kg", source_url: "https://invented.example/", quote: "Weight: 18 kg" }] }),
    async () => new Response(JSON.stringify({ results: [{ url: "https://ok.example/p", title: "Spec", raw_content: "Capacity 1000 litres. Weight: 18 kg." }] })),
  );
  try {
    const res = await facts(post({ product: "Sintex tank", category: "water tank" }));
    const j = await res.json();
    assertEquals(res.status, 200);
    assertEquals(j.data.search_provider, "tavily");
    assertEquals(j.data.facts.length, 0); // invented URL dropped
    assertEquals(j.data.sources[0].url, "https://ok.example/p");
  } finally {
    teardown();
  }
});

Deno.test("turnstile: enforced only when secret is set", async () => {
  setup(baseEnv({ GROQ_API_KEY: "k", TURNSTILE_SECRET_KEY: "ts" }), async () => chatResponse(EXPLAIN));
  try {
    const res = await gatecard(post({ task: "explain-like-10", input: { title: "Dew Jar", text: "A jar that harvests water from desert air." } }));
    assertEquals(res.status, 403);
    assertEquals((await res.json()).error.code, "turnstile_failed");
  } finally {
    teardown();
  }
});

Deno.test("rate limit: per-IP limit returns 429 with retry-after", async () => {
  setup(baseEnv({ GROQ_API_KEY: "k" }), async () => chatResponse(EXPLAIN));
  try {
    const body = { task: "explain-like-10", input: { title: "Dew Jar", text: "A jar that harvests water from desert air." } };
    let last: Response | null = null;
    for (let i = 0; i < 9; i++) last = await gatecard(post(body, { "x-forwarded-for": "203.0.113.77" }));
    assertEquals(last!.status, 429);
    assert(Number(last!.headers.get("retry-after")) >= 1);
  } finally {
    teardown();
  }
});
