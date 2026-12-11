-- 05_rollback.sql — undo the cutover. Pending posts are NOT lost: they stay in scheduled_post_targets (and scheduled_posts).
--
-- A. Stop the new worker first (always safe):
select public.set_scheduler_paused(true, 'Rollback', 'operator');
update cron.job set active = false where jobname = 'social-schedule-worker';

-- B. Re-enable the old worker's database gate (then re-enable the Netlify scheduled-publish timer in Netlify).
update public.scheduler_settings set legacy_netlify_worker_enabled = true, updated_at = now() where id = 1;

-- C. Posts that were scheduled through the NEW system while it ran are not visible to the old worker (different tables).
--    List them so they can be rescheduled or published by hand, then decide:
select t.id, t.platform, t.run_at, t.status
  from public.scheduled_post_targets t
 where t.status in ('scheduled', 'retry_scheduled', 'authorization_required', 'outcome_unknown', 'submitted', 'processing')
 order by t.run_at;
-- Destinations in outcome_unknown or submitted may already be live: check the platform before re-posting anything.
