"use client";
import LineChart from "./LineChart";
import { mean } from "@/lib/format";
import { longDay } from "@/lib/dates";
import type { Point } from "@/lib/types";

type Props = {
  title: string;
  points: Point[];
  /** 7-day rolling average, aligned with `points`. Omit for sparse data (weigh-ins). */
  avg?: Point[];
  format: (v: number) => string;
  tickFormat?: (v: number) => string;
  sparse?: boolean;
  domain?: [number, number];
  /** Semantic colour: strain blue, sleep teal; everything else neutral data ink. */
  tone?: "strain" | "sleep";
  id?: string;
};

/** A chart with its latest value, the current 7-day average, and a table view of every value. */
export default function ChartCard({ title, points, avg, format, tickFormat, sparse, domain, tone, id }: Props) {
  const withValues = points.filter((p) => p.value != null);
  const latest = withValues[withValues.length - 1];
  const avgByDay = new Map(avg?.map((p) => [p.day, p.value]));
  const avgNow = avg ? [...avg].reverse().find((p) => p.value != null)?.value ?? null : null;
  const rangeAvg = mean(points.map((p) => p.value));

  return (
    <section className={`card chart-card${tone ? ` tone-${tone}` : ""}`} id={id}>
      <header className="chart-head">
        <div className="chart-title">
          <h3>{title}</h3>
          {avg ? (
            // Two series → a legend. Text stays in text ink; the swatch carries the colour.
            <div className="legend">
              <span><i className="sw sw-avg" />7-day avg{avgNow != null && <strong>{format(avgNow)}</strong>}</span>
              <span><i className="sw sw-daily" />Daily</span>
            </div>
          ) : rangeAvg != null && <span className="muted small">avg {format(rangeAvg)}</span>}
        </div>
        {latest && (
          <div className="chart-now">
            <span className="num-display">{format(latest.value!)}</span>
            <div className="muted small">{longDay(latest.day)}</div>
          </div>
        )}
      </header>
      <LineChart points={points} avg={avg} format={format} tickFormat={tickFormat} sparse={sparse} domain={domain} label={title} />
      {withValues.length > 0 && (
        <details className="table-view">
          <summary>Show as table</summary>
          <div className="table-scroll">
            <table>
              <thead>
                <tr><th>Day</th><th className="num">{avg ? "That day" : title}</th>{avg && <th className="num">7-day avg</th>}</tr>
              </thead>
              <tbody>
                {[...withValues].reverse().map((p) => {
                  const a = avgByDay.get(p.day);
                  return (
                    <tr key={p.day}>
                      <td>{longDay(p.day)}</td>
                      <td className="num">{format(p.value!)}</td>
                      {avg && <td className="num">{a != null ? format(a) : "–"}</td>}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </details>
      )}
    </section>
  );
}
