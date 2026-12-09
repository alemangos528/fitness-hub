"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion } from "motion/react";
import { SPRING } from "./motion";
import { DEMO } from "@/lib/supabase";
import { signOut } from "./AuthGate";

const ICONS = {
  today: <><circle cx="12" cy="12" r="8" /><path d="M12 4a8 8 0 0 1 7.6 10.5" strokeWidth="3" /></>,
  activity: <path d="M3 12h4l3-7 4 14 3-7h4" />,
  trends: <path d="M4 19V5M4 19h16M8 15l4-4 3 3 5-6" />,
  log: <path d="M12 5v14M5 12h14" />,
};

const TABS = [
  { href: "/", label: "Today", icon: ICONS.today },
  { href: "/activity/", label: "Activity", icon: ICONS.activity },
  { href: "/trends/", label: "Trends", icon: ICONS.trends },
  { href: "/log/", label: "Log", icon: ICONS.log },
] as const;

export default function Nav() {
  const path = usePathname();
  const norm = (p: string) => (p.endsWith("/") ? p : p + "/");
  return (
    <nav className="nav" aria-label="Main">
      <span className="nav-brand" aria-hidden="true">
        <svg width="36" height="36" viewBox="0 0 512 512">
          <rect width="512" height="512" rx="112" fill="var(--text)" />
          <path d="M96 300 L176 300 L214 196 L268 372 L314 240 L338 300 L416 300" fill="none"
            stroke="var(--effort)" strokeWidth="40" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </span>
      {TABS.map((t) => {
        const active = norm(path) === t.href;
        return (
          <Link key={t.href} href={t.href} className="nav-item" aria-current={active ? "page" : undefined}>
            {/* One indicator, shared between tabs: it slides to the tab you open. */}
            {active && <motion.span layoutId="nav-indicator" className="nav-indicator" transition={SPRING} />}
            <motion.svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2"
              strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"
              whileTap={{ scale: 0.82 }} animate={{ scale: active ? 1.08 : 1 }} transition={SPRING}>{t.icon}</motion.svg>
            <span className="nav-label">{t.label}</span>
          </Link>
        );
      })}
      {!DEMO && (
        <button className="nav-item nav-signout" onClick={() => signOut()}>
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2"
            strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10" />
          </svg>
          <span>Sign out</span>
        </button>
      )}
    </nav>
  );
}
