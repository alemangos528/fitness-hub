// All "days" are calendar days in the owner's timezone, matching the database view.
export const TZ = "America/Monterrey";

const dayFmt = new Intl.DateTimeFormat("en-CA", {
  timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit",
});

/** yyyy-mm-dd for a moment, in TZ. */
export function dayOf(d: Date | string | number): string {
  return dayFmt.format(new Date(d));
}

export function today(): string {
  return dayOf(Date.now());
}

/** Adds n days to a yyyy-mm-dd string (pure calendar math, no timezone drift). */
export function addDays(day: string, n: number): string {
  const [y, m, d] = day.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return t.toISOString().slice(0, 10);
}

/** Every day from `from` to `to`, inclusive. */
export function daysBetween(from: string, to: string): string[] {
  const out: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d);
  return out;
}

const shortFmt = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const longFmt = new Intl.DateTimeFormat("en-US", {
  weekday: "short", month: "short", day: "numeric", timeZone: "UTC",
});

const asUtc = (day: string) => new Date(day + "T00:00:00Z");
export const shortDay = (day: string) => shortFmt.format(asUtc(day));
const monthYearFmt = new Intl.DateTimeFormat("en-US", { month: "short", year: "numeric", timeZone: "UTC" });
export const monthYear = (day: string) => monthYearFmt.format(asUtc(day));
export const longDay = (day: string) => longFmt.format(asUtc(day));

/** "today", "yesterday" or "Mon, Dec 8". */
export function relativeDay(day: string): string {
  const t = today();
  if (day === t) return "today";
  if (day === addDays(t, -1)) return "yesterday";
  return longDay(day);
}

/** "5 min ago", "3 h ago", "2 days ago". */
export function ago(iso: string): string {
  const mins = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (mins < 60) return `${mins} min ago`;
  const h = Math.round(mins / 60);
  if (h < 48) return `${h} h ago`;
  return `${Math.round(h / 24)} days ago`;
}
