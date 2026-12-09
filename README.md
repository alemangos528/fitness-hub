# Fitness Hub: backend (step 1)

Everything is on free tiers: Supabase (database, login, server functions, scheduler) and the WHOOP API.
The dashboard website comes next and reads from these tables.

```
WHOOP API ──(every 6h)──► whoop-sync ─┐
                                      ├─► Supabase Postgres ◄── dashboard (Vercel, installable on iPhone/iPad)
Apple Health ──(Shortcut)──► health-ingest ┘        ▲
  ↑ Apple Watch, MyFitnessPal, InBody               └── manual entries (measurements, workouts)
```

## 1. Supabase project
1. Create a free project at supabase.com.
2. **Authentication → Providers:** keep Email and **turn off "Allow new users to sign up"** after you create your own account.
3. In `migrations/001_schema.sql`, replace `you@example.com` with your login email, then paste the file into the **SQL Editor** and run it.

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

# make up a long random string for HUB_SECRET (e.g. `openssl rand -hex 24`)
supabase secrets set \
  WHOOP_CLIENT_ID=... \
  WHOOP_CLIENT_SECRET=... \
  WHOOP_REDIRECT_URI=https://<PROJECT_REF>.supabase.co/functions/v1/whoop-oauth \
  HUB_SECRET=...

# These are called by WHOOP / your Shortcut / cron, not a logged-in browser,
# so they check HUB_SECRET themselves instead of a Supabase login token.
supabase functions deploy whoop-oauth   --no-verify-jwt
supabase functions deploy whoop-sync    --no-verify-jwt
supabase functions deploy health-ingest --no-verify-jwt
```

## 4. Connect WHOOP + backfill
1. On your phone, open `https://<PROJECT_REF>.supabase.co/functions/v1/whoop-oauth?key=<HUB_SECRET>` → approve.
2. Pull your history once:
   ```bash
   curl -X POST "https://<PROJECT_REF>.supabase.co/functions/v1/whoop-sync?days=730" \
        -H "x-hub-secret: <HUB_SECRET>"
   ```
3. Run `cron.sql` in the SQL Editor (fill in project ref and secret) so it keeps syncing every 6 hours.

## 5. Apple Health → iPhone Shortcut
Health data is locked while your phone is locked, so trigger this **when you open an app in the morning** (WHOOP is a good one), and send **yesterday**, which is a complete day by then.

**Shortcuts → Automation → New → App → WHOOP → Is Opened → Run Immediately**, then:

1. **Date** (current date) → **Adjust Date**: subtract 1 day → **Get Start of Day** → set variable `Yesterday`.
2. **Get Start of Day** of current date → set variable `Today`.
3. For each metric below:
   **Find Health Samples** where *Type* is X, *Start Date* is after `Yesterday`, *Start Date* is before `Today`
   → **Calculate Statistics** (*Sum*, or *Average* for body metrics) → set variable.

   | Health type | JSON key | Comes from |
   |---|---|---|
   | Steps | `steps` | Watch |
   | Active Energy | `active_energy` | Watch |
   | Exercise Minutes | `exercise_minutes` | Watch |
   | Dietary Energy | `dietary_energy` | MyFitnessPal |
   | Protein / Carbohydrates / Total Fat | `protein` / `carbs` / `fat` | MyFitnessPal |
   | Weight (Body Mass) | `body_mass` | InBody / scale |
   | Body Fat Percentage | `body_fat_percentage` | InBody |
   | Lean Body Mass | `lean_body_mass` | InBody |

4. **Format Date** `Yesterday` → custom format `yyyy-MM-dd`.
5. **Dictionary**: `day` = formatted date; `metrics` = dictionary of the variables above.
6. **Get Contents of URL**: `https://<PROJECT_REF>.supabase.co/functions/v1/health-ingest`
   Method **POST**, Header `x-hub-secret: <HUB_SECRET>`, Request Body **File** → the Dictionary.

Turn on Apple Health sync in **MyFitnessPal** (Settings → Sharing & Privacy → Apple Health) and in the **InBody** app.
Empty metrics (e.g. no InBody scan that day) get skipped automatically.

**Backfill Apple Health history (optional):** Health app → profile → Export All Health Data. That gives you a big `export.xml`; a small parser script can load it into the same `daily_metrics` table.

## Tables
| Table | What's in it |
|---|---|
| `whoop_recovery`, `whoop_sleep`, `whoop_cycles` | Recovery %, HRV, RHR, sleep performance, day strain |
| `workouts` | WHOOP workouts plus anything you add by hand |
| `daily_metrics` | One row per day per metric from Apple Health |
| `measurements` | Manual entries: waist, vertical jump, 1k time, InBody extras |
| `daily_summary` (view) | Recovery + HRV + strain + sleep per day, ready to chart |
