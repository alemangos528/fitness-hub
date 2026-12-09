"use client";
// Line chart for one metric. With `avg`, it's an emphasis chart: the 7-day average is the line
// you read (series colour, 2.5px, area wash), and each day's value sits behind it as context
// (thin grey line + dots). Same metric, same unit, one axis.
// Hover/drag: crosshair + tooltip that snaps to the nearest day. Arrow keys step through days.
// The line draws in the first time the chart scrolls into view.
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { motion, useInView, useReducedMotion } from "motion/react";
import { shortDay, longDay, monthYear } from "@/lib/dates";
import { fmtTick } from "@/lib/format";
import { EASE_OUT } from "./motion";
import type { Point } from "@/lib/types";

type Props = {
  points: Point[];                      // one per day, oldest first; null = no data
  /** Rolling average, aligned with `points`. Turns the chart into daily-context + average line. */
  avg?: Point[];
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

/** Path data for runs of consecutive values (or all values joined, when `join`). */
function paths(points: Point[], x: (i: number) => number, y: (v: number) => number, base: number, join: boolean) {
  const runs: [number, number][][] = [];
  let cur: [number, number][] = [];
  points.forEach((p, i) => {
    if (p.value == null) {
      if (!join && cur.length) { runs.push(cur); cur = []; }
      return;
    }
    cur.push([x(i), y(p.value)]);
  });
  if (cur.length) runs.push(cur);
  const xy = ([a, b]: [number, number]) => `${a.toFixed(1)},${b.toFixed(1)}`;
  return {
    line: runs.filter((r) => r.length > 1).map((r) => "M" + r.map(xy).join("L")),
    area: runs.filter((r) => r.length > 1).map((r) =>
      `M${r[0][0].toFixed(1)},${base}L` + r.map(xy).join("L") + `L${r[r.length - 1][0].toFixed(1)},${base}Z`),
    /** Values with no neighbour: invisible as a line, so they get a dot. */
    isolated: runs.filter((r) => r.length === 1).map((r) => r[0]),
  };
}

function lastIndex(points: Point[]) {
  for (let i = points.length - 1; i >= 0; i--) if (points[i].value != null) return i;
  return -1;
}

export default function LineChart({
  points, avg, format, tickFormat, sparse = false, domain, height = 150, label,
}: Props) {
  const wrap = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  const seen = useInView(wrap, { once: true, margin: "0px 0px -40px 0px" }) || !!reduce;
  const [width, setWidth] = useState(320);
  const [hover, setHover] = useState<number | null>(null);
  const clipId = useId();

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
    const base = M.top + ih;
    const x = (i: number) => M.left + (n <= 1 ? iw / 2 : (i / (n - 1)) * iw);
    const y = (v: number) => M.top + ih - ((v - y0) / (y1 - y0 || 1)) * ih;

    const daily = paths(points, x, y, base, sparse);
    const mean = avg ? paths(avg, x, y, base, false) : null;
    const xTicks = n > 2 ? [0, Math.floor((n - 1) / 2), n - 1] : n ? [0, n - 1] : [];
    // Tick decimals follow the tick spacing: 10 / 20 / 30, but 69.2 / 69.4.
    const stepSize = ticks.length > 1 ? ticks[1] - ticks[0] : 1;
    const tickDp = stepSize >= 1 - 1e-9 ? 0 : stepSize >= 0.1 - 1e-9 ? 1 : 2;   // tolerate float error
    return {
      ticks, tickDp, x, y, iw, n, base, daily, mean, xTicks,
      lastIdx: lastIndex(points), avgLastIdx: avg ? lastIndex(avg) : -1, hasData: vals.length > 0,
    };
  }, [points, avg, width, height, domain, sparse]);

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
  const ha = hover != null && avg ? avg[hover] : null;
  const hx = hover != null ? geo.x(hover) : 0;
  const last = geo.lastIdx >= 0 ? points[geo.lastIdx] : null;
  const dotIdx = sparse || (avg && points.length <= 45)
    ? points.map((p, i) => (p.value != null ? i : -1)).filter((i) => i >= 0)
    : [];
  // Replays the draw when the range changes.
  const drawKey = `${points.length}:${points[0]?.day}`;
  const draw = (delay: number) => ({
    initial: reduce ? false as const : { pathLength: 0 },
    animate: { pathLength: seen ? 1 : 0 },
    transition: { duration: 0.9, ease: EASE_OUT, delay },
  });
  const fade = (delay: number) => ({
    initial: reduce ? false as const : { opacity: 0 },
    animate: { opacity: seen ? 1 : 0 },
    transition: { duration: 0.4, delay },
  });
  const emphasis = avg ? geo.mean! : geo.daily;
  const endIdx = avg ? geo.avgLastIdx : geo.lastIdx;
  const endVal = avg ? avg[endIdx]?.value : last?.value;

  return (
    <div className="chart" ref={wrap}>
      <svg
        width={width} height={height} role="img" tabIndex={0}
        aria-label={`${label}. Latest ${last?.value != null ? format(last.value) : "none"}${avg && endVal != null ? `, 7-day average ${format(endVal)}` : ""}. Use arrow keys to read values.`}
        onPointerMove={onMove} onPointerDown={onMove} onPointerLeave={() => setHover(null)}
        onKeyDown={onKey} onBlur={() => setHover(null)}
        style={{ touchAction: "pan-y" }}
      >
        <defs>
          <clipPath id={clipId}><rect x={M.left - 4} y={0} width={geo.iw + 10} height={height} /></clipPath>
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
        <g clipPath={`url(#${clipId})`} key={drawKey}>
          {emphasis.area.map((d, i) => <motion.path key={`a${i}`} className="area" d={d} {...fade(0.35)} />)}
          {avg && (
            <g className="context">
              {geo.daily.line.map((d, i) => <motion.path key={`d${i}`} className="line-daily" d={d} {...fade(0.1)} />)}
              {dotIdx.length < 60 && dotIdx.map((i) => (
                <motion.circle key={`dd${i}`} className="dot-daily" cx={geo.x(i)} cy={geo.y(points[i].value!)} r={1.9} {...fade(0.1)} />
              ))}
              {geo.daily.isolated.map(([cx, cy], i) => <circle key={`di${i}`} className="dot-daily" cx={cx} cy={cy} r={1.9} />)}
            </g>
          )}
          {emphasis.line.map((d, i) => <motion.path key={`l${i}`} className="line" d={d} {...draw(0.05)} />)}
          {!avg && sparse && dotIdx.length < 60 && dotIdx.map((i) => (
            <motion.circle key={`s${i}`} className="dot small" cx={geo.x(i)} cy={geo.y(points[i].value!)} r={3} {...fade(0.3 + (i / geo.n) * 0.6)} />
          ))}
          {emphasis.isolated.map(([cx, cy], i) => <circle key={`iso${i}`} className="dot small" cx={cx} cy={cy} r={3} />)}
          {endVal != null && hover == null && (
            <motion.circle className="dot" cx={geo.x(endIdx)} cy={geo.y(endVal)} r={4.5}
              initial={reduce ? false : { scale: 0 }} animate={{ scale: seen ? 1 : 0 }}
              transition={{ type: "spring", stiffness: 500, damping: 18, delay: 0.85 }} />
          )}
        </g>
        {h?.value != null && (
          <g>
            <line className="crosshair" x1={hx} x2={hx} y1={M.top} y2={geo.base} />
            {avg ? (
              <>
                <circle className="dot-daily hover" cx={hx} cy={geo.y(h.value)} r={3.5} />
                {ha?.value != null && <circle className="dot" cx={hx} cy={geo.y(ha.value)} r={4.5} />}
              </>
            ) : <circle className="dot" cx={hx} cy={geo.y(h.value)} r={4.5} />}
          </g>
        )}
      </svg>
      {h?.value != null && (
        <div className="tooltip" style={{ left: Math.min(Math.max(hx, 76), width - 76), top: 0 }} role="status">
          <span className="tt-day">{longDay(h.day)}</span>
          {avg ? (
            <span className="tt-rows">
              <span><i className="sw sw-avg" />7-day avg <strong>{ha?.value != null ? format(ha.value) : "–"}</strong></span>
              <span><i className="sw sw-daily" />That day <strong>{format(h.value)}</strong></span>
            </span>
          ) : <strong className="tt-big">{format(h.value)}</strong>}
        </div>
      )}
    </div>
  );
}
