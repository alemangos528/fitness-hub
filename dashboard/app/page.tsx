"use client";
import { useAsync } from "@/lib/useAsync";
import {
  getDailyMetrics, getLatestMetrics, getSummary, getSyncStatus, getWorkouts,
} from "@/lib/data";
import { addDays, dayOf, relativeDay, today } from "@/lib/dates";
import { fmt, mean } from "@/lib/format";
import { METRICS, recoveryZone } from "@/lib/metrics";
import StatTile from "@/components/StatTile";
import SyncStatus from "@/components/SyncStatus";
import type { DailyMetric, SummaryRow } from "@/lib/types";

const NUTRITION = ["dietary_energy", "protein", "carbs", "fat"];
const BODY = ["body_mass", "body_fat_percentage", "lean_body_mass"];

async function load() {
  const from = addDays(today(), -30);
  const [summary, nutrition, body, workouts, sync] = await Promise.all([
    getSummary(from),
    getDailyMetrics(from, NUTRITION),
    getLatestMetrics(BODY),
    getWorkouts(5),
    getSyncStatus(),
  ]);
  return { summary, nutrition, body, workouts, sync };
}

export default function TodayPage() {
  const { data, error, loading } = useAsync(load, []);

  if (error) return <main className="page"><p className="error">Couldn't load: {error}</p></main>;
  if (!data) return <main className="page"><p className="muted">{loading ? "Loading…" : ""}</p></main>;

  const { summary, nutrition, body, workouts, sync } = data;
  const latest = [...summary].reverse().find((r) => r.recovery_score != null) ?? summary[summary.length - 1];
  const current = summary[summary.length - 1];   // today's cycle (strain and steps so far)

  return (
    <main className="page">
      <SyncStatus status={sync} />
      {latest ? <Hero row={latest} /> : <p className="muted">No WHOOP data yet.</p>}

      <h2>Recovery &amp; sleep</h2>
      <div className="tiles">
        <Metric k="hrv_ms" row={latest} history={summary} />
        <Metric k="resting_hr" row={latest} history={summary} />
        <Metric k="sleep_performance" row={latest} history={summary} />
        <Metric k="hours_in_bed" row={latest} history={summary} />
      </div>

      <h2>Activity <span className="muted small">{current ? relativeDay(current.day) : ""}{current?.day === today() ? ", so far" : ""}</span></h2>
      <div className="tiles">
        <Metric k="strain" row={current} history={summary} />
        <Metric k="steps" row={current} history={summary} noDelta={current?.day === today()} />
      </div>

      <Nutrition rows={nutrition} />
      <Body latest={body} />

      <h2>Recent workouts</h2>
      {workouts.length ? (
        <ul className="card list">
          {workouts.map((w) => {
            const mins = w.end_at ? Math.round((+new Date(w.end_at) - +new Date(w.start_at)) / 60000) : null;
            return (
              <li key={w.id}>
                <div>
                  <strong>{w.sport ?? "Workout"}</strong>
                  <span className="muted small"> · {relativeDay(dayOf(w.start_at))}</span>
                </div>
                <div className="muted small">
                  {[
                    mins != null && `${mins} min`,
                    w.distance_m != null && `${fmt(w.distance_m / 1000, 1)} km`,
                    w.strain != null && `strain ${fmt(w.strain, 1)}`,
                    w.avg_hr != null && `${w.avg_hr} bpm avg`,
                    w.kcal != null && `${fmt(w.kcal)} kcal`,
                  ].filter(Boolean).join(" · ")}
                </div>
              </li>
            );
          })}
        </ul>
      ) : <p className="muted">No workouts yet.</p>}
    </main>
  );
}

function Hero({ row }: { row: SummaryRow }) {
  const score = row.recovery_score;
  const zone = score != null ? recoveryZone(score) : null;
  return (
    <section className="card hero">
      <span className="tile-label">Recovery · {relativeDay(row.day)}</span>
      <span className="hero-value">{score != null ? `${fmt(score)}%` : "–"}</span>
      {zone && (
        <span className={`status ${zone.status}`}>
          <span className="status-icon" aria-hidden="true">{zone.status === "good" ? "✓" : "!"}</span>
          {zone.label}
        </span>
      )}
    </section>
  );
}

type SummaryKey = "hrv_ms" | "resting_hr" | "sleep_performance" | "hours_in_bed" | "strain" | "steps";

function Metric({ k, row, history, noDelta }: {
  k: SummaryKey; row?: SummaryRow; history: SummaryRow[]; noDelta?: boolean;
}) {
  const def = METRICS[k];
  const value = row?.[k] ?? null;
  const baseline = mean(history.filter((r) => r.day !== row?.day).map((r) => r[k]));
  // Percentages differ in points, not percent ("4 pts above").
  const f = (v: number) => `${fmt(v, def.decimals)}${def.unit === "%" ? " pts" : def.unit ? ` ${def.unit}` : ""}`;
  return (
    <StatTile
      label={def.label}
      value={fmt(value, def.decimals)}
      unit={def.unit}
      delta={value != null && baseline != null && !noDelta
        ? { current: value, baseline, better: def.better, format: f, vs: "30-day avg" }
        : undefined}
    />
  );
}

function Nutrition({ rows }: { rows: DailyMetric[] }) {
  // Latest day that has calories logged (normally yesterday).
  const days = [...new Set(rows.filter((r) => r.metric === "dietary_energy").map((r) => r.day))].sort();
  const day = days[days.length - 1];
  if (!day) return null;
  const get = (m: string) => rows.find((r) => r.day === day && r.metric === m)?.value ?? null;
  const avg = (m: string) => mean(rows.filter((r) => r.metric === m && r.day !== day).map((r) => r.value));
  return (
    <>
      <h2>Nutrition <span className="muted small">{relativeDay(day)}</span></h2>
      <div className="tiles">
        {NUTRITION.map((m) => {
          const def = METRICS[m];
          const v = get(m);
          const a = avg(m);
          return (
            <StatTile key={m} label={def.label} value={fmt(v)} unit={def.unit}
              note={a != null ? `30-day avg ${fmt(a)} ${def.unit}` : undefined} />
          );
        })}
      </div>
    </>
  );
}

function Body({ latest }: { latest: Record<string, DailyMetric> }) {
  if (!Object.keys(latest).length) return null;
  return (
    <>
      <h2>Body</h2>
      <div className="tiles">
        {BODY.map((m) => {
          const def = METRICS[m];
          const r = latest[m];
          return (
            <StatTile key={m} label={def.label} value={fmt(r?.value, def.decimals)} unit={def.unit}
              note={r ? `measured ${relativeDay(r.day)}` : "no reading yet"} />
          );
        })}
      </div>
    </>
  );
}
