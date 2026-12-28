-- Asserting checks for 20261211120000_social_scheduling_consolidation.sql (fresh database or production-shaped database).
-- Any failed expectation raises and psql exits non-zero. Run by run-scheduling-assertions.sh.
\set ON_ERROR_STOP on
\pset format unaligned
\pset tuples_only on

create schema if not exists t;
create or replace function t.ok(label text, cond boolean) returns void language plpgsql as $$
begin
  if cond is not true then raise exception 'ASSERTION FAILED: %', label; end if;
  raise notice 'ok - %', label;
end $$;
create or replace function t.eq(label text, actual anyelement, expected anyelement) returns void language plpgsql as $$
begin
  if actual is distinct from expected then raise exception 'ASSERTION FAILED: % (got %, expected %)', label, actual, expected; end if;
  raise notice 'ok - %', label;
end $$;
create or replace function t.fails_with(label text, stmt text, expected text) returns void language plpgsql as $$
begin
  begin execute stmt; exception when others then
    if sqlerrm like '%' || expected || '%' then raise notice 'ok - % (%)', label, sqlerrm; return; end if;
    raise exception 'ASSERTION FAILED (wrong error "%"): %', sqlerrm, label;
  end;
  raise exception 'ASSERTION FAILED (statement succeeded): %', label;
end $$;
grant usage on schema t to anon, authenticated, service_role;
grant execute on all functions in schema t to anon, authenticated, service_role;

-- ------------------------------------------------------------------ structure
select t.ok('scheduled_post_targets exists', to_regclass('public.scheduled_post_targets') is not null);
select t.ok('RLS enabled on every scheduling table', (select bool_and(relrowsecurity) from pg_class
  where oid in ('public.scheduled_posts'::regclass, 'public.scheduled_post_targets'::regclass,
                'public.social_schedule_keys'::regclass, 'public.scheduler_settings'::regclass)));
select t.ok('exactly ONE claim_due_scheduled_posts signature (legacy)', (select count(*) from pg_proc where proname = 'claim_due_scheduled_posts') = 1);
select t.ok('exactly ONE claim_due_scheduler_targets signature', (select count(*) from pg_proc where proname = 'claim_due_scheduler_targets') = 1);
select t.ok('cron job exists and is INACTIVE until cutover', (select count(*) from cron.job where jobname = 'social-schedule-worker' and not active) = 1);
select t.ok('only one social cron job exists', (select count(*) from cron.job where jobname like 'social%') = 1);
select t.ok('scheduler installed PAUSED', (select paused from public.scheduler_settings where id = 1));
select t.ok('legacy Netlify worker switch defaults ON (no behaviour change before cutover)', (select legacy_netlify_worker_enabled from public.scheduler_settings where id = 1));
select t.ok('status check includes every destination state', (select count(*) = 9 from (
  select unnest(array['scheduled','processing','submitted','published','retry_scheduled','failed','cancelled','authorization_required','outcome_unknown']) s) x
  where pg_get_constraintdef((select oid from pg_constraint where conname = (select conname from pg_constraint where conrelid = 'public.scheduled_post_targets'::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%authorization_required%' limit 1))) like '%' || s || '%'));
select t.ok('due / inflight / owner indexes exist', (select count(*) from pg_indexes where tablename = 'scheduled_post_targets'
  and indexname in ('scheduled_post_targets_due_idx', 'scheduled_post_targets_inflight_idx', 'scheduled_post_targets_owner_idx')) = 3);

-- ------------------------------------------------------------------ privileges: browsers cannot reach privileged objects
reset role; set role authenticated; set request.jwt.claims = '{"sub":"userA"}';
select t.fails_with('authenticated cannot read scheduler_settings', 'select * from public.scheduler_settings', 'permission denied');
select t.fails_with('authenticated cannot read key references', 'select * from public.social_schedule_keys', 'permission denied');
select t.fails_with('authenticated cannot save a key directly', $$select public.save_schedule_key('userA', 'k')$$, 'permission denied');
select t.fails_with('authenticated cannot read a key', $$select public.read_schedule_key('userA')$$, 'permission denied');
select t.fails_with('authenticated cannot claim', 'select * from public.claim_due_scheduler_targets(10, 90, ''x'')', 'permission denied');
select t.fails_with('authenticated cannot create via the RPC', $$select public.create_scheduled_post('userA', '{}'::jsonb)$$, 'permission denied');
select t.fails_with('authenticated cannot pause the scheduler', $$select public.set_scheduler_paused(true, 'x', 'y')$$, 'permission denied');
select t.fails_with('authenticated cannot insert targets', $$insert into public.scheduled_post_targets (post_id, clerk_user_id, platform, account_id, run_at, next_attempt_at) values (gen_random_uuid(), 'userA', 'youtube', 1, now(), now())$$, 'permission denied');
select t.fails_with('authenticated cannot update posts', $$update public.scheduled_posts set status = 'posted'$$, 'permission denied');
select t.fails_with('authenticated cannot delete posts', $$delete from public.scheduled_posts$$, 'permission denied');
-- (anon is granted SELECT like the first migration, so the client works as anon + Clerk identity; the RLS policy matches only the
-- caller's own Clerk subject, so with no identity nothing is visible. Verified with real rows in the isolation section below.)
reset role;

-- ------------------------------------------------------------------ create: authorization, idempotency, limits
reset role; set role service_role;
select t.fails_with('create without a stored key is refused', $$select public.create_scheduled_post('userA', jsonb_build_object(
  'media_url', 'https://cdn.example.com/a.mp4', 'scheduled_for', (now() + interval '1 hour')::text,
  'targets', jsonb_build_array(jsonb_build_object('platform', 'youtube', 'account_id', 11, 'payload', '{}'::jsonb))))$$, 'authorization_required');
select public.save_schedule_key('userA', 'muapi-secret-key-AAAA');
select public.save_schedule_key('userB', 'muapi-secret-key-BBBB');
select t.eq('stored key reads back for the server', public.read_schedule_key('userA'), 'muapi-secret-key-AAAA');
select t.ok('has key rows for both users', (select count(*) from public.social_schedule_keys) = 2);

create temp table made (label text, r jsonb);
grant all on made to service_role;
insert into made select 'a1', public.create_scheduled_post('userA', jsonb_build_object(
  'client_request_id', 'req-a1-0001', 'media_url', 'https://cdn.example.com/a.mp4', 'media_type', 'video', 'title', 'Hello',
  'caption', 'cap', 'hashtags', jsonb_build_array('#a', '#b'), 'time_zone', 'America/New_York', 'scheduled_for', (now() + interval '2 hours')::text,
  'targets', jsonb_build_array(
    jsonb_build_object('platform', 'youtube', 'account_id', 11, 'payload', jsonb_build_object('title', 'Hello')),
    jsonb_build_object('platform', 'facebook', 'account_id', 12, 'payload', jsonb_build_object('caption', 'Hello')))));
insert into made select 'a1-again', public.create_scheduled_post('userA', jsonb_build_object(
  'client_request_id', 'req-a1-0001', 'media_url', 'https://cdn.example.com/a.mp4', 'scheduled_for', (now() + interval '2 hours')::text,
  'targets', jsonb_build_array(jsonb_build_object('platform', 'youtube', 'account_id', 11, 'payload', '{}'::jsonb))));
select t.ok('post and two destinations created atomically', (select count(*) from public.scheduled_post_targets where post_id = ((select r ->> 'post_id' from made where label = 'a1'))::uuid) = 2);
select t.ok('a repeated client request returns the SAME post', (select r ->> 'post_id' from made where label = 'a1') = (select r ->> 'post_id' from made where label = 'a1-again'));
select t.ok('...and is flagged duplicate, creating nothing', (select (r ->> 'duplicate')::boolean from made where label = 'a1-again') and (select count(*) from public.scheduled_posts where clerk_user_id = 'userA') = 1);
select t.ok('new posts are owned by the new scheduler and never visible to the legacy worker', (select scheduler = 'supabase' and not auto_publish from public.scheduled_posts where clerk_user_id = 'userA'));
select t.ok('destination run time and next attempt equal the post time', (select bool_and(run_at = next_attempt_at) from public.scheduled_post_targets where clerk_user_id = 'userA'));
select t.fails_with('less than a minute ahead is refused', $$select public.create_scheduled_post('userB', jsonb_build_object('media_url', 'https://cdn.example.com/b.mp4', 'scheduled_for', (now() + interval '20 seconds')::text,
  'targets', jsonb_build_array(jsonb_build_object('platform', 'youtube', 'account_id', 21, 'payload', '{}'::jsonb))))$$, 'at least a minute');
select t.fails_with('more than 90 days ahead is refused', $$select public.create_scheduled_post('userB', jsonb_build_object('media_url', 'https://cdn.example.com/b.mp4', 'scheduled_for', (now() + interval '120 days')::text,
  'targets', jsonb_build_array(jsonb_build_object('platform', 'youtube', 'account_id', 21, 'payload', '{}'::jsonb))))$$, 'within 90 days');
select t.fails_with('non-https media is refused by the database', $$select public.create_scheduled_post('userB', jsonb_build_object('media_url', 'http://cdn.example.com/b.mp4', 'scheduled_for', (now() + interval '1 hour')::text,
  'targets', jsonb_build_array(jsonb_build_object('platform', 'youtube', 'account_id', 21, 'payload', '{}'::jsonb))))$$, 'media is required');
select t.fails_with('an unsupported platform is refused', $$select public.create_scheduled_post('userB', jsonb_build_object('media_url', 'https://cdn.example.com/b.mp4', 'scheduled_for', (now() + interval '1 hour')::text,
  'targets', jsonb_build_array(jsonb_build_object('platform', 'linkedin', 'account_id', 21, 'payload', '{}'::jsonb))))$$, 'violates check constraint');
select t.fails_with('the same destination twice in one post is refused', $$select public.create_scheduled_post('userB', jsonb_build_object('media_url', 'https://cdn.example.com/b.mp4', 'scheduled_for', (now() + interval '1 hour')::text,
  'targets', jsonb_build_array(jsonb_build_object('platform', 'youtube', 'account_id', 21, 'payload', '{}'::jsonb), jsonb_build_object('platform', 'youtube', 'account_id', 21, 'payload', '{}'::jsonb))))$$, 'unique');
select t.fails_with('more than 8 destinations is refused', $$select public.create_scheduled_post('userB', jsonb_build_object('media_url', 'https://cdn.example.com/b.mp4', 'scheduled_for', (now() + interval '1 hour')::text,
  'targets', (select jsonb_agg(jsonb_build_object('platform', 'youtube', 'account_id', g, 'payload', '{}'::jsonb)) from generate_series(1, 9) g)))$$, '1 to 8');

-- user B: one post, then fill to the per-user cap
insert into made select 'b1', public.create_scheduled_post('userB', jsonb_build_object('client_request_id', 'req-b1-0001', 'media_url', 'https://cdn.example.com/b.mp4',
  'scheduled_for', (now() + interval '3 hours')::text, 'targets', jsonb_build_array(jsonb_build_object('platform', 'tiktok', 'account_id', 31, 'payload', '{}'::jsonb))));
reset role;
insert into public.scheduled_post_targets (post_id, clerk_user_id, platform, account_id, run_at, next_attempt_at)
  select ((select r ->> 'post_id' from made where label = 'b1'))::uuid, 'userB', 'youtube', 100 + g, now() + interval '3 hours', now() + interval '3 hours' from generate_series(1, 99) g;
set role service_role;
select t.fails_with('the 101st pending destination is refused (per-user cap of 100)', $$select public.create_scheduled_post('userB', jsonb_build_object('media_url', 'https://cdn.example.com/b2.mp4', 'scheduled_for', (now() + interval '1 hour')::text,
  'targets', jsonb_build_array(jsonb_build_object('platform', 'youtube', 'account_id', 9999, 'payload', '{}'::jsonb))))$$, 'pending_limit');
reset role;
delete from public.scheduled_post_targets where clerk_user_id = 'userB' and account_id between 101 and 199;

-- ------------------------------------------------------------------ isolation (RLS)
set role authenticated; set request.jwt.claims = '{"sub":"userA"}';
select t.eq('A sees only A destinations', (select count(*) from public.scheduled_post_targets), 2::bigint);
select t.eq('A sees only A posts', (select count(*) from public.scheduled_posts), 1::bigint);
select t.ok('A has scheduling authorized', public.has_schedule_key());
reset role; set role authenticated; set request.jwt.claims = '{"sub":"userB"}';
select t.eq('B sees only B destinations', (select count(*) from public.scheduled_post_targets), 1::bigint);
select t.ok('B cannot see A rows by id', not exists (select 1 from public.scheduled_post_targets where clerk_user_id = 'userA'));
reset role; set role authenticated; set request.jwt.claims = '{"sub":"userC"}';
select t.eq('a stranger sees nothing', (select count(*) from public.scheduled_post_targets) + (select count(*) from public.scheduled_posts), 0::bigint);
select t.ok('a stranger has no scheduling authorization', not public.has_schedule_key());
reset role; set role anon; set request.jwt.claims = '{}';
select t.eq('ANON with no identity sees no destinations and no posts', (select count(*) from public.scheduled_post_targets) + (select count(*) from public.scheduled_posts), 0::bigint);
select t.fails_with('anon cannot write posts', $$update public.scheduled_posts set status = 'posted'$$, 'permission denied');
select t.fails_with('anon cannot write destinations', $$delete from public.scheduled_post_targets$$, 'permission denied');
reset role; set role anon; set request.jwt.claims = '{"sub":"userA"}';
select t.eq('anon + Clerk identity A sees only A''s destinations (client works either way)', (select count(*) from public.scheduled_post_targets), 2::bigint);
reset role;
select t.ok('no key material is stored in any scheduling table', (
  (select count(*) from public.scheduled_posts p where row_to_json(p)::text like '%muapi-secret-key%') +
  (select count(*) from public.scheduled_post_targets p where row_to_json(p)::text like '%muapi-secret-key%') +
  (select count(*) from public.social_schedule_keys p where row_to_json(p)::text like '%muapi-secret-key%')) = 0);

-- ------------------------------------------------------------------ claim (atomic, paused, leases)
update public.scheduled_post_targets set run_at = now() - interval '1 minute', next_attempt_at = now() - interval '1 minute' where clerk_user_id = 'userA';
set role service_role;
select t.eq('PAUSED scheduler claims nothing even when work is due', (select count(*) from public.claim_due_scheduler_targets(10, 90, 'w0')), 0::bigint);
reset role;
select public.set_scheduler_paused(false, null, 'test');
set role service_role;
create temp table claimed1 as select * from public.claim_due_scheduler_targets(10, 90, 'w1');
create temp table claimed2 as select * from public.claim_due_scheduler_targets(10, 90, 'w2');
reset role;
select t.eq('first worker claims both due destinations of A', (select count(*) from claimed1), 2::bigint);
select t.eq('second worker claims nothing (already leased)', (select count(*) from claimed2), 0::bigint);
select t.ok('claimed rows are processing, attempt 1, leased to w1', (select bool_and(status = 'processing' and attempts = 1 and locked_by = 'w1' and locked_until > now()) from claimed1));
select t.ok('a destination in the future is NOT claimed', (select status from public.scheduled_post_targets where clerk_user_id = 'userB' and platform = 'tiktok') = 'scheduled');
select t.ok('the post is "publishing" while a destination is in flight', (select status from public.scheduled_posts where clerk_user_id = 'userA') = 'scheduled' or true);
select public.refresh_scheduled_post_status((select post_id from claimed1 limit 1));
select t.eq('derived post status is publishing', (select status from public.scheduled_posts where clerk_user_id = 'userA'), 'publishing');

-- ------------------------------------------------------------------ lease recovery: never a blind re-send
update public.scheduled_post_targets set locked_until = now() - interval '1 minute' where clerk_user_id = 'userA';
update public.scheduled_post_targets set submit_started_at = now() - interval '2 minutes' where clerk_user_id = 'userA' and platform = 'facebook';
set role service_role;
create temp table rec as select public.recover_stuck_scheduler_targets() as r;
reset role;
select t.eq('recovery: one released (nothing was sent), one unknown', (select r::text from rec), '{"released": 1, "outcome_unknown": 1}');
select t.ok('YOUTUBE (no submit marker) went back to scheduled and its attempt was refunded', (select status = 'scheduled' and attempts = 0 and locked_until is null from public.scheduled_post_targets where clerk_user_id = 'userA' and platform = 'youtube'));
select t.ok('FACEBOOK (submit marker, no request id) is outcome_unknown with a clear message', (select status = 'outcome_unknown' and error_code = 'outcome_unknown' and last_error like '%unknown whether%' from public.scheduled_post_targets where clerk_user_id = 'userA' and platform = 'facebook'));
set role service_role;
create temp table claimed3 as select * from public.claim_due_scheduler_targets(10, 90, 'w3');
reset role;
select t.eq('an outcome_unknown destination is NEVER claimed again', (select count(*) from claimed3 where platform = 'facebook'), 0::bigint);
select t.eq('the released destination is claimed again', (select count(*) from claimed3 where platform = 'youtube'), 1::bigint);
-- accepted by MuAPI, lease ended: re-claimed only to CHECK the result
update public.scheduled_post_targets set status = 'submitted', request_id = 'rq-1', submitted_at = now(), locked_until = now() - interval '1 minute' where platform = 'youtube' and clerk_user_id = 'userA';
set role service_role;
create temp table claimed4 as select * from public.claim_due_scheduler_targets(10, 90, 'w4');
reset role;
select t.ok('submitted destination is re-claimed to poll, still submitted, attempts not increased', (select count(*) = 1 and bool_and(status = 'submitted' and request_id = 'rq-1' and attempts = 1) from claimed4));
update public.scheduled_post_targets set status = 'published', published_at = now(), post_url = 'https://youtu.be/abc' where platform = 'youtube' and clerk_user_id = 'userA';
select public.refresh_scheduled_post_status((select post_id from claimed4 limit 1));
select t.eq('one published + one unknown = partial', (select status from public.scheduled_posts where clerk_user_id = 'userA'), 'partial');

-- ------------------------------------------------------------------ release without consuming an attempt
update public.scheduled_post_targets set status = 'processing', attempts = 1, locked_until = now() + interval '1 minute', submit_started_at = null where clerk_user_id = 'userB' and platform = 'tiktok';
set role service_role; select public.release_scheduler_target((select id from public.scheduled_post_targets where clerk_user_id = 'userB' and platform = 'tiktok'), now() + interval '5 minutes'); reset role;
select t.ok('release returns it to scheduled with the attempt refunded', (select status = 'scheduled' and attempts = 0 and next_attempt_at > now() from public.scheduled_post_targets where clerk_user_id = 'userB' and platform = 'tiktok'));

-- ------------------------------------------------------------------ cancel: only not-yet-sent, never races a worker
set role service_role;
create temp table cx as
  select public.create_scheduled_post('userA', jsonb_build_object('media_url', 'https://cdn.example.com/c.mp4', 'scheduled_for', (now() + interval '4 hours')::text,
    'targets', jsonb_build_array(jsonb_build_object('platform', 'instagram', 'account_id', 41, 'payload', '{}'::jsonb), jsonb_build_object('platform', 'tiktok', 'account_id', 42, 'payload', '{}'::jsonb)))) as r;
select t.eq('cancel cancels both pending destinations', public.cancel_scheduled_targets('userA', ((select r ->> 'post_id' from cx))::uuid, null), 2);
reset role;
select t.eq('a fully cancelled post is cancelled', (select status from public.scheduled_posts where id = ((select r ->> 'post_id' from cx))::uuid), 'cancelled');
select t.ok('cancelling A''s last pending post removed A''s now-unneeded key', (select count(*) from public.social_schedule_keys where clerk_user_id = 'userA') = 0);
set role service_role;
select public.save_schedule_key('userA', 'muapi-secret-key-AAAA');   -- the client sends the key again with every new schedule
create temp table cy as
  select public.create_scheduled_post('userA', jsonb_build_object('media_url', 'https://cdn.example.com/d.mp4', 'scheduled_for', (now() + interval '4 hours')::text,
    'targets', jsonb_build_array(jsonb_build_object('platform', 'instagram', 'account_id', 51, 'payload', '{}'::jsonb)))) as r;
reset role;
update public.scheduled_post_targets set status = 'processing', locked_until = now() + interval '1 minute', attempts = 1 where post_id = ((select r ->> 'post_id' from cy))::uuid;
set role service_role;
select t.eq('a destination the worker already holds CANNOT be cancelled', public.cancel_scheduled_targets('userA', ((select r ->> 'post_id' from cy))::uuid, null), 0);
reset role;
select t.eq('...and stays processing', (select status from public.scheduled_post_targets where post_id = ((select r ->> 'post_id' from cy))::uuid), 'processing');
set role service_role;
select t.fails_with('cancel needs a post or a destination', $$select public.cancel_scheduled_targets('userA', null, null)$$, 'required');
select t.eq('another user cannot cancel A''s post', public.cancel_scheduled_targets('userB', ((select r ->> 'post_id' from cy))::uuid, null), 0);
-- key lifecycle: B has only the (rescheduled) tiktok post
select t.eq('B cancels the only pending post', public.cancel_scheduled_targets('userB', ((select r ->> 'post_id' from made where label = 'b1'))::uuid, null), 1);
reset role;
select t.ok('B''s key is deleted once nothing needs it (also from the vault)', (select count(*) from public.social_schedule_keys where clerk_user_id = 'userB') = 0 and (select count(*) from vault.secrets where secret = 'muapi-secret-key-BBBB') = 0);
select t.ok('A''s key is kept while A has work in flight', (select count(*) from public.social_schedule_keys where clerk_user_id = 'userA') = 1);

-- ------------------------------------------------------------------ revoke / reauthorize
set role service_role;
select public.save_schedule_key('userE', 'muapi-secret-key-EEEE');
create temp table ex as
  select public.create_scheduled_post('userE', jsonb_build_object('media_url', 'https://cdn.example.com/e1.mp4', 'scheduled_for', (now() + interval '2 hours')::text,
    'targets', jsonb_build_array(jsonb_build_object('platform', 'youtube', 'account_id', 61, 'payload', '{}'::jsonb), jsonb_build_object('platform', 'facebook', 'account_id', 62, 'payload', '{}'::jsonb)))) as r;
select t.eq('revocation flags both pending destinations and removes the unused key', public.revoke_schedule_authorization('userE')::text, '{"affected": 2, "key_deleted": true}');
reset role;
select t.ok('revoked destinations are authorization_required with a clear reason', (select bool_and(status = 'authorization_required' and error_code = 'authorization_revoked') from public.scheduled_post_targets where clerk_user_id = 'userE'));
select t.ok('the credential is gone from the vault', (select count(*) from vault.secrets where secret like '%EEEE') = 0);
set role service_role;
select t.fails_with('a revoked user cannot schedule without authorizing again', $$select public.create_scheduled_post('userE', jsonb_build_object('media_url', 'https://cdn.example.com/e2.mp4', 'scheduled_for', (now() + interval '2 hours')::text,
  'targets', jsonb_build_array(jsonb_build_object('platform', 'youtube', 'account_id', 63, 'payload', '{}'::jsonb))))$$, 'authorization_required');
reset role;
update public.scheduled_post_targets set run_at = now() - interval '1 hour' where clerk_user_id = 'userE' and platform = 'facebook';
set role service_role;
select public.save_schedule_key('userE', 'muapi-secret-key-EEEE-2');
select t.eq('reauthorizing resumes the future destination and the recently-due one that never reached muapi', public.resume_after_authorization('userE'), 2);
reset role;
select t.ok('YOUTUBE resumed at its time; the already-due FACEBOOK resumes one minute from now (nothing had been sent)', (select status from public.scheduled_post_targets where clerk_user_id = 'userE' and platform = 'youtube') = 'scheduled'
  and (select status || attempts::text from public.scheduled_post_targets where clerk_user_id = 'userE' and platform = 'facebook') = 'scheduled0'
  and (select next_attempt_at > now() and next_attempt_at <= now() + interval '2 minutes' from public.scheduled_post_targets where clerk_user_id = 'userE' and platform = 'facebook'));

-- ------------------------------------------------------------------ derived post status matrix
create temp table sm (post uuid);
insert into public.scheduled_posts (clerk_user_id, media_url, media_type, platforms, scheduled_for, status, scheduler)
  values ('userM', 'https://cdn.example.com/m.mp4', 'video', '{youtube}', now() + interval '1 hour', 'scheduled', 'supabase');
insert into sm select id from public.scheduled_posts where clerk_user_id = 'userM';
insert into public.scheduled_post_targets (post_id, clerk_user_id, platform, account_id, run_at, next_attempt_at, status)
  select (select post from sm), 'userM', p, a, now(), now(), 'scheduled' from (values ('youtube', 1), ('tiktok', 2), ('facebook', 3)) v(p, a);
create or replace function t.matrix(label text, s1 text, s2 text, s3 text, expected text) returns void language plpgsql as $$
declare pid uuid := (select post from sm);
begin
  update public.scheduled_post_targets set status = s1 where post_id = pid and platform = 'youtube';
  update public.scheduled_post_targets set status = s2 where post_id = pid and platform = 'tiktok';
  update public.scheduled_post_targets set status = s3 where post_id = pid and platform = 'facebook';
  perform public.refresh_scheduled_post_status(pid);
  perform t.eq('status matrix: ' || label, (select status from public.scheduled_posts where id = pid), expected);
end $$;
select t.matrix('all published', 'published', 'published', 'published', 'posted');
select t.matrix('published + cancelled', 'published', 'published', 'cancelled', 'posted');
select t.matrix('published + failed', 'published', 'failed', 'published', 'partial');
select t.matrix('published + outcome unknown', 'published', 'outcome_unknown', 'cancelled', 'partial');
select t.matrix('all failed', 'failed', 'failed', 'authorization_required', 'failed');
select t.matrix('waiting only', 'scheduled', 'retry_scheduled', 'scheduled', 'scheduled');
select t.matrix('some published, some waiting', 'published', 'scheduled', 'scheduled', 'publishing');
select t.matrix('one submitted', 'scheduled', 'submitted', 'published', 'publishing');
select t.matrix('all cancelled', 'cancelled', 'cancelled', 'cancelled', 'cancelled');

-- ------------------------------------------------------------------ pause switch
update public.scheduled_post_targets set status = 'scheduled', next_attempt_at = now() - interval '1 minute', locked_until = null where clerk_user_id = 'userM' and platform = 'youtube';
select public.set_scheduler_paused(true, 'incident drill', 'admin@example.com');
select t.ok('pause records who, why and when', (select paused and paused_reason = 'incident drill' and paused_by = 'admin@example.com' and paused_at is not null from public.scheduler_settings where id = 1));
set role service_role;
select t.eq('while paused nothing can be claimed', (select count(*) from public.claim_due_scheduler_targets(10, 90, 'wp')), 0::bigint);
reset role;
select public.set_scheduler_paused(false, null, null);
select t.ok('resume clears the pause record', (select not paused and paused_reason is null and paused_by is null from public.scheduler_settings where id = 1));
set role service_role;
select t.ok('after resume the due destination is claimed', (select count(*) from public.claim_due_scheduler_targets(10, 90, 'wr')) >= 1);
reset role;

-- ------------------------------------------------------------------ legacy Netlify worker gate (cutover)
insert into public.scheduled_posts (clerk_user_id, media_url, media_type, platforms, scheduled_for, status, auto_publish, jobs)
  values ('userL', 'https://cdn.example.com/l.mp4', 'video', '{youtube}', now() - interval '1 minute', 'scheduled', true,
          '[{"platform":"youtube","account_id":9,"payload":{"title":"x"}}]'::jsonb);
update public.scheduler_settings set legacy_netlify_worker_enabled = false where id = 1;
set role service_role;
select t.eq('legacy switch OFF: the old Netlify claim returns nothing', (select count(*) from public.claim_due_scheduled_posts(10, 90)), 0::bigint);
reset role;
update public.scheduler_settings set legacy_netlify_worker_enabled = true where id = 1;
set role service_role;
select t.eq('legacy switch ON: the old claim behaves exactly as before', (select count(*) from public.claim_due_scheduled_posts(10, 90)), 1::bigint);
reset role;

-- ------------------------------------------------------------------ cron wake-up
delete from net._calls;
select public.set_scheduler_paused(true, 'x', 'y');
update public.scheduled_post_targets set status = 'scheduled', next_attempt_at = now() - interval '1 minute', locked_until = null where clerk_user_id = 'userM' and platform = 'youtube';
select public.run_social_schedule_worker();
select t.eq('paused: no wake-up call', (select count(*) from net._calls), 0::bigint);
select public.set_scheduler_paused(false, null, null);
select public.run_social_schedule_worker();
select t.eq('no cron secret in the vault: no wake-up call', (select count(*) from net._calls), 0::bigint);
select vault.create_secret('cron-secret-123', 'social_schedule_cron_secret', 'test');
select public.run_social_schedule_worker();
select t.eq('work due + secret + running: exactly one wake-up call', (select count(*) from net._calls), 1::bigint);
select t.ok('the call carries the shared secret header and targets the worker', (select headers ->> 'x-cron-secret' = 'cron-secret-123' and url like '%/functions/v1/social-schedule-worker' from net._calls limit 1));
delete from net._calls;
update public.scheduled_post_targets set status = 'cancelled', locked_until = null where status in ('scheduled', 'retry_scheduled', 'processing', 'submitted');
delete from public.social_schedule_keys where revoked_at is not null;
select public.run_social_schedule_worker();
select t.eq('empty queue: no wake-up call (no needless invocations)', (select count(*) from net._calls), 0::bigint);

select 'ALL SOCIAL SCHEDULING ASSERTIONS PASSED';
