# Fitness Hub: backend (step 1)

Everything is on free tiers: Supabase (database, login, server functions, scheduler) and the WHOOP API.
The dashboard website lives in [`dashboard/`](dashboard/README.md) and reads from these tables.

```
WHOOP API ──(every 6h)──► whoop-sync ─┐            recovery, sleep, strain, workouts, STEPS
                                      ├─► Supabase Postgres ◄── dashboard (Vercel, installable on iPhone/iPad)
Apple Health ──(Shortcut)──► health-ingest ┘        ▲
  ↑ Apple Watch, MyFitnessPal, InBody               └── manual entries (measurements, workouts)
```

**Steps come from WHOOP**, not Apple Health, because the WHOOP band is always on and the Apple Watch isn't.
WHOOP reports steps per cycle (wake-up to next sleep), shown as `steps` in `daily_summary`.

## 1. Supabase project
1. Create a free project at supabase.com.
2. **Authentication → Users → Add user → Create new user**: your email + a password, tick *Auto Confirm User*. Copy its **User UID**.
3. **Authentication → Providers / Sign In:** keep Email, and **turn off "Allow new users to sign up"**.
4. In `migrations/001_schema.sql`, replace `00000000-0000-0000-0000-000000000000` with your User UID,
   then paste the file into the **SQL Editor** and run it. (It's safe to run again after future updates.)

## 2. WHOOP developer app
1. Sign in at developer.whoop.com with your WHOOP account → create an app.
2. Scopes: recovery, cycles, sleep, workout, profile, body_measurement.
3. Redirect URL: `https://<PROJECT_REF>.supabase.co/functions/v1/whoop-oauth`
4. Copy the Client ID and Client Secret.

## 3. Deploy the functions
Install the Supabase CLI, then from this folder:

```bash
supabase login
supabase link --project-ref <PROJECT_REF>

# Three separate secrets, so one leaking doesn't unlock everything.
# Make each with:  openssl rand -hex 24
#   SYNC_SECRET    used by the 6-hour schedule and manual syncs
#   INGEST_SECRET  goes in your iPhone Shortcut
#   CONNECT_SECRET only for connecting WHOOP; removed afterwards
supabase secrets set \
  WHOOP_CLIENT_ID=... \
  WHOOP_CLIENT_SECRET=... \
  WHOOP_REDIRECT_URI=https://<PROJECT_REF>.supabase.co/functions/v1/whoop-oauth \
  SYNC_SECRET=... \
  INGEST_SECRET=... \
  CONNECT_SECRET=...

# These are called by WHOOP / your Shortcut / cron, not a logged-in browser,
# so they check their own secret (x-hub-secret header) instead of a Supabase login token.
supabase functions deploy whoop-oauth   --no-verify-jwt
supabase functions deploy whoop-sync    --no-verify-jwt
supabase functions deploy health-ingest --no-verify-jwt
```

## 4. Connect WHOOP + backfill
1. On your phone, open `https://<PROJECT_REF>.supabase.co/functions/v1/whoop-oauth?key=<CONNECT_SECRET>` → approve.
2. **Turn connecting off** (the link above is now in your browser history and the function logs):
   ```bash
   supabase secrets unset CONNECT_SECRET
   ```
   To reconnect later, set a new `CONNECT_SECRET`, connect, and unset it again.
3. Pull your history in 180-day chunks (WHOOP allows ~100 requests a minute):
   ```bash
   for skip in 0 180 360 540; do
     curl -X POST "https://<PROJECT_REF>.supabase.co/functions/v1/whoop-sync?days=180&skip=$skip" \
          -H "x-hub-secret: <SYNC_SECRET>"
     echo
   done
   ```
   Run this a few minutes away from :07 past 0/6/12/18 h UTC (the scheduled sync).
   Older cycles won't have steps: WHOOP only counts steps on newer bands.
4. Run `cron.sql` in the SQL Editor (fill in project ref and `SYNC_SECRET`) so it keeps syncing every 6 hours.
   The secret goes into Supabase Vault, not into the job text.
5. Check that steps are arriving:
   ```sql
   select day, steps, recovery_score from daily_summary order by day desc limit 7;
   ```
   If `steps` stays empty while the WHOOP app shows steps, look at where WHOOP put the field:
   `select raw from whoop_cycles order by start_at desc limit 1;` and update `stepCount()` in `whoop-sync`.

## 5. Apple Health → iPhone Shortcut
Health data is locked while your phone is locked, so trigger this **when you open an app in the morning** (WHOOP is a good one), and send **yesterday**, which is a complete day by then.

**Shortcuts → Automation → New → App → WHOOP → Is Opened → Run Immediately**, then:

1. **Date** (current date) → **Adjust Date**: subtract 1 day → **Get Start of Day** → set variable `Yesterday`.
2. **Get Start of Day** of current date → set variable `Today`.
3. For each metric below:
   **Find Health Samples** where *Type* is X, *Start Date* is after `Yesterday`, *Start Date* is before `Today`
   (plus the *Source* filter where the table says so)
   → **Calculate Statistics** (*Sum*, or *Average* for body metrics) → set variable.

   | Health type | JSON key | Comes from | Filter |
   |---|---|---|---|
   | Active Energy | `active_energy` | Watch | **Source is your Apple Watch** |
   | Exercise Minutes | `exercise_minutes` | Watch | **Source is your Apple Watch** |
   | Dietary Energy | `dietary_energy` | MyFitnessPal | Source is MyFitnessPal |
   | Protein / Carbohydrates / Total Fat | `protein` / `carbs` / `fat` | MyFitnessPal | Source is MyFitnessPal |
   | Weight (Body Mass) | `body_mass` | InBody / scale | |
   | Body Fat Percentage | `body_fat_percentage` | InBody | |
   | Lean Body Mass | `lean_body_mass` | InBody | |

   Why the Source filter: Find Health Samples returns samples from **every** device and app, and
   summing them double-counts (iPhone + Watch both log energy; other apps may log food too).
   The Health app de-duplicates its own totals; the Shortcut doesn't.
   **Don't send steps**: they come from WHOOP and the server ignores `steps` from Apple Health.

4. **Format Date** `Yesterday` → custom format `yyyy-MM-dd`.
5. **Dictionary**: `day` = formatted date; `metrics` = dictionary of the variables above.
6. **Get Contents of URL**: `https://<PROJECT_REF>.supabase.co/functions/v1/health-ingest`
   Method **POST**, Header `x-hub-secret: <INGEST_SECRET>`, Request Body **File** → the Dictionary.

Values can include their unit (`160 lb`, `2,650 kcal`, `18 %`): the server converts lb→kg, mi→km, fl oz→ml,
kJ→kcal, and skips a known metric whose unit it doesn't recognise (listed under `skipped` in the response).
Zero values are skipped too, so a day without an InBody scan or without logging food stays empty instead of 0.

Turn on Apple Health sync in **MyFitnessPal** (Settings → Sharing & Privacy → Apple Health) and in the **InBody** app.

**Never share this Shortcut**: your `INGEST_SECRET` is saved inside it. If it leaks, set a new one with
`supabase secrets set INGEST_SECRET=...` and update the Shortcut.

**Backfill Apple Health history (optional):** Health app → profile → Export All Health Data. That gives you a big `export.xml`; a small parser script can load it into the same `daily_metrics` table.

## Keeping it running on the free tier
- **Supabase pauses free projects after about a week of inactivity.** Your daily Shortcut call should keep it active,
  but if the dashboard stops updating, open supabase.com and press **Restore**, then sync the gap:
  `curl -X POST ".../whoop-sync?days=30" -H "x-hub-secret: <SYNC_SECRET>"`.
- **Check sync health:** `select * from sync_runs order by ran_at desc limit 10;`
  (the dashboard will show the last successful run). If `whoop-sync` keeps failing with a token error,
  reconnect WHOOP (step 4.1–4.2).

## Tables
| Table | What's in it |
|---|---|
| `whoop_recovery`, `whoop_sleep`, `whoop_cycles` | Recovery %, HRV, RHR, sleep performance, day strain, steps |
| `workouts` | WHOOP workouts plus anything you add by hand |
| `daily_metrics` | One row per day per metric from Apple Health (no steps) |
| `measurements` | Manual entries: waist, vertical jump, 1k time, InBody extras |
| `sync_runs` | One row per sync / ingest, with counts or the error |
| `daily_summary` (view) | Recovery, HRV, strain, steps, sleep per day (dated by wake-up), ready to chart |

## Known limitations
- Records you delete in the WHOOP app stay here.
- Manual measurements aren't de-duplicated; the entry form should guard against double taps.
