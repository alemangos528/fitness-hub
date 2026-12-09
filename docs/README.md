# Setting up Fitness Hub

Do the guides in this order. Each one ends with a check that tells you it worked before you move on.

| Step | Guide | What you have afterwards |
|---|---|---|
| 1 | [Supabase](supabase.md) | Database, your login, the tables |
| 2 | [Dashboard](dashboard.md) | The app on your iPhone and iPad (empty until step 3) |
| 3 | [WHOOP](whoop.md) | Recovery, sleep, strain, steps and workouts, synced every 6 hours, plus your history |
| 4 | [Apple Health Shortcut](apple-health-shortcut.md) | Calories, protein, weight and body fat sent every morning |
| 5 | [Apple Health backfill](apple-health-backfill.md) | Your past Apple Health data (optional) |
| Later | [Maintenance](maintenance.md) | Staying on the free tier, rotating secrets, applying updates |
| Anytime | [Troubleshooting](troubleshooting.md) | Symptom → cause → fix |

## What you need
- A computer with a terminal (Mac is easiest), [Node.js 18+](https://nodejs.org) and the [Supabase CLI](https://supabase.com/docs/guides/cli).
- Free accounts: [Supabase](https://supabase.com), [Vercel](https://vercel.com), GitHub (Vercel deploys from this repo).
- Your WHOOP login, your iPhone with the Shortcuts app, and MyFitnessPal / InBody set to write to Apple Health.

## The secrets, in one place
Make each one with `openssl rand -hex 24`. Keep them in a password manager, never in this repo.

| Secret | Lives in | Used by | If it leaks |
|---|---|---|---|
| `SYNC_SECRET` | Supabase function secrets + Vault | the 6-hour schedule, manual syncs | [rotate](maintenance.md#rotating-a-secret); someone could trigger syncs |
| `INGEST_SECRET` | Supabase function secrets + your Shortcut | the Shortcut, the backfill script | rotate; someone could write fake Health numbers |
| `CONNECT_SECRET` | Supabase function secrets, **only while connecting** | the one-time WHOOP connect link | unset it (it should already be unset) |
| `WHOOP_CLIENT_SECRET` | Supabase function secrets | token refresh | regenerate it in the WHOOP developer dashboard |
| Supabase **anon** key | Vercel environment variables | the dashboard | nothing: it's public by design, the database only answers your login |
| Supabase **service-role** key | nowhere you put it (functions get it automatically) | Edge Functions | reset it in Supabase → Project Settings → API |

## Go-live checklist
Tick these off the first time you set it up. Each is checked in its guide.

- [ ] Schema ran without errors and `select public.is_owner();` is `true` when you're signed in ([Supabase](supabase.md#check-it-worked))
- [ ] Dashboard loads on your phone, you can sign in, and it says "Waiting for your first sync" ([Dashboard](dashboard.md#check-it-worked))
- [ ] WHOOP connected, `CONNECT_SECRET` unset ([WHOOP](whoop.md#5-connect-your-whoop-account))
- [ ] History synced: `daily_summary` has rows going back months ([WHOOP](whoop.md#6-pull-your-history))
- [ ] Steps arriving in `daily_summary.steps` ([WHOOP](whoop.md#check-it-worked))
- [ ] The 6-hour schedule ran at least once on its own: a `whoop-sync` row in `sync_runs` you didn't trigger ([WHOOP](whoop.md#7-schedule-the-6-hour-sync))
- [ ] The Shortcut ran from its automation and Today shows yesterday's protein ([Shortcut](apple-health-shortcut.md#check-it-worked))
- [ ] Optional: backfill done and Trends → 1Y shows calories from before you started ([Backfill](apple-health-backfill.md))
- [ ] You added a measurement and a workout by hand in Log, then deleted them
