// Receives daily totals from an iPhone Shortcut (Apple Health → here).
// POST, header x-hub-secret: <INGEST_SECRET>, JSON body either one day or a list of days:
//   { "day": "2026-12-08", "metrics": { "dietary_energy": "2,650 kcal", "body_mass": "160 lb" } }
//   { "days": [ { "day": "...", "metrics": {...} }, ... ] }
//
// Values may be numbers or text with a unit ("72.4 kg", "160 lb", "18 %"). Units are
// converted to the ones in CANON below; a known metric with a unit we can't convert is
// skipped rather than saved wrong. Zero / negative values are skipped: Shortcuts gives 0
// when there were no samples (no InBody scan, nothing logged), and 0 would wreck charts.
// Steps are NOT taken from here: they come from WHOOP (whoop_cycles.step_count).
import { adminClient, checkSecret, logRun } from "../_shared/whoop.ts";

type Canon = "count" | "kcal" | "min" | "km" | "g" | "ml" | "kg" | "%" | "" | "ml/kg/min" | "bpm" | "ms";

// Known metrics → the unit they're stored in. Unknown metrics are still accepted, unitless.
const CANON: Record<string, Canon> = {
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

// Metrics we deliberately ignore from Apple Health.
const IGNORED = new Set(["steps"]);

// For each canonical unit: accepted input unit (lowercase, spaces removed) → multiplier.
const CONVERT: Record<Canon, Record<string, number>> = {
  count: { "": 1, count: 1, steps: 1 },
  kcal: { "": 1, kcal: 1, cal: 1, calories: 1, kj: 1 / 4.184 },
  min: { "": 1, min: 1, mins: 1, minutes: 1, h: 60, hr: 60, hours: 60, s: 1 / 60, sec: 1 / 60 },
  km: { "": 1, km: 1, m: 0.001, mi: 1.609344, miles: 1.609344 },
  g: { "": 1, g: 1, mg: 0.001, kg: 1000, oz: 28.349523125 },
  ml: { "": 1, ml: 1, l: 1000, floz: 29.5735295625, oz: 29.5735295625, cup: 236.5882365 },
  kg: { "": 1, kg: 1, lb: 0.45359237, lbs: 0.45359237, g: 0.001, st: 6.35029318 },
  "%": { "": 1, "%": 1 },
  "": { "": 1 },
  "ml/kg/min": { "": 1, "ml/kg/min": 1, "ml/(kg·min)": 1, "ml/(kg*min)": 1, "ml/kg·min": 1 },
  bpm: { "": 1, bpm: 1, "count/min": 1 },
  ms: { "": 1, ms: 1 },
};

/** "2,650 kcal" → { value: 2650, unit: "kcal" }. Commas are thousands separators. */
function parseQuantity(v: unknown): { value: number; unit: string } | null {
  if (typeof v === "number") return Number.isFinite(v) ? { value: v, unit: "" } : null;
  if (typeof v !== "string") return null;
  const m = v.trim().match(/^(-?[\d,]*\.?\d+)\s*(.*)$/);
  if (!m) return null;
  const value = parseFloat(m[1].replace(/,/g, ""));
  if (!Number.isFinite(value)) return null;
  return { value, unit: m[2].toLowerCase().replace(/\s+/g, "") };
}

function normKey(k: string) {
  return k.trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
}

/** Returns the value in the metric's canonical unit, or a reason it was skipped. */
function convert(metric: string, raw: unknown): { value: number; unit: string | null } | string {
  const q = parseQuantity(raw);
  if (!q) return "not a number";
  if (q.value <= 0) return "zero/empty";

  const canon = CANON[metric];
  if (canon === undefined) return { value: q.value, unit: q.unit || null };

  const factor = CONVERT[canon][q.unit];
  if (factor === undefined) return `unknown unit "${q.unit}"`;
  let value = q.value * factor;

  // Health stores body fat as a fraction, so Shortcuts may send 0.185 (or "0.185 %") for 18.5 %.
  // Nobody has 1 % body fat or less, so any value ≤ 1 is a fraction.
  if (metric === "body_fat_percentage" && value <= 1) value *= 100;

  return { value: Math.round(value * 1000) / 1000, unit: canon };
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("POST only", { status: 405 });
  if (!checkSecret(req, "INGEST_SECRET")) return new Response("Forbidden", { status: 403 });

  let body: any;
  try {
    body = await req.json();
  } catch {
    return Response.json({ ok: false, error: "Body must be JSON" }, { status: 400 });
  }

  const entries: any[] = Array.isArray(body?.days) ? body.days : [body];
  if (entries.length > 1000) {
    return Response.json({ ok: false, error: "At most 1000 days per request" }, { status: 400 });
  }
  const rows = new Map<string, any>();   // keyed by day/metric so duplicates can't break the upsert
  const skipped: string[] = [];

  for (const e of entries) {
    const day = String(e?.day ?? "").slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || isNaN(Date.parse(day))) {
      skipped.push(`bad day: ${e?.day}`);
      continue;
    }
    for (const [rawKey, rawVal] of Object.entries(e?.metrics ?? {})) {
      const metric = normKey(rawKey);
      if (!metric) continue;
      if (IGNORED.has(metric)) {
        skipped.push(`${day}/${metric}: comes from WHOOP`);
        continue;
      }
      const r = convert(metric, rawVal);
      if (typeof r === "string") {
        skipped.push(`${day}/${metric}: ${r}`);
        continue;
      }
      rows.set(`${day}/${metric}`, {
        day, metric, value: r.value, unit: r.unit,
        source: "apple_health",
        updated_at: new Date().toISOString(),
      });
    }
  }

  const db = adminClient();
  if (rows.size) {
    const { error } = await db
      .from("daily_metrics").upsert([...rows.values()], { onConflict: "day,metric,source" });
    if (error) {
      await logRun(db, "health-ingest", false, { error: error.message });
      return Response.json({ ok: false, error: error.message }, { status: 500 });
    }
  }
  await logRun(db, "health-ingest", true, { saved: rows.size, skipped });
  return Response.json({ ok: true, saved: rows.size, skipped });
});
