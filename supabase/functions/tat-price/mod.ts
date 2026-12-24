// tat-price (Tell About This): live Indian shopping prices (Google Shopping via
// Serper, falling back to SerpApi). Not AI: figures come from merchant listings.
// Cached for 24 h only; raw provider responses are never stored.

import { createHandler } from "../_shared/handler.ts";
import { HttpError } from "../_shared/errors.ts";
import * as v from "../_shared/validate.ts";
import { cacheGet, cachePut, TTL } from "../_shared/cache.ts";
import { normaliseQuery } from "../_shared/crypto.ts";
import { envInt } from "../_shared/env.ts";
import { perMinute } from "../_shared/ratelimit.ts";
import { searchConfigured, shoppingSearch } from "../_shared/search.ts";
import { priceSummary } from "../_shared/stats.ts";

export const InputSchema = v.object({ query: v.string({ min: 2, max: 200 }) });

const offer = v.object({ title: v.string({ max: 200 }), price: v.number({ min: 0 }), source: v.string({ max: 80 }), link: v.string({ max: 2000 }) });

export const OutputSchema = v.object({
  query: v.string({ max: 200 }),
  low: v.nullable(v.number({ min: 0 })),
  median: v.nullable(v.number({ min: 0 })),
  high: v.nullable(v.number({ min: 0 })),
  currency: v.enumOf(["INR"] as const),
  offers: v.array(offer, { max: 10 }),
  offers_considered: v.number({ min: 0, int: true }),
  outliers_dropped: v.number({ min: 0, int: true }),
  source: v.nullable(v.enumOf(["serper", "serpapi"] as const)),
  fetched_at: v.string({ max: 40 }),
}, { strict: false });

export type PriceResult = v.Infer<typeof OutputSchema>;

export function buildPriceResult(query: string, offers: { title: string; price: number | null; source: string; link: string }[], source: "serper" | "serpapi" | null, now = new Date()): PriceResult {
  const valid = offers.filter((o): o is typeof o & { price: number } => typeof o.price === "number" && o.price > 0 && Boolean(o.link));
  const summary = priceSummary(valid.map((o) => o.price));
  const keptSet = summary ? new Set(summary.kept) : new Set<number>();
  const kept = valid.filter((o) => keptSet.has(o.price)).sort((a, b) => a.price - b.price);
  return {
    query,
    low: summary?.low ?? null,
    median: summary?.median ?? null,
    high: summary?.high ?? null,
    currency: "INR",
    offers: kept.slice(0, 10).map((o) => ({ title: o.title, price: o.price, source: o.source, link: o.link })),
    offers_considered: valid.length,
    outliers_dropped: valid.length - kept.length,
    source,
    fetched_at: now.toISOString(),
  };
}

export const handler = createHandler({
  name: "tat-price",
  maxBodyBytes: 4096,
  timeoutMs: 30_000,
  perIp: perMinute(envInt("TAT_PRICE_PER_MIN", 6), envInt("TAT_PRICE_BURST", 6)),
  dailyBudget: envInt("TAT_PRICE_DAILY_BUDGET", 60),
  input: InputSchema,
  output: OutputSchema,
  health: () => {
    const c = searchConfigured();
    return { serper: c.serper, serpapi: c.serpapi };
  },
  async run({ query }, ctx) {
    const q = normaliseQuery(query);
    if (!q) throw new HttpError("bad_request", "query has no letters or digits.");
    const hit = await cacheGet<PriceResult>("tat_price", q);
    if (hit && OutputSchema.parse(hit).ok) return { data: hit, cached: true, aiGenerated: false, provider: hit.source };
    const cfg = searchConfigured();
    if (!cfg.serper && !cfg.serpapi) throw new HttpError("not_configured", "Live prices are not configured on the server yet.");
    await ctx.chargeBudget();
    const { offers, provider } = await shoppingSearch(query);
    if (!provider) throw new HttpError("upstream_unavailable", "Price providers are unavailable or out of free quota. Try again later.", 300);
    const data = buildPriceResult(query, offers, provider);
    if (data.offers.length) await cachePut("tat_price", q, data, TTL.day);
    return { data, aiGenerated: false, provider, extraMeta: { label: "Live listings", disclaimer: "Prices from Google Shopping listings at fetch time; check the merchant page." } };
  },
});
