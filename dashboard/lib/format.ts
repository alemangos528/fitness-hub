const cache = new Map<number, Intl.NumberFormat>();
function nf(decimals: number) {
  let f = cache.get(decimals);
  if (!f) {
    f = new Intl.NumberFormat("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
    cache.set(decimals, f);
  }
  return f;
}

/** 9512 → "9,512"; 72.44 (1 decimal) → "72.4"; null → "–". */
export function fmt(v: number | null | undefined, decimals = 0): string {
  return v == null ? "–" : nf(decimals).format(v);
}

/** Axis ticks: in full under 10,000, compact above (12K). */
export function fmtTick(v: number, decimals = 0): string {
  if (Math.abs(v) >= 10_000) return `${nf(0).format(v / 1000)}K`;
  return nf(decimals).format(v);
}

/** 222 → "3:42". */
export function fmtDuration(seconds: number): string {
  const s = Math.round(seconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

/** "3:42", "1:02:05" or "222" → seconds. null if it doesn't parse. */
export function parseDuration(text: string): number | null {
  const parts = text.trim().split(":");
  if (!parts.length || parts.length > 3 || parts.some((p) => !/^\d+(\.\d+)?$/.test(p))) return null;
  return parts.map(Number).reduce((acc, p) => acc * 60 + p, 0);
}

export function mean(values: (number | null)[]): number | null {
  const v = values.filter((x): x is number => x != null);
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
}

/**
 * Trailing rolling mean: each day averages the `window` days ending on it, using the days that
 * have a value. Needs at least `minCount` of them, so a lone reading after a gap doesn't pose as
 * an average. Pass `window - 1` days of lead-in before your range so its first days are complete.
 */
export function rollingMean(values: (number | null)[], window = 7, minCount = 3): (number | null)[] {
  return values.map((_, i) => {
    let sum = 0, n = 0;
    for (let j = Math.max(0, i - window + 1); j <= i; j++) {
      const v = values[j];
      if (v != null) { sum += v; n++; }
    }
    return n >= Math.min(minCount, window) ? sum / n : null;
  });
}
