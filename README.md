# Fitness Hub

A personal fitness dashboard for iPhone and iPad: WHOOP recovery, sleep, strain and steps, Apple Health
nutrition and body composition, and the things you measure by hand, in one place. Everything runs on free
plans: Supabase, Vercel and the WHOOP API.

```
WHOOP API ──(every 6h)──► whoop-sync ─┐            recovery, sleep, strain, workouts, STEPS
                                      ├─► Supabase Postgres ◄── dashboard (Vercel, installable on iPhone/iPad)
Apple Health ──(Shortcut)──► health-ingest ┘        ▲
  ↑ Apple Watch, MyFitnessPal, InBody               └── manual entries (measurements, workouts, goals)
  └──(export.zip, once)──► scripts/apple-health-backfill.mjs ──► health-ingest
```

**Steps come from WHOOP**, not Apple Health, because the WHOOP band is always on and the Apple Watch isn't.

## Set it up
Follow **[docs/](docs/README.md)** in order:

1. [Supabase](docs/supabase.md): database, login, tables
2. [Dashboard](docs/dashboard.md): deploy to Vercel, install on iPhone/iPad
3. [WHOOP](docs/whoop.md): developer app, functions, connect, history, 6-hour schedule
4. [Apple Health Shortcut](docs/apple-health-shortcut.md): daily calories, protein, weight, body fat
5. [Apple Health backfill](docs/apple-health-backfill.md): load your history (optional)

Then: [maintenance](docs/maintenance.md) and [troubleshooting](docs/troubleshooting.md).

## What's where
| Path | What |
|---|---|
| `supabase/migrations/001_schema.sql` | Tables, the `daily_summary` view, row-level security. Re-runnable. |
| `supabase/functions/whoop-oauth` | One-time WHOOP connect (only works while `CONNECT_SECRET` is set) |
| `supabase/functions/whoop-sync` | Pulls WHOOP data; runs every 6 h from `supabase/cron.sql` |
| `supabase/functions/health-ingest` | Receives daily Apple Health totals from the Shortcut and the backfill |
| `scripts/apple-health-backfill.mjs` | Apple Health export → daily totals → `health-ingest` |
| `dashboard/` | The app ([README](dashboard/README.md)) |

## Tables
| Table | What's in it |
|---|---|
| `whoop_recovery`, `whoop_sleep`, `whoop_cycles` | Recovery %, HRV, RHR, sleep performance, day strain, steps |
| `workouts` | WHOOP workouts plus anything you add by hand |
| `daily_metrics` | One row per day per metric from Apple Health (no steps) |
| `measurements` | Manual entries: waist, vertical jump, 1k time, InBody extras |
| `goals` | Daily step and protein targets (edit them in the app) |
| `sync_runs` | One row per sync / ingest, with counts or the error |
| `daily_summary` (view) | Recovery, HRV, strain, steps, sleep per day (dated by wake-up), ready to chart |

## Known limitations
- Records you delete in the WHOOP app stay here.
- The heart-rate zone field names in WHOOP workouts haven't been checked against a real account yet
  ([how to check](docs/troubleshooting.md#workouts-have-no-heart-rate-zone-bar)).
