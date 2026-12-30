-- Asserting checks for 20261230120000_scheduler_admin_monitoring.sql (run on a fresh database with a known queue; the production-shaped database gets the migration applied twice and a check that the overview builds, see run-scheduling-assertions.sh).
-- Any failed expectation raises and psql exits non-zero. Run by run-scheduling-assertions.sh.
\set ON_ERROR_STOP on
\pset format unaligned
\pset tuples_only on
reset role;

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

-- ------------------------------------------------------------------ structure and access
select t.ok('scheduler_runs exists', to_regclass('public.scheduler_runs') is not null);
select t.ok('scheduler_admin_log exists', to_regclass('public.scheduler_admin_log') is not null);
select t.ok('RLS is on for both new tables', (select bool_and(relrowsecurity) from pg_class where oid in ('public.scheduler_runs'::regclass, 'public.scheduler_admin_log'::regclass)));
select t.ok('browsers (anon, authenticated) cannot read or write the run record or the admin log',
  not has_table_privilege('anon', 'public.scheduler_runs', 'select') and not has_table_privilege('authenticated', 'public.scheduler_runs', 'select')
  and not has_table_privilege('authenticated', 'public.scheduler_runs', 'insert') and not has_table_privilege('authenticated', 'public.scheduler_admin_log', 'select')
  and not has_table_privilege('anon', 'public.scheduler_admin_log', 'insert'));
select t.ok('only the service role can run the four admin functions',
  (select bool_and(has_function_privilege('service_role', f, 'execute') and not has_function_privilege('anon', f, 'execute') and not has_function_privilege('authenticated', f, 'execute'))
     from unnest(array['public.record_scheduler_run(jsonb)', 'public.admin_set_scheduler_paused(text,boolean,text)',
                       'public.scheduler_admin_overview()', 'public.scheduler_admin_recent_problems(integer)']) f));
-- The guard that keeps administrators from becoming a way to re-send posts: if someone adds another admin function, this fails until
-- the list below is reviewed (an admin function must never retry, re-send or resolve a destination).
select t.eq('the admin surface is exactly pause/resume plus two read-only reports',
  (select string_agg(proname, ',' order by proname) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and (proname like 'admin%' or proname like 'scheduler\_admin%')),
  'admin_set_scheduler_paused,scheduler_admin_overview,scheduler_admin_recent_problems');

-- ------------------------------------------------------------------ run record
select t.eq('starts empty', (select count(*) from public.scheduler_runs), 0::bigint);
select public.record_scheduler_run('{"ok": true, "duration_ms": 1200, "claimed": 3, "released": 1, "outcomes": {"published": 2, "failed": 1}}'::jsonb);
select t.eq('a run is recorded', (select count(*) from public.scheduler_runs), 1::bigint);
select t.eq('with its numbers', (select claimed || '/' || duration_ms || '/' || (outcomes ->> 'published') from public.scheduler_runs), '3/1200/2');
select public.record_scheduler_run('{"ok": false, "duration_ms": -5, "claimed": -9, "released": 99999999, "outcomes": "nope"}'::jsonb);
select t.ok('negative and huge values are clamped, a bad outcomes value is ignored',
  (select duration_ms = 0 and claimed = 0 and released = 100000 and outcomes = '{}'::jsonb from public.scheduler_runs where not ok));
select public.record_scheduler_run(jsonb_build_object('ok', false, 'error', repeat('x', 900)));
select t.eq('an error text is cut to 300 characters', (select max(char_length(error)) from public.scheduler_runs), 300);
select public.record_scheduler_run('{}'::jsonb);
select t.ok('an empty call is recorded as a failed run, never trusted as a success', (select not ok from public.scheduler_runs order by id desc limit 1));
-- retention: rows older than 30 days are removed as new ones arrive
insert into public.scheduler_runs (started_at, ok) values (now() - interval '40 days', true), (now() - interval '45 days', true);
select public.record_scheduler_run('{"ok": true}'::jsonb);
select t.eq('rows older than 30 days are removed', (select count(*) from public.scheduler_runs where started_at < now() - interval '30 days'), 0::bigint);
truncate public.scheduler_runs;

-- ------------------------------------------------------------------ seed one known queue
create or replace function t.seed(p_user text, p_status text, p_next interval default interval '-1 minute', p_attempts int default 0,
  p_locked interval default null, p_updated interval default interval '0', p_code text default null, p_err text default null,
  p_published boolean default false) returns void language plpgsql as $$
declare pid uuid := gen_random_uuid();
begin
  insert into public.scheduled_posts (id, clerk_user_id, media_url, media_type, platforms, scheduled_for, status, scheduler)
  values (pid, p_user, 'https://cdn.example.com/' || pid || '.mp4', 'video', '{youtube}', now() + p_next, 'scheduled', 'supabase');
  insert into public.scheduled_post_targets (post_id, clerk_user_id, platform, account_id, run_at, next_attempt_at, status, attempts,
    locked_until, error_code, last_error, published_at, submit_started_at, request_id, updated_at)
  values (pid, p_user, 'youtube', 1, now() + p_next, now() + p_next, p_status, p_attempts,
    case when p_locked is null then null else now() + p_locked end, p_code, p_err,
    case when p_published then now() + p_updated else null end,
    case when p_status = 'outcome_unknown' then now() - interval '1 hour' else null end, null, now() + p_updated);
end $$;
-- alpha: 2 due now, 1 overdue by 20 minutes, 1 retrying, 2 later today, 1 stuck processing, 1 healthy processing, 1 stuck submitted,
--        1 needs reconnect, 1 outcome unknown, 2 failed today, 1 failed 3 days ago, 1 published now, 1 published 2 days ago
select t.seed('user_alpha_1234', 'scheduled'), t.seed('user_alpha_1234', 'scheduled');
select t.seed('user_alpha_1234', 'scheduled', interval '-20 minutes');
select t.seed('user_alpha_1234', 'retry_scheduled', interval '-1 minute', 1);
select t.seed('user_alpha_1234', 'scheduled', interval '1 hour'), t.seed('user_alpha_1234', 'scheduled', interval '1 hour');
select t.seed('user_alpha_1234', 'processing', interval '-10 minutes', 1, interval '-5 minutes');
select t.seed('user_alpha_1234', 'processing', interval '-1 minute', 1, interval '1 minute');
select t.seed('user_alpha_1234', 'submitted', interval '-1 hour', 1, null, interval '-40 minutes');
select t.seed('user_alpha_1234', 'authorization_required', interval '-1 minute', 0, null, interval '0', 'invalid_key', 'The MuAPI key was refused.');
select t.seed('user_alpha_1234', 'outcome_unknown', interval '-2 hours', 1, null, interval '-30 minutes', 'outcome_unknown', 'Publishing was interrupted.');
select t.seed('user_alpha_1234', 'failed', interval '-1 hour', 1, null, interval '-1 hour', 'rejected', 'The platform rejected it.');
select t.seed('user_alpha_1234', 'failed', interval '-1 hour', 1, null, interval '-2 hours', 'insufficient_credits', 'Your MuAPI balance is too low.');
select t.seed('user_alpha_1234', 'failed', interval '-3 days', 1, null, interval '-3 days', 'rejected', 'Old failure.');
select t.seed('user_alpha_1234', 'published', interval '-1 hour', 1, null, interval '-10 minutes', null, null, true);
select t.seed('user_alpha_1234', 'published', interval '-2 days', 1, null, interval '-2 days', null, null, true);
-- beta: one post later today
select t.seed('user_beta_5678', 'scheduled', interval '1 hour');
select public.save_schedule_key('user_alpha_1234', 'mu_SECRETKEY_abc123');
select vault.create_secret('test-cron-secret', 'social_schedule_cron_secret'); -- so the cron wake-up can run at all
insert into storage.objects (bucket_id, name, metadata) values ('scheduled-media', 'a/1.mp4', '{"size": 1000}'), ('scheduled-media', 'a/2.mp4', '{"size": 2500}'), ('other-bucket', 'x', '{"size": 9999}');

-- ------------------------------------------------------------------ the overview
create temp table ov as select public.scheduler_admin_overview() as j;
select t.eq('queue total', (select (j #>> '{queue,total}')::int from ov), 17);
select t.eq('due now = 2 + the overdue one + the retry', (select (j #>> '{queue,due_now}')::int from ov), 4);
select t.eq('overdue by more than 5 minutes', (select (j #>> '{queue,overdue_5m}')::int from ov), 1);
select t.ok('oldest due is about 20 minutes', (select (j #>> '{queue,oldest_due_seconds}')::int between 1190 and 1300 from ov));
select t.eq('upcoming', (select (j #>> '{queue,upcoming}')::int from ov), 3);
select t.eq('retrying', (select (j #>> '{queue,retrying}')::int from ov), 1);
select t.eq('in flight (processing x2 + submitted)', (select (j #>> '{queue,in_flight}')::int from ov), 3);
select t.eq('stuck = the expired lease + the silent submitted one, not the healthy one', (select (j #>> '{queue,stuck}')::int from ov), 2);
select t.eq('outcome unknown', (select (j #>> '{queue,outcome_unknown}')::int from ov), 1);
select t.eq('needs reconnect', (select (j #>> '{queue,authorization_required}')::int from ov), 1);
select t.eq('failed in the last day (not the 3-day-old one)', (select (j #>> '{queue,failed_24h}')::int from ov), 2);
select t.eq('published in the last day (not the 2-day-old one)', (select (j #>> '{queue,published_24h}')::int from ov), 1);
select t.eq('by status', (select (j #>> '{queue,by_status,failed}')::int from ov), 3);
select t.eq('owners with unsent posts', (select (j #>> '{owners,with_pending}')::int from ov), 2);
select t.eq('the most unsent posts one owner has', (select (j #>> '{owners,max_pending}')::int from ov), 10);
select t.eq('error codes in the last day', (select jsonb_array_length(j -> 'errors_24h') from ov), 4);
select t.ok('each error code is counted', (select (select (e ->> 'count')::int from jsonb_array_elements(j -> 'errors_24h') e where e ->> 'code' = 'rejected') = 1 from ov));
select t.eq('stored keys', (select (j #>> '{keys,stored}')::int from ov), 1);
select t.eq('media in the bucket (only that bucket)', (select (j #>> '{media,objects}')::int || '/' || (j #>> '{media,bytes}') from ov), '2/3500');
select t.eq('paused until someone resumes it', (select (j #>> '{scheduler,paused}')::boolean from ov), true);
select t.eq('no run recorded yet', (select (j #>> '{worker,runs_30d}')::int from ov), 0);
select t.ok('the overview never contains a key, the key text, a vault id or a full customer id',
  (select j::text not like '%mu_SECRETKEY%' and j::text not like '%vault_secret_id%' and j::text not like '%user_alpha_1234%' and j::text not like '%user_beta_5678%' from ov));
select t.ok('the overview has no caption, media address or request id fields', (select j::text not like '%cdn.example.com%' and j::text not like '%request_id%' from ov));

-- worker numbers once runs exist
select public.record_scheduler_run('{"ok": true, "duration_ms": 1000, "claimed": 2}'::jsonb);
select public.record_scheduler_run('{"ok": true, "duration_ms": 3000, "stopped_early": true}'::jsonb);
select public.record_scheduler_run('{"ok": false, "duration_ms": 500, "error": "run_failed"}'::jsonb);
-- A run older than 30 days is only trimmed when a later run is recorded, so an idle scheduler can still hold one: it must not be counted.
insert into public.scheduler_runs (started_at, ok) values (now() - interval '40 days', true);
create temp table ov2 as select public.scheduler_admin_overview() as j;
select t.eq('runs in 30 days ignores a run older than 30 days', (select (j #>> '{worker,runs_30d}')::int from ov2), 3);
select t.eq('runs in 24h', (select (j #>> '{worker,runs_24h}')::int from ov2), 3);
select t.eq('errors in 24h', (select (j #>> '{worker,errors_24h}')::int from ov2), 1);
select t.eq('average duration', (select (j #>> '{worker,avg_duration_ms_24h}')::int from ov2), 1500);
select t.eq('longest run', (select (j #>> '{worker,max_duration_ms_24h}')::int from ov2), 3000);
select t.eq('runs that stopped early', (select (j #>> '{worker,stopped_early_24h}')::int from ov2), 1);
select t.eq('last error text', (select j #>> '{worker,last_error}' from ov2), 'run_failed');
select t.ok('last ok run is set', (select j #>> '{worker,last_ok_run_at}' is not null from ov2));

-- ------------------------------------------------------------------ recent problems
select t.eq('three kinds of problem are listed', (select jsonb_array_length(public.scheduler_admin_recent_problems(50))), 5);
select t.ok('only failed, reconnect and unknown outcomes are listed',
  (select bool_and(e ->> 'status' in ('failed', 'authorization_required', 'outcome_unknown')) from jsonb_array_elements(public.scheduler_admin_recent_problems(50)) e));
select t.eq('limit is respected', (select jsonb_array_length(public.scheduler_admin_recent_problems(2))), 2);
select t.eq('a limit of zero or less still returns one', (select jsonb_array_length(public.scheduler_admin_recent_problems(0))), 1);
-- A platform's own reason can echo what was sent. The admin list carries the code and status only, never that text.
update public.scheduled_post_targets
   set last_error = 'Rejected caption "Grand opening Saturday, bring a friend" for https://cdn.example.com/private/a.mp4?token=abc123'
 where error_code = 'insufficient_credits';
select t.ok('the problems list has no message field at all',
  (select bool_and(not (e ? 'message') and not (e ? 'last_error')) from jsonb_array_elements(public.scheduler_admin_recent_problems(50)) e));
select t.ok('neither a caption nor a media address stored in a failure reason appears in the problems list or the overview',
  (select p::text not like '%Grand opening%' and p::text not like '%bring a friend%' and p::text not like '%cdn.example.com%' and p::text not like '%token=abc123%'
      and o::text not like '%Grand opening%' and o::text not like '%cdn.example.com%' and o::text not like '%token=abc123%'
     from (select public.scheduler_admin_recent_problems(50) as p, public.scheduler_admin_overview() as o) q));
select t.ok('the error code is still reported', (select bool_or(e ->> 'error_code' = 'insufficient_credits') from jsonb_array_elements(public.scheduler_admin_recent_problems(50)) e));
select t.ok('newest first', (select (e -> 0 ->> 'updated_at')::timestamptz >= (e -> 1 ->> 'updated_at')::timestamptz from (select public.scheduler_admin_recent_problems(5) e) x));
select t.ok('owners are masked and nothing sensitive is returned',
  (select p::text not like '%user_alpha_1234%' and p::text like '%user_alp%' and p::text not like '%cdn.example.com%' and p::text not like '%mu_SECRETKEY%'
     from (select public.scheduler_admin_recent_problems(50) p) x));

-- ------------------------------------------------------------------ pause and resume
create temp table before_snap as
  select id, status, attempts, updated_at, request_id, submit_started_at, next_attempt_at from public.scheduled_post_targets;
select t.fails_with('an administrator must be named', $$select public.admin_set_scheduler_paused('', true, 'incident')$$, 'administrator is required');
select t.fails_with('pausing needs a reason', $$select public.admin_set_scheduler_paused('admin_1', true, '  ')$$, 'reason is required');
select t.fails_with('a one-letter reason is not a reason', $$select public.admin_set_scheduler_paused('admin_1', true, 'x')$$, 'reason is required');
select t.fails_with('resume is refused while the old Netlify scheduler is still enabled', $$select public.admin_set_scheduler_paused('admin_1', false)$$, 'still enabled');
select t.eq('still paused after the refusal', (select paused from public.scheduler_settings where id = 1), true);
select t.eq('a refused attempt is not logged', (select count(*) from public.scheduler_admin_log), 0::bigint);

update public.scheduler_settings set legacy_netlify_worker_enabled = false where id = 1; -- cutover step 2 done
select t.eq('resume works once the old scheduler is off', (public.admin_set_scheduler_paused('admin_1', false) ->> 'paused')::boolean, false);
select t.eq('resume is logged', (select action || '/' || admin || '/' || was_paused from public.scheduler_admin_log order by id desc limit 1), 'resume/admin_1/true');
select public.run_social_schedule_worker();
select t.eq('while running, the cron wake-up calls the worker (control)', (select count(*) from net._calls), 1::bigint);
select t.ok('a due destination is claimed while running', (select count(*) from public.claim_due_scheduler_targets(1, 120, 'w1')) = 1);
select t.eq('pause', (public.admin_set_scheduler_paused('admin_2', true, 'MuAPI outage') ->> 'paused')::boolean, true);
select t.eq('pause is logged with who and why', (select action || '/' || admin || '/' || reason || '/' || was_paused from public.scheduler_admin_log order by id desc limit 1), 'pause/admin_2/MuAPI outage/false');
select t.eq('who paused is on the switch', (select paused_by || '/' || paused_reason from public.scheduler_settings where id = 1), 'admin_2/MuAPI outage');
select t.eq('nothing is claimed while paused, even with due destinations waiting', (select count(*) from public.claim_due_scheduler_targets(50, 120, 'w2')), 0::bigint);
select public.run_social_schedule_worker();
select t.eq('and the cron wake-up sends nothing more while paused', (select count(*) from net._calls), 1::bigint);
select t.ok('the overview shows who paused it', (select public.scheduler_admin_overview() #>> '{scheduler,paused_by}' = 'admin_2'));

-- an administrator never changes a destination: only the one the claim above took has moved
select t.eq('pause, resume and every report left all other destinations exactly as they were',
  (select count(*) from public.scheduled_post_targets t join before_snap b using (id)
    where (t.status, t.attempts, t.request_id, t.submit_started_at) is distinct from (b.status, b.attempts, b.request_id, b.submit_started_at)), 1::bigint);
select t.eq('the outcome-unknown destination is untouched (never retried, never resolved by an admin)',
  (select count(*) from public.scheduled_post_targets t join before_snap b using (id)
    where t.status = 'outcome_unknown' and (t.status, t.attempts, t.updated_at, t.request_id) is not distinct from (b.status, b.attempts, b.updated_at, b.request_id)), 1::bigint);

-- ------------------------------------------------------------------ cross-user access and credentials
set role authenticated; set request.jwt.claims = '{"sub":"user_beta_5678"}';
select t.eq('a customer sees only their own destinations', (select count(*) from public.scheduled_post_targets), 1::bigint);
select t.fails_with('a customer cannot read the run record', $$select * from public.scheduler_runs$$, 'permission denied');
select t.fails_with('a customer cannot read the admin log', $$select * from public.scheduler_admin_log$$, 'permission denied');
select t.fails_with('a customer cannot read the key table', $$select * from public.social_schedule_keys$$, 'permission denied');
select t.fails_with('a customer cannot read a key', $$select public.read_schedule_key('user_alpha_1234')$$, 'permission denied');
select t.fails_with('a customer cannot run the overview', $$select public.scheduler_admin_overview()$$, 'permission denied');
select t.fails_with('a customer cannot pause the scheduler', $$select public.admin_set_scheduler_paused('user_beta_5678', true, 'sneaky')$$, 'permission denied');
select t.fails_with('a customer cannot write a run record', $$select public.record_scheduler_run('{"ok": true}'::jsonb)$$, 'permission denied');
reset role; set role anon; set request.jwt.claims = '{}';
select t.eq('a signed-out visitor sees no destinations', (select count(*) from public.scheduled_post_targets), 0::bigint);
select t.fails_with('a signed-out visitor cannot run the overview', $$select public.scheduler_admin_overview()$$, 'permission denied');
reset role;
select t.ok('the key table holds no readable key text', not exists (select 1 from public.social_schedule_keys where row_to_json(social_schedule_keys)::text like '%mu_SECRETKEY%'));

-- ------------------------------------------------------------------ revoking authorization stops unattended publishing
select public.admin_set_scheduler_paused('admin_1', false);
select public.revoke_schedule_authorization('user_alpha_1234');
select t.eq('the key is marked revoked', (select (j #>> '{keys,revoked}')::int from (select public.scheduler_admin_overview() j) x), 1);
select t.eq('revoking leaves that customer no destination waiting to be published',
  (select count(*) from public.scheduled_post_targets where clerk_user_id = 'user_alpha_1234' and status in ('scheduled', 'retry_scheduled')), 0::bigint);
-- 6 were waiting (2 due + 1 overdue + 1 retry + 2 later); one of them was claimed earlier in this file, so 5 are moved
select t.eq('they are waiting for the customer to reconnect instead',
  (select count(*) from public.scheduled_post_targets where clerk_user_id = 'user_alpha_1234' and status = 'authorization_required' and error_code = 'authorization_revoked'), 5::bigint);
-- A post MuAPI already accepted is still followed to its real outcome (that needs no new publication); nothing NEW can start.
select t.ok('after revoking, the only thing a worker can claim for that customer is the follow-up of a post already accepted',
  (select coalesce(bool_and(c.status = 'submitted'), true) from public.claim_due_scheduler_targets(50, 120, 'w3') c where c.clerk_user_id = 'user_alpha_1234'));
select t.eq('no new publication was started for that customer',
  (select count(*) from public.scheduled_post_targets where clerk_user_id = 'user_alpha_1234' and status = 'processing' and locked_by = 'w3'), 0::bigint);

select 'SCHEDULER ADMIN CHECKS PASSED';
