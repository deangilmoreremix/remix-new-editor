-- 02_pause_and_freeze_legacy.sql — cutover steps 6 and 7 (database side).
-- Pauses the new scheduler and switches the old Netlify worker OFF at the database, so it can no longer claim anything
-- even while its Netlify timer is still enabled. Reversible with 05_rollback.sql.
select public.set_scheduler_paused(true, 'Cutover in progress', 'operator');
update public.scheduler_settings set legacy_netlify_worker_enabled = false, updated_at = now() where id = 1;
select * from public.scheduler_state();

-- Verify the old worker is blocked: this must return zero rows.
select * from public.claim_due_scheduled_posts(10, 60);
