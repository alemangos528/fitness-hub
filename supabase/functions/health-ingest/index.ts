// Receives daily totals from an iPhone Shortcut (Apple Health → here).
// POST, header x-hub-secret, JSON body either one day or a list of days:
//   { "day": "2026-12-08", "metrics": { "steps": 9500, "dietary_energy": 2650, "protein": 160 } }
//   { "days": [ { "day": "...", "metrics": {...} }, ... ] }
// Numbers may arrive as strings like "9,500" or "72.4 kg" — they get cleaned up.
import { adminClient, checkSecret } from "../_shared/whoop.ts";

// Known metrics → unit. Anything else is still accepted (stored with no unit).
const UNITS: Record<string, string> = {
  steps: "count",
  active_energy: "kcal",
  resting_energy: "kcal",
  exercise_minutes: "min",
  walking_running_distance: "km",
  dietary_energy: "kcal",       // MyFitnessPal
  protein: "g",
  carbs: "g",
  fat: "g",
  fiber: "g",
  water: "ml",
  body_mass: "kg",              // InBody / scale
  body_fat_percentage: "%",
  lean_body_mass: "kg",
  bmi: "",
  vo2max: "ml/kg/min",
  resting_hr: "bpm",
  hrv: "ms",
};

function toNumber(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v !== "string") return null;
  const n = parseFloat(v.replace(/,/g, "").trim());
  return Number.isFinite(n) ? n : null;
}

function normKey(k: string) {
  return k.trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("POST only", { status: 405 });
  if (!checkSecret(req)) return new Response("Forbidden", { status: 403 });

  let body: any;
  try {
    body = await req.json();
  } catch {
    return Response.json({ ok: false, error: "Body must be JSON" }, { status: 400 });
  }

  const entries: any[] = Array.isArray(body?.days) ? body.days : [body];
  const rows: any[] = [];
  const skipped: string[] = [];

  for (const e of entries) {
    const day = String(e?.day ?? "").slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) {
      skipped.push(`bad day: ${e?.day}`);
      continue;
    }
    for (const [rawKey, rawVal] of Object.entries(e?.metrics ?? {})) {
      const metric = normKey(rawKey);
      const value = toNumber(rawVal);
      if (value === null) {
        skipped.push(`${day}/${metric}`);
        continue;
      }
      rows.push({
        day, metric, value,
        unit: UNITS[metric] ?? null,
        source: "apple_health",
        updated_at: new Date().toISOString(),
      });
    }
  }

  if (rows.length) {
    const { error } = await adminClient()
      .from("daily_metrics").upsert(rows, { onConflict: "day,metric,source" });
    if (error) return Response.json({ ok: false, error: error.message }, { status: 500 });
  }
  return Response.json({ ok: true, saved: rows.length, skipped });
});
