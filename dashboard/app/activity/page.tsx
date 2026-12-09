"use client";
import { useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { useAsync } from "@/lib/useAsync";
import { deleteWorkout, getWorkouts } from "@/lib/data";
import { fmt } from "@/lib/format";
import { durationMin, thisMonth, workoutRecords } from "@/lib/progress";
import ActivityCard, { fmtMinutes } from "@/components/ActivityCard";
import WorkoutSheet from "@/components/WorkoutSheet";
import { CountUp, EASE_OUT, Rise, SPRING, Stagger } from "@/components/motion";
import { Button, ButtonLink, EmptyState, ErrorState, PageHead, Segmented, Skeleton } from "@/components/ui";
import type { Workout } from "@/lib/types";

const PAGE = 20;

export default function ActivityPage() {
  const { data, error, loading, reload } = useAsync(() => getWorkouts(500), []);
  const [sport, setSport] = useState("All");
  const [shown, setShown] = useState(PAGE);
  const [open, setOpen] = useState<Workout | null>(null);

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
    await deleteWorkout(w.id);   // a throw shows in the sheet
    reload();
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
          <Stagger className="stack" style={{ opacity: loading ? 0.6 : 1 }}>
            <Rise><MonthSummary workouts={workouts} /></Rise>
            {sports.length > 2 && (
              <Rise className="scroll-x">
                <Segmented label="Sport" value={sport} onChange={(s) => { setSport(s); setShown(PAGE); }}
                  options={sports.map((s) => ({ value: s, label: s }))} />
              </Rise>
            )}
            <Rise>
              {/* Cards glide into place when the filter changes. */}
              <motion.div className="feed" layout transition={SPRING}>
                <AnimatePresence mode="popLayout" initial={false}>
                  {list.slice(0, shown).map((w) => (
                    <motion.div key={w.id} layout transition={SPRING}
                      initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.96, transition: { duration: 0.15, ease: EASE_OUT } }}>
                      <ActivityCard w={w} badges={records.get(w.id)} onOpen={() => setOpen(w)} />
                    </motion.div>
                  ))}
                </AnimatePresence>
              </motion.div>
            </Rise>
            {list.length > shown && (
              <Button onClick={() => setShown((n) => n + PAGE)}>Show {Math.min(PAGE, list.length - shown)} more</Button>
            )}
          </Stagger>
        )}
      <WorkoutSheet w={open} badges={open ? records.get(open.id) : []} onClose={() => setOpen(null)} onDelete={remove} />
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
        <div><dt className="label">Workouts</dt><dd className="num-display"><CountUp value={month.length} format={(v) => fmt(v)} /></dd></div>
        <div><dt className="label">Time</dt><dd className="num-display"><CountUp value={minutes} format={fmtMinutes} /></dd></div>
        <div><dt className="label">Distance</dt><dd className="num-display"><CountUp value={km} format={(v) => fmt(v, 1)} /><span className="unit">km</span></dd></div>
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
