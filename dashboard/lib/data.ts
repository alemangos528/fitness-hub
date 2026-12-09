// Every read/write the dashboard does. In demo mode the same functions return sample data,
// and ?state=loading|empty|error forces that state so every screen's states can be checked.
import { DEMO, supabase } from "./supabase";
import { demoData } from "./demo";
import type {
  DailyMetric, Goals, Measurement, NewMeasurement, NewWorkout, SummaryRow, SyncRun, Workout,
} from "./types";

const PAGE = 1000; // Supabase returns at most 1000 rows per request

type DemoState = "loading" | "empty" | "error" | null;
function demoState(): DemoState {
  if (!DEMO || typeof window === "undefined") return null;
  const s = new URLSearchParams(window.location.search).get("state");
  return s === "loading" || s === "empty" || s === "error" ? s : null;
}

/** Demo-mode answer, honouring a forced state. */
async function demo<T>(full: () => T, empty: T): Promise<T> {
  const s = demoState();
  if (s === "loading") return new Promise<T>(() => {});
  if (s === "error") throw new Error("Sample error: the server couldn't be reached.");
  await new Promise((r) => setTimeout(r, 150));   // feel a little like a network
  return s === "empty" ? empty : full();
}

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

function num(v: unknown): number | null {
  if (v == null) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

// ---------- WHOOP daily summary ----------

/** One row per day since `fromDay`. If two WHOOP cycles land on one day, keep the later one. */
export async function getSummary(fromDay: string): Promise<SummaryRow[]> {
  const rows = DEMO
    ? await demo(() => demoData().summary.filter((r) => r.day >= fromDay), [])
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

// ---------- Apple Health ----------

/** Apple Health daily values since `fromDay` for the given metrics. */
export async function getDailyMetrics(fromDay: string, metrics: string[]): Promise<DailyMetric[]> {
  if (DEMO) {
    return demo(() => demoData().metrics.filter((m) => m.day >= fromDay && metrics.includes(m.metric)), []);
  }
  const rows = await allRows<DailyMetric>((a, b) =>
    supabase().from("daily_metrics").select("day, metric, value, unit")
      .gte("day", fromDay).in("metric", metrics).order("day").range(a, b));
  return rows.map((r) => ({ ...r, value: Number(r.value) }));
}

/** Latest value of each metric (any date), e.g. last weigh-in. */
export async function getLatestMetrics(metrics: string[]): Promise<Record<string, DailyMetric>> {
  if (DEMO) {
    return demo(() => {
      const out: Record<string, DailyMetric> = {};
      for (const m of demoData().metrics) if (metrics.includes(m.metric)) out[m.metric] = m;
      return out;
    }, {});
  }
  const out: Record<string, DailyMetric> = {};
  await Promise.all(metrics.map(async (metric) => {
    const { data, error } = await supabase().from("daily_metrics")
      .select("day, metric, value, unit").eq("metric", metric)
      .order("day", { ascending: false }).limit(1).maybeSingle();
    if (error) throw new Error(error.message);
    if (data) out[metric] = { ...data, value: Number(data.value) };
  }));
  return out;
}

/** Most recent day the Apple Health Shortcut sent anything for. Later days are "not in yet". */
export async function getLastHealthDay(): Promise<string | null> {
  if (DEMO) return demo(() => demoData().metrics.reduce((m, r) => (r.day > m ? r.day : m), ""), null);
  const { data, error } = await supabase().from("daily_metrics")
    .select("day").order("day", { ascending: false }).limit(1).maybeSingle();
  if (error) throw new Error(error.message);
  return data?.day ?? null;
}

// ---------- Goals ----------

export const DEFAULT_GOALS: Goals = { steps: 10000, protein: 150 };

export async function getGoals(): Promise<Goals> {
  if (DEMO) return demo(() => ({ ...demoData().goals }), { ...DEFAULT_GOALS });
  const { data, error } = await supabase().from("goals").select("metric, target");
  if (error) throw new Error(error.message);
  const g = { ...DEFAULT_GOALS };
  for (const r of data ?? []) if (r.metric in g) g[r.metric as keyof Goals] = Number(r.target);
  return g;
}

export async function setGoal(metric: keyof Goals, target: number): Promise<void> {
  if (DEMO) { demoData().goals[metric] = target; return; }
  const { error } = await supabase().from("goals")
    .upsert({ metric, target, updated_at: new Date().toISOString() });
  if (error) throw new Error(error.message);
}

// ---------- Workouts ----------

const WORKOUT_COLS =
  "id, source, sport, start_at, end_at, distance_m, avg_hr, kcal, strain, notes, zones:raw->score->zone_durations";

type ZoneJson = Record<string, number> | null;
const ZONE_KEYS = ["zone_zero_milli", "zone_one_milli", "zone_two_milli", "zone_three_milli", "zone_four_milli", "zone_five_milli"];

function parseZones(z: ZoneJson): number[] | null {
  if (!z || typeof z !== "object") return null;
  const v = ZONE_KEYS.map((k) => Number(z[k] ?? 0));
  return v.some((x) => x > 0) ? v : null;
}

export async function getWorkouts(limit = 500): Promise<Workout[]> {
  if (DEMO) return demo(() => demoData().workouts.slice(0, limit), []);
  const { data, error } = await supabase().from("workouts")
    .select(WORKOUT_COLS).order("start_at", { ascending: false }).limit(limit);
  if (error) throw new Error(error.message);
  return (data ?? []).map((w: Record<string, unknown>) => ({
    ...(w as unknown as Workout),
    distance_m: num(w.distance_m), avg_hr: num(w.avg_hr), kcal: num(w.kcal), strain: num(w.strain),
    zones: parseZones(w.zones as ZoneJson),
  }));
}

export async function addWorkout(w: NewWorkout): Promise<Workout> {
  const row: Workout = { ...w, id: `manual:${crypto.randomUUID()}`, source: "manual", strain: null, zones: null };
  if (DEMO) {
    const list = demoData().workouts;
    list.push(row);
    list.sort((a, b) => b.start_at.localeCompare(a.start_at));
    return row;
  }
  const { zones: _z, ...insert } = row;
  const { error } = await supabase().from("workouts").insert(insert);
  if (error) throw new Error(error.message);
  return row;
}

/** Only manual workouts can be deleted; WHOOP ones would come back on the next sync. */
export async function deleteWorkout(id: string): Promise<void> {
  if (!id.startsWith("manual:")) throw new Error("Only workouts you added by hand can be deleted.");
  if (DEMO) {
    const list = demoData().workouts;
    const i = list.findIndex((w) => w.id === id);
    if (i >= 0) list.splice(i, 1);
    return;
  }
  const { error } = await supabase().from("workouts").delete().eq("id", id);
  if (error) throw new Error(error.message);
}

// ---------- Sync status ----------

/** Latest run of each function (whoop-sync, health-ingest), plus the latest successful one. */
export async function getSyncStatus(): Promise<Record<string, { last?: SyncRun; lastOk?: SyncRun }>> {
  const runs = DEMO ? await demo(() => demoData().runs, []) : await (async () => {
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

// ---------- Manual measurements ----------

export async function getMeasurements(limit = 1000): Promise<Measurement[]> {
  if (DEMO) return demo(() => demoData().measurements.slice(0, limit), []);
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
    list.push(row);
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
