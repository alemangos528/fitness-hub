# Maintenance: keeping it running, free

Everything here is on free plans: Supabase (database, login, functions, schedule), Vercel (the dashboard)
and the WHOOP API. Nothing needs a card on file.

## A 2-minute monthly check
```sql
-- Any failures lately?
select ran_at, function, ok, details from sync_runs where not ok order by ran_at desc limit 10;
-- Is the schedule firing?
select start_time, status, return_message from cron.job_run_details order by start_time desc limit 5;
-- Database size (the free plan's limit is far above what one person's data needs)
select pg_size_pretty(pg_database_size(current_database()));
```
The dashboard does the everyday version for you: the WHOOP and Health chips on Today turn yellow when a sync
is late (WHOOP after 13 h, Health after 36 h) or failing.

## Supabase pauses idle free projects
Supabase pauses free projects after about a week without activity. The daily Shortcut and the 6-hour sync
normally count as activity, but if you're away for a while and the dashboard stops loading:
1. Open [supabase.com](https://supabase.com) → your project → **Restore**.
2. Fill the gap from WHOOP: `curl -X POST "https://<PROJECT_REF>.supabase.co/functions/v1/whoop-sync?days=30" -H "x-hub-secret: <SYNC_SECRET>"`
3. Apple Health fills itself for the last 3 days next time the Shortcut runs. For a longer gap, run the
   [backfill](apple-health-backfill.md) with `--since <first missing day>`.

## Rotating a secret
If a secret might have leaked (a shared Shortcut, a screenshot), replace it. Nothing else changes.

| Secret | Steps |
|---|---|
| `INGEST_SECRET` | `supabase secrets set INGEST_SECRET=<new>` → paste the new value into the Shortcut's *Get Contents of URL* header |
| `SYNC_SECRET` | `supabase secrets set SYNC_SECRET=<new>` → in the SQL Editor: `select vault.update_secret(id, '<new>') from vault.secrets where name = 'fitness_hub_sync_secret';` |
| `WHOOP_CLIENT_SECRET` | regenerate it in the WHOOP developer dashboard → `supabase secrets set WHOOP_CLIENT_SECRET=<new>` |
| Supabase service-role / secret key | Supabase → Project Settings → API Keys: make a new secret key and revoke the old one. Edge Functions are given the key automatically. With the older JWT-style keys, rotating the JWT secret also changes the anon key: update it in Vercel and redeploy. |
| Your dashboard password | Supabase → Authentication → Users → your user → reset password |

Make new values with `openssl rand -hex 24`.

## Reconnecting WHOOP
Needed if `whoop-sync` keeps failing with a token error (for example after you revoked access in the WHOOP app):
```bash
NEW=$(openssl rand -hex 24); echo "$NEW"     # copy this
supabase secrets set CONNECT_SECRET="$NEW"
```
Open `https://<PROJECT_REF>.supabase.co/functions/v1/whoop-oauth?key=<CONNECT_SECRET>` on your phone →
**Allow** → then `supabase secrets unset CONNECT_SECRET`. Run a `?days=30` sync to fill the gap.

## Applying updates
1. Pull the latest code.
2. If `supabase/migrations/001_schema.sql` changed: put your User UID in, run it in the SQL Editor (safe to re-run).
3. If anything under `supabase/functions/` changed: redeploy that function
   (`supabase functions deploy <name> --no-verify-jwt`).
4. The dashboard redeploys on its own when Vercel sees the push.

## Changing your goals
In the app: **Log → Goals**. They're stored in the `goals` table, so iPhone and iPad always agree.
