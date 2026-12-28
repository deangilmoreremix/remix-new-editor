-- 04_resume.sql — cutover step 11. Lets the Supabase worker publish. Run after you have confirmed
-- (a) exactly one worker is active, (b) the worker answered a dry run, (c) the precheck shows nothing unexpected.
select public.set_scheduler_paused(false);
select * from public.scheduler_state();
