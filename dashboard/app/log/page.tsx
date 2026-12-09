"use client";
import { useState } from "react";
import { useAsync } from "@/lib/useAsync";
import { addMeasurement, deleteMeasurement, getMeasurements } from "@/lib/data";
import { dayOf, relativeDay, TZ } from "@/lib/dates";
import { fmt, fmtDuration, parseDuration } from "@/lib/format";
import { MANUAL_METRICS, manualMetric } from "@/lib/metrics";
import type { Measurement } from "@/lib/types";

/** Current time as a datetime-local value in TZ. */
function nowLocal(): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(new Date());
  const g = (t: string) => parts.find((p) => p.type === t)?.value ?? "00";
  return `${g("year")}-${g("month")}-${g("day")}T${g("hour")}:${g("minute")}`;
}

/** datetime-local (wall time in TZ, which has no DST) → ISO timestamp. */
function localToIso(local: string): string {
  // Offset of TZ at that moment, e.g. "GMT-6".
  const probe = new Date(local + ":00Z");
  const name = new Intl.DateTimeFormat("en-US", { timeZone: TZ, timeZoneName: "shortOffset" })
    .formatToParts(probe).find((p) => p.type === "timeZoneName")?.value ?? "GMT";
  const m = name.match(/GMT([+-])(\d{1,2})(?::(\d{2}))?/);
  const offMin = m ? (m[1] === "-" ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3] ?? 0)) : 0;
  return new Date(probe.getTime() - offMin * 60_000).toISOString();
}

function showValue(m: Measurement) {
  const def = manualMetric(m.metric);
  if (def.kind === "time") return fmtDuration(m.value);
  return `${fmt(m.value, m.value % 1 ? 1 : 0)}${m.unit ? ` ${m.unit}` : ""}`;
}

export default function LogPage() {
  const { data, error, reload } = useAsync(() => getMeasurements(100), []);
  const [metric, setMetric] = useState(MANUAL_METRICS[0].key);
  const [custom, setCustom] = useState("");
  const [customUnit, setCustomUnit] = useState("");
  const [value, setValue] = useState("");
  const [when, setWhen] = useState(nowLocal);
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const isCustom = metric === "__custom";
  const def = isCustom ? null : manualMetric(metric);
  const isTime = def?.kind === "time";

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;                       // no double-saves from double taps
    const key = isCustom
      ? custom.trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "")
      : metric;
    if (!key) return setMsg({ ok: false, text: "Give the measurement a name." });
    const v = isTime ? parseDuration(value) : Number(value.replace(",", "."));
    if (v == null || !Number.isFinite(v) || v <= 0) {
      return setMsg({ ok: false, text: isTime ? "Enter a time like 3:42." : "Enter a number above 0." });
    }
    setSaving(true);
    setMsg(null);
    try {
      await addMeasurement({
        metric: key,
        value: v,
        unit: isCustom ? customUnit.trim() || null : def!.unit,
        measured_at: localToIso(when),
        note: note.trim() || null,
      });
      setValue("");
      setNote("");
      setMsg({ ok: true, text: "Saved." });
      reload();
    } catch (err) {
      setMsg({ ok: false, text: (err as Error).message });
    } finally {
      setSaving(false);
    }
  }

  async function remove(m: Measurement) {
    if (!confirm(`Delete ${manualMetric(m.metric).label} ${showValue(m)}?`)) return;
    try {
      await deleteMeasurement(m.id);
      reload();
    } catch (err) {
      setMsg({ ok: false, text: (err as Error).message });
    }
  }

  return (
    <main className="page">
      <h2>Log a measurement</h2>
      <form className="card form" onSubmit={submit}>
        <label>
          What
          <select value={metric} onChange={(e) => { setMetric(e.target.value); setValue(""); }}>
            {MANUAL_METRICS.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}
            <option value="__custom">Something else…</option>
          </select>
        </label>
        {isCustom && (
          <div className="row">
            <label>Name<input value={custom} onChange={(e) => setCustom(e.target.value)} placeholder="e.g. bench press 1RM" required /></label>
            <label className="narrow">Unit<input value={customUnit} onChange={(e) => setCustomUnit(e.target.value)} placeholder="kg" /></label>
          </div>
        )}
        <label>
          {isTime ? "Time (m:ss)" : `Value${def?.unit ? ` (${def.unit})` : ""}`}
          <input
            inputMode={isTime ? "text" : "decimal"} required value={value}
            placeholder={isTime ? "3:42" : ""}
            onChange={(e) => setValue(e.target.value)}
          />
        </label>
        <label>When<input type="datetime-local" required value={when} onChange={(e) => setWhen(e.target.value)} /></label>
        <label>Note<input value={note} onChange={(e) => setNote(e.target.value)} placeholder="optional" /></label>
        {msg && <p className={msg.ok ? "success" : "error"} role="status">{msg.text}</p>}
        <button type="submit" className="primary" disabled={saving}>{saving ? "Saving…" : "Save"}</button>
      </form>

      <h2>History</h2>
      {error && <p className="error">Couldn't load: {error}</p>}
      {data && (data.length ? (
        <ul className="card list">
          {data.map((m) => (
            <li key={m.id} className="list-row">
              <div>
                <strong>{showValue(m)}</strong> <span>{manualMetric(m.metric).label}</span>
                <div className="muted small">
                  {relativeDay(dayOf(m.measured_at))}{m.note ? ` · ${m.note}` : ""}
                </div>
              </div>
              <button className="ghost" onClick={() => remove(m)} aria-label={`Delete ${manualMetric(m.metric).label} ${showValue(m)}`}>
                Delete
              </button>
            </li>
          ))}
        </ul>
      ) : <p className="muted">Nothing logged yet.</p>)}
    </main>
  );
}
