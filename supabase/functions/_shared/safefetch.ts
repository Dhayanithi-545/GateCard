// SSRF-safe page fetch used to re-check that a quoted fact really appears on its source page.
// - http/https only, default ports only, no credentials in the URL
// - blocks localhost/internal names and private, loopback, link-local, CGNAT,
//   multicast and reserved IPv4/IPv6 ranges, both for IP literals and for the
//   host's DNS answers (when the runtime allows DNS lookups)
// - redirects are followed manually (max 3) and every hop is re-checked
// - timeout and response-size cap; only text-like content types are read

export type SafeFetchResult =
  | { ok: true; url: string; text: string; contentType: string }
  | { ok: false; reason: "blocked-url" | "fetch-failed" | "unsupported-content" | "too-large" };

const BLOCKED_SUFFIXES = [".localhost", ".local", ".internal", ".lan", ".home.arpa", ".intranet", ".corp"];

function ipv4ToInt(ip: string): number | null {
  const m = ip.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!m) return null;
  const p = m.slice(1).map(Number);
  if (p.some((x) => x > 255)) return null;
  return ((p[0] << 24) >>> 0) + (p[1] << 16) + (p[2] << 8) + p[3];
}

const V4_BLOCKS: [string, number][] = [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16],
  ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.88.99.0", 24], ["192.168.0.0", 16],
  ["198.18.0.0", 15], ["198.51.100.0", 24], ["203.0.113.0", 24], ["224.0.0.0", 4], ["240.0.0.0", 4],
];

export function isPrivateIPv4(ip: string): boolean {
  const n = ipv4ToInt(ip);
  if (n === null) return false;
  return V4_BLOCKS.some(([base, bits]) => {
    const b = ipv4ToInt(base)!;
    const mask = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0;
    return ((n & mask) >>> 0) === ((b & mask) >>> 0);
  });
}

function expandIPv6(ip: string): number[] | null {
  let s = ip.toLowerCase();
  if (s.startsWith("[") && s.endsWith("]")) s = s.slice(1, -1);
  const zone = s.indexOf("%");
  if (zone >= 0) s = s.slice(0, zone);
  // Embedded IPv4 tail (e.g. ::ffff:127.0.0.1)
  const v4 = s.match(/(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})$/);
  if (v4) {
    const n = ipv4ToInt(v4[1]);
    if (n === null) return null;
    s = s.slice(0, -v4[1].length) + `${(n >>> 16).toString(16)}:${(n & 0xffff).toString(16)}`;
  }
  const halves = s.split("::");
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(":") : [];
  const tail = halves.length === 2 && halves[1] ? halves[1].split(":") : [];
  const fill = halves.length === 2 ? 8 - head.length - tail.length : 0;
  if (fill < 0) return null;
  const parts = [...head, ...Array(fill).fill("0"), ...tail];
  if (parts.length !== 8) return null;
  const nums = parts.map((p) => (/^[0-9a-f]{1,4}$/.test(p) ? parseInt(p, 16) : NaN));
  return nums.some(Number.isNaN) ? null : nums;
}

export function isPrivateIPv6(ip: string): boolean {
  const w = expandIPv6(ip);
  if (!w) return false;
  const allZeroUpTo = (n: number) => w.slice(0, n).every((x) => x === 0);
  if (allZeroUpTo(8)) return true; // ::
  if (allZeroUpTo(7) && w[7] === 1) return true; // ::1
  const v4of = (hi: number, lo: number) => `${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`;
  if (allZeroUpTo(5) && w[5] === 0xffff) return true; // IPv4-mapped: never fetch directly
  if (w[0] === 0x64 && w[1] === 0xff9b) return isPrivateIPv4(v4of(w[6], w[7]));
  if ((w[0] & 0xfe00) === 0xfc00) return true; // fc00::/7 unique local
  if ((w[0] & 0xffc0) === 0xfe80) return true; // fe80::/10 link-local
  if ((w[0] & 0xff00) === 0xff00) return true; // multicast
  if (w[0] === 0x2001 && w[1] === 0x0db8) return true; // documentation
  return false;
}

export function isIpLiteral(host: string): boolean {
  return ipv4ToInt(host) !== null || host.includes(":");
}

/** Static URL checks (no DNS). Returns the parsed URL or null if blocked. */
export function checkUrl(raw: string): URL | null {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return null;
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") return null;
  if (u.username || u.password) return null;
  if (u.port && !((u.protocol === "http:" && u.port === "80") || (u.protocol === "https:" && u.port === "443"))) return null;
  const host = u.hostname.toLowerCase().replace(/\.$/, "");
  if (!host || host === "localhost" || BLOCKED_SUFFIXES.some((s) => host.endsWith(s))) return null;
  if (host === "metadata" || host === "metadata.google.internal") return null;
  const bare = host.startsWith("[") ? host.slice(1, -1) : host;
  if (ipv4ToInt(bare) !== null) return isPrivateIPv4(bare) ? null : u;
  if (bare.includes(":")) return isPrivateIPv6(bare) ? null : u;
  if (!host.includes(".")) return null; // single-label names resolve inside networks
  return u;
}

export type Resolver = (host: string) => Promise<string[] | null>;

/** DNS check via Deno.resolveDns when available; null means "could not resolve here". */
export const denoResolver: Resolver = async (host) => {
  // deno-lint-ignore no-explicit-any
  const resolve = (Deno as any).resolveDns as undefined | ((h: string, t: string, o?: unknown) => Promise<string[]>);
  if (typeof resolve !== "function") return null;
  const out: string[] = [];
  let anyOk = false;
  for (const t of ["A", "AAAA"]) {
    try {
      out.push(...await resolve(host, t, { signal: AbortSignal.timeout(2000) }));
      anyOk = true;
    } catch { /* NXDOMAIN for one family is normal */ }
  }
  return anyOk ? out : null;
};

export type SafeFetchOptions = {
  timeoutMs?: number;
  maxBytes?: number;
  maxRedirects?: number;
  fetcher?: typeof fetch;
  resolver?: Resolver;
};

export function htmlToText(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<br\s*\/?>|<\/(p|div|li|tr|h\d)>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&#8377;|&#x20b9;/gi, "₹")
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Math.min(Number(d), 0x10ffff)))
    .replace(/[ \t\r\f\v]+/g, " ")
    .replace(/\n\s+/g, "\n")
    .trim();
}

export async function safeFetchText(raw: string, opts: SafeFetchOptions = {}): Promise<SafeFetchResult> {
  const { timeoutMs = 8000, maxBytes = 1_500_000, maxRedirects = 3, fetcher = fetch, resolver = denoResolver } = opts;
  let current = raw;
  const deadline = AbortSignal.timeout(timeoutMs);
  for (let hop = 0; hop <= maxRedirects; hop++) {
    const u = checkUrl(current);
    if (!u) return { ok: false, reason: "blocked-url" };
    if (!isIpLiteral(u.hostname)) {
      const addrs = await resolver(u.hostname);
      if (addrs && addrs.some((a) => isPrivateIPv4(a) || isPrivateIPv6(a))) return { ok: false, reason: "blocked-url" };
    }
    let res: Response;
    try {
      res = await fetcher(u.toString(), {
        method: "GET",
        redirect: "manual",
        signal: deadline,
        headers: {
          "User-Agent": "Mozilla/5.0 (compatible; FactCheckBot/1.0; +https://dhayanithi-545.github.io/tellaboutthis/)",
          "Accept": "text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.1",
          "Accept-Language": "en-IN,en;q=0.8",
        },
      });
    } catch {
      return { ok: false, reason: "fetch-failed" };
    }
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get("location");
      await res.body?.cancel().catch(() => {});
      if (!loc) return { ok: false, reason: "fetch-failed" };
      current = new URL(loc, u).toString();
      continue;
    }
    if (!res.ok) {
      await res.body?.cancel().catch(() => {});
      return { ok: false, reason: "fetch-failed" };
    }
    const ctype = (res.headers.get("content-type") ?? "").toLowerCase();
    if (ctype && !/(text\/html|text\/plain|application\/xhtml|application\/json|text\/xml|application\/xml)/.test(ctype)) {
      await res.body?.cancel().catch(() => {});
      return { ok: false, reason: "unsupported-content" };
    }
    const len = Number(res.headers.get("content-length") ?? "0");
    if (len > maxBytes) {
      await res.body?.cancel().catch(() => {});
      return { ok: false, reason: "too-large" };
    }
    if (!res.body) return { ok: false, reason: "fetch-failed" };
    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.byteLength;
        if (total > maxBytes) {
          // Keep what we have: the first 1.5 MB is enough to check a quote.
          await reader.cancel().catch(() => {});
          break;
        }
        chunks.push(value);
      }
    } catch {
      return { ok: false, reason: "fetch-failed" };
    }
    const buf = new Uint8Array(chunks.reduce((a, c) => a + c.byteLength, 0));
    let off = 0;
    for (const c of chunks) {
      buf.set(c, off);
      off += c.byteLength;
    }
    const body = new TextDecoder("utf-8", { fatal: false }).decode(buf);
    const text = ctype.includes("html") || /^\s*</.test(body) ? htmlToText(body) : body;
    return { ok: true, url: u.toString(), text, contentType: ctype };
  }
  return { ok: false, reason: "fetch-failed" };
}
