# Troubleshooting

First stop for almost everything: what the last runs said.
```sql
select ran_at, function, ok, details from sync_runs order by ran_at desc limit 10;
```
Function logs are in Supabase → **Edge Functions** → pick the function → **Logs**.

## Dashboard

**"The app isn't connected to Supabase" when the dashboard opens.**
The two `NEXT_PUBLIC_SUPABASE_*` variables aren't set in Vercel (or were added after the last build).
Add them, then **Redeploy** in Vercel: they're baked in at build time.

**Sign-in says "Wrong email or password" but they're right.**
The user must be confirmed: Supabase → Authentication → Users → your user should not say *Waiting for
verification*. If it does, delete it and create it again with *Auto Confirm User* ticked.

**Signed in, but everything is empty and nothing saves.**
The UID in `is_owner()` isn't yours. Check Authentication → Users → your User UID matches the one in
`001_schema.sql`, fix it, re-run the file.

**The installed app on iPhone shows an old version.**
Close it from the app switcher and open it again. Home-screen apps cache harder than Safari.

## WHOOP

**`whoop-sync` fails with "WHOOP returned no refresh token — reconnect WHOOP" or a 401.**
The saved login expired or was revoked. [Reconnect](maintenance.md#reconnecting-whoop).

**The connect link says "Forbidden".**
The `key=` in the link doesn't match `CONNECT_SECRET`, or it has stray characters from copying. If it says
"Connecting WHOOP is turned off", `CONNECT_SECRET` isn't set; set one first.

**WHOOP's consent page says the redirect URI is invalid.**
The Redirect URL in the WHOOP app and `WHOOP_REDIRECT_URI` must match exactly:
`https://<PROJECT_REF>.supabase.co/functions/v1/whoop-oauth` (no trailing slash).

**Some syncs fail with 429.**
WHOOP's rate limit (about 100 requests a minute). The sync waits and retries on its own; if a history pull
fails, run that chunk again a minute later. Keep manual history pulls away from the :07 scheduled runs.

**Steps are empty.**
Older cycles have none, and some bands don't count them. If the WHOOP app shows steps for a recent day but
`daily_summary.steps` is empty, see the step-count check in the [WHOOP guide](whoop.md#check-it-worked).

<a id="workouts-have-no-heart-rate-zone-bar"></a>
**Workouts have no heart-rate zone bar.**
The dashboard reads `raw->score->zone_durations` (`zone_zero_milli` … `zone_five_milli`) from `workouts`.
Run `select raw->'score' from workouts where source = 'whoop' order by start_at desc limit 1;` and compare the
field names; if WHOOP named them differently, update `ZONE_KEYS` and the select in `dashboard/lib/data.ts`.

## Apple Health Shortcut

**Response says `Forbidden`.** The header name must be exactly `x-hub-secret` and the value your current `INGEST_SECRET`.

**`saved: 0` and everything is under `skipped`.**
Read the reasons: `zero/empty` means no samples that day (normal for days without an InBody scan);
`unknown unit "…"` means the text after the number isn't a unit the server knows. Use kcal, g, kg, lb, %.

**Calories look doubled.** A source filter is missing in one of the *Find Health Samples* blocks
(see [why](apple-health-shortcut.md#what-the-shortcut-sends)).

**The automation didn't run.** It only fires when the trigger app opens with the phone unlocked. Check
Shortcuts → Automation → the automation is on and set to *Run Immediately*. Missed days fill themselves in
the next morning (it re-sends the last 3 days).

**Today's protein says "nothing logged" although MyFitnessPal has it.**
Today is never shown (the day isn't over); Protein shows the latest complete day. If yesterday is missing,
MyFitnessPal may not be writing to Health: MyFitnessPal → Settings → Sharing & Privacy → Apple Health.

## Backfill script

**"No <Record> lines found".** You passed the wrong file. Use `export.zip` or `apple_health_export/export.xml`
(not `export_cda.xml`).

**"Couldn't run unzip".** Unzip `export.zip` yourself and pass the `export.xml` inside it.
