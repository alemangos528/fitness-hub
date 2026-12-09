# Fitness Hub

Personal, single-user fitness dashboard. Must stay **100% free** (free tiers only).
Owner uses it on iPhone and iPad.

## Data sources
- **WHOOP**: official API v2 (OAuth). Synced every 6h by `supabase/functions/whoop-sync` (pg_cron, see `supabase/cron.sql`).
- **Apple Health**: hub for Apple Watch, MyFitnessPal (calories/macros) and InBody (body composition).
  An iPhone Shortcut POSTs daily totals to `supabase/functions/health-ingest`.
- **Manual entries**: `measurements` table (waist, vertical jump, 1k time, etc.) and `workouts`.
- Not used: Strava API (needs a paid subscription; runs come from the watch anyway) and the MyFitnessPal API (closed).

## Stack
- Supabase: Postgres + Auth (email, signups disabled) + Edge Functions (Deno/TypeScript) + pg_cron.
- Edge functions deploy with `--no-verify-jwt` and check the `x-hub-secret` header instead.
- RLS: `public.is_owner()` checks the owner's email.
- Timezone: America/Monterrey.

## Status
- [x] Schema (`supabase/migrations/001_schema.sql`)
- [x] WHOOP OAuth + sync, Apple Health ingest endpoint
- [ ] Not yet deployed or tested against real accounts
- [ ] Dashboard: installable web app (Next.js on Vercel) reading Supabase
- [ ] Apple Health `export.xml` backfill script
- [ ] Manual entry forms

See README.md for setup steps.
