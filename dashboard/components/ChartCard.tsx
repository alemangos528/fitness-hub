"use client";
import LineChart from "./LineChart";
import { mean } from "@/lib/format";
import { longDay } from "@/lib/dates";
import type { Point } from "@/lib/types";

type Props = {
  title: string;
  points: Point[];
  format: (v: number) => string;
  sparse?: boolean;
  domain?: [number, number];
};

/** A titled chart with its latest value, range average, and a table view of every value. */
export default function ChartCard({ title, points, format, sparse, domain }: Props) {
  const withValues = points.filter((p) => p.value != null);
  const latest = withValues[withValues.length - 1];
  const avg = mean(points.map((p) => p.value));

  return (
    <section className="card chart-card">
      <header className="chart-head">
        <h3>{title}</h3>
        <div className="chart-figures">
          {latest && (
            <span>
              <strong>{format(latest.value!)}</strong>{" "}
              <span className="muted">{longDay(latest.day)}</span>
            </span>
          )}
          {avg != null && <span className="muted">avg {format(avg)}</span>}
        </div>
      </header>
      <LineChart
        points={points} format={format}
        sparse={sparse} domain={domain} label={title}
      />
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
