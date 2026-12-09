-- Fitness Hub: single-user schema (Supabase / Postgres)
-- Safe to run again: it only adds what's missing and refreshes policies, functions and views.
--
-- BEFORE RUNNING: create your login (Authentication → Users → Add user), copy its
-- User UID, and paste it in place of 00000000-0000-0000-0000-000000000000 below.

-- ---------- helpers ----------
-- Checks the logged-in user's ID (not email), so it stays safe even if sign-up settings change.
create or replace function public.is_owner() returns boolean
language sql stable
set search_path = ''
as $$
  select coalesce(auth.uid() = '00000000-0000-0000-0000-000000000000'::uuid, false)
$$;

-- ---------- OAuth tokens (server-only, no policies = no client access) ----------
create table if not exists public.oauth_tokens (
  provider      text primary key,            -- 'whoop'
  access_token  text not null,
  refresh_token text not null,
  expires_at    timestamptz not null,
  updated_at    timestamptz not null default now()
);
-- Set while one sync is refreshing the token, so two syncs never refresh at once.
alter table public.oauth_tokens add column if not exists refresh_lock_until timestamptz;

-- ---------- WHOOP ----------
create table if not exists public.whoop_cycles (
  id          bigint primary key,
  start_at    timestamptz not null,
  end_at      timestamptz,
  strain      numeric,
  kilojoule   numeric,
  avg_hr      int,
  max_hr      int,
  raw         jsonb not null,
  updated_at  timestamptz not null default now()
);
-- Steps per cycle, from WHOOP (WHOOP 5.0/MG bands). The source of truth for steps.
alter table public.whoop_cycles add column if not exists step_count int;
create index if not exists whoop_cycles_start_idx on public.whoop_cycles (start_at desc);

create table if not exists public.whoop_recovery (
  cycle_id        bigint primary key,
  sleep_id        text,
  created_at      timestamptz,
  recovery_score  numeric,
  resting_hr      numeric,
  hrv_ms          numeric,
  spo2_pct        numeric,
  skin_temp_c     numeric,
  raw             jsonb not null,
  updated_at      timestamptz not null default now()
);

create table if not exists public.whoop_sleep (
  id                text primary key,
  start_at          timestamptz not null,
  end_at            timestamptz,
  is_nap            boolean,
  performance_pct   numeric,
  efficiency_pct    numeric,
  consistency_pct   numeric,
  respiratory_rate  numeric,
  in_bed_ms         bigint,
  raw               jsonb not null,
  updated_at        timestamptz not null default now()
);

-- ---------- Workouts from every source ----------
create table if not exists public.workouts (
  id          text primary key,   -- 'whoop:<id>', 'apple:<id>', 'manual:<uuid>'
  source      text not null,      -- 'whoop' | 'apple_health' | 'manual'
  sport       text,
  start_at    timestamptz not null,
  end_at      timestamptz,
  distance_m  numeric,
  avg_hr      int,
  max_hr      int,
  kcal        numeric,
  strain      numeric,
  notes       text,
  raw         jsonb,
  updated_at  timestamptz not null default now()
);
create index if not exists workouts_start_idx on public.workouts (start_at desc);

-- ---------- Daily totals from Apple Health (watch, MyFitnessPal, InBody) ----------
-- Steps are not stored here: they come from WHOOP (see daily_summary.steps).
create table if not exists public.daily_metrics (
  day         date not null,
  metric      text not null,      -- 'active_energy', 'dietary_energy', 'protein', 'body_mass', ...
  value       numeric not null,
  unit        text,
  source      text not null default 'apple_health',
  updated_at  timestamptz not null default now(),
  primary key (day, metric, source)
);
create index if not exists daily_metrics_metric_idx on public.daily_metrics (metric, day desc);

-- ---------- Anything you measure yourself ----------
create table if not exists public.measurements (
  id           bigint generated always as identity primary key,
  measured_at  timestamptz not null default now(),
  metric       text not null,     -- 'waist', 'vertical_no_arms', '1k_time', 'inbody_smm', ...
  value        numeric not null,
  unit         text,
  source       text not null default 'manual',
  note         text
);
create index if not exists measurements_metric_idx on public.measurements (metric, measured_at desc);

-- ---------- Daily goals (edited in the dashboard; drive progress bars and streaks) ----------
create table if not exists public.goals (
  metric      text primary key,   -- 'steps' (from WHOOP), 'protein' (g, from MyFitnessPal)
  target      numeric not null check (target > 0),
  updated_at  timestamptz not null default now()
);
insert into public.goals (metric, target) values ('steps', 10000), ('protein', 150)
on conflict (metric) do nothing;

-- ---------- Log of every sync / ingest (for "last synced" on the dashboard) ----------
create table if not exists public.sync_runs (
  id        bigint generated always as identity primary key,
  ran_at    timestamptz not null default now(),
  function  text not null,        -- 'whoop-sync' | 'health-ingest' | 'whoop-oauth'
  ok        boolean not null,
  details   jsonb
);
create index if not exists sync_runs_recent_idx on public.sync_runs (function, ran_at desc);

-- ---------- Row-level security ----------
alter table public.oauth_tokens   enable row level security;
alter table public.whoop_cycles   enable row level security;
alter table public.whoop_recovery enable row level security;
alter table public.whoop_sleep    enable row level security;
alter table public.workouts       enable row level security;
alter table public.daily_metrics  enable row level security;
alter table public.measurements   enable row level security;
alter table public.sync_runs      enable row level security;
alter table public.goals          enable row level security;

-- Read-only for synced data
drop policy if exists owner_read on public.whoop_cycles;
drop policy if exists owner_read on public.whoop_recovery;
drop policy if exists owner_read on public.whoop_sleep;
drop policy if exists owner_read on public.daily_metrics;
drop policy if exists owner_read on public.sync_runs;
create policy owner_read on public.whoop_cycles   for select to authenticated using (public.is_owner());
create policy owner_read on public.whoop_recovery for select to authenticated using (public.is_owner());
create policy owner_read on public.whoop_sleep    for select to authenticated using (public.is_owner());
create policy owner_read on public.daily_metrics  for select to authenticated using (public.is_owner());
create policy owner_read on public.sync_runs      for select to authenticated using (public.is_owner());

-- Full access where you enter things by hand
drop policy if exists owner_all on public.workouts;
drop policy if exists owner_all on public.measurements;
drop policy if exists owner_all on public.goals;
create policy owner_all on public.workouts     for all to authenticated using (public.is_owner()) with check (public.is_owner());
create policy owner_all on public.measurements for all to authenticated using (public.is_owner()) with check (public.is_owner());
create policy owner_all on public.goals        for all to authenticated using (public.is_owner()) with check (public.is_owner());

-- ---------- Handy view for the dashboard ----------
-- A WHOOP cycle starts when you fall asleep, so its start time can land on either
-- side of midnight. Date each row by when you WOKE UP (end of that cycle's sleep).
-- If the sleep isn't known yet, start + 12 h gives the same answer for any bedtime
-- between noon and the next noon.
drop view if exists public.daily_summary;
create view public.daily_summary with (security_invoker = true) as
select
  coalesce(
    (s.end_at at time zone 'America/Monterrey')::date,
    ((c.start_at at time zone 'America/Monterrey') + interval '12 hours')::date
  ) as day,
  r.recovery_score,
  r.hrv_ms,
  r.resting_hr,
  c.strain,
  c.step_count as steps,
  s.performance_pct as sleep_performance,
  round(s.in_bed_ms / 3600000.0, 2) as hours_in_bed,
  c.id as cycle_id
from public.whoop_cycles c
left join public.whoop_recovery r on r.cycle_id = c.id
left join public.whoop_sleep s on s.id = r.sleep_id;
