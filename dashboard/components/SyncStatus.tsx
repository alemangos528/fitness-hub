"use client";
import { ago } from "@/lib/dates";
import type { SyncRun } from "@/lib/types";

type Status = Record<string, { last?: SyncRun; lastOk?: SyncRun }>;

// How stale each source may get before we warn: WHOOP syncs every 6 h,
// Apple Health once a day when you open WHOOP in the morning.
const SOURCES = [
  { fn: "whoop-sync", label: "WHOOP", staleHours: 13 },
  { fn: "health-ingest", label: "Apple Health", staleHours: 36 },
];

export default function SyncStatus({ status }: { status: Status }) {
  return (
    <ul className="sync" aria-label="Data freshness">
      {SOURCES.map(({ fn, label, staleHours }) => {
        const s = status[fn] ?? {};
        const okAt = s.lastOk?.ran_at;
        const failing = s.last && !s.last.ok;
        const stale = !okAt || Date.now() - new Date(okAt).getTime() > staleHours * 3600_000;
        const warn = failing || stale;
        let text = okAt ? `${label} updated ${ago(okAt)}` : `${label}: no data yet`;
        if (failing) text += ` · last attempt failed`;
        const err = failing ? String((s.last!.details as { error?: string } | null)?.error ?? "") : "";
        return (
          <li key={fn} className={warn ? "warn" : "ok"} title={err || undefined}>
            <span className="status-icon" aria-hidden="true">{warn ? "!" : "✓"}</span>
            <span>{warn ? <strong>{text}</strong> : text}</span>
          </li>
        );
      })}
    </ul>
  );
}
