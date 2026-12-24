// Web search and shopping providers, each optional and key-rotated.
//   web search: Tavily (TAVILY_API_KEY) -> Serper (SERPER_API_KEY)
//   shopping:   Serper /shopping gl=in (SERPER_API_KEY) -> SerpApi google_shopping (SERPAPI_KEY)

import { keyPool } from "./env.ts";
import { ProviderError } from "./errors.ts";
import { log, withKeyRotation } from "./llm.ts";

export type WebResult = { url: string; title: string; content: string };
export type ShoppingOffer = { title: string; priceText: string; price: number | null; source: string; link: string };

let searchFetch: typeof fetch = (...a) => fetch(...a);
export function setSearchFetchForTests(f: typeof fetch | null): void {
  searchFetch = f ?? ((...a) => fetch(...a));
}

async function call(provider: string, url: string, init: RequestInit, timeoutMs = 10_000): Promise<unknown> {
  let res: Response;
  try {
    res = await searchFetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
  } catch (e) {
    const n = (e as Error)?.name;
    throw new ProviderError(provider, n === "TimeoutError" || n === "AbortError" ? "timeout" : "network", "request failed");
  }
  if (!res.ok) {
    await res.body?.cancel().catch(() => {});
    if (res.status === 429) throw new ProviderError(provider, "rate_limited", "rate limited", Number(res.headers.get("retry-after")) || undefined);
    // Out-of-credit responses vary (400/402/403): treat as auth so the next key is tried.
    if (res.status === 401 || res.status === 402 || res.status === 403) throw new ProviderError(provider, "auth", `auth/credit failure (${res.status})`);
    throw new ProviderError(provider, res.status >= 500 ? "server" : "bad_request", `status ${res.status}`);
  }
  try {
    return await res.json();
  } catch {
    throw new ProviderError(provider, "invalid_output", "non-JSON");
  }
}

export function searchConfigured(): { tavily: boolean; serper: boolean; serpapi: boolean } {
  return {
    tavily: keyPool("TAVILY_API_KEY").length > 0,
    serper: keyPool("SERPER_API_KEY").length > 0,
    serpapi: keyPool("SERPAPI_KEY").length > 0,
  };
}

function httpsOnly(u: unknown): string | null {
  if (typeof u !== "string") return null;
  try {
    const p = new URL(u);
    return p.protocol === "https:" || p.protocol === "http:" ? p.toString() : null;
  } catch {
    return null;
  }
}

async function tavily(query: string, max: number): Promise<WebResult[]> {
  return await withKeyRotation("TAVILY_API_KEY", keyPool("TAVILY_API_KEY"), async (key) => {
    const json = await call("tavily", "https://api.tavily.com/search", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ query, search_depth: "basic", max_results: max, include_raw_content: true, include_answer: false }),
    });
    const results = (json as { results?: { url?: string; title?: string; content?: string; raw_content?: string }[] }).results ?? [];
    return results
      .map((r) => ({ url: httpsOnly(r.url) ?? "", title: String(r.title ?? "").slice(0, 200), content: String(r.raw_content || r.content || "").slice(0, 4000) }))
      .filter((r) => r.url);
  });
}

async function serperWeb(query: string, max: number): Promise<WebResult[]> {
  return await withKeyRotation("SERPER_API_KEY", keyPool("SERPER_API_KEY"), async (key) => {
    const json = await call("serper", "https://google.serper.dev/search", {
      method: "POST",
      headers: { "X-API-KEY": key, "Content-Type": "application/json" },
      body: JSON.stringify({ q: query, gl: "in", hl: "en", num: Math.min(10, max) }),
    });
    const organic = (json as { organic?: { link?: string; title?: string; snippet?: string }[] }).organic ?? [];
    return organic
      .map((r) => ({ url: httpsOnly(r.link) ?? "", title: String(r.title ?? "").slice(0, 200), content: String(r.snippet ?? "").slice(0, 1000) }))
      .filter((r) => r.url)
      .slice(0, max);
  });
}

/** Web search with provider fallback. Returns [] with provider null when none is available. */
export async function webSearch(query: string, max = 5): Promise<{ results: WebResult[]; provider: "tavily" | "serper" | null }> {
  const cfg = searchConfigured();
  if (cfg.tavily) {
    try {
      const r = await tavily(query, max);
      if (r.length) return { results: r, provider: "tavily" };
    } catch (e) {
      log({ evt: "search_fail", provider: "tavily", kind: (e as ProviderError).kind ?? "error" });
    }
  }
  if (cfg.serper) {
    try {
      const r = await serperWeb(query, max);
      return { results: r, provider: "serper" };
    } catch (e) {
      log({ evt: "search_fail", provider: "serper", kind: (e as ProviderError).kind ?? "error" });
    }
  }
  return { results: [], provider: null };
}

// ---------------------------------------------------------------- shopping

/** Parse an Indian price string such as "₹1,29,999.00" or "Rs. 499". Non-INR currencies return null. */
export function parseInr(text: unknown): number | null {
  if (typeof text === "number") return Number.isFinite(text) && text > 0 ? text : null;
  if (typeof text !== "string") return null;
  const t = text.trim();
  if (/[$€£¥]|usd|eur|gbp/i.test(t)) return null;
  const m = t.replace(/\s/g, "").match(/(?:₹|rs\.?|inr)?(\d[\d,]*(?:\.\d{1,2})?)/i);
  if (!m) return null;
  const n = Number(m[1].replace(/,/g, ""));
  return Number.isFinite(n) && n > 0 ? n : null;
}

async function serperShopping(query: string): Promise<ShoppingOffer[]> {
  return await withKeyRotation("SERPER_API_KEY", keyPool("SERPER_API_KEY"), async (key) => {
    const json = await call("serper", "https://google.serper.dev/shopping", {
      method: "POST",
      headers: { "X-API-KEY": key, "Content-Type": "application/json" },
      body: JSON.stringify({ q: query, gl: "in", hl: "en" }),
    });
    const items = (json as { shopping?: { title?: string; price?: string; source?: string; link?: string }[] }).shopping ?? [];
    return items.map((i) => ({
      title: String(i.title ?? "").slice(0, 200),
      priceText: String(i.price ?? ""),
      price: parseInr(i.price),
      source: String(i.source ?? "").slice(0, 80),
      link: httpsOnly(i.link) ?? "",
    }));
  });
}

async function serpapiShopping(query: string): Promise<ShoppingOffer[]> {
  return await withKeyRotation("SERPAPI_KEY", keyPool("SERPAPI_KEY"), async (key) => {
    const qs = new URLSearchParams({ engine: "google_shopping", q: query, gl: "in", hl: "en", google_domain: "google.co.in", location: "India", api_key: key });
    const json = await call("serpapi", `https://serpapi.com/search.json?${qs}`, { method: "GET" }, 15_000);
    const items = (json as { shopping_results?: { title?: string; price?: string; extracted_price?: number; source?: string; product_link?: string; link?: string }[] }).shopping_results ?? [];
    return items.map((i) => ({
      title: String(i.title ?? "").slice(0, 200),
      priceText: String(i.price ?? ""),
      price: /[$€£]/.test(String(i.price ?? "")) ? null : (typeof i.extracted_price === "number" ? i.extracted_price : parseInr(i.price)),
      source: String(i.source ?? "").slice(0, 80),
      link: httpsOnly(i.link ?? i.product_link) ?? "",
    }));
  });
}

export async function shoppingSearch(query: string): Promise<{ offers: ShoppingOffer[]; provider: "serper" | "serpapi" | null }> {
  const cfg = searchConfigured();
  if (cfg.serper) {
    try {
      const o = await serperShopping(query);
      if (o.length) return { offers: o, provider: "serper" };
    } catch (e) {
      log({ evt: "shopping_fail", provider: "serper", kind: (e as ProviderError).kind ?? "error" });
    }
  }
  if (cfg.serpapi) {
    try {
      return { offers: await serpapiShopping(query), provider: "serpapi" };
    } catch (e) {
      log({ evt: "shopping_fail", provider: "serpapi", kind: (e as ProviderError).kind ?? "error" });
    }
  }
  return { offers: [], provider: null };
}
