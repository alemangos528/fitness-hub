"use client";
import Link from "next/link";
import { useState } from "react";
import { motion } from "motion/react";
import { useAsync } from "@/lib/useAsync";
import {
  getDailyMetrics, getGoals, getLastHealthDay, getLatestMetrics, getSummary, getSyncStatus, getWorkouts,
} from "@/lib/data";
import { addDays, longDay, relativeDay, shortDay, today } from "@/lib/dates";
import { fmt, mean } from "@/lib/format";
import { METRICS, recoveryZone } from "@/lib/metrics";
import { streak, workoutRecords } from "@/lib/progress";
import ActivityCard from "@/components/ActivityCard";
import SyncStatus from "@/components/SyncStatus";
import WorkoutSheet from "@/components/WorkoutSheet";
import { CountUp, EASE_OUT, Rise, Stagger, TapLink } from "@/components/motion";
import {
  Badge, Chevron, EmptyState, ErrorState, PageHead, ProgressBar, Ring, Skeleton, Streak, ZonePill,
} from "@/components/ui";
import type { DailyMetric, Goals, SummaryRow, Workout } from "@/lib/types";

/** Every number on Today opens its chart on Trends. */
const trend = (metric: string) => `/trends/?focus=${metric}`;

const BODY = ["body_mass", "body_fat_percentage", "lean_body_mass"];
const ZONE_COLOR = { green: "var(--rec-green)", yellow: "var(--rec-yellow)", red: "var(--rec-red)" };

async function load() {
  const from = addDays(today(), -120);   // enough history for streaks and 30-day baselines
  const [summary, nutrition, body, workouts, sync, goals, lastHealthDay] = await Promise.all([
    getSummary(from),
    getDailyMetrics(from, ["dietary_energy", "protein"]),
    getLatestMetrics(BODY),
    getWorkouts(200),
    getSyncStatus(),
    getGoals(),
    getLastHealthDay(),
  ]);
  return { summary, nutrition, body, workouts, sync, goals, lastHealthDay };
}

export default function TodayPage() {
  const { data, error, loading, reload } = useAsync(load, []);
  const t = today();

  return (
    <main className="page">
      <PageHead title="Today" sub={longDay(t)} right={data && <SyncStatus status={data.sync} />} />
      {error && !data ? <ErrorState message={error} onRetry={reload} />
        : !data ? <TodaySkeleton />
        : <TodayBody {...data} dim={loading} />}
    </main>
  );
}

function TodaySkeleton() {
  return (
    <div className="stack" aria-busy="true" aria-label="Loading today">
      <div className="card today-hero"><Skeleton w={180} h={180} r={90} /><div className="stack" style={{ flex: 1, width: "100%" }}>{[0, 1, 2, 3].map((i) => <Skeleton key={i} h={40} />)}</div></div>
      <div className="card stack"><Skeleton w="40%" h={22} /><Skeleton h={10} /><Skeleton h={10} /><Skeleton h={10} /></div>
      <div className="card"><Skeleton h={140} /></div>
    </div>
  );
}

type Data = Awaited<ReturnType<typeof load>>;

function TodayBody({ summary, nutrition, body, workouts, goals, lastHealthDay, dim }: Data & { dim: boolean }) {
  const latest = [...summary].reverse().find((r) => r.recovery_score != null);
  const current = summary[summary.length - 1];
  const records = workoutRecords(workouts);
  const [open, setOpen] = useState<Workout | null>(null);

  if (!summary.length && !workouts.length && !nutrition.length) {
    return (
      <EmptyState
        icon="↻"
        title="Waiting for your first sync"
        body="Connect WHOOP and run the first sync (README, step 4). Recovery shows up here after your next sleep. Meanwhile you can log a workout or a measurement."
        action={{ label: "Log a workout", href: "/log/?tab=workout" }}
      />
    );
  }

  return (
    <Stagger className="stack" style={{ opacity: dim ? 0.6 : 1 }}>
      <Rise>
        {latest ? <RecoveryHero row={latest} history={summary} /> : (
          <EmptyState icon="○" title="No recovery yet"
            body="WHOOP scores recovery after you sleep with the band on. It'll appear here after the next sync." />
        )}
      </Rise>

      <Rise className="grid-2">
        <GoalsCard summary={summary} nutrition={nutrition} goals={goals} lastHealthDay={lastHealthDay} />
        <StrainCard summary={summary} current={current} />
      </Rise>

      <Rise className="section">
        <div className="section-head">
          <h2>Latest activity</h2>
          {workouts.length > 0 && <Link className="link-btn" href="/activity/">All activity <Chevron /></Link>}
        </div>
        {workouts.length
          ? <ActivityCard w={workouts[0]} badges={records.get(workouts[0].id)} onOpen={() => setOpen(workouts[0])} />
          : <EmptyState title="No workouts yet" body="WHOOP workouts appear after the next sync, or add one by hand."
              action={{ label: "Log a workout", href: "/log/?tab=workout" }} />}
      </Rise>

      <Rise><BodyCard latest={body} /></Rise>
      <WorkoutSheet w={open} badges={open ? records.get(open.id) : []} onClose={() => setOpen(null)} />
    </Stagger>
  );
}

// ---------- Recovery hero: ring + biometric readout ----------

type Key = "hrv_ms" | "resting_hr" | "sleep_performance" | "hours_in_bed";

function RecoveryHero({ row, history }: { row: SummaryRow; history: SummaryRow[] }) {
  const score = row.recovery_score!;
  const zone = recoveryZone(score);
  const z = zone.label.toLowerCase() as "green" | "yellow" | "red";
  const base = history.filter((r) => r.day !== row.day && r.day >= addDays(row.day, -30));
  return (
    <section className="card today-hero" aria-label="Recovery">
      <TapLink href={trend("recovery_score")} className="tap ring-link" aria-label={`Recovery ${fmt(score)} percent, ${zone.label} zone. Open recovery trend`}>
        <Ring value={score} max={100} color={ZONE_COLOR[z]} size={184} stroke={14}
          label={`Recovery ${fmt(score)} percent, ${zone.label} zone`}>
          <div className="ring-center">
            <span className="label">Recovery</span>
            <span className="num-display hero-num"><CountUp value={score} format={(v) => fmt(v)} duration={1.1} /><span className="pct">%</span></span>
            <ZonePill zone={z} />
          </div>
        </Ring>
      </TapLink>
      <div className="readout-wrap">
        <span className="label">{relativeDay(row.day) === "today" ? "Last night" : relativeDay(row.day)} · vs 30-day avg</span>
        <ul className="readout" role="list">
          {(["hrv_ms", "resting_hr", "sleep_performance", "hours_in_bed"] as Key[]).map((k) => (
            <li key={k}><Readout k={k} value={row[k]} baseline={mean(base.map((r) => r[k]))} /></li>
          ))}
        </ul>
      </div>
    </section>
  );
}

function Readout({ k, value, baseline }: { k: Key; value: number | null; baseline: number | null }) {
  const def = METRICS[k];
  const unit = def.unit === "%" ? "%" : def.unit;
  let delta = null;
  if (value != null && baseline != null) {
    const diff = value - baseline;
    const flat = Math.abs(diff) < Math.abs(baseline) * 0.02;
    const good = def.better === "neither" || flat ? null : (diff > 0) === (def.better === "up");
    const d = `${diff > 0 ? "+" : "−"}${fmt(Math.abs(diff), def.decimals)}`;
    delta = (
      <span className={good == null ? "delta muted" : good ? "delta good" : "delta bad"}>
        {flat ? "≈ avg" : <>{diff > 0 ? "▲" : "▼"} {d}</>}
        {good != null && <span className="sr-only">{good ? " (better than usual)" : " (worse than usual)"}</span>}
      </span>
    );
  }
  return (
    <TapLink href={trend(k)} className="readout-row tap">
      <span className="readout-name">{def.label}</span>
      <span className="readout-val">
        <CountUp className="num-display" value={value} format={(v) => fmt(v, def.decimals)} />
        {value != null && <span className="unit">{unit}</span>}
        {delta}
        <Chevron />
      </span>
    </TapLink>
  );
}

// ---------- Daily goals: progress + streaks ----------

function GoalsCard({ summary, nutrition, goals, lastHealthDay }: {
  summary: SummaryRow[]; nutrition: DailyMetric[]; goals: Goals; lastHealthDay: string | null;
}) {
  const t = today();
  const steps = new Map(summary.map((r) => [r.day, r.steps]));
  const protein = new Map(nutrition.filter((m) => m.metric === "protein").map((m) => [m.day, m.value]));
  const food = new Set(nutrition.filter((m) => m.metric === "dietary_energy").map((m) => m.day));
  // The Shortcut sends complete days only, so today (and anything after the last upload) is pending.
  const pending = (d: string) => d >= t || !lastHealthDay || d > lastHealthDay;

  const stepsToday = steps.get(t) ?? null;
  const stepStreak = streak((d) => {
    const v = steps.get(d);
    if (d === t) return v != null && v >= goals.steps ? true : null;   // today counts once hit
    return v != null && v >= goals.steps;
  });
  const proteinStreak = streak((d) => (pending(d) ? null : (protein.get(d) ?? 0) >= goals.protein));
  const foodStreak = streak((d) => (pending(d) ? null : food.has(d)));
  const proteinDay = [...protein.keys()].filter((d) => d < t).sort().pop() ?? null;   // latest complete day
  const proteinVal = proteinDay ? protein.get(proteinDay)! : null;

  return (
    <section className="card goals" aria-label="Daily goals">
      <div className="section-head">
        <h2>Daily goals</h2>
        <Link className="link-btn" href="/log/?tab=goals">Edit</Link>
      </div>

      <TapLink href={trend("steps")} className="goal tap">
        <div className="goal-top">
          <span className="goal-name">Steps <span className="muted small">today so far</span></span>
          <Streak days={stepStreak} />
        </div>
        <div className="goal-nums">
          <span><CountUp className="num-display" value={stepsToday} format={(v) => fmt(v)} /><span className="unit">/ {fmt(goals.steps)}</span></span>
          {stepsToday != null && stepsToday >= goals.steps && <Badge celebrate>Goal hit</Badge>}
        </div>
        <ProgressBar value={stepsToday ?? 0} max={goals.steps} label="Steps toward today's goal" />
      </TapLink>

      <TapLink href={trend("protein")} className="goal tap">
        <div className="goal-top">
          <span className="goal-name">Protein <span className="muted small">{proteinDay ? relativeDay(proteinDay) : "nothing logged"}</span></span>
          <Streak days={proteinStreak} />
        </div>
        <div className="goal-nums">
          <span><CountUp className="num-display" value={proteinVal} format={(v) => fmt(v)} /><span className="unit">/ {fmt(goals.protein)} g</span></span>
          {proteinVal != null && proteinVal >= goals.protein && <Badge>Goal hit</Badge>}
        </div>
        <ProgressBar value={proteinVal ?? 0} max={goals.protein} label="Protein toward goal" />
      </TapLink>

      <TapLink href={trend("dietary_energy")} className="goal goal-inline tap">
        <span className="goal-name">Food logged <span className="muted small">days in a row</span></span>
        <span className="goal-right"><Streak days={foodStreak} /><Chevron /></span>
      </TapLink>
    </section>
  );
}

// ---------- Strain gauge + last 7 days ----------

function StrainCard({ summary, current }: { summary: SummaryRow[]; current?: SummaryRow }) {
  const t = today();
  const byDay = new Map(summary.map((r) => [r.day, r.strain]));
  const days = Array.from({ length: 7 }, (_, i) => addDays(t, i - 6));
  const strain = current?.strain ?? null;
  const isToday = current?.day === t;
  return (
    <TapLink href={trend("strain")} className="card strain tap" aria-label={`Strain ${fmt(strain, 1)} of 21. Open strain trend`}>
      <div className="section-head">
        <h2>Strain</h2>
        <span className="muted small">{isToday ? "today so far" : current ? relativeDay(current.day) : ""}</span>
      </div>
      <div className="strain-body">
        <Ring value={strain} max={21} color="var(--strain)" size={132} stroke={11} sweep={270}
          label={`Strain ${fmt(strain, 1)} of 21`}>
          <div className="ring-center">
            <CountUp className="num-display strain-num" value={strain} format={(v) => fmt(v, 1)} />
            <span className="muted small">of 21</span>
          </div>
        </Ring>
        <div className="week" role="img"
          aria-label={`Strain, last 7 days: ${days.map((d) => `${shortDay(d)} ${fmt(byDay.get(d) ?? null, 1)}`).join(", ")}`}>
          {days.map((d, i) => {
            const v = byDay.get(d) ?? null;
            return (
              <div key={d} className={d === t ? "week-col now" : "week-col"} title={`${longDay(d)}: ${fmt(v, 1)}`}>
                <div className="week-track">
                  <motion.span style={{ height: `${v == null ? 0 : Math.max(4, (v / 21) * 100)}%` }}
                    initial={{ scaleY: 0 }} animate={{ scaleY: 1 }}
                    transition={{ duration: 0.55, ease: EASE_OUT, delay: 0.2 + i * 0.05 }} />
                </div>
                <span className="week-day">{longDay(d).slice(0, 2)}</span>
              </div>
            );
          })}
        </div>
      </div>
    </TapLink>
  );
}

// ---------- Body composition ----------

function BodyCard({ latest }: { latest: Record<string, DailyMetric> }) {
  const any = BODY.some((m) => latest[m]);
  return (
    <section className="section">
      <div className="section-head"><h2>Body</h2></div>
      {any ? (
        <div className="card flush body-row">
          {BODY.map((m) => {
            const def = METRICS[m];
            const r = latest[m];
            return (
              <TapLink key={m} href={trend(m)} className="tap">
                <span className="label">{def.label}</span>
                <div><CountUp className="num-display body-num" value={r?.value ?? null} format={(v) => fmt(v, def.decimals)} />{r && <span className="unit">{def.unit}</span>}</div>
                <span className="muted small">{r ? relativeDay(r.day) : "no reading"}</span>
              </TapLink>
            );
          })}
        </div>
      ) : (
        <EmptyState title="No body readings yet"
          body="Weigh in on your InBody or scale with Apple Health sync on, or log a measurement by hand."
          action={{ label: "Log a measurement", href: "/log/" }} />
      )}
    </section>
  );
}
