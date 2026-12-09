-- Fitness Hub: single-user schema (Supabase / Postgres)
-- Replace you@example.com below with the email you log into the app with.

-- ---------- helpers ----------
create or replace function public.is_owner() returns boolean
language sql stable as $$
  select coalesce(auth.jwt() ->> 'email', '') = 'you@example.com'
$$;

-- ---------- OAuth tokens (server-only, no policies = no client access) ----------
create table public.oauth_tokens (
  provider      text primary key,            -- 'whoop'
  access_token  text not null,
  refresh_token text not null,
  expires_at    timestamptz not null,
  updated_at    timestamptz not null default now()
);

-- ---------- WHOOP ----------
create table public.whoop_cycles (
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

create table public.whoop_recovery (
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

create table public.whoop_sleep (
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
create table public.workouts (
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
create index workouts_start_idx on public.workouts (start_at desc);

-- ---------- Daily totals from Apple Health (watch, MyFitnessPal, InBody) ----------
create table public.daily_metrics (
  day         date not null,
  metric      text not null,      -- 'steps', 'active_energy', 'dietary_energy', 'protein', 'body_mass', ...
  value       numeric not null,
  unit        text,
  source      text not null default 'apple_health',
  updated_at  timestamptz not null default now(),
  primary key (day, metric, source)
);

-- ---------- Anything you measure yourself ----------
create table public.measurements (
  id           bigint generated always as identity primary key,
  measured_at  timestamptz not null default now(),
  metric       text not null,     -- 'waist', 'vertical_no_arms', '1k_time', 'inbody_smm', ...
  value        numeric not null,
  unit         text,
  source       text not null default 'manual',
  note         text
);
create index measurements_metric_idx on public.measurements (metric, measured_at desc);

-- ---------- Row-level security ----------
alter table public.oauth_tokens   enable row level security;
alter table public.whoop_cycles   enable row level security;
alter table public.whoop_recovery enable row level security;
alter table public.whoop_sleep    enable row level security;
alter table public.workouts       enable row level security;
alter table public.daily_metrics  enable row level security;
alter table public.measurements   enable row level security;

-- Read-only for synced data
create policy owner_read on public.whoop_cycles   for select to authenticated using (public.is_owner());
create policy owner_read on public.whoop_recovery for select to authenticated using (public.is_owner());
create policy owner_read on public.whoop_sleep    for select to authenticated using (public.is_owner());
create policy owner_read on public.daily_metrics  for select to authenticated using (public.is_owner());

-- Full access where you enter things by hand
create policy owner_all on public.workouts     for all to authenticated using (public.is_owner()) with check (public.is_owner());
create policy owner_all on public.measurements for all to authenticated using (public.is_owner()) with check (public.is_owner());

-- ---------- Handy view for the dashboard ----------
create or replace view public.daily_summary with (security_invoker = true) as
select
  (c.start_at at time zone 'America/Monterrey')::date as day,
  r.recovery_score,
  r.hrv_ms,
  r.resting_hr,
  c.strain,
  s.performance_pct as sleep_performance,
  round(s.in_bed_ms / 3600000.0, 2) as hours_in_bed
from public.whoop_cycles c
left join public.whoop_recovery r on r.cycle_id = c.id
left join public.whoop_sleep s on s.id = r.sleep_id;
