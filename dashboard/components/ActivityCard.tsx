"use client";
// Strava-style activity card: one visual (time in heart-rate zones) + three hard numbers.
import { dayOf, relativeDay, TZ } from "@/lib/dates";
import { fmt, fmtDuration } from "@/lib/format";
import { durationMin, paceSecPerKm } from "@/lib/progress";
import type { Workout } from "@/lib/types";
import { Badge, Button } from "./ui";

const timeFmt = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit", timeZone: TZ });

export function fmtMinutes(min: number): string {
  const m = Math.round(min);
  return m >= 60 ? `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}m` : `${m} min`;
}

type Stat = { label: string; value: string; unit?: string };

/** Runs lead with distance + pace; everything else with time, strain and heart rate. */
function stats(w: Workout): Stat[] {
  const min = durationMin(w);
  const pace = paceSecPerKm(w);
  const all: (Stat | null)[] = w.distance_m && pace
    ? [
        { label: "Distance", value: fmt(w.distance_m / 1000, 2), unit: "km" },
        { label: "Pace", value: fmtDuration(pace), unit: "/km" },
        min != null ? { label: "Time", value: fmtMinutes(min) } : null,
      ]
    : [
        min != null ? { label: "Time", value: fmtMinutes(min) } : null,
        w.strain != null ? { label: "Strain", value: fmt(w.strain, 1) } : null,
        w.avg_hr != null ? { label: "Avg HR", value: fmt(w.avg_hr), unit: "bpm" } : null,
      ];
  const extras: Stat[] = [
    ...(w.avg_hr != null ? [{ label: "Avg HR", value: fmt(w.avg_hr), unit: "bpm" }] : []),
    ...(w.kcal != null ? [{ label: "Energy", value: fmt(w.kcal), unit: "kcal" }] : []),
    ...(w.distance_m != null ? [{ label: "Distance", value: fmt(w.distance_m / 1000, 2), unit: "km" }] : []),
  ];
  const out = all.filter((s): s is Stat => s != null);
  for (const e of extras) if (out.length < 3 && !out.some((s) => s.label === e.label)) out.push(e);
  return out.slice(0, 3);
}

function ZoneBar({ zones }: { zones: number[] }) {
  const total = zones.reduce((a, b) => a + b, 0);
  const top = zones.indexOf(Math.max(...zones));
  const summary = zones.map((z, i) => `Zone ${i}: ${fmtMinutes(z / 60000)}`).join(", ");
  return (
    <div className="zone-viz">
      <div className="zone-bar" role="img" aria-label={`Time in heart-rate zones. ${summary}`}>
        {zones.map((z, i) => z > 0 && (
          <span key={i} className={`z z${i}`} style={{ flexGrow: z / total }} title={`Zone ${i} · ${fmtMinutes(z / 60000)}`} />
        ))}
      </div>
      <div className="zone-legend">
        <span>Heart-rate zones</span>
        <span>Mostly zone {top} · {Math.round((zones[top] / total) * 100)}%</span>
      </div>
    </div>
  );
}

export default function ActivityCard({ w, badges = [], onDelete, deleting }: {
  w: Workout; badges?: string[]; onDelete?: () => void; deleting?: boolean;
}) {
  const manual = w.source === "manual";
  return (
    <article className="card activity">
      <header className="activity-head">
        <div>
          <h3>{w.sport ?? "Workout"}</h3>
          <span className="muted small">
            {relativeDay(dayOf(w.start_at))} · {timeFmt.format(new Date(w.start_at))}
            {manual ? " · added by hand" : ""}
          </span>
        </div>
        {badges.length > 0 && (
          <div className="activity-badges">{badges.map((b) => <Badge key={b}>{b}</Badge>)}</div>
        )}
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
      {manual && onDelete && (
        <Button variant="danger" size="small" loading={deleting} onClick={onDelete}>Delete</Button>
      )}
    </article>
  );
}
