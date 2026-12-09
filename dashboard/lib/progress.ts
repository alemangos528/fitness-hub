// Streaks and personal records, computed only from real data.
import { addDays, dayOf, today } from "./dates";
import { manualMetric } from "./metrics";
import type { Measurement, Workout } from "./types";

/**
 * Consecutive days a goal was met, counting back from today.
 * `met(day)` returns true (met), false (missed: ends the streak) or null (not in yet / still
 * in progress: skipped, never breaks the streak).
 */
export function streak(met: (day: string) => boolean | null, maxDays = 400): number {
  let n = 0;
  for (let i = 0, d = today(); i < maxDays; i++, d = addDays(d, -1)) {
    const m = met(d);
    if (m === null) continue;
    if (!m) break;
    n++;
  }
  return n;
}

// ---------- Workouts ----------

export const durationMin = (w: Workout) =>
  w.end_at ? (new Date(w.end_at).getTime() - new Date(w.start_at).getTime()) / 60000 : null;

/** Seconds per km, for workouts of at least 1 km. */
export const paceSecPerKm = (w: Workout) => {
  const min = durationMin(w);
  return w.distance_m && w.distance_m >= 1000 && min ? (min * 60) / (w.distance_m / 1000) : null;
};

/**
 * Earned badges per workout id: the all-time best of its sport for distance, pace or strain.
 * Only awarded once you have at least 3 of that sport, so the first sessions don't all "win".
 */
export function workoutRecords(workouts: Workout[]): Map<string, string[]> {
  const bySport = new Map<string, Workout[]>();
  for (const w of workouts) {
    const k = w.sport ?? "Workout";
    if (!bySport.has(k)) bySport.set(k, []);
    bySport.get(k)!.push(w);
  }
  const out = new Map<string, string[]>();
  const award = (w: Workout | undefined, label: string) => {
    if (!w) return;
    out.set(w.id, [...(out.get(w.id) ?? []), label]);
  };
  const best = (list: Workout[], f: (w: Workout) => number | null, lowerIsBetter = false) => {
    let top: Workout | undefined;
    let topV: number | null = null;
    for (const w of list) {
      const v = f(w);
      if (v == null) continue;
      if (topV == null || (lowerIsBetter ? v < topV : v > topV)) { top = w; topV = v; }
    }
    return top;
  };
  for (const list of bySport.values()) {
    if (list.length < 3) continue;
    award(best(list, (w) => w.distance_m), "Longest");
    award(best(list, paceSecPerKm, true), "Fastest pace");
    award(best(list, (w) => w.strain), "Top strain");
  }
  return out;
}

// ---------- Manual measurements ----------

/** Best entry for a measurement, by its "better" direction. null if direction is neutral. */
export function bestMeasurement(list: Measurement[], metric: string): Measurement | null {
  const def = manualMetric(metric);
  if (def.better === "neither") return null;
  let top: Measurement | null = null;
  for (const m of list) {
    if (m.metric !== metric) continue;
    if (!top || (def.better === "up" ? m.value > top.value : m.value < top.value)) top = m;
  }
  return top;
}

/** Workouts in the current calendar month (TZ). */
export function thisMonth(workouts: Workout[]): Workout[] {
  const month = today().slice(0, 7);
  return workouts.filter((w) => dayOf(w.start_at).slice(0, 7) === month);
}
