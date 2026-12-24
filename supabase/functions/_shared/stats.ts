// Price statistics with outlier removal (pure, unit-tested).

export function median(sorted: number[]): number {
  const n = sorted.length;
  if (!n) return NaN;
  const mid = Math.floor(n / 2);
  return n % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function quantile(sorted: number[], q: number): number {
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

/**
 * Drop outliers: first anything outside [median/5, median*5] (accessories, bulk
 * lots), then Tukey "far out" fences (3 x IQR) when there are at least 8 prices.
 */
export function dropOutliers(prices: number[]): number[] {
  const s = prices.filter((p) => Number.isFinite(p) && p > 0).sort((a, b) => a - b);
  if (s.length < 3) return s;
  const m = median(s);
  let kept = s.filter((p) => p >= m / 5 && p <= m * 5);
  if (kept.length >= 8) {
    const q1 = quantile(kept, 0.25);
    const q3 = quantile(kept, 0.75);
    const iqr = q3 - q1;
    kept = kept.filter((p) => p >= q1 - 3 * iqr && p <= q3 + 3 * iqr);
  }
  return kept;
}

export function priceSummary(prices: number[]): { low: number; median: number; high: number; kept: number[] } | null {
  const kept = dropOutliers(prices);
  if (!kept.length) return null;
  const r = (x: number) => Math.round(x * 100) / 100;
  return { low: r(kept[0]), median: r(median(kept)), high: r(kept[kept.length - 1]), kept };
}
