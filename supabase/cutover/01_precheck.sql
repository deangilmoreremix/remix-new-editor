-- 01_precheck.sql — READ ONLY. Run in the Supabase SQL editor before AND after applying the consolidation migration.
-- Returns counts and names only: no keys, no captions, no media links.

-- 1. What is waiting or in flight (the numbers to record before cutover; "legacy" rows are handled by the Netlify worker)
select coalesce(scheduler, 'legacy') as worker, status, count(*) as posts
  from public.scheduled_posts
 group by 1, 2 order by 1, 2;

-- 2. After the migration: destinations by state (should match the posts above once handed over)
select status, count(*) as destinations, min(run_at) as next_due
  from public.scheduled_post_targets
 group by 1 order by 1;

-- 3. Anything that must be looked at by a person before cutting over
select 'outcome_unknown' as needs, count(*) from public.scheduled_post_targets where status = 'outcome_unknown'
union all
select 'processing_or_submitted', count(*) from public.scheduled_post_targets where status in ('processing', 'submitted');

-- 4. Switches (paused must be true and legacy flag true until step 6/7 of the cutover)
select paused, paused_reason, legacy_netlify_worker_enabled from public.scheduler_settings;

-- 5. Cron: the job must exist and be INACTIVE until step 9
select jobname, schedule, active from cron.job where jobname = 'social-schedule-worker';

-- 6. Vault secret NAMES only (never the values). Both must exist before step 9.
select name from vault.decrypted_secrets where name in ('social_schedule_cron_secret', 'social_schedule_worker_url') order by name;

-- 7. Stored customer keys: count only
select count(*) filter (where revoked_at is null) as active_keys, count(*) filter (where revoked_at is not null) as revoked_keys
  from public.social_schedule_keys;

-- 8. Durable media (after the scheduled_media migration): files waiting for a post, attached, and awaiting deletion
select count(*) filter (where post_id is null and released_at is null) as unattached,
       count(*) filter (where post_id is not null and released_at is null) as attached,
       count(*) filter (where released_at is not null) as awaiting_delete,
       coalesce(sum(size_bytes), 0) as bytes_tracked
  from public.scheduled_media;
select id, public, file_size_limit from storage.buckets where id = 'scheduled-media';
