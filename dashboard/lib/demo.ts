// Generated sample data for `npm run demo`. Clearly fake: shown with a "Sample data" banner.
import { addDays, today } from "./dates";
import type { DailyMetric, Measurement, SummaryRow, SyncRun, Workout } from "./types";

// Small deterministic PRNG so the demo looks the same on every load.
function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
}

const DAYS = 400;

function build() {
  const r = rng(42);
  const end = today();
  const summary: SummaryRow[] = [];
  const metrics: DailyMetric[] = [];
  let weight = 74.5;
  let fat = 17.8;

  for (let i = DAYS - 1; i >= 0; i--) {
    const day = addDays(end, -i);
    const t = (DAYS - i) / DAYS;
    const wave = Math.sin((DAYS - i) / 6);
    const hrv = Math.round(58 + 10 * t + 9 * wave + (r() - 0.5) * 14);
    summary.push({
      day,
      cycle_id: DAYS - i,
      recovery_score: Math.round(Math.min(99, Math.max(8, 55 + 12 * t + 22 * wave + (r() - 0.5) * 30))),
      hrv_ms: hrv,
      resting_hr: Math.round(56 - 3 * t - 2 * wave + (r() - 0.5) * 4),
      strain: Math.round((10 + 4 * r() + 3 * Math.cos((DAYS - i) / 3)) * 10) / 10,
      steps: r() < 0.03 ? null : Math.round(7000 + 5000 * r() + 1500 * Math.cos((DAYS - i) / 3.5)),
      sleep_performance: Math.round(Math.min(100, 72 + 12 * wave + (r() - 0.5) * 20)),
      hours_in_bed: Math.round((7.2 + (r() - 0.5) * 1.8) * 100) / 100,
    });

    if (i > 0 && r() > 0.08) {   // you don't always log food
      metrics.push({ day, metric: "dietary_energy", value: Math.round(2300 + (r() - 0.5) * 700), unit: "kcal" });
      metrics.push({ day, metric: "protein", value: Math.round(140 + (r() - 0.5) * 50), unit: "g" });
      metrics.push({ day, metric: "carbs", value: Math.round(240 + (r() - 0.5) * 90), unit: "g" });
      metrics.push({ day, metric: "fat", value: Math.round(75 + (r() - 0.5) * 30), unit: "g" });
    }
    if (i > 0) {
      metrics.push({ day, metric: "active_energy", value: Math.round(550 + (r() - 0.5) * 300), unit: "kcal" });
    }
    weight += -0.012 + (r() - 0.5) * 0.12;
    fat += -0.008 + (r() - 0.5) * 0.05;
    if (i % 7 === 0) {           // weekly InBody scan
      metrics.push({ day, metric: "body_mass", value: Math.round(weight * 10) / 10, unit: "kg" });
      metrics.push({ day, metric: "body_fat_percentage", value: Math.round(fat * 10) / 10, unit: "%" });
      metrics.push({ day, metric: "lean_body_mass", value: Math.round(weight * (1 - fat / 100) * 10) / 10, unit: "kg" });
    }
  }

  // Today's recovery is in, but nothing from Apple Health yet.
  const now = Date.now();
  const iso = (msAgo: number) => new Date(now - msAgo).toISOString();
  const H = 3600_000;

  const sports = ["Running", "Weightlifting", "Functional Fitness", "Running", "Cycling"];
  const workouts: Workout[] = Array.from({ length: 12 }, (_, k) => {
    const start = now - (k * 1.6 + 0.4) * 24 * H;
    const sport = sports[k % sports.length];
    return {
      id: `whoop:demo-${k}`,
      source: "whoop",
      sport,
      start_at: new Date(start).toISOString(),
      end_at: new Date(start + (40 + 30 * r()) * 60_000).toISOString(),
      distance_m: sport === "Running" ? Math.round(5000 + 4000 * r()) : null,
      avg_hr: Math.round(130 + 25 * r()),
      kcal: Math.round(350 + 300 * r()),
      strain: Math.round((8 + 7 * r()) * 10) / 10,
    };
  });

  const measurements: Measurement[] = [
    { id: 3, measured_at: iso(2 * 24 * H), metric: "waist", value: 81.5, unit: "cm", note: null },
    { id: 2, measured_at: iso(9 * 24 * H), metric: "vertical_no_arms", value: 52, unit: "cm", note: "after warm-up" },
    { id: 1, measured_at: iso(16 * 24 * H), metric: "1k_time", value: 222, unit: "s", note: null },
  ];

  const runs: SyncRun[] = [
    { ran_at: iso(1.7 * H), function: "whoop-sync", ok: true, details: null },
    { ran_at: iso(6.5 * H), function: "health-ingest", ok: true, details: null },
  ];

  return { summary, metrics, workouts, measurements, runs };
}

let cache: ReturnType<typeof build> | null = null;
export function demoData() {
  return (cache ??= build());
}
