"use client";
// Everything about one workout: all its numbers, the zone split in minutes, why it earned a
// badge, and (for ones you added by hand) a two-tap delete.
import { useRef } from "react";
import { motion } from "motion/react";
import { durationMin } from "@/lib/progress";
import type { Workout } from "@/lib/types";
import { allStats, fmtMinutes, workoutWhen, timeFmt } from "./ActivityCard";
import { EASE_OUT, Sheet } from "./motion";
import { Badge, ConfirmDelete } from "./ui";

const RECORD_TEXT: Record<string, string> = {
  Longest: "Your longest",
  "Fastest pace": "Your fastest-paced",
  "Top strain": "Your hardest (by strain)",
};

export default function WorkoutSheet({ w, badges = [], onClose, onDelete }: {
  w: Workout | null;
  badges?: string[];
  onClose: () => void;
  /** Only for workouts added by hand. Resolve to close; throw to show the error. */
  onDelete?: (w: Workout) => Promise<void>;
}) {
  // Keep showing the last workout while the sheet animates closed.
  const last = useRef<Workout | null>(null);
  if (w) last.current = w;
  const shown = w ?? last.current;

  return (
    <Sheet open={!!w} onClose={onClose} label={shown ? `${shown.sport ?? "Workout"} details` : "Workout details"}>
      {shown && <Details w={shown} badges={badges} onDelete={onDelete} onClose={onClose} />}
    </Sheet>
  );
}

function Details({ w, badges, onDelete, onClose }: {
  w: Workout; badges: string[]; onDelete?: (w: Workout) => Promise<void>; onClose: () => void;
}) {
  const manual = w.source === "manual";
  const min = durationMin(w);
  const end = w.end_at ? timeFmt.format(new Date(w.end_at)) : null;
  const total = w.zones?.reduce((a, b) => a + b, 0) ?? 0;

  return (
    <>
      <header className="wo-head">
        <span className="label">{manual ? "Added by hand" : "WHOOP"}</span>
        <h2>{w.sport ?? "Workout"}</h2>
        <span className="muted">{workoutWhen(w)}{end ? `–${end}` : ""}{min != null ? ` · ${fmtMinutes(min)}` : ""}</span>
      </header>

      {badges.length > 0 && (
        <div className="wo-records">
          {badges.map((b) => (
            <div key={b} className="wo-record">
              <Badge celebrate>{b}</Badge>
              <span>{RECORD_TEXT[b] ?? "A record"} {(w.sport ?? "workout").toLowerCase()} session so far.</span>
            </div>
          ))}
        </div>
      )}

      <dl className="wo-stats">
        {allStats(w).map((s, i) => (
          <motion.div key={s.label} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35, ease: EASE_OUT, delay: 0.08 + i * 0.04 }}>
            <dt className="label">{s.label}</dt>
            <dd className="num-display">{s.value}{s.unit && <span className="unit">{s.unit}</span>}</dd>
          </motion.div>
        ))}
      </dl>

      {w.zones && total > 0 && (
        <section aria-label="Time in heart-rate zones">
          <div className="section-head"><h3>Heart-rate zones</h3><span className="muted small">time in each</span></div>
          <ul className="zone-rows">
            {[...w.zones.keys()].reverse().map((i) => {
              const z = w.zones![i];
              const pct = (z / total) * 100;
              return (
                <li key={i}>
                  <span className="zr-name">Zone {i}</span>
                  <span className="zr-track">
                    <motion.span className={`z${i}`} style={{ width: `${pct}%` }}
                      initial={{ scaleX: 0 }} animate={{ scaleX: 1 }}
                      transition={{ duration: 0.6, ease: EASE_OUT, delay: 0.15 + (5 - i) * 0.05 }} />
                  </span>
                  <span className="zr-val">{fmtMinutes(z / 60000)} <span className="muted">{Math.round(pct)}%</span></span>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {w.notes && (
        <section>
          <h3>Notes</h3>
          <p className="muted" style={{ margin: "6px 0 0" }}>{w.notes}</p>
        </section>
      )}

      {manual && onDelete && <ConfirmDelete block label="Delete workout" onConfirm={() => onDelete(w).then(onClose)} />}
      {!manual && <p className="muted small" style={{ margin: 0 }}>Synced from WHOOP. Change or delete it in the WHOOP app.</p>}
    </>
  );
}
