"use client";
// Strava-style activity card: one visual (time in heart-rate zones) + three hard numbers.
// The whole card is one tap target that opens the workout's details.
import { motion } from "motion/react";
import { dayOf, relativeDay, TZ } from "@/lib/dates";
import { fmt, fmtDuration } from "@/lib/format";
import { durationMin, paceSecPerKm } from "@/lib/progress";
import type { Workout } from "@/lib/types";
import { EASE_OUT, SPRING } from "./motion";
import { Badge, Chevron } from "./ui";

export const timeFmt = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit", timeZone: TZ });

export function fmtMinutes(min: number): string {
  const m = Math.round(min);
  return m >= 60 ? `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}m` : `${m} min`;
}

export type Stat = { label: string; value: string; unit?: string };

/** Every number we have for a workout, most telling first. */
export function allStats(w: Workout): Stat[] {
  const min = durationMin(w);
  const pace = paceSecPerKm(w);
  const s: (Stat | null)[] = [
    w.distance_m ? { label: "Distance", value: fmt(w.distance_m / 1000, 2), unit: "km" } : null,
    pace ? { label: "Pace", value: fmtDuration(pace), unit: "/km" } : null,
    min != null ? { label: "Time", value: fmtMinutes(min) } : null,
    w.strain != null ? { label: "Strain", value: fmt(w.strain, 1) } : null,
    w.avg_hr != null ? { label: "Avg HR", value: fmt(w.avg_hr), unit: "bpm" } : null,
    w.kcal != null ? { label: "Energy", value: fmt(w.kcal), unit: "kcal" } : null,
  ];
  return s.filter((x): x is Stat => x != null);
}

/** Runs lead with distance + pace + time; everything else with time, strain and heart rate. */
function stats(w: Workout): Stat[] {
  const all = allStats(w);
  const order = w.distance_m && paceSecPerKm(w)
    ? ["Distance", "Pace", "Time", "Avg HR", "Energy", "Strain"]
    : ["Time", "Strain", "Avg HR", "Energy", "Distance"];
  return order.map((l) => all.find((s) => s.label === l)).filter((s): s is Stat => !!s).slice(0, 3);
}

export function ZoneBar({ zones }: { zones: number[] }) {
  const total = zones.reduce((a, b) => a + b, 0);
  const top = zones.indexOf(Math.max(...zones));
  const summary = zones.map((z, i) => `Zone ${i}: ${fmtMinutes(z / 60000)}`).join(", ");
  return (
    <div className="zone-viz">
      <div className="zone-bar" role="img" aria-label={`Time in heart-rate zones. ${summary}`}>
        {zones.map((z, i) => z > 0 && (
          <motion.span key={i} className={`z z${i}`} style={{ flexGrow: z / total }}
            initial={{ scaleX: 0, opacity: 0 }} animate={{ scaleX: 1, opacity: 1 }}
            transition={{ duration: 0.5, ease: EASE_OUT, delay: 0.1 + i * 0.06 }} />
        ))}
      </div>
      <div className="zone-legend">
        <span>Heart-rate zones</span>
        <span>Mostly zone {top} · {Math.round((zones[top] / total) * 100)}%</span>
      </div>
    </div>
  );
}

export function workoutWhen(w: Workout) {
  return `${relativeDay(dayOf(w.start_at))} · ${timeFmt.format(new Date(w.start_at))}`;
}

export default function ActivityCard({ w, badges = [], onOpen }: {
  w: Workout; badges?: string[]; onOpen?: () => void;
}) {
  const manual = w.source === "manual";
  return (
    <motion.article className="card activity" whileTap={onOpen ? { scale: 0.98 } : undefined} transition={SPRING}>
      <header className="activity-head">
        <div>
          <h3>
            {onOpen
              ? <button type="button" className="stretch" onClick={onOpen} aria-haspopup="dialog">{w.sport ?? "Workout"}</button>
              : w.sport ?? "Workout"}
          </h3>
          <span className="muted small">{workoutWhen(w)}{manual ? " · added by hand" : ""}</span>
        </div>
        <div className="activity-badges">
          {badges.map((b) => <Badge key={b}>{b}</Badge>)}
          {onOpen && <Chevron />}
        </div>
      </header>
      {w.zones && <ZoneBar zones={w.zones} />}
      <dl className="activity-stats">
        {stats(w).map((s) => (
          <div key={s.label}>
            <dt className="label">{s.label}</dt>
            <dd className="num-display">{s.value}{s.unit && <span className="unit">{s.unit}</span>}</dd>
          </div>
        ))}
      </dl>
      {w.notes && <p className="muted small activity-note">{w.notes}</p>}
    </motion.article>
  );
}
