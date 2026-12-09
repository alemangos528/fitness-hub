"use client";
// Single-series line chart: 2px line, 10% area wash, hairline grid, crosshair + tooltip
// that snaps to the nearest day, arrow-key navigation, and an end dot.
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { shortDay, longDay, monthYear } from "@/lib/dates";
import { fmtTick } from "@/lib/format";
import type { Point } from "@/lib/types";

type Props = {
  points: Point[];                      // one per day, oldest first; null = no data
  format: (v: number) => string;        // value as shown in the tooltip
  /** Axis label format, e.g. m:ss for times. Defaults to plain numbers. */
  tickFormat?: (v: number) => string;
  /** Sparse data (weekly weigh-ins): connect across missing days and dot every reading. */
  sparse?: boolean;
  /** Fixed y-range, e.g. [0, 100] for percentages. Otherwise fitted to the data. */
  domain?: [number, number];
  height?: number;
  label: string;                        // accessible name
};

const M = { top: 10, right: 10, bottom: 22, left: 38 };

function niceTicks(min: number, max: number, count = 3): number[] {
  if (min === max) { min -= 1; max += 1; }
  const raw = (max - min) / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((s) => s * mag).find((s) => s >= raw) ?? raw;
  const out: number[] = [];
  for (let v = Math.floor(min / step) * step; v <= max + step * 0.001; v += step) {
    out.push(Math.round(v * 1e6) / 1e6);
  }
  if (out[out.length - 1] < max) out.push(out[out.length - 1] + step);
  return out;
}

export default function LineChart({
  points, format, tickFormat, sparse = false, domain, height = 150, label,
}: Props) {
  const wrap = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(320);
  const [hover, setHover] = useState<number | null>(null);
  const gradId = useId();

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(200, e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const geo = useMemo(() => {
    const vals = points.map((p) => p.value).filter((v): v is number => v != null);
    const lo = domain ? domain[0] : Math.min(...vals);
    const hi = domain ? domain[1] : Math.max(...vals);
    const pad = domain ? 0 : (hi - lo) * 0.1 || Math.abs(hi) * 0.05 || 1;
    // A fixed domain (0–100 %, 0–21 strain) is the exact range; ticks stay inside it.
    const ticks = domain
      ? niceTicks(lo, hi).filter((t) => t >= lo && t <= hi)
      : niceTicks(lo - pad, hi + pad);
    const y0 = domain ? lo : ticks[0];
    const y1 = domain ? hi : ticks[ticks.length - 1];
    const iw = width - M.left - M.right;
    const ih = height - M.top - M.bottom;
    const n = points.length;
    const x = (i: number) => M.left + (n <= 1 ? iw / 2 : (i / (n - 1)) * iw);
    const y = (v: number) => M.top + ih - ((v - y0) / (y1 - y0 || 1)) * ih;

    // Split into runs of consecutive values (or one run of all values if sparse).
    const runs: [number, number][][] = [];
    let cur: [number, number][] = [];
    points.forEach((p, i) => {
      if (p.value == null) {
        if (!sparse && cur.length) { runs.push(cur); cur = []; }
        return;
      }
      cur.push([x(i), y(p.value)]);
    });
    if (cur.length) runs.push(cur);

    const line = runs.map((r) => "M" + r.map(([a, b]) => `${a.toFixed(1)},${b.toFixed(1)}`).join("L"));
    const base = M.top + ih;
    const area = runs.filter((r) => r.length > 1).map((r) =>
      `M${r[0][0].toFixed(1)},${base}` + r.map(([a, b]) => `L${a.toFixed(1)},${b.toFixed(1)}`).join("") +
      `L${r[r.length - 1][0].toFixed(1)},${base}Z`);
    let lastIdx = -1;
    for (let i = n - 1; i >= 0; i--) if (points[i].value != null) { lastIdx = i; break; }
    const xTicks = n > 2 ? [0, Math.floor((n - 1) / 2), n - 1] : n ? [0, n - 1] : [];
    // Tick decimals follow the tick spacing: 10 / 20 / 30, but 69.2 / 69.4.
    const stepSize = ticks.length > 1 ? ticks[1] - ticks[0] : 1;
    const tickDp = stepSize >= 1 - 1e-9 ? 0 : stepSize >= 0.1 - 1e-9 ? 1 : 2;   // tolerate float error
    return { ticks, tickDp, x, y, iw, ih, line, area, lastIdx, xTicks, n, base, hasData: vals.length > 0 };
  }, [points, width, height, domain, sparse]);

  if (!geo.hasData) {
    return <div className="chart-empty" style={{ height }}>No data in this range</div>;
  }

  /** Nearest day that has a value. */
  const nearest = (i: number) => {
    for (let d = 0; d < points.length; d++) {
      for (const j of [i - d, i + d]) if (j >= 0 && j < points.length && points[j].value != null) return j;
    }
    return null;
  };

  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const i = Math.round(((px - M.left) / geo.iw) * (geo.n - 1));
    setHover(nearest(Math.min(geo.n - 1, Math.max(0, i))));
  };

  const onKey = (e: React.KeyboardEvent) => {
    const step = (dir: number) => {
      let i = (hover ?? geo.lastIdx) + dir;
      while (i >= 0 && i < points.length && points[i].value == null) i += dir;
      if (i >= 0 && i < points.length) setHover(i);
    };
    if (e.key === "ArrowLeft") { e.preventDefault(); step(-1); }
    else if (e.key === "ArrowRight") { e.preventDefault(); step(1); }
    else if (e.key === "Escape") setHover(null);
  };

  const h = hover != null ? points[hover] : null;
  const hx = hover != null ? geo.x(hover) : 0;
  const last = geo.lastIdx >= 0 ? points[geo.lastIdx] : null;
  const dotIdx = sparse
    ? points.map((p, i) => (p.value != null ? i : -1)).filter((i) => i >= 0)
    : [];

  return (
    <div className="chart" ref={wrap}>
      <svg
        width={width} height={height} role="img" tabIndex={0}
        aria-label={`${label}. Latest ${last?.value != null ? format(last.value) : "none"}. Use arrow keys to read values.`}
        onPointerMove={onMove} onPointerDown={onMove} onPointerLeave={() => setHover(null)}
        onKeyDown={onKey} onBlur={() => setHover(null)}
        style={{ touchAction: "pan-y" }}
      >
        <defs>
          <clipPath id={gradId}><rect x={M.left} y={0} width={geo.iw + 6} height={height} /></clipPath>
        </defs>
        {geo.ticks.map((t) => (
          <g key={t}>
            <line className="grid" x1={M.left} x2={width - M.right} y1={geo.y(t)} y2={geo.y(t)} />
            <text className="tick" x={M.left - 6} y={geo.y(t)} dy="0.32em" textAnchor="end">
              {tickFormat ? tickFormat(t) : fmtTick(t, geo.tickDp)}
            </text>
          </g>
        ))}
        {geo.xTicks.map((i, k) => (
          <text key={i} className="tick" x={geo.x(i)} y={height - 6}
            textAnchor={k === 0 ? "start" : k === geo.xTicks.length - 1 ? "end" : "middle"}>
            {geo.n > 200 ? monthYear(points[i].day) : shortDay(points[i].day)}
          </text>
        ))}
        <g clipPath={`url(#${gradId})`}>
          {geo.area.map((d, i) => <path key={i} className="area" d={d} />)}
          {geo.line.map((d, i) => <path key={i} className="line" d={d} />)}
          {dotIdx.length < 60 && dotIdx.map((i) => (
            <circle key={i} className="dot small" cx={geo.x(i)} cy={geo.y(points[i].value!)} r={3} />
          ))}
          {/* Single isolated values would be invisible as lines: dot them. */}
          {!sparse && points.map((p, i) => p.value != null
            && (i === 0 || points[i - 1].value == null)
            && (i === points.length - 1 || points[i + 1].value == null)
            ? <circle key={`iso${i}`} className="dot small" cx={geo.x(i)} cy={geo.y(p.value)} r={3} /> : null)}
          {last?.value != null && hover == null && (
            <circle className="dot" cx={geo.x(geo.lastIdx)} cy={geo.y(last.value)} r={4.5} />
          )}
        </g>
        {h?.value != null && (
          <g>
            <line className="crosshair" x1={hx} x2={hx} y1={M.top} y2={geo.base} />
            <circle className="dot" cx={hx} cy={geo.y(h.value)} r={4.5} />
          </g>
        )}
      </svg>
      {h?.value != null && (
        <div
          className="tooltip"
          style={{ left: Math.min(Math.max(hx, 70), width - 70), top: 0 }}
          role="status"
        >
          <strong>{format(h.value)}</strong>
          <span>{longDay(h.day)}</span>
        </div>
      )}
    </div>
  );
}
