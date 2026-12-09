"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { DEMO } from "@/lib/supabase";
import { signOut } from "./AuthGate";

const TABS = [
  { href: "/", label: "Today", icon: "M12 3v2M12 19v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M3 12h2M19 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z" },
  { href: "/trends/", label: "Trends", icon: "M3 17l5-5 4 4 8-8M15 8h5v5" },
  { href: "/log/", label: "Log", icon: "M12 5v14M5 12h14" },
];

export default function Nav() {
  const path = usePathname();
  const norm = (p: string) => (p.endsWith("/") ? p : p + "/");
  return (
    <nav className="tabs" aria-label="Main">
      <span className="brand">Fitness Hub</span>
      {TABS.map((t) => {
        const active = norm(path) === norm(t.href);
        return (
          <Link key={t.href} href={t.href} className={active ? "tab active" : "tab"}
            aria-current={active ? "page" : undefined}>
            <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
              <path d={t.icon} fill="none" stroke="currentColor" strokeWidth="2"
                strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            <span>{t.label}</span>
          </Link>
        );
      })}
      {!DEMO && (
        <button className="tab signout" onClick={() => signOut()}>Sign out</button>
      )}
    </nav>
  );
}
