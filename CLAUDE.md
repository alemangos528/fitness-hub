# Fitness Hub

Personal, single-user fitness dashboard. Must stay **100% free** (free tiers only).
Owner uses it on iPhone and iPad.

## Data sources
- **WHOOP**: official API v2 (OAuth). Synced every 6h by `supabase/functions/whoop-sync` (pg_cron, see `supabase/cron.sql`).
  **Steps come from WHOOP** (`whoop_cycles.step_count`, added to the API Sept 2026): the owner doesn't always wear the Apple Watch.
- **Apple Health**: hub for Apple Watch, MyFitnessPal (calories/macros) and InBody (body composition).
  An iPhone Shortcut POSTs daily totals to `supabase/functions/health-ingest`, which converts units,
  skips zeros, and ignores `steps`.
- **Manual entries**: `measurements` table (waist, vertical jump, 1k time, etc.), `workouts` (id `manual:<uuid>`, only those are deletable) and `goals`.
- Not used: Strava API (needs a paid subscription; runs come from the watch anyway) and the MyFitnessPal API (closed).

## Stack
- Dashboard: Next.js (App Router, `output: "export"`), client-side only, reads Supabase with the anon key + user login (RLS does the protecting). No chart library: SVG charts in `dashboard/components/LineChart.tsx` follow the dataviz rules (one metric per chart, no dual axes, table view, keyboard + hover readout; the 7-day average is the emphasis line over grey daily values).
- Dashboard type: DM Sans (text), DM Mono (labels, axes), digits from Plus Jakarta Sans via a `unicode-range` face (DM Sans lacks tabular figures). Motion via the `motion` package (`dashboard/components/motion.tsx`): springy feedback ~150 ms, one-off reveals 0.5–1 s, reduced motion respected.
- Supabase: Postgres + Auth (email, signups disabled) + Edge Functions (Deno/TypeScript) + pg_cron.
- Edge functions deploy with `--no-verify-jwt` and check the `x-hub-secret` header instead,
  each against its own secret: `SYNC_SECRET` (whoop-sync), `INGEST_SECRET` (health-ingest),
  `CONNECT_SECRET` (whoop-oauth; unset after connecting, which disables the function).
- RLS: `public.is_owner()` checks the owner's user ID (`auth.uid()`).
- `001_schema.sql` is re-runnable: use `if not exists` / `add column if not exists` / drop-and-create for policies and views.
- WHOOP token refresh is guarded by `oauth_tokens.refresh_lock_until` (refresh tokens rotate).
- WHOOP rate limit ~100 req/min: requests are paced and collections fetched sequentially.
- Every run logs to `sync_runs`.
- Timezone: America/Monterrey. `daily_summary` dates a cycle by its sleep's wake-up time.

## Status
- [x] Schema (`supabase/migrations/001_schema.sql`)
- [x] WHOOP OAuth + sync, Apple Health ingest endpoint
- [ ] Not yet deployed or tested against real accounts
- [x] Dashboard (`dashboard/`): Today, Activity, Trends, Log pages; static Next.js export on Vercel, installable on iPhone/iPad, light + dark. Demo mode: `npm run demo` (`?state=loading|empty|error` forces a state).
- [x] UI follows `.claude/skills/fitness-ui-system` (tokens in `dashboard/app/globals.css`, shared parts in `dashboard/components/ui.tsx`).
- [x] Goals (`goals` table: steps, protein), streaks, PR badges, manual workout entry
- [x] 7-day average lines on Trends; tap-through from Today to Trends; workout detail sheet
- [x] Apple Health export backfill: `scripts/apple-health-backfill.mjs`
- [x] Setup guides in `docs/` (Supabase, dashboard, WHOOP, Shortcut, backfill, maintenance, troubleshooting)

Setup steps: `docs/README.md`. Keep the guides in step with the code when behaviour changes.
