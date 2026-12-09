// Pulls recent WHOOP data into the database. Called by pg_cron every few hours.
// POST with header x-hub-secret. Optional ?days=365 for a one-time backfill (default 3).
import { adminClient, checkSecret, fetchAll, getAccessToken } from "../_shared/whoop.ts";

const kj2kcal = (kj?: number | null) => (kj == null ? null : Math.round(kj / 4.184));
const now = () => new Date().toISOString();

Deno.serve(async (req) => {
  if (!checkSecret(req)) return new Response("Forbidden", { status: 403 });

  const days = Math.min(Number(new URL(req.url).searchParams.get("days") ?? 3) || 3, 3650);
  const start = new Date(Date.now() - days * 86_400_000).toISOString();

  try {
    const db = adminClient();
    const token = await getAccessToken(db);

    const [cycles, recoveries, sleeps, workouts] = await Promise.all([
      fetchAll("/v2/cycle", token, start),
      fetchAll("/v2/recovery", token, start),
      fetchAll("/v2/activity/sleep", token, start),
      fetchAll("/v2/activity/workout", token, start),
    ]);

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

    return Response.json({
      ok: true,
      since: start,
      counts: {
        cycles: cycles.length,
        recovery: recoveries.length,
        sleep: sleeps.length,
        workouts: workouts.length,
      },
    });
  } catch (e) {
    return Response.json({ ok: false, error: (e as Error).message }, { status: 500 });
  }
});
