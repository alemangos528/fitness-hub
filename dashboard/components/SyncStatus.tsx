"use client";
import { ago } from "@/lib/dates";
import type { SyncRun } from "@/lib/types";

type Status = Record<string, { last?: SyncRun; lastOk?: SyncRun }>;

// How stale each source may get before we warn: WHOOP syncs every 6 h,
// Apple Health once a day when you open WHOOP in the morning.
const SOURCES = [
  { fn: "whoop-sync", label: "WHOOP", staleHours: 13 },
  { fn: "health-ingest", label: "Health", staleHours: 36 },
];

/** Two small chips: green dot = fresh; yellow dot + words = stale or failing. */
export default function SyncStatus({ status }: { status: Status }) {
  return (
    <>
      {SOURCES.map(({ fn, label, staleHours }) => {
        const s = status[fn] ?? {};
        const okAt = s.lastOk?.ran_at;
        const failing = !!s.last && !s.last.ok;
        const stale = !okAt || Date.now() - new Date(okAt).getTime() > staleHours * 3600_000;
        const warn = failing || stale;
        const text = failing ? `${label} sync failing` : okAt ? `${label} ${ago(okAt)}` : `${label} not synced`;
        const err = failing ? String((s.last!.details as { error?: string } | null)?.error ?? "") : "";
        return (
          <span key={fn} className={warn ? "chip warn" : "chip"} title={err || undefined}>
            <span className="dot" aria-hidden="true" />
            {warn && <span className="sr-only">Warning: </span>}
            {text}
          </span>
        );
      })}
    </>
  );
}
