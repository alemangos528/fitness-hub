#!/usr/bin/env node
// Loads your Apple Health history into Fitness Hub.
//
// Reads the Health app's "Export All Health Data" file, turns it into one total per day per
// metric (the same metrics and JSON format your iPhone Shortcut sends), and posts it to the
// health-ingest function. Steps are left out: they come from WHOOP.
//
//   node scripts/apple-health-backfill.mjs ~/Downloads/export.zip            # dry run: summary + JSON file
//   node scripts/apple-health-backfill.mjs ~/Downloads/export.zip --send     # upload
//
// Options:
//   --since YYYY-MM-DD   first day to include (default: everything)
//   --until YYYY-MM-DD   last day to include (default: yesterday; today isn't complete yet)
//   --metrics a,b,c      only these metrics (default: all below)
//   --out FILE           where the dry run writes its JSON (default: health-backfill.json)
//   --send               upload instead of a dry run. Needs these environment variables:
//                          HUB_URL        https://<PROJECT_REF>.supabase.co
//                          INGEST_SECRET  the same secret your Shortcut uses
//
// Needs Node 18+ and nothing else. A .zip is read with the `unzip` command (built into macOS
// and most Linux); or unzip it yourself and pass apple_health_export/export.xml.
//
// docs/apple-health-backfill.md explains each step.

import { createReadStream, writeFileSync, existsSync } from "node:fs";
import { createInterface } from "node:readline";
import { spawn } from "node:child_process";

const TZ = "America/Monterrey";
const BATCH_DAYS = 200;   // health-ingest accepts up to 1000 days per request

// Health record type → metric key, how a day is totalled, and the unit it's stored in.
//   sum:  add up the day's samples, per app/device, and keep the biggest total.
//         The Health app de-duplicates overlapping sources (iPhone + Watch); the export doesn't,
//         so adding everything up would double-count. Taking the top source is the closest
//         match to what the Shortcut's "Source is …" filter does.
//   last: the day's latest reading (a weigh-in, an InBody scan).
const TYPES = {
  HKQuantityTypeIdentifierActiveEnergyBurned:    { key: "active_energy",       agg: "sum",  unit: "kcal" },
  HKQuantityTypeIdentifierAppleExerciseTime:     { key: "exercise_minutes",    agg: "sum",  unit: "min" },
  HKQuantityTypeIdentifierDietaryEnergyConsumed: { key: "dietary_energy",      agg: "sum",  unit: "kcal" },
  HKQuantityTypeIdentifierDietaryProtein:        { key: "protein",             agg: "sum",  unit: "g" },
  HKQuantityTypeIdentifierDietaryCarbohydrates:  { key: "carbs",               agg: "sum",  unit: "g" },
  HKQuantityTypeIdentifierDietaryFatTotal:       { key: "fat",                 agg: "sum",  unit: "g" },
  HKQuantityTypeIdentifierBodyMass:              { key: "body_mass",           agg: "last", unit: "kg" },
  HKQuantityTypeIdentifierBodyFatPercentage:     { key: "body_fat_percentage", agg: "last", unit: "%" },
  HKQuantityTypeIdentifierLeanBodyMass:          { key: "lean_body_mass",      agg: "last", unit: "kg" },
};

// Export unit → multiplier to the stored unit. Health's units are case-sensitive:
// "Cal" is a food calorie (= kcal), "cal" is a small calorie.
const UNITS = {
  kcal: { kcal: 1, Cal: 1, kJ: 1 / 4.184, cal: 0.001 },
  min: { min: 1, s: 1 / 60, hr: 60 },
  g: { g: 1, mg: 0.001, kg: 1000, oz: 28.349523125 },
  kg: { kg: 1, lb: 0.45359237, g: 0.001, st: 6.35029318 },
  "%": { "%": 1 },
};

// ---------- arguments ----------
const args = process.argv.slice(2);
const flag = (name) => args.includes(`--${name}`);
const opt = (name) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const file = args.find((a, i) => !a.startsWith("--") && !args[i - 1]?.match(/^--(since|until|metrics|out)$/));

if (!file || flag("help")) {
  console.log("Usage: node scripts/apple-health-backfill.mjs <export.zip | export.xml> [--since YYYY-MM-DD] [--until YYYY-MM-DD] [--metrics a,b] [--send]");
  process.exit(file ? 0 : 1);
}
if (!existsSync(file)) fail(`Can't find ${file}`);

const dayFmt = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" });
const dayCache = new Map();
const todayDay = dayFmt.format(new Date());
const since = opt("since") ?? "0000-01-01";
const until = opt("until") ?? addDays(todayDay, -1);
for (const [n, v] of [["since", since], ["until", until]]) {
  if (v !== "0000-01-01" && !/^\d{4}-\d{2}-\d{2}$/.test(v)) fail(`--${n} must look like 2024-01-31`);
}
const wanted = opt("metrics")?.split(",").map((s) => s.trim()).filter(Boolean);
if (wanted) {
  const known = new Set(Object.values(TYPES).map((t) => t.key));
  const bad = wanted.filter((m) => !known.has(m));
  if (bad.length) fail(`Unknown metric(s): ${bad.join(", ")}. Known: ${[...known].join(", ")}`);
}
const send = flag("send");
const hubUrl = process.env.HUB_URL?.replace(/\/+$/, "");
const secret = process.env.INGEST_SECRET;
if (send && (!hubUrl || !secret)) fail("--send needs HUB_URL and INGEST_SECRET set (see docs/apple-health-backfill.md)");

// ---------- read ----------
// day → metric → { sources: Map<source, total> } or { at, value }
const days = new Map();
const unknownUnits = new Map();   // "type unit" → count
let records = 0;
let used = 0;

const input = file.toLowerCase().endsWith(".zip") ? unzipStream(file) : createReadStream(file);
const lines = createInterface({ input, crlfDelay: Infinity });

const started = Date.now();
for await (const line of lines) {
  const at = line.indexOf("<Record ");
  if (at < 0) continue;
  records++;
  if (records % 500000 === 0) process.stderr.write(`\r  read ${(records / 1e6).toFixed(1)}M records…`);

  const type = attr(line, "type", at);
  const def = type && TYPES[type];
  if (!def || (wanted && !wanted.includes(def.key))) continue;

  const start = attr(line, "startDate", at);
  const raw = Number(attr(line, "value", at));
  const unit = attr(line, "unit", at) ?? "";
  if (!start || !Number.isFinite(raw)) continue;

  const day = dayOfExport(start);
  if (!day || day < since || day > until) continue;

  const factor = UNITS[def.unit][unit];
  if (factor === undefined) {
    const k = `${type.replace("HKQuantityTypeIdentifier", "")} in "${unit}"`;
    unknownUnits.set(k, (unknownUnits.get(k) ?? 0) + 1);
    continue;
  }
  let value = raw * factor;
  // Health stores body fat as a fraction (0.185) even though the unit says %.
  if (def.key === "body_fat_percentage" && value <= 1) value *= 100;

  if (!days.has(day)) days.set(day, new Map());
  const m = days.get(day);
  if (def.agg === "sum") {
    if (!m.has(def.key)) m.set(def.key, { sources: new Map() });
    const source = decode(attr(line, "sourceName", at) ?? "unknown");
    const s = m.get(def.key).sources;
    s.set(source, (s.get(source) ?? 0) + value);
  } else {
    const t = Date.parse(isoOf(start));
    const cur = m.get(def.key);
    if (!cur || t >= cur.at) m.set(def.key, { at: t, value });
  }
  used++;
}
if (records >= 500000) process.stderr.write("\r" + " ".repeat(40) + "\r");
if (!records) fail("No <Record> lines found. Is this the export.xml from Health → Export All Health Data?");

// ---------- total ----------
const pickedSource = new Map();   // metric → Map<source, days>
const payload = [...days.keys()].sort().map((day) => {
  const metrics = {};
  for (const [key, v] of days.get(day)) {
    let value;
    if (v.sources) {
      let best = null;
      for (const [src, total] of v.sources) if (!best || total > best[1]) best = [src, total];
      value = best[1];
      if (!pickedSource.has(key)) pickedSource.set(key, new Map());
      const p = pickedSource.get(key);
      p.set(best[0], (p.get(best[0]) ?? 0) + 1);
    } else {
      value = v.value;
    }
    // Zero days are skipped by the server anyway (no food logged ≠ 0 kcal eaten).
    if (value > 0) metrics[key] = `${round(value)} ${unitOf(key)}`;
  }
  return { day, metrics };
}).filter((d) => Object.keys(d.metrics).length);

// ---------- report ----------
console.log(`Read ${records.toLocaleString("en-US")} records in ${((Date.now() - started) / 1000).toFixed(0)} s; ${used.toLocaleString("en-US")} were metrics Fitness Hub uses.`);
if (!payload.length) fail("Nothing to send in that date range.");
console.log(`${payload.length.toLocaleString("en-US")} days, ${payload[0].day} → ${payload[payload.length - 1].day}\n`);

const rows = Object.values(TYPES).map(({ key }) => {
  const withIt = payload.filter((d) => d.metrics[key]);
  if (!withIt.length) return null;
  const srcs = pickedSource.get(key);
  const top = srcs ? [...srcs.entries()].sort((a, b) => b[1] - a[1]).slice(0, 2).map(([s, n]) => `${s} (${n} d)`).join(", ") : "latest reading";
  return [key, String(withIt.length), withIt[0].day, withIt[withIt.length - 1].day, top];
}).filter(Boolean);
table(["metric", "days", "first", "last", "taken from"], rows);
if (unknownUnits.size) {
  console.log("\nSkipped (unit not recognised):");
  for (const [k, n] of unknownUnits) console.log(`  ${k}: ${n} samples`);
}

if (!send) {
  const out = opt("out") ?? "health-backfill.json";
  writeFileSync(out, JSON.stringify({ days: payload }, null, 1));
  console.log(`\nDry run: wrote ${out} (your health data; don't commit or share it).`);
  console.log("Looks right? Run again with --send (and HUB_URL + INGEST_SECRET set) to upload.");
  process.exit(0);
}

// ---------- upload ----------
const endpoint = hubUrl.includes("/functions/") ? hubUrl : `${hubUrl}/functions/v1/health-ingest`;
console.log(`\nUploading to ${endpoint} in batches of ${BATCH_DAYS} days…`);
let saved = 0;
const skipped = [];
for (let i = 0; i < payload.length; i += BATCH_DAYS) {
  const batch = payload.slice(i, i + BATCH_DAYS);
  const res = await post(endpoint, { days: batch });
  saved += res.saved ?? 0;
  skipped.push(...(res.skipped ?? []));
  console.log(`  ${batch[0].day} → ${batch[batch.length - 1].day}: saved ${res.saved}`);
}
console.log(`\nDone: ${saved.toLocaleString("en-US")} values saved.`);
if (skipped.length) {
  console.log(`The server skipped ${skipped.length}:`);
  for (const s of skipped.slice(0, 20)) console.log(`  ${s}`);
  if (skipped.length > 20) console.log(`  …and ${skipped.length - 20} more`);
}

// ---------- helpers ----------
function fail(msg) {
  console.error(`\n${msg}`);
  process.exit(1);
}

/** Value of name="…" in a tag, starting the search at `from`. Fast enough for multi-GB exports. */
function attr(line, name, from) {
  const key = ` ${name}="`;
  const i = line.indexOf(key, from);
  if (i < 0) return null;
  const s = i + key.length;
  return line.slice(s, line.indexOf('"', s));
}

function decode(s) {
  return s.replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
}

/** "2024-03-09 23:41:07 -0600" → "2024-03-09T23:41:07-06:00" */
function isoOf(s) {
  return `${s.slice(0, 10)}T${s.slice(11, 19)}${s.slice(20, 23)}:${s.slice(23, 25)}`;
}

// The day in Monterrey. Cached per hour + offset (dayCache, at the top): the time-zone lookup is
// the slow part, and an export has millions of samples but only tens of thousands of distinct hours.
function dayOfExport(s) {
  const k = s.slice(0, 13) + s.slice(19);
  let d = dayCache.get(k);
  if (d === undefined) {
    const t = Date.parse(isoOf(s));
    d = Number.isFinite(t) ? dayFmt.format(new Date(t)) : null;
    dayCache.set(k, d);
  }
  return d;
}

function addDays(day, n) {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

function unitOf(key) {
  return Object.values(TYPES).find((t) => t.key === key).unit;
}

function round(v) {
  return Math.round(v * 100) / 100;
}

function unzipStream(zip) {
  const p = spawn("unzip", ["-p", zip, "*/export.xml"], { stdio: ["ignore", "pipe", "pipe"] });
  let err = "";
  p.stderr.on("data", (d) => (err += d));
  p.on("error", () => fail("Couldn't run `unzip`. Unzip the file yourself and pass apple_health_export/export.xml instead."));
  p.on("close", (code) => {
    if (code && code !== 1) fail(`unzip failed (${code}): ${err.trim() || "is this the Health export zip?"}`);
  });
  return p.stdout;
}

async function post(url, body) {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json", "x-hub-secret": secret },
        body: JSON.stringify(body),
      });
      const text = await res.text();
      if (res.status === 403) fail("Forbidden: INGEST_SECRET doesn't match the one set in Supabase.");
      if (res.status === 404) fail(`Not found: is health-ingest deployed, and is HUB_URL right? (${url})`);
      if (res.ok) return JSON.parse(text);
      if (res.status < 500 || attempt >= 4) fail(`Upload failed (${res.status}): ${text.slice(0, 300)}`);
    } catch (e) {
      if (attempt >= 4) fail(`Upload failed: ${e.message}`);
    }
    await new Promise((r) => setTimeout(r, 1000 * 2 ** attempt));
  }
}

function table(head, rows) {
  const w = head.map((h, i) => Math.max(h.length, ...rows.map((r) => r[i].length)));
  const line = (r) => r.map((c, i) => c.padEnd(w[i])).join("  ");
  console.log(line(head));
  console.log(w.map((n) => "─".repeat(n)).join("  "));
  rows.forEach((r) => console.log(line(r)));
}
