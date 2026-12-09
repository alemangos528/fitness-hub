"use client";
// Shared UI primitives. Every interactive one has hover, press, focus-visible,
// loading and disabled states defined in globals.css.
import Link from "next/link";
import { useEffect, useId, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { DEMO } from "@/lib/supabase";
import { Burst, EASE_OUT, SPRING } from "./motion";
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

/**
 * Delete without a pop-up: the first tap arms it (turns red and says so), a second tap within
 * 4 s deletes. Errors from `onConfirm` are shown under it.
 */
export function ConfirmDelete({ onConfirm, label = "Delete", armedLabel = "Tap again to delete", size, block, name }: {
  onConfirm: () => Promise<void>; label?: string; armedLabel?: string; size?: "small"; block?: boolean; name?: string;
}) {
  const [armed, setArmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!armed) return;
    const t = setTimeout(() => setArmed(false), 4000);
    return () => clearTimeout(t);
  }, [armed]);
  return (
    <span className={block ? "confirm block" : "confirm"}>
      <Button variant="danger" size={size === "small" ? "small" : "normal"} block={block} loading={busy}
        className={armed ? "armed" : undefined} aria-label={name ? `${armed ? armedLabel : label}: ${name}` : undefined}
        onClick={async () => {
          if (!armed) { setArmed(true); setError(null); return; }
          setBusy(true);
          try { await onConfirm(); } catch (e) { setError((e as Error).message); } finally { setBusy(false); setArmed(false); }
        }}>
        {armed ? (size === "small" ? "Sure?" : armedLabel) : label}
      </Button>
      {error && <span className="form-msg bad" role="alert">{error}</span>}
    </span>
  );
}

export function ButtonLink({ href, children, variant = "primary" }: { href: string; children: ReactNode; variant?: "primary" | "secondary" }) {
  return <Link href={href} className={variant === "primary" ? "btn primary" : "btn"}>{children}</Link>;
}

// ---------- Segmented control (radio group) ----------
// The selected pill slides to the option you tap (shared layout animation).
export function Segmented<T extends string | number>({
  options, value, onChange, label,
}: { options: { value: T; label: string }[]; value: T; onChange: (v: T) => void; label: string }) {
  const id = useId();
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
      {options.map((o) => {
        const on = o.value === value;
        return (
          <motion.button key={String(o.value)} type="button" role="radio" className="seg"
            aria-checked={on} tabIndex={on ? 0 : -1} whileTap={{ scale: 0.94 }} transition={SPRING}
            onClick={() => onChange(o.value)}>
            {on && <motion.span layoutId={`seg${id}`} className="seg-pill" transition={SPRING} aria-hidden="true" />}
            <span className="seg-label">{o.label}</span>
          </motion.button>
        );
      })}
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
  const reduce = useReducedMotion();
  return (
    <div className={pct >= 100 ? "progress done" : "progress"} role="progressbar"
      aria-label={label} aria-valuemin={0} aria-valuemax={max} aria-valuenow={Math.round(value)}>
      <motion.span initial={reduce ? false : { width: "0%" }} animate={{ width: `${pct}%` }}
        transition={{ duration: 0.9, ease: EASE_OUT, delay: 0.15 }} />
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
  const reduce = useReducedMotion();
  return (
    <div className="ring" style={{ width: size, height: size, position: "relative" }} role="img" aria-label={label}>
      <svg width={size} height={size} style={{ transform: `rotate(${rotate}deg)` }} aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--track)" strokeWidth={stroke}
          strokeDasharray={`${arc} ${c}`} strokeLinecap="round" />
        {frac > 0 && (
          <motion.circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={stroke}
            strokeLinecap="round"
            initial={reduce ? false : { strokeDasharray: `0 ${c}` }} animate={{ strokeDasharray: `${arc * frac} ${c}` }}
            transition={{ duration: 1.1, ease: EASE_OUT, delay: 0.1 }} />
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

/** `celebrate` pops the badge in with a burst of sparks: for things just earned. */
export function Badge({ children, celebrate }: { children: ReactNode; celebrate?: boolean }) {
  return (
    <span className={celebrate ? "badge celebrate" : "badge"}>
      {celebrate && <Burst />}
      {children}
    </span>
  );
}

export function Chevron() {
  return (
    <svg className="chev" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>
  );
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
