// Pulls recent WHOOP data into the database. Called by pg_cron every 6 hours.
// POST with header x-hub-secret: <SYNC_SECRET>.
//   ?days=N   how many days to pull (default 3, max 365 per call)
//   ?skip=M   end the window M days ago (default 0). For a long backfill, call in chunks:
//             days=180&skip=0, days=180&skip=180, days=180&skip=360, ...
import { adminClient, checkSecret, fetchAll, getAccessToken, logRun } from "../_shared/whoop.ts";

const kj2kcal = (kj?: number | null) => (kj == null ? null : Math.round(kj / 4.184));
const now = () => new Date().toISOString();
const DAY_MS = 86_400_000;

function intParam(url: URL, name: string, def: number, min: number, max: number): number {
  const raw = url.searchParams.get(name);
  const n = raw == null ? def : Math.trunc(Number(raw));
  if (!Number.isFinite(n)) return def;
  return Math.min(Math.max(n, min), max);
}

/** WHOOP added steps to cycles in Sept 2026; accept the field at top level or under score. */
function stepCount(c: any): number | null {
  const v = c.step_count ?? c.score?.step_count;
  return typeof v === "number" && Number.isFinite(v) ? Math.round(v) : null;
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("POST only", { status: 405 });
  if (!checkSecret(req, "SYNC_SECRET")) return new Response("Forbidden", { status: 403 });

  const url = new URL(req.url);
  const days = intParam(url, "days", 3, 1, 365);
  const skip = intParam(url, "skip", 0, 0, 3650);
  const endMs = Date.now() - skip * DAY_MS;
  const start = new Date(endMs - days * DAY_MS).toISOString();
  const end = skip > 0 ? new Date(endMs).toISOString() : undefined;

  const db = adminClient();
  try {
    const token = await getAccessToken(db);

    // One collection at a time to stay under WHOOP's rate limit.
    const cycles = await fetchAll("/v2/cycle", token, start, end);
    const recoveries = await fetchAll("/v2/recovery", token, start, end);
    const sleeps = await fetchAll("/v2/activity/sleep", token, start, end);
    const workouts = await fetchAll("/v2/activity/workout", token, start, end);

    const upsert = async (table: string, rows: unknown[], onConflict: string) => {
      if (!rows.length) return;
      const { error } = await db.from(table).upsert(rows, { onConflict });
      if (error) throw new Error(`${table}: ${error.message}`);
    };

    await upsert("whoop_cycles", cycles.map((c) => ({
      id: c.id,
      start_at: c.start,
      end_at: c.end ?? null,
      strain: c.score?.strain ?? null,
      kilojoule: c.score?.kilojoule ?? null,
      avg_hr: c.score?.average_heart_rate ?? null,
      max_hr: c.score?.max_heart_rate ?? null,
      step_count: stepCount(c),
      raw: c,
      updated_at: now(),
    })), "id");

    await upsert("whoop_recovery", recoveries.map((r) => ({
      cycle_id: r.cycle_id,
      sleep_id: r.sleep_id != null ? String(r.sleep_id) : null,
      created_at: r.created_at ?? null,
      recovery_score: r.score?.recovery_score ?? null,
      resting_hr: r.score?.resting_heart_rate ?? null,
      hrv_ms: r.score?.hrv_rmssd_milli ?? null,
      spo2_pct: r.score?.spo2_percentage ?? null,
      skin_temp_c: r.score?.skin_temp_celsius ?? null,
      raw: r,
      updated_at: now(),
    })), "cycle_id");

    await upsert("whoop_sleep", sleeps.map((s) => ({
      id: String(s.id),
      start_at: s.start,
      end_at: s.end ?? null,
      is_nap: s.nap ?? null,
      performance_pct: s.score?.sleep_performance_percentage ?? null,
      efficiency_pct: s.score?.sleep_efficiency_percentage ?? null,
      consistency_pct: s.score?.sleep_consistency_percentage ?? null,
      respiratory_rate: s.score?.respiratory_rate ?? null,
      in_bed_ms: s.score?.stage_summary?.total_in_bed_time_milli ?? null,
      raw: s,
      updated_at: now(),
    })), "id");

    await upsert("workouts", workouts.map((w) => ({
      id: `whoop:${w.id}`,
      source: "whoop",
      sport: w.sport_name ?? null,
      start_at: w.start,
      end_at: w.end ?? null,
      distance_m: w.score?.distance_meter ?? null,
      avg_hr: w.score?.average_heart_rate ?? null,
      max_hr: w.score?.max_heart_rate ?? null,
      kcal: kj2kcal(w.score?.kilojoule),
      strain: w.score?.strain ?? null,
      raw: w,
      updated_at: now(),
    })), "id");

    const result = {
      since: start,
      until: end ?? "now",
      counts: {
        cycles: cycles.length,
        cycles_with_steps: cycles.filter((c) => stepCount(c) != null).length,
        recovery: recoveries.length,
        sleep: sleeps.length,
        workouts: workouts.length,
      },
    };
    await logRun(db, "whoop-sync", true, result);
    return Response.json({ ok: true, ...result });
  } catch (e) {
    const error = (e as Error).message;
    await logRun(db, "whoop-sync", false, { since: start, error });
    return Response.json({ ok: false, error }, { status: 500 });
  }
});
