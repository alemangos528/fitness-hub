# 3. WHOOP: recovery, sleep, strain, steps, workouts

WHOOP's official API is free. You register a private "app" that only you use, connect your WHOOP account to
it once, and a Supabase function then pulls new data every 6 hours.

**Steps come from WHOOP**, not Apple Health, because the band is always on and the Apple Watch isn't.
WHOOP counts steps per cycle (wake-up to the next sleep); they show up as `steps` in `daily_summary`.
Older cycles have no steps: WHOOP only counts them on newer bands and firmware.

## 1. Create the WHOOP app
1. Sign in to the **WHOOP Developer Dashboard** with your normal WHOOP login
   (linked from [developer.whoop.com](https://developer.whoop.com)).
2. It asks you to **create a Team** before your first app. Any name works; it's just you.
3. **Create App** and fill in:
   - **Name:** anything, e.g. "Fitness Hub (personal)". You'll see it on WHOOP's consent screen.
   - **Contact email** and **Privacy Policy URL:** use `https://<your-vercel-url>/privacy.html` from the
     [dashboard guide](dashboard.md#3-privacy-page-whoop-asks-for-one).
   - **Redirect URL:** `https://<PROJECT_REF>.supabase.co/functions/v1/whoop-oauth` (exactly; WHOOP checks it character for character).
   - **Scopes:** tick `read:recovery`, `read:cycles`, `read:sleep`, `read:workout`, `read:profile`,
     `read:body_measurement`. The connect link also asks for `offline`, which is what lets the sync refresh
     its access token without you signing in again.
   - **Webhooks:** leave empty. The sync polls on a schedule instead.
4. Save and copy the **Client ID** and **Client Secret**.

An unreviewed app can connect up to 10 WHOOP members. You only need one, so you never need WHOOP's approval.

## 2. Make the three secrets
```bash
openssl rand -hex 24   # run three times: SYNC_SECRET, INGEST_SECRET, CONNECT_SECRET
```
Separate secrets mean one leaking (say, from the Shortcut on your phone) doesn't unlock the rest. See the
[secrets table](README.md#the-secrets-in-one-place).

## 3. Set the function secrets
Install the [Supabase CLI](https://supabase.com/docs/guides/cli), then from the repo root:

```bash
supabase login
supabase link --project-ref <PROJECT_REF>

Put the secrets in a file instead of typing them on the command line (where they'd stay in your shell history).
Create `supabase/.env` (it's git-ignored):

```bash
WHOOP_CLIENT_ID=<client id>
WHOOP_CLIENT_SECRET=<client secret>
WHOOP_REDIRECT_URI=https://<PROJECT_REF>.supabase.co/functions/v1/whoop-oauth
SYNC_SECRET=<…>
INGEST_SECRET=<…>
CONNECT_SECRET=<…>
```

then:

```bash
supabase secrets set --env-file supabase/.env
rm supabase/.env        # the values now live in Supabase (and your password manager)
supabase secrets list   # shows the names (not the values)
```

## 4. Deploy the functions
```bash
supabase functions deploy whoop-oauth   --no-verify-jwt
supabase functions deploy whoop-sync    --no-verify-jwt
supabase functions deploy health-ingest --no-verify-jwt
```
`--no-verify-jwt` because WHOOP, your Shortcut and the scheduler call these, not a signed-in browser. Each
function checks its own secret in the `x-hub-secret` header instead (or `?key=` for the connect link).

## 5. Connect your WHOOP account
1. On your phone, open
   `https://<PROJECT_REF>.supabase.co/functions/v1/whoop-oauth?key=<CONNECT_SECRET>`
2. Sign in to WHOOP if asked → **Allow**. You land on a page saying "✅ Whoop connected".
3. **Turn connecting off right away.** That link is now in your browser history and the function logs:
   ```bash
   supabase secrets unset CONNECT_SECRET
   ```
   The connect function now answers "Connecting WHOOP is turned off". To reconnect later, set a new
   `CONNECT_SECRET`, open the link with it, and unset it again.

## 6. Pull your history
WHOOP allows about 100 requests a minute, so fetch history in 180-day chunks (the function paces itself):

```bash
for skip in 0 180 360 540 720; do
  curl -sS -X POST "https://<PROJECT_REF>.supabase.co/functions/v1/whoop-sync?days=180&skip=$skip" \
       -H "x-hub-secret: <SYNC_SECRET>"
  echo
done
```
Each line prints what it saved. Add more `skip` values (900, 1080, …) if you've had WHOOP longer than two years.
Run this a few minutes away from :07 past 0, 6, 12 and 18 h UTC, when the scheduled sync runs.

## 7. Schedule the 6-hour sync
1. Open [`supabase/cron.sql`](../supabase/cron.sql), replace `<PROJECT_REF>` and `<SYNC_SECRET>` in the two
   `vault.create_secret` lines.
2. Paste it into the **SQL Editor** → **Run**. Don't save the file with the real secret in it.

The secret goes into Supabase Vault (encrypted), not into the job's text. The job runs at minute 7 of
00:00, 06:00, 12:00 and 18:00 UTC (18:07, 00:07, 06:07, 12:07 in Monterrey).

## Check it worked
```sql
select day, recovery_score, hrv_ms, strain, steps from daily_summary order by day desc limit 7;
select ran_at, function, ok, details from sync_runs order by ran_at desc limit 5;
```
- Rows for the last week, with recovery and strain filled in.
- `steps` filled in for recent days. If it stays empty while the WHOOP app shows steps, WHOOP may have put
  the field somewhere else. Look at `select raw from whoop_cycles order by start_at desc limit 1;` and update
  `stepCount()` in [`whoop-sync`](../supabase/functions/whoop-sync/index.ts).
- After the next :07 mark, a `whoop-sync` row you didn't trigger: the schedule works.
- The dashboard's Today screen shows your recovery ring, and the chip at the top says "WHOOP … ago".

Then open a workout in Activity. If its heart-rate zone bar is missing on WHOOP workouts, see
[Troubleshooting](troubleshooting.md#workouts-have-no-heart-rate-zone-bar).

**Next:** [Apple Health Shortcut](apple-health-shortcut.md)
