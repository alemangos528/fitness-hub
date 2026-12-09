"use client";
// Shared UI primitives. Every interactive one has hover, press, focus-visible,
// loading and disabled states defined in globals.css.
import Link from "next/link";
import { DEMO } from "@/lib/supabase";
import type { ButtonHTMLAttributes, ReactNode } from "react";

// ---------- Button ----------
type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "danger";
  size?: "normal" | "small";
  loading?: boolean;
  block?: boolean;
};

export function Button({
  variant = "secondary", size = "normal", loading = false, block = false,
  className = "", children, disabled, ...rest
}: ButtonProps) {
  const cls = ["btn", variant !== "secondary" && variant, size === "small" && "small", block && "block", className]
    .filter(Boolean).join(" ");
  return (
    <button {...rest} className={cls} disabled={disabled || loading} aria-busy={loading || undefined}>
      {loading && <span className="spinner" aria-hidden="true" />}
      {children}
    </button>
  );
}

export function ButtonLink({ href, children, variant = "primary" }: { href: string; children: ReactNode; variant?: "primary" | "secondary" }) {
  return <Link href={href} className={variant === "primary" ? "btn primary" : "btn"}>{children}</Link>;
}

// ---------- Segmented control (radio group) ----------
export function Segmented<T extends string | number>({
  options, value, onChange, label,
}: { options: { value: T; label: string }[]; value: T; onChange: (v: T) => void; label: string }) {
  return (
    <div className="seg-group" role="radiogroup" aria-label={label}
      onKeyDown={(e) => {
        const i = options.findIndex((o) => o.value === value);
        const next = e.key === "ArrowRight" ? i + 1 : e.key === "ArrowLeft" ? i - 1 : -1;
        if (next >= 0 && next < options.length) {
          e.preventDefault();
          onChange(options[next].value);
          (e.currentTarget.children[next] as HTMLElement)?.focus();
        }
      }}>
      {options.map((o) => (
        <button key={String(o.value)} type="button" role="radio" className="seg"
          aria-checked={o.value === value} tabIndex={o.value === value ? 0 : -1}
          onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

// ---------- Loading / empty / error ----------
export function Skeleton({ w = "100%", h = 16, r }: { w?: number | string; h?: number | string; r?: number }) {
  return <span className="skeleton" style={{ width: w, height: h, borderRadius: r }} aria-hidden="true" />;
}

export function EmptyState({ title, body, action, icon = "+" }: {
  title: string;
  body?: string;
  action?: { label: string; href?: string; onClick?: () => void };
  icon?: string;
}) {
  return (
    <div className="state-box">
      <span className="state-icon" aria-hidden="true">{icon}</span>
      <div>
        <h3>{title}</h3>
        {body && <p className="muted small">{body}</p>}
      </div>
      {action && (action.href
        ? <ButtonLink href={action.href}>{action.label}</ButtonLink>
        : <Button variant="primary" onClick={action.onClick}>{action.label}</Button>)}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="state-box error" role="alert">
      <span className="state-icon" aria-hidden="true">!</span>
      <div>
        <h3>Couldn&apos;t load your data</h3>
        <p className="muted small">{message}</p>
      </div>
      {onRetry && <Button onClick={onRetry}>Retry</Button>}
    </div>
  );
}

// ---------- Data primitives ----------
export function ProgressBar({ value, max, label }: { value: number; max: number; label: string }) {
  const pct = Math.max(0, Math.min(100, (value / max) * 100));
  return (
    <div className={pct >= 100 ? "progress done" : "progress"} role="progressbar"
      aria-label={label} aria-valuemin={0} aria-valuemax={max} aria-valuenow={Math.round(value)}>
      <span style={{ width: `${pct}%` }} />
    </div>
  );
}

/** Circular gauge. `sweep` < 360 draws an open gauge (e.g. 270° for strain). */
export function Ring({
  value, max, color, size = 160, stroke = 12, sweep = 360, label, children,
}: {
  value: number | null; max: number; color: string; size?: number; stroke?: number; sweep?: number;
  label: string; children?: ReactNode;
}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const arc = (c * sweep) / 360;
  const frac = value == null ? 0 : Math.max(0, Math.min(1, value / max));
  const rotate = sweep === 360 ? -90 : 90 + (360 - sweep) / 2;
  return (
    <div className="ring" style={{ width: size, height: size, position: "relative" }} role="img" aria-label={label}>
      <svg width={size} height={size} style={{ transform: `rotate(${rotate}deg)` }} aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--track)" strokeWidth={stroke}
          strokeDasharray={`${arc} ${c}`} strokeLinecap="round" />
        {frac > 0 && (
          <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={stroke}
            strokeDasharray={`${arc * frac} ${c}`} strokeLinecap="round"
            style={{ transition: "stroke-dasharray var(--base) ease-out" }} />
        )}
      </svg>
      <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", textAlign: "center" }}>
        {children}
      </div>
    </div>
  );
}

export function Flame({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path fill="currentColor" d="M12 2c1 3.5-1.6 5.2-1.6 8 0 1.3.9 2.3 2 2.3 1.4 0 2.1-1.3 1.6-3 2.7 1.7 4 4.3 4 6.6A6 6 0 0 1 12 22a6 6 0 0 1-6-6c0-4.5 4.3-7.4 6-14z" />
    </svg>
  );
}

export function Streak({ days, unit = "day" }: { days: number; unit?: string }) {
  return (
    <span className={days > 0 ? "streak" : "streak cold"} aria-label={`${days} ${unit} streak`}>
      <Flame /> {days}
    </span>
  );
}

export function Badge({ children, celebrate }: { children: ReactNode; celebrate?: boolean }) {
  return <span className={celebrate ? "badge celebrate" : "badge"}>{children}</span>;
}

export type Zone = "green" | "yellow" | "red";
export function ZonePill({ zone }: { zone: Zone }) {
  return <span className={`zone ${zone}`}>{zone}</span>;
}

export function PageHead({ title, sub, right }: { title: string; sub?: ReactNode; right?: ReactNode }) {
  return (
    <header className="page-head">
      <div>
        {sub && <span className="label when">{sub}</span>}
        <h1>{title}</h1>
      </div>
      <div className="chips">
        {DEMO && <span className="chip sample">Sample data</span>}
        {right}
      </div>
    </header>
  );
}
