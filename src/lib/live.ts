// Live, keyless external lookups. Both APIs send Access-Control-Allow-Origin: *
// (checked 2026-12-24). OpenAlex meters usage per IP (a small daily budget
// without a key), so results are cached in sessionStorage and only fetched
// when the panel is visible. Nothing is sent but the card's public concept terms.

export interface LiveWork { id: string; title: string; year?: number; venue?: string; url: string; query?: string }
export interface WikiSummary { title: string; extract: string; url: string }

const TIMEOUT = 7000;
const isHttps = (u: unknown): u is string => typeof u === 'string' && /^https:\/\//.test(u);

function cacheGet<T>(key: string): T | null {
  try { const v = sessionStorage.getItem(key); return v ? (JSON.parse(v) as T) : null; } catch { return null; }
}
function cacheSet(key: string, v: unknown) {
  try { sessionStorage.setItem(key, JSON.stringify(v)); } catch { /* storage full or blocked */ }
}

async function getJson(url: string): Promise<unknown> {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), TIMEOUT);
  try {
    const res = await fetch(url, { signal: ctl.signal, credentials: 'omit', referrerPolicy: 'no-referrer', headers: { Accept: 'application/json' } });
    if (!res.ok) throw new Error(String(res.status));
    return await res.json();
  } finally {
    clearTimeout(t);
  }
}

export function parseOpenAlex(data: unknown, query: string): LiveWork[] {
  const results = (data as { results?: unknown[] })?.results;
  if (!Array.isArray(results)) return [];
  return results.flatMap((r) => {
    const o = r as Record<string, unknown>;
    const title = typeof o.display_name === 'string' ? o.display_name.slice(0, 300) : '';
    const id = typeof o.id === 'string' ? o.id : '';
    if (!title || !isHttps(id)) return [];
    const doi = isHttps(o.doi) ? o.doi : undefined;
    const loc = o.primary_location as { source?: { display_name?: unknown } } | null;
    const venue = typeof loc?.source?.display_name === 'string' ? loc.source.display_name.slice(0, 160) : undefined;
    return [{ id, title, year: typeof o.publication_year === 'number' ? o.publication_year : undefined, venue, url: doi ?? id, query }];
  });
}

export async function fetchOpenAlex(concepts: string[]): Promise<LiveWork[]> {
  const terms = concepts.filter(Boolean).slice(0, 2);
  if (!terms.length) return [];
  const key = `gc-oa:${terms.join('|')}`;
  const hit = cacheGet<LiveWork[]>(key);
  if (hit) return hit;
  const lists = await Promise.all(terms.map(async (q) => {
    const url = `https://api.openalex.org/works?search=${encodeURIComponent(q)}&per_page=4&select=id,display_name,publication_year,doi,primary_location&sort=relevance_score:desc`;
    return parseOpenAlex(await getJson(url), q);
  }));
  const seen = new Set<string>();
  const out = lists.flat().filter((w) => (seen.has(w.id) ? false : (seen.add(w.id), true))).slice(0, 8);
  cacheSet(key, out);
  return out;
}

export function parseWikiSummary(data: unknown): WikiSummary | null {
  const o = data as Record<string, unknown>;
  if (!o || o.type === 'disambiguation') return null;
  const title = typeof o.title === 'string' ? o.title : '';
  const extract = typeof o.extract === 'string' ? o.extract.slice(0, 700) : '';
  const url = (o.content_urls as { desktop?: { page?: unknown } } | undefined)?.desktop?.page;
  if (!title || !extract || !isHttps(url) || !/^https:\/\/en\.wikipedia\.org\//.test(url)) return null;
  return { title, extract, url };
}

export async function fetchWikipedia(titles: string[]): Promise<WikiSummary[]> {
  const list = titles.filter(Boolean).slice(0, 3);
  if (!list.length) return [];
  const key = `gc-wp:${list.join('|')}`;
  const hit = cacheGet<WikiSummary[]>(key);
  if (hit) return hit;
  const out = (await Promise.all(list.map(async (t) => {
    try {
      return parseWikiSummary(await getJson(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(t.replace(/ /g, '_'))}`));
    } catch { return null; }
  }))).filter((x): x is WikiSummary => !!x);
  cacheSet(key, out);
  return out;
}
