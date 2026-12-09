-- Run once in the Supabase SQL editor AFTER deploying the functions.
-- Schedules a WHOOP sync every 6 hours using pg_cron + pg_net.
-- The project URL and SYNC_SECRET are kept in Supabase Vault (encrypted), not in the job text.
-- Replace <PROJECT_REF> and <SYNC_SECRET> in the two vault lines, run, then
-- don't save this file with your real secret in it.

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- Store (or update) the two values in Vault.
select vault.create_secret('https://<PROJECT_REF>.supabase.co', 'fitness_hub_url')
where not exists (select 1 from vault.secrets where name = 'fitness_hub_url');
select vault.create_secret('<SYNC_SECRET>', 'fitness_hub_sync_secret')
where not exists (select 1 from vault.secrets where name = 'fitness_hub_sync_secret');
-- To change one later:
--   select vault.update_secret(id, '<NEW VALUE>') from vault.secrets where name = 'fitness_hub_sync_secret';

-- Scheduling again with the same name replaces the old job.
select cron.schedule(
  'whoop-sync',
  '7 */6 * * *',
  $$
  select net.http_post(
    url     := (select decrypted_secret from vault.decrypted_secrets where name = 'fitness_hub_url')
               || '/functions/v1/whoop-sync',
    headers := jsonb_build_object(
                 'Content-Type', 'application/json',
                 'x-hub-secret', (select decrypted_secret from vault.decrypted_secrets
                                  where name = 'fitness_hub_sync_secret')),
    body    := '{}'::jsonb,
    timeout_milliseconds := 120000
  );
  $$
);

-- Check results:   select * from public.sync_runs order by ran_at desc limit 10;
-- Cron's own log:  select * from cron.job_run_details order by start_time desc limit 10;
-- To remove:       select cron.unschedule('whoop-sync');
