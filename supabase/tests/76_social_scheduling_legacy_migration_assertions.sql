-- Asserts the hand-over of legacy rows by 20261211120000 (after 75_..._legacy_seed.sql). Also run again after re-applying
-- the old migrations and the new one (a "re-push" against production) to prove the migration is idempotent and loses nothing.
\set ON_ERROR_STOP on
\pset format unaligned
\pset tuples_only on
create schema if not exists t;
create or replace function t.eq(label text, actual anyelement, expected anyelement) returns void language plpgsql as $$
begin
  if actual is distinct from expected then raise exception 'ASSERTION FAILED: % (got %, expected %)', label, actual, expected; end if;
  raise notice 'ok - %', label;
end $$;
create or replace function t.status_of(post uuid, plat text) returns text language sql as
$$ select status from public.scheduled_post_targets where post_id = post and platform = plat $$;

select t.eq('L1 pending, owner has NO new-system key: both destinations wait for authorization (nothing publishes without a key)', (select count(*) from public.scheduled_post_targets where post_id = '00000000-0000-0000-0000-0000000000a1' and status = 'authorization_required' and error_code = 'authorization_revoked' and request_id is null and submit_started_at is null), 2::bigint);
select t.eq('L1 owned by the new scheduler, invisible to the legacy worker', (select scheduler || '/' || auto_publish::text from public.scheduled_posts where id = '00000000-0000-0000-0000-0000000000a1'), 'supabase/false');
select t.eq('L1 scheduled time preserved on the destinations', (select count(*) from public.scheduled_post_targets t join public.scheduled_posts p on p.id = t.post_id where p.id = '00000000-0000-0000-0000-0000000000a1' and t.run_at = p.scheduled_for and t.next_attempt_at = p.scheduled_for), 2::bigint);
select t.eq('L2 a post MuAPI ACCEPTED cannot be followed without a key: outcome_unknown, request id kept, never re-sent', (select status || '/' || request_id from public.scheduled_post_targets where post_id = '00000000-0000-0000-0000-0000000000a2' and platform = 'youtube'), 'outcome_unknown/req-yt-21');
select t.eq('L2 a send that was in progress is outcome_unknown (NEVER resent)', t.status_of('00000000-0000-0000-0000-0000000000a2', 'instagram'), 'outcome_unknown');
select t.eq('L3 published stays published, with its URL', (select status || '|' || post_url from public.scheduled_post_targets where post_id = '00000000-0000-0000-0000-0000000000a3'), 'published|https://www.tiktok.com/@x/video/1');
select t.eq('L3 derived post status is posted', (select status from public.scheduled_posts where id = '00000000-0000-0000-0000-0000000000a3'), 'posted');
select t.eq('L4 the unsupported linkedin destination is NOT carried over', (select count(*) from public.scheduled_post_targets where post_id = '00000000-0000-0000-0000-0000000000a4' and platform = 'linkedin'), 0::bigint);
select t.eq('L4 a retryable failure for an owner without a key waits for authorization, attempt count kept', (select status || '|' || attempts || '|' || (next_attempt_at = '2099-01-01T00:00:00Z')::text from public.scheduled_post_targets where post_id = '00000000-0000-0000-0000-0000000000a4'), 'authorization_required|1|false');
select t.eq('L5 cancelled stays cancelled', t.status_of('00000000-0000-0000-0000-0000000000a5', 'youtube'), 'cancelled');
select t.eq('L5 derived post status is cancelled', (select status from public.scheduled_posts where id = '00000000-0000-0000-0000-0000000000a5'), 'cancelled');
select t.eq('L6 reminder-only row untouched (still legacy, no destinations)', (select scheduler || '/' || auto_publish::text || '/' || (select count(*) from public.scheduled_post_targets where post_id = scheduled_posts.id) from public.scheduled_posts where id = '00000000-0000-0000-0000-0000000000a6'), 'legacy/false/0');
select t.eq('no destination was duplicated', (select count(*) from public.scheduled_post_targets), 7::bigint);
select t.eq('every legacy automatic post now belongs to the new scheduler', (select count(*) from public.scheduled_posts where scheduler = 'legacy' and auto_publish), 0::bigint);
select t.eq('exactly one cron job and one claim function of each kind', (select count(*) from cron.job where jobname like 'social%') + (select count(*) from pg_proc where proname in ('claim_due_scheduled_posts', 'claim_due_scheduler_targets')), 3::bigint);
select 'LEGACY MIGRATION ASSERTIONS PASSED';
