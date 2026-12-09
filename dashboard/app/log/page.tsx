"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { EASE_OUT, SPRING } from "@/components/motion";
import { useAsync } from "@/lib/useAsync";
import {
  addMeasurement, addWorkout, deleteMeasurement, getGoals, getMeasurements, setGoal,
} from "@/lib/data";
import { dayOf, relativeDay, shortDay, TZ } from "@/lib/dates";
import { fmt, fmtDuration, parseDuration } from "@/lib/format";
import { MANUAL_METRICS, manualMetric } from "@/lib/metrics";
import { bestMeasurement } from "@/lib/progress";
import {
  Badge, Button, ConfirmDelete, EmptyState, ErrorState, PageHead, Segmented, Skeleton,
} from "@/components/ui";
import type { Goals, Measurement } from "@/lib/types";

type Tab = "measurement" | "workout" | "goals";
const TABS: { value: Tab; label: string }[] = [
  { value: "measurement", label: "Measurement" },
  { value: "workout", label: "Workout" },
  { value: "goals", label: "Goals" },
];

// ---------- time helpers (owner's timezone has no DST) ----------
function nowLocal(): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(new Date());
  const g = (t: string) => parts.find((p) => p.type === t)?.value ?? "00";
  return `${g("year")}-${g("month")}-${g("day")}T${g("hour")}:${g("minute")}`;
}
function localToIso(local: string): string {
  const probe = new Date(local + ":00Z");
  const name = new Intl.DateTimeFormat("en-US", { timeZone: TZ, timeZoneName: "shortOffset" })
    .formatToParts(probe).find((p) => p.type === "timeZoneName")?.value ?? "GMT";
  const m = name.match(/GMT([+-])(\d{1,2})(?::(\d{2}))?/);
  const offMin = m ? (m[1] === "-" ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3] ?? 0)) : 0;
  return new Date(probe.getTime() - offMin * 60_000).toISOString();
}

function showValue(m: Pick<Measurement, "metric" | "value" | "unit">) {
  if (manualMetric(m.metric).kind === "time") return fmtDuration(m.value);
  return `${fmt(m.value, m.value % 1 ? 1 : 0)}${m.unit ? ` ${m.unit}` : ""}`;
}

export default function LogPage() {
  const [tab, setTab] = useState<Tab>("measurement");
  const [dir, setDir] = useState(1);   // slide direction follows the tab order
  useEffect(() => {
    const t = new URLSearchParams(window.location.search).get("tab");
    if (t === "workout" || t === "goals") setTab(t);
  }, []);
  const choose = (t: Tab) => {
    const idx = (x: Tab) => TABS.findIndex((o) => o.value === x);
    setDir(idx(t) >= idx(tab) ? 1 : -1);
    setTab(t);
    const url = new URL(window.location.href);
    url.searchParams.set("tab", t);
    window.history.replaceState(null, "", url);
  };

  return (
    <main className="page">
      <PageHead title="Log" sub="Add by hand" />
      <div className="filters-row"><Segmented label="What to log" value={tab} onChange={choose} options={TABS} /></div>
      <div style={{ height: 12 }} />
      <AnimatePresence mode="wait" initial={false} custom={dir}>
        <motion.div key={tab} custom={dir}
          variants={{
            enter: (d: number) => ({ opacity: 0, x: 24 * d }),
            show: { opacity: 1, x: 0 },
            leave: (d: number) => ({ opacity: 0, x: -24 * d }),
          }}
          initial="enter" animate="show" exit="leave" transition={{ duration: 0.2, ease: EASE_OUT }}>
          {tab === "measurement" && <MeasurementTab />}
          {tab === "workout" && <WorkoutTab />}
          {tab === "goals" && <GoalsTab />}
        </motion.div>
      </AnimatePresence>
    </main>
  );
}

// ---------- Measurement ----------

function MeasurementTab() {
  const { data, error, loading, reload } = useAsync(() => getMeasurements(1000), []);
  const [metric, setMetric] = useState(MANUAL_METRICS[0].key);
  const [custom, setCustom] = useState("");
  const [customUnit, setCustomUnit] = useState("");
  const [value, setValue] = useState("");
  const [when, setWhen] = useState(nowLocal);
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string; pr?: boolean } | null>(null);
  const [invalid, setInvalid] = useState(false);
  const valueRef = useRef<HTMLInputElement>(null);

  const isCustom = metric === "__custom";
  const def = isCustom ? null : manualMetric(metric);
  const isTime = def?.kind === "time";
  const best = !isCustom && data ? bestMeasurement(data, metric) : null;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;                       // no double-saves from double taps
    const key = isCustom
      ? custom.trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "")
      : metric;
    if (!key) return setMsg({ ok: false, text: "Give the measurement a name." });
    const v = isTime ? parseDuration(value) : Number(value.replace(",", "."));
    if (v == null || !Number.isFinite(v) || v <= 0) {
      setInvalid(true);
      valueRef.current?.focus();
      return setMsg({ ok: false, text: isTime ? "Enter a time like 3:42." : "Enter a number above 0." });
    }
    setInvalid(false);
    setSaving(true);
    setMsg(null);
    try {
      const prevBest = data ? bestMeasurement(data, key) : null;
      const saved = await addMeasurement({
        metric: key, value: v,
        unit: isCustom ? customUnit.trim() || null : def!.unit,
        measured_at: localToIso(when),
        note: note.trim() || null,
      });
      const better = manualMetric(key).better;
      const pr = !!prevBest && (better === "up" ? v > prevBest.value : better === "down" ? v < prevBest.value : false);
      setValue("");
      setNote("");
      setMsg({ ok: true, pr, text: pr ? `${showValue(saved)}: new personal record!` : `Saved ${showValue(saved)}.` });
      reload();
    } catch (err) {
      setMsg({ ok: false, text: (err as Error).message });
    } finally {
      setSaving(false);
    }
  }

  async function remove(m: Measurement) {
    await deleteMeasurement(m.id);
    reload();
  }

  /** Tap a history row to log the same thing again. */
  function again(m: Measurement) {
    const known = MANUAL_METRICS.some((x) => x.key === m.metric);
    setMetric(known ? m.metric : "__custom");
    if (!known) { setCustom(manualMetric(m.metric).label); setCustomUnit(m.unit ?? ""); }
    setValue(""); setMsg(null); setInvalid(false);
    valueRef.current?.scrollIntoView({ block: "center", behavior: "smooth" });
    setTimeout(() => valueRef.current?.focus({ preventScroll: true }), 250);
  }

  return (
    <div className="grid-2 log-grid">
      <form className="card form" onSubmit={submit} noValidate>
        <h2>New measurement</h2>
        <label className="field">
          <span>What</span>
          <select value={metric} onChange={(e) => { setMetric(e.target.value); setValue(""); setMsg(null); setInvalid(false); }}>
            {MANUAL_METRICS.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}
            <option value="__custom">Something else…</option>
          </select>
        </label>
        {best && (
          <p className="best">
            <span className="label">Your best</span>{" "}
            <strong className="num-display">{showValue(best)}</strong>{" "}
            <span className="muted small">{shortDay(dayOf(best.measured_at))}</span>
          </p>
        )}
        {isCustom && (
          <div className="row">
            <label className="field"><span>Name</span>
              <input value={custom} onChange={(e) => setCustom(e.target.value)} placeholder="e.g. bench press 1RM" /></label>
            <label className="field narrow"><span>Unit</span>
              <input value={customUnit} onChange={(e) => setCustomUnit(e.target.value)} placeholder="kg" /></label>
          </div>
        )}
        <label className="field">
          <span>{isTime ? "Time (m:ss)" : `Value${def?.unit ? ` (${def.unit})` : ""}`}</span>
          <input ref={valueRef} inputMode={isTime ? "text" : "decimal"} value={value}
            placeholder={isTime ? "3:42" : ""} aria-invalid={invalid || undefined}
            onChange={(e) => { setValue(e.target.value); setInvalid(false); }} />
        </label>
        <label className="field"><span>When</span>
          <input type="datetime-local" required value={when} onChange={(e) => setWhen(e.target.value)} /></label>
        <label className="field"><span>Note</span>
          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="optional" /></label>
        <AnimatePresence initial={false}>
          {msg && (
            <motion.p key={msg.text} className={`form-msg ${msg.ok ? "good" : "bad"}`} role={msg.ok ? "status" : "alert"}
              initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.2, ease: EASE_OUT }}>
              {msg.pr && <><Badge celebrate>New PR</Badge>{" "}</>}{msg.text}
            </motion.p>
          )}
        </AnimatePresence>
        <Button type="submit" variant="primary" block loading={saving}>{saving ? "Saving" : "Save"}</Button>
      </form>

      <section className="card flush" aria-label="History">
        <div className="section-head pad"><h2>History</h2></div>
        {error && !data ? <div className="pad"><ErrorState message={error} onRetry={reload} /></div>
          : !data ? <div className="pad stack" aria-busy="true">{[0, 1, 2, 3].map((i) => <Skeleton key={i} h={44} />)}</div>
          : !data.length ? (
            <div className="pad">
              <EmptyState title="Nothing logged yet" body="Your first entry becomes the record to beat."
                action={{ label: "Log your first measurement", onClick: () => valueRef.current?.focus() }} />
            </div>
          ) : (
            <ul className="rows" style={{ opacity: loading ? 0.6 : 1 }}>
              <AnimatePresence initial={false}>
                {data.slice(0, 100).map((m) => {
                  const isBest = bestMeasurement(data, m.metric)?.id === m.id;
                  const label = manualMetric(m.metric).label;
                  return (
                    <motion.li key={m.id} className="row-item" layout="position" transition={SPRING}
                      initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }}
                      exit={{ opacity: 0, height: 0, transition: { duration: 0.2, ease: EASE_OUT } }}
                      style={{ overflow: "hidden" }}>
                      <button type="button" className="row-main" onClick={() => again(m)}
                        aria-label={`${showValue(m)} ${label}, ${relativeDay(dayOf(m.measured_at))}. Log another ${label}`}>
                        <span className="num-display history-val">{showValue(m)}</span>{" "}
                        <span>{label}</span>{" "}
                        {isBest && <Badge>PR</Badge>}
                        <span className="muted small" style={{ display: "block" }}>{relativeDay(dayOf(m.measured_at))}{m.note ? ` · ${m.note}` : ""}</span>
                      </button>
                      <ConfirmDelete size="small" name={`${label} ${showValue(m)}`} onConfirm={() => remove(m)} />
                    </motion.li>
                  );
                })}
              </AnimatePresence>
            </ul>
          )}
      </section>
    </div>
  );
}

// ---------- Workout ----------

const SPORTS = ["Running", "Cycling", "Weightlifting", "Functional Fitness", "Swimming", "Walking", "Yoga", "Soccer"];

/** "45", "1:10" (h:mm) → minutes. */
function parseMinutes(text: string): number | null {
  const t = text.trim();
  if (/^\d+(\.\d+)?$/.test(t)) return Number(t);
  const m = t.match(/^(\d+):(\d{1,2})$/);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

function WorkoutTab() {
  const [sport, setSport] = useState(SPORTS[0]);
  const [otherSport, setOtherSport] = useState("");
  const [start, setStart] = useState(nowLocal);
  const [duration, setDuration] = useState("");
  const [distance, setDistance] = useState("");
  const [hr, setHr] = useState("");
  const [kcal, setKcal] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [bad, setBad] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const opt = (s: string) => (s.trim() ? Number(s.replace(",", ".")) : null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;
    const name = sport === "__other" ? otherSport.trim() : sport;
    const mins = parseMinutes(duration);
    const km = opt(distance), avgHr = opt(hr), energy = opt(kcal);
    const fail = (field: string, text: string) => { setBad(field); setMsg({ ok: false, text }); };
    if (!name) return fail("sport", "Name the sport.");
    if (mins == null || mins <= 0 || mins > 24 * 60) return fail("duration", "Enter a duration like 45 or 1:10.");
    if (km != null && !(km > 0 && km < 1000)) return fail("distance", "Distance should be in km, above 0.");
    if (avgHr != null && !(avgHr >= 30 && avgHr <= 230)) return fail("hr", "Average heart rate should be 30–230 bpm.");
    if (energy != null && !(energy > 0 && energy < 20000)) return fail("kcal", "Calories should be above 0.");
    setBad(null);
    setSaving(true);
    setMsg(null);
    try {
      const startIso = localToIso(start);
      await addWorkout({
        sport: name,
        start_at: startIso,
        end_at: new Date(new Date(startIso).getTime() + mins * 60_000).toISOString(),
        distance_m: km != null ? Math.round(km * 1000) : null,
        avg_hr: avgHr != null ? Math.round(avgHr) : null,
        kcal: energy != null ? Math.round(energy) : null,
        notes: notes.trim() || null,
      });
      setDuration(""); setDistance(""); setHr(""); setKcal(""); setNotes("");
      setMsg({ ok: true, text: `${name} saved.` });
    } catch (err) {
      setMsg({ ok: false, text: (err as Error).message });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="grid-2 log-grid">
      <form className="card form" onSubmit={submit} noValidate>
        <h2>New workout</h2>
        <p className="muted small" style={{ margin: 0 }}>For sessions without your WHOOP band. WHOOP workouts sync on their own.</p>
        <label className="field"><span>Sport</span>
          <select value={sport} aria-invalid={bad === "sport" || undefined} onChange={(e) => setSport(e.target.value)}>
            {SPORTS.map((s) => <option key={s}>{s}</option>)}
            <option value="__other">Other…</option>
          </select>
        </label>
        {sport === "__other" && (
          <label className="field"><span>Sport name</span>
            <input value={otherSport} aria-invalid={bad === "sport" || undefined} onChange={(e) => setOtherSport(e.target.value)} placeholder="e.g. Climbing" /></label>
        )}
        <label className="field"><span>Start</span>
          <input type="datetime-local" value={start} onChange={(e) => setStart(e.target.value)} /></label>
        <div className="row">
          <label className="field"><span>Duration (min or h:mm)</span>
            <input inputMode="numeric" value={duration} placeholder="45" aria-invalid={bad === "duration" || undefined}
              onChange={(e) => setDuration(e.target.value)} /></label>
          <label className="field"><span>Distance (km)</span>
            <input inputMode="decimal" value={distance} placeholder="optional" aria-invalid={bad === "distance" || undefined}
              onChange={(e) => setDistance(e.target.value)} /></label>
        </div>
        <div className="row">
          <label className="field"><span>Avg HR (bpm)</span>
            <input inputMode="numeric" value={hr} placeholder="optional" aria-invalid={bad === "hr" || undefined}
              onChange={(e) => setHr(e.target.value)} /></label>
          <label className="field"><span>Calories</span>
            <input inputMode="numeric" value={kcal} placeholder="optional" aria-invalid={bad === "kcal" || undefined}
              onChange={(e) => setKcal(e.target.value)} /></label>
        </div>
        <label className="field"><span>Notes</span>
          <input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="optional" /></label>
        {msg && (
          <p className={`form-msg ${msg.ok ? "good" : "bad"}`} role={msg.ok ? "status" : "alert"}>
            {msg.text}{msg.ok && <> <Link href="/activity/" className="link-btn">See it in Activity →</Link></>}
          </p>
        )}
        <Button type="submit" variant="primary" block loading={saving}>{saving ? "Saving" : "Save workout"}</Button>
      </form>
    </div>
  );
}

// ---------- Goals ----------

function GoalsTab() {
  const { data, error, reload } = useAsync(getGoals, []);
  const [form, setForm] = useState<Record<keyof Goals, string> | null>(null);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [bad, setBad] = useState<keyof Goals | null>(null);

  useEffect(() => {
    if (data && !form) setForm({ steps: String(data.steps), protein: String(data.protein) });
  }, [data, form]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!form || saving) return;
    const steps = Number(form.steps), protein = Number(form.protein);
    if (!(steps >= 100 && steps <= 100000)) { setBad("steps"); return setMsg({ ok: false, text: "Step goal should be 100–100,000." }); }
    if (!(protein >= 1 && protein <= 1000)) { setBad("protein"); return setMsg({ ok: false, text: "Protein goal should be 1–1,000 g." }); }
    setBad(null);
    setSaving(true);
    setMsg(null);
    try {
      await Promise.all([setGoal("steps", Math.round(steps)), setGoal("protein", Math.round(protein))]);
      setMsg({ ok: true, text: "Goals saved. Streaks now count against the new targets." });
    } catch (err) {
      setMsg({ ok: false, text: (err as Error).message });
    } finally {
      setSaving(false);
    }
  }

  if (error && !data) return <ErrorState message={error} onRetry={reload} />;
  if (!form) return <div className="card stack" aria-busy="true"><Skeleton w="40%" h={24} /><Skeleton h={48} /><Skeleton h={48} /><Skeleton h={52} /></div>;

  return (
    <div className="grid-2 log-grid">
      <form className="card form" onSubmit={submit} noValidate>
        <h2>Daily goals</h2>
        <p className="muted small" style={{ margin: 0 }}>Drive the progress bars and streaks on Today. Saved to your account, so iPhone and iPad match.</p>
        <label className="field"><span>Steps per day</span>
          <input inputMode="numeric" value={form.steps} aria-invalid={bad === "steps" || undefined}
            onChange={(e) => setForm({ ...form, steps: e.target.value })} /></label>
        <label className="field"><span>Protein per day (g)</span>
          <input inputMode="numeric" value={form.protein} aria-invalid={bad === "protein" || undefined}
            onChange={(e) => setForm({ ...form, protein: e.target.value })} /></label>
        {msg && <p className={`form-msg ${msg.ok ? "good" : "bad"}`} role={msg.ok ? "status" : "alert"}>{msg.text}</p>}
        <Button type="submit" variant="primary" block loading={saving}>{saving ? "Saving" : "Save goals"}</Button>
      </form>
    </div>
  );
}
