"use client";
// Motion vocabulary for the whole app. Two speeds, on purpose:
//  - Feedback (press, toggle, hover): springs that settle in ~150 ms. Never makes you wait.
//  - Reveals (data arriving): one-off 0.5–1 s eases. Rings fill, lines draw, numbers count up.
// MotionConfig reducedMotion="user" turns transforms off for people who ask for less motion;
// CountUp and the CSS keyframes check the same preference.
import Link from "next/link";
import { createPortal } from "react-dom";
import {
  AnimatePresence, MotionConfig, animate, motion, useDragControls, useReducedMotion,
} from "motion/react";
import {
  useEffect, useLayoutEffect, useRef, useState, type ComponentProps, type ReactNode,
} from "react";

export const EASE_OUT = [0.22, 1, 0.36, 1] as const;
/** Snappy, barely-there overshoot: presses, toggles, sliding indicators. */
export const SPRING = { type: "spring", stiffness: 560, damping: 36, mass: 0.7 } as const;
/** Softer, for things that travel further (sheets). */
export const SPRING_SHEET = { type: "spring", stiffness: 420, damping: 40 } as const;
const TAP = { scale: 0.975 };

export function MotionProvider({ children }: { children: ReactNode }) {
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}

// ---------- entrances ----------
const stagger = {
  hidden: {},
  show: { transition: { staggerChildren: 0.06, delayChildren: 0.03 } },
};
const rise = {
  hidden: { opacity: 0, y: 14 },
  show: { opacity: 1, y: 0, transition: { duration: 0.5, ease: EASE_OUT } },
};

/** Children wrapped in <Rise> fade up one after another. */
export function Stagger({ children, className, style }: { children: ReactNode; className?: string; style?: React.CSSProperties }) {
  return (
    <motion.div className={className} style={style} variants={stagger} initial="hidden" animate="show">
      {children}
    </motion.div>
  );
}

export function Rise({ children, className, id }: { children: ReactNode; className?: string; id?: string }) {
  return <motion.div className={className} id={id} variants={rise}>{children}</motion.div>;
}

// ---------- pressables ----------
const MotionLink = motion.create(Link);

/** A link that gives under your thumb. */
export function TapLink({ className, children, ...rest }: ComponentProps<typeof MotionLink>) {
  return (
    <MotionLink className={className} whileTap={TAP} transition={SPRING} {...rest}>
      {children}
    </MotionLink>
  );
}

export function TapButton({ className, children, ...rest }: ComponentProps<typeof motion.button>) {
  return (
    <motion.button type="button" className={className} whileTap={TAP} transition={SPRING} {...rest}>
      {children}
    </motion.button>
  );
}

// ---------- numbers ----------
const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/** Counts from the previous value (0 on first show) to `value`. Text is set directly, no re-renders. */
export function CountUp({ value, format, className, duration = 0.9 }: {
  value: number | null; format: (v: number) => string; className?: string; duration?: number;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const prev = useRef<number | null>(null);
  const reduce = useReducedMotion();
  useIsoLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (value == null) { el.textContent = "–"; prev.current = null; return; }
    const from = prev.current ?? 0;
    prev.current = value;
    if (reduce || from === value) { el.textContent = format(value); return; }
    el.textContent = format(from);
    const c = animate(from, value, { duration, ease: EASE_OUT, onUpdate: (v) => { el.textContent = format(v); } });
    return () => c.stop();
  }, [value, reduce]);
  return <span ref={ref} className={className}>{value == null ? "–" : format(value)}</span>;
}

// ---------- celebration ----------
/** A small burst of sparks behind a badge. Change `fire` to replay. */
export function Burst({ fire = 0, count = 10 }: { fire?: number; count?: number }) {
  const reduce = useReducedMotion();
  if (reduce) return null;
  return (
    <span className="burst" aria-hidden="true" key={fire}>
      {Array.from({ length: count }, (_, i) => {
        const a = (i / count) * Math.PI * 2 + 0.3;
        const d = 26 + (i % 3) * 8;
        return (
          <motion.i key={i} className={i % 3 === 0 ? "spark alt" : "spark"}
            initial={{ x: 0, y: 0, scale: 1, opacity: 1 }}
            animate={{ x: Math.cos(a) * d, y: Math.sin(a) * d, scale: 0.3, opacity: 0 }}
            transition={{ duration: 0.65, ease: EASE_OUT, delay: 0.05 }} />
        );
      })}
    </span>
  );
}

// ---------- sheet ----------
function useMedia(query: string) {
  const [match, setMatch] = useState(false);
  useEffect(() => {
    const m = window.matchMedia(query);
    setMatch(m.matches);
    const on = () => setMatch(m.matches);
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, [query]);
  return match;
}

/**
 * Bottom sheet on phones (drag the handle down to close), centred dialog on iPad.
 * Escape, the backdrop and the close button all close it; focus is trapped inside and
 * returned to whatever opened it.
 */
export function Sheet({ open, onClose, label, children }: {
  open: boolean; onClose: () => void; label: string; children: ReactNode;
}) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const wide = useMedia("(min-width: 768px)");
  const panel = useRef<HTMLDivElement>(null);
  const drag = useDragControls();
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    if (!open) return;
    const opener = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const t = setTimeout(() => panel.current?.focus(), 40);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.preventDefault(); close.current(); return; }
      if (e.key !== "Tab" || !panel.current) return;
      const f = [...panel.current.querySelectorAll<HTMLElement>("button, a[href], input, select, textarea, [tabindex]:not([tabindex='-1'])")]
        .filter((el) => !el.hasAttribute("disabled"));
      if (!f.length) return;
      const first = f[0], last = f[f.length - 1];
      if (e.shiftKey && (document.activeElement === first || document.activeElement === panel.current)) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      clearTimeout(t);
      document.body.style.overflow = overflow;
      document.removeEventListener("keydown", onKey);
      opener?.focus?.({ preventScroll: true });
    };
  }, [open]);

  if (!mounted) return null;
  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div key="sheet" className="sheet-wrap" initial="closed" animate="open" exit="closed">
          <motion.div className="sheet-backdrop" onClick={onClose}
            variants={{ closed: { opacity: 0 }, open: { opacity: 1 } }} transition={{ duration: 0.2 }} />
          <motion.div
            ref={panel} className="sheet" role="dialog" aria-modal="true" aria-label={label} tabIndex={-1}
            variants={wide
              ? { closed: { opacity: 0, scale: 0.96, y: 16 }, open: { opacity: 1, scale: 1, y: 0 } }
              : { closed: { y: "100%" }, open: { y: 0 } }}
            transition={SPRING_SHEET}
            drag={wide ? false : "y"} dragListener={false} dragControls={drag}
            dragConstraints={{ top: 0, bottom: 0 }} dragElastic={{ top: 0, bottom: 0.7 }}
            onDragEnd={(_, i) => { if (i.offset.y > 110 || i.velocity.y > 650) onClose(); }}
          >
            <div className="sheet-handle" onPointerDown={(e) => drag.start(e)} aria-hidden="true"><span /></div>
            <button type="button" className="sheet-close" onClick={onClose} aria-label="Close">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
            </button>
            <div className="sheet-body">{children}</div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

export { AnimatePresence, motion };
