"use client";
import { useEffect, useState } from "react";
import { useAsync } from "@/lib/useAsync";
import { getDailyMetrics, getMeasurements, getSummary } from "@/lib/data";
import { addDays, dayOf, daysBetween, today } from "@/lib/dates";
import { fmt, fmtDuration } from "@/lib/format";
import { MANUAL_METRICS, manualMetric, METRICS } from "@/lib/metrics";
import ChartCard from "@/components/ChartCard";
import type { Point, SummaryRow } from "@/lib/types";

const RANGES = [
  { days: 7, label: "7 days" },
  { days: 30, label: "30 days" },
  { days: 90, label: "90 days" },
  { days: 365, label: "1 year" },
];

const APPLE = ["active_energy", "dietary_energy", "protein", "body_mass", "body_fat_percentage", "lean_body_mass"];

async function load(days: number) {
  const to = today();
  const from = addDays(to, -(days - 1));
  const [summary, metrics, measurements] = await Promise.all([
    getSummary(from),
    getDailyMetrics(from, APPLE),
    getMeasurements(1000),
  ]);
  return { from, to, summary, metrics, measurements };
}

export default function TrendsPage() {
  const [days, setDays] = useState(30);
  useEffect(() => {
    const saved = Number(localStorage.getItem("trendDays"));
    if (RANGES.some((r) => r.days === saved)) setDays(saved);
  }, []);
  const choose = (d: number) => { setDays(d); localStorage.setItem("trendDays", String(d)); };

  const { data, error, loading } = useAsync(() => load(days), [days]);

  return (
    <main className="page">
      <div className="filters" role="radiogroup" aria-label="Date range">
        {RANGES.map((r) => (
          <button key={r.days} role="radio" aria-checked={days === r.days}
            className={days === r.days ? "seg active" : "seg"} onClick={() => choose(r.days)}>
            {r.label}
          </button>
        ))}
      </div>
      {error && <p className="error">Couldn't load: {error}</p>}
      {data && <Charts {...data} dim={loading} />}
      {!data && loading && <p className="muted">Loading…</p>}
    </main>
  );
}

function Charts({ from, to, summary, metrics, measurements, dim }: Awaited<ReturnType<typeof load>> & { dim: boolean }) {
  const days = daysBetween(from, to);
  const byDay = new Map(summary.map((r) => [r.day, r]));
  const fromSummary = (k: keyof SummaryRow): Point[] =>
    days.map((day) => ({ day, value: (byDay.get(day)?.[k] as number | null | undefined) ?? null }));
  const fromApple = (m: string): Point[] => {
    const map = new Map(metrics.filter((r) => r.metric === m).map((r) => [r.day, r.value]));
    return days.map((day) => ({ day, value: map.get(day) ?? null }));
  };
  const f = (k: string) => {
    const d = METRICS[k];
    return (v: number) => `${fmt(v, d.decimals)}${d.unit ? (d.unit === "%" ? "%" : ` ${d.unit}`) : ""}`;
  };
  const card = (k: string, points: Point[], extra: Partial<React.ComponentProps<typeof ChartCard>> = {}) => (
    <ChartCard key={k} title={METRICS[k].label} points={points} format={f(k)} {...extra} />
  );

  // Manual measurements in range, last reading per day, only metrics with 2+ readings.
  const manual = new Map<string, Map<string, number>>();
  for (const m of [...measurements].reverse()) {
    const d = dayOf(m.measured_at);
    if (d < from) continue;
    if (!manual.has(m.metric)) manual.set(m.metric, new Map());
    manual.get(m.metric)!.set(d, m.value);
  }
  const manualKeys = [...manual.keys()]
    .filter((k) => manual.get(k)!.size >= 2)
    .sort((a, b) => MANUAL_METRICS.findIndex((m) => m.key === a) - MANUAL_METRICS.findIndex((m) => m.key === b));

  return (
    <div style={{ opacity: dim ? 0.5 : 1, transition: "opacity .2s" }}>
      <h2>Recovery &amp; sleep</h2>
      <div className="charts">
        {card("recovery_score", fromSummary("recovery_score"), { domain: [0, 100] })}
        {card("hrv_ms", fromSummary("hrv_ms"))}
        {card("resting_hr", fromSummary("resting_hr"))}
        {card("sleep_performance", fromSummary("sleep_performance"), { domain: [0, 100] })}
        {card("hours_in_bed", fromSummary("hours_in_bed"))}
      </div>

      <h2>Activity</h2>
      <div className="charts">
        {card("strain", fromSummary("strain"), { domain: [0, 21] })}
        {card("steps", fromSummary("steps"))}
        {card("active_energy", fromApple("active_energy"))}
      </div>

      <h2>Nutrition</h2>
      <div className="charts">
        {card("dietary_energy", fromApple("dietary_energy"))}
        {card("protein", fromApple("protein"))}
      </div>

      <h2>Body</h2>
      <div className="charts">
        {card("body_mass", fromApple("body_mass"), { sparse: true })}
        {card("body_fat_percentage", fromApple("body_fat_percentage"), { sparse: true })}
        {card("lean_body_mass", fromApple("lean_body_mass"), { sparse: true })}
      </div>

      {manualKeys.length > 0 && (
        <>
          <h2>Your measurements</h2>
          <div className="charts">
            {manualKeys.map((k) => {
              const def = manualMetric(k);
              const map = manual.get(k)!;
              const format = def.kind === "time"
                ? fmtDuration
                : (v: number) => `${fmt(v, 1)}${def.unit ? ` ${def.unit}` : ""}`;
              return (
                <ChartCard key={k} title={def.label} sparse format={format}
                  points={days.map((day) => ({ day, value: map.get(day) ?? null }))} />
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
