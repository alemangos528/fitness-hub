import type { Better } from "@/lib/metrics";

type Props = {
  label: string;
  value: string;
  unit?: string;
  note?: string;
  /** Compare against a baseline (e.g. 30-day average). */
  delta?: { current: number; baseline: number; better: Better; format: (v: number) => string; vs: string };
};

/** label · value · optional delta (arrow + text, coloured only when a direction is "better"). */
export default function StatTile({ label, value, unit, note, delta }: Props) {
  let deltaEl = null;
  if (delta) {
    const diff = delta.current - delta.baseline;
    const tiny = Math.abs(diff) < Math.abs(delta.baseline) * 0.02;
    const arrow = tiny ? "→" : diff > 0 ? "↑" : "↓";
    const tone = tiny || delta.better === "neither"
      ? "neutral"
      : (diff > 0) === (delta.better === "up") ? "good" : "bad";
    deltaEl = (
      <span className={`delta ${tone}`}>
        {arrow} {tiny ? "about the same as" : `${delta.format(Math.abs(diff))} ${diff > 0 ? "above" : "below"}`} {delta.vs}
      </span>
    );
  }
  return (
    <div className="card tile">
      <span className="tile-label">{label}</span>
      <span className="tile-value">
        {value}{unit && value !== "–" ? <span className="unit"> {unit}</span> : null}
      </span>
      {deltaEl}
      {note && <span className="muted small">{note}</span>}
    </div>
  );
}
