// Every read/write the dashboard does. In demo mode the same functions return sample data.
import { DEMO, supabase } from "./supabase";
import { demoData } from "./demo";
import type {
  DailyMetric, Measurement, NewMeasurement, SummaryRow, SyncRun, Workout,
} from "./types";

const PAGE = 1000; // Supabase returns at most 1000 rows per request

/** Runs a query page by page until it runs dry. */
async function allRows<T>(
  query: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await query(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    out.push(...(data ?? []));
    if (!data || data.length < PAGE) return out;
  }
}

/** One row per day since `fromDay`. If two WHOOP cycles land on one day, keep the later one. */
export async function getSummary(fromDay: string): Promise<SummaryRow[]> {
  const rows = DEMO
    ? demoData().summary.filter((r) => r.day >= fromDay)
    : await allRows<SummaryRow>((a, b) =>
        supabase().from("daily_summary").select("*").gte("day", fromDay)
          .order("day").order("cycle_id").range(a, b));
  const byDay = new Map<string, SummaryRow>();
  for (const r of rows) byDay.set(r.day, r);
  return [...byDay.values()].map((r) => ({
    ...r,
    recovery_score: num(r.recovery_score),
    hrv_ms: num(r.hrv_ms),
    resting_hr: num(r.resting_hr),
    strain: num(r.strain),
    steps: num(r.steps),
    sleep_performance: num(r.sleep_performance),
    hours_in_bed: num(r.hours_in_bed),
  }));
}

/** Apple Health daily values since `fromDay` for the given metrics. */
export async function getDailyMetrics(fromDay: string, metrics: string[]): Promise<DailyMetric[]> {
  if (DEMO) {
    return demoData().metrics.filter((m) => m.day >= fromDay && metrics.includes(m.metric));
  }
  const rows = await allRows<DailyMetric>((a, b) =>
    supabase().from("daily_metrics").select("day, metric, value, unit")
      .gte("day", fromDay).in("metric", metrics).order("day").range(a, b));
  return rows.map((r) => ({ ...r, value: Number(r.value) }));
}

/** Latest value of each metric (any date), e.g. last weigh-in. */
export async function getLatestMetrics(metrics: string[]): Promise<Record<string, DailyMetric>> {
  const out: Record<string, DailyMetric> = {};
  if (DEMO) {
    for (const m of demoData().metrics) if (metrics.includes(m.metric)) out[m.metric] = m;
    return out;
  }
  await Promise.all(metrics.map(async (metric) => {
    const { data, error } = await supabase().from("daily_metrics")
      .select("day, metric, value, unit").eq("metric", metric)
      .order("day", { ascending: false }).limit(1).maybeSingle();
    if (error) throw new Error(error.message);
    if (data) out[metric] = { ...data, value: Number(data.value) };
  }));
  return out;
}

export async function getWorkouts(limit = 10): Promise<Workout[]> {
  if (DEMO) return demoData().workouts.slice(0, limit);
  const { data, error } = await supabase().from("workouts")
    .select("id, source, sport, start_at, end_at, distance_m, avg_hr, kcal, strain")
    .order("start_at", { ascending: false }).limit(limit);
  if (error) throw new Error(error.message);
  return data ?? [];
}

/** Latest run of each function (whoop-sync, health-ingest), plus the latest successful one. */
export async function getSyncStatus(): Promise<Record<string, { last?: SyncRun; lastOk?: SyncRun }>> {
  const runs = DEMO ? demoData().runs : await (async () => {
    const { data, error } = await supabase().from("sync_runs")
      .select("ran_at, function, ok, details").order("ran_at", { ascending: false }).limit(50);
    if (error) throw new Error(error.message);
    return data ?? [];
  })();
  const out: Record<string, { last?: SyncRun; lastOk?: SyncRun }> = {};
  for (const r of runs) {
    const s = (out[r.function] ??= {});
    s.last ??= r;
    if (r.ok) s.lastOk ??= r;
  }
  return out;
}

// ---------- manual measurements ----------

export async function getMeasurements(limit = 100): Promise<Measurement[]> {
  if (DEMO) return demoData().measurements.slice(0, limit);
  const { data, error } = await supabase().from("measurements")
    .select("id, measured_at, metric, value, unit, note")
    .order("measured_at", { ascending: false }).limit(limit);
  if (error) throw new Error(error.message);
  return (data ?? []).map((m) => ({ ...m, value: Number(m.value) }));
}

export async function addMeasurement(m: NewMeasurement): Promise<Measurement> {
  if (DEMO) {
    const list = demoData().measurements;
    const row = { ...m, id: Math.max(0, ...list.map((x) => x.id)) + 1 };
    list.unshift(row);
    list.sort((a, b) => b.measured_at.localeCompare(a.measured_at));
    return row;
  }
  const { data, error } = await supabase().from("measurements")
    .insert({ ...m, source: "manual" }).select("id, measured_at, metric, value, unit, note").single();
  if (error) throw new Error(error.message);
  return { ...data, value: Number(data.value) };
}

export async function deleteMeasurement(id: number): Promise<void> {
  if (DEMO) {
    const list = demoData().measurements;
    const i = list.findIndex((m) => m.id === id);
    if (i >= 0) list.splice(i, 1);
    return;
  }
  const { error } = await supabase().from("measurements").delete().eq("id", id);
  if (error) throw new Error(error.message);
}

function num(v: unknown): number | null {
  if (v == null) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}
