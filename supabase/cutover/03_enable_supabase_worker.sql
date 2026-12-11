-- 03_enable_supabase_worker.sql — cutover step 9. Run ONLY after:
--   * the two Edge Functions are deployed (social-schedule, social-schedule-worker),
--   * SOCIAL_SCHEDULE_CRON_SECRET is set on the functions AND stored in Vault under the name social_schedule_cron_secret
--     (same value; create it with: select vault.create_secret('<value>', 'social_schedule_cron_secret'); — do not paste it in chat),
--   * 02_pause_and_freeze_legacy.sql has run and the Netlify scheduled-publish timer is disabled.
do $$
begin
  if not exists (select 1 from vault.decrypted_secrets where name = 'social_schedule_cron_secret') then
    raise exception 'social_schedule_cron_secret is missing from Vault';
  end if;
  if (select legacy_netlify_worker_enabled from public.scheduler_settings where id = 1) then
    raise exception 'The legacy worker is still enabled: run 02_pause_and_freeze_legacy.sql first';
  end if;
end $$;

-- Only one scheduling cron job may be active.
update cron.job set active = true where jobname = 'social-schedule-worker';
select jobname, schedule, active from cron.job where jobname in ('social-schedule-worker');
-- Still paused: nothing publishes until 04_resume.sql.
