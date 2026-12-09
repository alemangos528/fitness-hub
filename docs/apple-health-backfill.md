# 5. Apple Health backfill (optional)

The Shortcut only sends the last few days. To load everything before that (years of MyFitnessPal logs,
InBody scans, Watch calories), export Apple Health once and run
[`scripts/apple-health-backfill.mjs`](../scripts/apple-health-backfill.mjs) on your computer.

It turns the export into one total per day per metric, exactly like the Shortcut (the same keys, units and
source rules), and sends it to the same `health-ingest` function. Running it again is safe: each day is
overwritten, never duplicated.

## 1. Export from your iPhone
**Health app** → your picture (top right) → **Export All Health Data** → **Export**. It takes a few minutes
and gives you `export.zip`. AirDrop or save it to your computer, e.g. into `~/Downloads`.

This file is your complete health history. Keep it out of the repo (it's git-ignored) and delete it when you're done.

## 2. Dry run
Needs Node 18+ and nothing else. From the repo root:
```bash
node scripts/apple-health-backfill.mjs ~/Downloads/export.zip
```
It reads the export (a few seconds per GB), prints what it found and writes `health-backfill.json`:

```
Read 4,812,330 records in 19 s; 412,907 were metrics Fitness Hub uses.
1,284 days, 2023-05-02 → 2026-12-08

metric               days  first       last        taken from
───────────────────  ────  ──────────  ──────────  ─────────────────────────────
active_energy        1190  2023-05-02  2026-12-08  Your Apple Watch (1150 d), …
dietary_energy        802  2024-01-15  2026-12-08  MyFitnessPal (802 d)
protein               798  2024-01-15  2026-12-08  MyFitnessPal (798 d)
body_mass              64  2024-02-03  2026-12-06  latest reading
…
```
(Your numbers will differ; that's the shape.)

Check that the date range and sources look like your life. Today is left out because it isn't over.

Options:
- `--since 2025-01-01` / `--until 2025-12-31`: only part of the history.
- `--metrics dietary_energy,protein`: only some metrics.
- A `.zip` is read with the `unzip` command (built into macOS). If that fails, unzip it yourself and pass
  `apple_health_export/export.xml`.

## 3. Send it
```bash
export HUB_URL=https://<PROJECT_REF>.supabase.co
read -s INGEST_SECRET && export INGEST_SECRET      # paste the secret; it isn't shown or saved in history
node scripts/apple-health-backfill.mjs ~/Downloads/export.zip --send
```
It uploads 200 days per request and prints how many values the server saved, plus anything it skipped and why.

## 4. Clean up
```bash
rm ~/Downloads/export.zip health-backfill.json
```
Then open Trends → **1Y**: calories, protein and body charts now reach back as far as your data does.

## How days are totalled
- **Calories, protein, carbs, fat, active energy, exercise minutes:** the day's samples are added up per app
  or device, and the **biggest** total wins. The export lists every source separately (iPhone *and* Watch
  for energy), so adding everything would double-count. Picking the top source matches what the Shortcut's
  "Source is …" filter does in nearly every case.
- **Weight, body fat, lean mass:** the day's **latest** reading.
- **Days** are calendar days in America/Monterrey, the same as the rest of the app, using each sample's start time.
- **Units** are converted to kcal, g, kg and %. A sample in a unit the script doesn't know is skipped and listed.
- **Steps** are left out on purpose: they come from WHOOP.
