// Pure helpers that decide whether a fact's quote and value appear on a page.

const LAKH = 1e5;
const CRORE = 1e7;

export function normText(s: string): string {
  return s
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[‘’‚‛′]/g, "'")
    .replace(/[“”„″]/g, '"')
    .replace(/[‐-―−]/g, "-")
    .replace(/\s+/g, " ")
    .trim();
}

/** Parse one number written like "1,299", "1,29,999.50", "₹1.3 lakh", "2.5 crore", "12k". */
export function parseNumberLoose(s: string): number | null {
  const t = normText(s).replace(/rs\.?|inr|₹/g, " ").trim();
  const m = t.match(/(-?\d[\d,]*(?:\.\d+)?)(?:\s*(lakhs|lakh|lac|crores|crore|cr|k|thousand|million|mn|billion|bn)(?![a-z]))?/);
  if (!m) return null;
  const base = Number(m[1].replace(/,/g, ""));
  if (!Number.isFinite(base)) return null;
  const mult: Record<string, number> = {
    lakh: LAKH, lac: LAKH, lakhs: LAKH, crore: CRORE, crores: CRORE, cr: CRORE,
    k: 1e3, thousand: 1e3, million: 1e6, mn: 1e6, billion: 1e9, bn: 1e9,
  };
  return base * (m[2] ? mult[m[2]] : 1);
}

/** All numbers mentioned in a text (with lakh/crore multipliers applied). */
export function numbersIn(text: string): number[] {
  const out: number[] = [];
  const re = /(?:₹|rs\.?\s*|inr\s*)?(\d[\d,]*(?:\.\d+)?)(?:\s*(lakhs|lakh|lac|crores|crore|cr|k|thousand|million|mn|billion|bn)(?![a-z]))?/gi;
  for (const m of normText(text).matchAll(re)) {
    const n = parseNumberLoose(m[0]);
    if (n !== null) out.push(n);
    const plain = Number(m[1].replace(/,/g, ""));
    if (Number.isFinite(plain) && plain !== n) out.push(plain);
  }
  return out;
}

export function numberAppears(text: string, value: number, relTol = 0.005): boolean {
  return numbersIn(text).some((n) => (value === 0 ? n === 0 : Math.abs(n - value) / Math.abs(value) <= relTol));
}

function words(s: string): string[] {
  return normText(s).replace(/[^\p{L}\p{N}.%₹\- ]+/gu, " ").split(" ").filter(Boolean);
}

/**
 * True if the quote appears on the page: exact (normalised) substring, or a
 * contiguous run covering at least 70% of the quote's words (min 6 words) to
 * tolerate ellipses and markup differences.
 */
export function quoteAppears(page: string, quote: string): boolean {
  const q = normText(quote).replace(/^["'\s]+|["'\s]+$/g, "");
  if (q.length < 8) return false;
  const p = normText(page);
  if (p.includes(q)) return true;
  const qw = words(q);
  const pw = " " + words(p).join(" ") + " ";
  if (qw.length < 6) return pw.includes(" " + qw.join(" ") + " ");
  const need = Math.max(6, Math.ceil(qw.length * 0.7));
  for (let len = qw.length; len >= need; len--) {
    for (let i = 0; i + len <= qw.length; i++) {
      if (pw.includes(" " + qw.slice(i, i + len).join(" ") + " ")) return true;
    }
  }
  return false;
}

/** A fact is verified when its quote is on the page and, if numeric, its value is in the quote or on the page. */
export function factVerified(page: string, fact: { value: string; quote: string }): boolean {
  if (!quoteAppears(page, fact.quote)) return false;
  const n = parseNumberLoose(fact.value);
  if (n === null) {
    const val = normText(fact.value);
    return val.length > 0 && (normText(fact.quote).includes(val) || normText(page).includes(val));
  }
  return numberAppears(fact.quote, n) || numberAppears(page, n);
}
