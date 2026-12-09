"use client";
import { useMemo, useState } from "react";
import { useAsync } from "@/lib/useAsync";
import { deleteWorkout, getWorkouts } from "@/lib/data";
import { fmt } from "@/lib/format";
import { durationMin, thisMonth, workoutRecords } from "@/lib/progress";
import ActivityCard, { fmtMinutes } from "@/components/ActivityCard";
import { Button, ButtonLink, EmptyState, ErrorState, PageHead, Segmented, Skeleton } from "@/components/ui";
import type { Workout } from "@/lib/types";

const PAGE = 20;

export default function ActivityPage() {
  const { data, error, loading, reload } = useAsync(() => getWorkouts(500), []);
  const [sport, setSport] = useState("All");
  const [shown, setShown] = useState(PAGE);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const workouts = data ?? [];
  const records = useMemo(() => workoutRecords(workouts), [workouts]);
  // Filter by the most common sports, so the control stays short.
  const sports = useMemo(() => {
    const count = new Map<string, number>();
    for (const w of workouts) count.set(w.sport ?? "Workout", (count.get(w.sport ?? "Workout") ?? 0) + 1);
    return ["All", ...[...count.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([s]) => s)];
  }, [workouts]);
  const list = sport === "All" ? workouts : workouts.filter((w) => (w.sport ?? "Workout") === sport);

  async function remove(w: Workout) {
    if (!confirm(`Delete ${w.sport ?? "this workout"}? This can't be undone.`)) return;
    setDeleting(w.id);
    setActionError(null);
    try {
      await deleteWorkout(w.id);
      reload();
    } catch (e) {
      setActionError((e as Error).message);
    } finally {
      setDeleting(null);
    }
  }

  return (
    <main className="page">
      <PageHead title="Activity" sub="Workouts" right={data && data.length > 0 && <ButtonLink href="/log/?tab=workout" variant="secondary">+ Workout</ButtonLink>} />
      {error && !data ? <ErrorState message={error} onRetry={reload} />
        : !data ? <FeedSkeleton />
        : !workouts.length ? (
          <EmptyState title="No workouts yet"
            body="WHOOP workouts show up here after the next sync. Did something without the band? Add it by hand."
            action={{ label: "Log your first workout", href: "/log/?tab=workout" }} />
        ) : (
          <div className="stack" style={{ opacity: loading ? 0.6 : 1 }}>
            <MonthSummary workouts={workouts} />
            {sports.length > 2 && (
              <div className="scroll-x">
                <Segmented label="Sport" value={sport} onChange={(s) => { setSport(s); setShown(PAGE); }}
                  options={sports.map((s) => ({ value: s, label: s }))} />
              </div>
            )}
            {actionError && <p className="form-msg bad" role="alert">{actionError}</p>}
            <div className="grid-2">
              {list.slice(0, shown).map((w) => (
                <ActivityCard key={w.id} w={w} badges={records.get(w.id)}
                  onDelete={() => remove(w)} deleting={deleting === w.id} />
              ))}
            </div>
            {list.length > shown && (
              <Button onClick={() => setShown((n) => n + PAGE)}>Show {Math.min(PAGE, list.length - shown)} more</Button>
            )}
          </div>
        )}
    </main>
  );
}

function MonthSummary({ workouts }: { workouts: Workout[] }) {
  const month = thisMonth(workouts);
  const minutes = month.reduce((a, w) => a + (durationMin(w) ?? 0), 0);
  const km = month.reduce((a, w) => a + (w.distance_m ?? 0), 0) / 1000;
  const name = new Date().toLocaleString("en-US", { month: "long" });
  return (
    <section className="card month" aria-label={`${name} so far`}>
      <span className="label">{name} so far</span>
      <dl className="activity-stats">
        <div><dt className="label">Workouts</dt><dd className="num-display">{month.length}</dd></div>
        <div><dt className="label">Time</dt><dd className="num-display">{fmtMinutes(minutes)}</dd></div>
        <div><dt className="label">Distance</dt><dd className="num-display">{fmt(km, 1)}<span className="unit">km</span></dd></div>
      </dl>
    </section>
  );
}

function FeedSkeleton() {
  return (
    <div className="stack" aria-busy="true" aria-label="Loading workouts">
      <div className="card"><Skeleton w="30%" h={14} /><div style={{ height: 12 }} /><Skeleton h={34} /></div>
      <div className="grid-2">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="card stack"><Skeleton w="45%" h={24} /><Skeleton h={14} /><Skeleton h={34} /></div>
        ))}
      </div>
    </div>
  );
}
