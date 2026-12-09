-- Run once in the Supabase SQL editor AFTER deploying the functions.
-- Enables scheduled Whoop syncs (every 6 hours) using pg_cron + pg_net.
-- Replace <PROJECT_REF> and <HUB_SECRET>.

create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.schedule(
  'whoop-sync',
  '7 */6 * * *',
  $$
  select net.http_post(
    url     := 'https://<PROJECT_REF>.supabase.co/functions/v1/whoop-sync',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-hub-secret', '<HUB_SECRET>'),
    body    := '{}'::jsonb,
    timeout_milliseconds := 60000
  );
  $$
);

-- To check runs:   select * from cron.job_run_details order by start_time desc limit 10;
-- To remove:       select cron.unschedule('whoop-sync');
