-- 02b_import_legacy.sql — cutover step 7b. Run AFTER 02_pause_and_freeze_legacy.sql AND after the Netlify
-- `scheduled-publish` timer is disabled, and only once any in-flight legacy run has finished (wait at least 2 minutes: the
-- legacy claim holds a lease for up to 90 seconds).
-- The first import happened when the migration was applied; posts the old worker was still working on at that moment were
-- skipped on purpose (importing them could publish twice). This run picks up what is left, now that nothing can claim them.
select public.import_legacy_scheduled_posts() as imported_now;

-- Must return zero rows. A row here is a legacy post still mid-publish: wait for its lease to end and run this file again.
select id, clerk_user_id, status, locked_until from public.scheduled_posts
 where scheduler = 'legacy' and auto_publish and locked_until > now();
