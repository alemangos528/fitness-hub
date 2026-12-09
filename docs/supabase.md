# 1. Supabase: database and login

Supabase holds everything: your data, your login, the sync functions and the schedule. The free plan is enough.

## 1. Create the project
1. Sign in at [supabase.com](https://supabase.com) → **New project**.
2. Pick a name, a strong database password (save it, you'll rarely need it), and the region closest to Monterrey (a US region is fine).
3. Wait for it to finish setting up, then note your **project ref**: the part before `.supabase.co` in
   **Project Settings → API → Project URL**. The guides write it as `<PROJECT_REF>`.

## 2. Create your login, then lock sign-ups
1. **Authentication → Users → Add user → Create new user**: your email and a password. Tick **Auto Confirm User**.
2. Click the new user and copy its **User UID** (looks like `3f1c…-…`).
3. **Authentication → Sign In / Providers**: keep **Email** on and turn **off "Allow new users to sign up"**.
   Nobody else can make an account, and even if they could, the database only answers your UID.

## 3. Create the tables
1. Open [`supabase/migrations/001_schema.sql`](../supabase/migrations/001_schema.sql) and replace
   `00000000-0000-0000-0000-000000000000` with your User UID. Don't commit that change: it's harmless, but there's no need.
2. **SQL Editor → New query**, paste the whole file, **Run**.

The file is safe to run again. When an update adds tables or columns (the `goals` table did), pull the
latest version, put your UID back in, and run it again. Your data stays.

## Check it worked
In the SQL Editor:

```sql
select table_name from information_schema.tables where table_schema = 'public' order by 1;
```
You should see `daily_metrics`, `goals`, `measurements`, `oauth_tokens`, `sync_runs`, `whoop_cycles`,
`whoop_recovery`, `whoop_sleep`, `workouts` (plus the `daily_summary` view).

```sql
select metric, target from public.goals;
```
Two rows: `steps 10000` and `protein 150`. You can change them later in the app (Log → Goals).

You'll check that `is_owner()` recognises you after signing in to the dashboard in the next step.

**Next:** [Dashboard](dashboard.md)
