"use client";
import LineChart from "./LineChart";
import { mean } from "@/lib/format";
import { longDay } from "@/lib/dates";
import type { Point } from "@/lib/types";

type Props = {
  title: string;
  points: Point[];
  format: (v: number) => string;
  tickFormat?: (v: number) => string;
  sparse?: boolean;
  domain?: [number, number];
  /** Semantic colour: strain blue, sleep teal; everything else neutral data ink. */
  tone?: "strain" | "sleep";
};

/** A chart with its latest value, range average, and a table view of every value. */
export default function ChartCard({ title, points, format, tickFormat, sparse, domain, tone }: Props) {
  const withValues = points.filter((p) => p.value != null);
  const latest = withValues[withValues.length - 1];
  const avg = mean(points.map((p) => p.value));

  return (
    <section className={`card chart-card${tone ? ` tone-${tone}` : ""}`}>
      <header className="chart-head">
        <div>
          <h3>{title}</h3>
          {avg != null && <span className="muted small">avg {format(avg)}</span>}
        </div>
        {latest && (
          <div className="chart-now">
            <span className="num-display">{format(latest.value!)}</span>
            <div className="muted small">{longDay(latest.day)}</div>
          </div>
        )}
      </header>
      <LineChart points={points} format={format} tickFormat={tickFormat} sparse={sparse} domain={domain} label={title} />
      {withValues.length > 0 && (
        <details className="table-view">
          <summary>Show as table</summary>
          <div className="table-scroll">
            <table>
              <thead><tr><th>Day</th><th className="num">{title}</th></tr></thead>
              <tbody>
                {[...withValues].reverse().map((p) => (
                  <tr key={p.day}><td>{longDay(p.day)}</td><td className="num">{format(p.value!)}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
    </section>
  );
}
