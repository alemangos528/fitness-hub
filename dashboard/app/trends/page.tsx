"use client";
import { useEffect, useRef, useState } from "react";
import { useAsync } from "@/lib/useAsync";
import { getDailyMetrics, getMeasurements, getSummary } from "@/lib/data";
import { addDays, dayOf, daysBetween, today } from "@/lib/dates";
import { fmt, fmtDuration, rollingMean } from "@/lib/format";
import { MANUAL_METRICS, manualMetric, METRICS } from "@/lib/metrics";
import ChartCard from "@/components/ChartCard";
import { Rise, Stagger } from "@/components/motion";
import { EmptyState, ErrorState, PageHead, Segmented, Skeleton } from "@/components/ui";
import type { Point, SummaryRow } from "@/lib/types";

const RANGES = [
  { value: 7, label: "7D" },
  { value: 30, label: "30D" },
  { value: 90, label: "90D" },
  { value: 365, label: "1Y" },
];

const APPLE = ["active_energy", "dietary_energy", "protein", "body_mass", "body_fat_percentage", "lean_body_mass"];
const WINDOW = 7;   // rolling average length, in days

async function load(days: number) {
  const to = today();
  const from = addDays(to, -(days - 1));
  const lead = addDays(from, -(WINDOW - 1));   // so the average is complete from the first day shown
  const [summary, metrics, measurements] = await Promise.all([
    getSummary(lead),
    getDailyMetrics(lead, APPLE),
    getMeasurements(1000),
  ]);
  return { lead, from, to, summary, metrics, measurements };
}

export default function TrendsPage() {
  const [days, setDays] = useState(30);
  useEffect(() => {
    const saved = Number(localStorage.getItem("trendDays"));
    if (RANGES.some((r) => r.value === saved)) setDays(saved);
  }, []);
  const choose = (d: number) => { setDays(d); localStorage.setItem("trendDays", String(d)); };

  const { data, error, loading, reload } = useAsync(() => load(days), [days]);

  // /trends/?focus=hrv_ms (from a tap on Today): bring that chart into view and flash it once.
  const focused = useRef(false);
  useEffect(() => {
    if (!data || focused.current) return;
    const key = new URLSearchParams(window.location.search).get("focus");
    const el = key && document.getElementById(`chart-${key}`);
    if (!el) return;
    focused.current = true;
    requestAnimationFrame(() => {
      el.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
      el.classList.add("focused");
      setTimeout(() => el.classList.remove("focused"), 2200);
    });
  }, [data]);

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

type Series = { points: Point[]; avg: Point[] };

function Charts({ lead, from, to, summary, metrics, measurements, dim }: Awaited<ReturnType<typeof load>> & { dim: boolean }) {
  const all = daysBetween(lead, to);           // lead-in + range
  const days = all.slice(WINDOW - 1);         // what's on screen
  const byDay = new Map(summary.map((r) => [r.day, r]));
  /** Daily values for the range, plus their 7-day average (computed over the lead-in too). */
  const series = (get: (day: string) => number | null): Series => {
    const vals = all.map(get);
    const avg = rollingMean(vals, WINDOW);
    const cut = WINDOW - 1;
    return {
      points: days.map((day, i) => ({ day, value: vals[i + cut] })),
      avg: days.map((day, i) => ({ day, value: avg[i + cut] })),
    };
  };
  const fromSummary = (k: keyof SummaryRow) => series((d) => (byDay.get(d)?.[k] as number | null | undefined) ?? null);
  const fromApple = (m: string) => {
    const map = new Map(metrics.filter((r) => r.metric === m).map((r) => [r.day, r.value]));
    return series((d) => map.get(d) ?? null);
  };
  const f = (k: string) => {
    const d = METRICS[k];
    return (v: number) => `${fmt(v, d.decimals)}${d.unit ? (d.unit === "%" ? "%" : ` ${d.unit}`) : ""}`;
  };
  // Daily metrics get the 7-day average line; sparse ones (weigh-ins) just connect their readings.
  const card = (k: string, s: Series, extra: Partial<React.ComponentProps<typeof ChartCard>> = {}) => (
    <Rise key={k}>
      <ChartCard id={`chart-${k}`} title={METRICS[k].label} points={s.points}
        avg={extra.sparse ? undefined : s.avg} format={f(k)} {...extra} />
    </Rise>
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
    <Stagger className="trends" style={{ opacity: dim ? 0.5 : 1 }}>
      <Rise><h2>Recovery &amp; sleep</h2></Rise>
      <div className="charts">
        {card("recovery_score", fromSummary("recovery_score"), { domain: [0, 100] })}
        {card("hrv_ms", fromSummary("hrv_ms"))}
        {card("resting_hr", fromSummary("resting_hr"))}
        {card("sleep_performance", fromSummary("sleep_performance"), { domain: [0, 100], tone: "sleep" })}
        {card("hours_in_bed", fromSummary("hours_in_bed"), { tone: "sleep" })}
      </div>

      <Rise><h2>Activity</h2></Rise>
      <div className="charts">
        {card("strain", fromSummary("strain"), { domain: [0, 21], tone: "strain" })}
        {card("steps", fromSummary("steps"))}
        {card("active_energy", fromApple("active_energy"))}
      </div>

      <Rise><h2>Nutrition</h2></Rise>
      <div className="charts">
        {card("dietary_energy", fromApple("dietary_energy"))}
        {card("protein", fromApple("protein"))}
      </div>

      <Rise><h2>Body</h2></Rise>
      <div className="charts">
        {card("body_mass", fromApple("body_mass"), { sparse: true })}
        {card("body_fat_percentage", fromApple("body_fat_percentage"), { sparse: true })}
        {card("lean_body_mass", fromApple("lean_body_mass"), { sparse: true })}
      </div>

      {manualKeys.length > 0 && (
        <>
          <Rise><h2>Your measurements</h2></Rise>
          <div className="charts">
            {manualKeys.map((k) => {
              const def = manualMetric(k);
              const map = manual.get(k)!;
              const format = def.kind === "time"
                ? fmtDuration
                : (v: number) => `${fmt(v, 1)}${def.unit ? ` ${def.unit}` : ""}`;
              return (
                <Rise key={k}>
                  <ChartCard id={`chart-${k}`} title={def.label} sparse format={format}
                    tickFormat={def.kind === "time" ? fmtDuration : undefined}
                    points={days.map((day) => ({ day, value: map.get(day) ?? null }))} />
                </Rise>
              );
            })}
          </div>
        </>
      )}
    </Stagger>
  );
}
