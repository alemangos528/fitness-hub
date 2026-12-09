"use client";
import { useEffect, useState } from "react";
import { useAsync } from "@/lib/useAsync";
import { getDailyMetrics, getMeasurements, getSummary } from "@/lib/data";
import { addDays, dayOf, daysBetween, today } from "@/lib/dates";
import { fmt, fmtDuration } from "@/lib/format";
import { MANUAL_METRICS, manualMetric, METRICS } from "@/lib/metrics";
import ChartCard from "@/components/ChartCard";
import { EmptyState, ErrorState, PageHead, Segmented, Skeleton } from "@/components/ui";
import type { Point, SummaryRow } from "@/lib/types";

const RANGES = [
  { value: 7, label: "7D" },
  { value: 30, label: "30D" },
  { value: 90, label: "90D" },
  { value: 365, label: "1Y" },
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
    if (RANGES.some((r) => r.value === saved)) setDays(saved);
  }, []);
  const choose = (d: number) => { setDays(d); localStorage.setItem("trendDays", String(d)); };

  const { data, error, loading, reload } = useAsync(() => load(days), [days]);

  return (
    <main className="page">
      <PageHead title="Trends" sub={`Last ${RANGES.find((r) => r.value === days)!.label.replace("D", " days").replace("1Y", "year")}`} />
      <div className="filters-row">
        <Segmented label="Date range" value={days} onChange={choose} options={RANGES} />
      </div>
      {error && !data ? <ErrorState message={error} onRetry={reload} />
        : !data ? <ChartsSkeleton />
        : !data.summary.length && !data.metrics.length && !data.measurements.length ? (
          <EmptyState title="Nothing to chart yet"
            body="Trends fill in as WHOOP syncs and your Apple Health Shortcut runs. Measurements you log by hand get their own charts."
            action={{ label: "Log a measurement", href: "/log/" }} />
        ) : <Charts {...data} dim={loading} />}
    </main>
  );
}

function ChartsSkeleton() {
  return (
    <div className="charts" aria-busy="true" aria-label="Loading charts">
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="card stack"><Skeleton w="40%" h={22} /><Skeleton h={150} /></div>
      ))}
    </div>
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
    <div className="trends" style={{ opacity: dim ? 0.5 : 1 }}>
      <h2>Recovery &amp; sleep</h2>
      <div className="charts">
        {card("recovery_score", fromSummary("recovery_score"), { domain: [0, 100] })}
        {card("hrv_ms", fromSummary("hrv_ms"))}
        {card("resting_hr", fromSummary("resting_hr"))}
        {card("sleep_performance", fromSummary("sleep_performance"), { domain: [0, 100], tone: "sleep" })}
        {card("hours_in_bed", fromSummary("hours_in_bed"), { tone: "sleep" })}
      </div>

      <h2>Activity</h2>
      <div className="charts">
        {card("strain", fromSummary("strain"), { domain: [0, 21], tone: "strain" })}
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
                  tickFormat={def.kind === "time" ? fmtDuration : undefined}
                  points={days.map((day) => ({ day, value: map.get(day) ?? null }))} />
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
