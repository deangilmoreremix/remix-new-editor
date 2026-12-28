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


create or replace function t.ok(label text, cond boolean) returns void language plpgsql as $$
begin
  if cond is not true then raise exception 'ASSERTION FAILED: %', label; end if;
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

-- Assertions for the review fixes: claim fairness, idle key sweep, reconnect resume of already-due destinations.
select public.set_scheduler_paused(false, null, 'test');
create or replace function t.mk(owner text, plat text, acct bigint, st text, run_at timestamptz, extra text default '') returns uuid language plpgsql as $f$
declare pid uuid := gen_random_uuid(); tid uuid;
begin
  insert into public.scheduled_posts (id, clerk_user_id, media_url, media_type, platforms, scheduled_for, status, scheduler)
  values (pid, owner, 'https://cdn.example.com/' || pid || '.mp4', 'video', array[plat], run_at, 'scheduled', 'supabase');
  insert into public.scheduled_post_targets (post_id, clerk_user_id, platform, account_id, run_at, next_attempt_at, status, updated_at)
  values (pid, owner, plat, acct, run_at, run_at, st, now()) returning id into tid;
  return tid;
end $f$;

-- ---- claim fairness: new submissions before submitted follow-ups; follow-ups rotate by least recently touched
select public.save_schedule_key('fairA', 'k');
do $$
declare s1 uuid; s2 uuid; n1 uuid; r record; got uuid[];
begin
  s1 := t.mk('fairA', 'youtube', 1, 'submitted', now() - interval '1 hour');
  s2 := t.mk('fairA', 'youtube', 2, 'submitted', now() - interval '1 hour');
  update public.scheduled_post_targets set updated_at = now() - interval '10 minutes', locked_until = now() - interval '1 second', request_id = 'r1' where id = s1;
  update public.scheduled_post_targets set updated_at = now() - interval '2 minutes',  locked_until = now() - interval '1 second', request_id = 'r2' where id = s2;
  n1 := t.mk('fairA', 'youtube', 3, 'scheduled', now() - interval '1 minute');
  select array_agg(id) into got from (select id from public.claim_due_scheduler_targets(1, 60, 'w')) c;
  perform t.ok('a NEW submission is claimed before any submitted follow-up', got = array[n1]);
  select array_agg(id) into got from (select id from public.claim_due_scheduler_targets(1, 60, 'w')) c;
  perform t.ok('then the LEAST recently touched submitted follow-up goes first', got = array[s1]);
  -- the claim bumped updated_at on s1, so the other follow-up is next (no starvation)
  select array_agg(id) into got from (select id from public.claim_due_scheduler_targets(1, 60, 'w')) c;
  perform t.ok('and the follow-ups rotate instead of the same one every time', got = array[s2]);
end $$;

-- ---- idle key sweep: an owner with nothing pending and nothing recent loses the key, an owner with pending work keeps it
select public.save_schedule_key('idleDone', 'k');
select public.save_schedule_key('idleBusy', 'k');
select t.mk('idleDone', 'youtube', 1, 'published', now() - interval '1 day');
select t.mk('idleBusy', 'youtube', 1, 'scheduled', now() + interval '1 day');
update public.scheduled_post_targets set updated_at = now() - interval '1 hour' where clerk_user_id in ('idleDone', 'idleBusy');
update public.social_schedule_keys set updated_at = now() - interval '1 hour' where clerk_user_id in ('idleDone', 'idleBusy');
select t.ok('idle owner with only finished posts is listed for key removal', exists (select 1 from public.idle_schedule_key_owners(50) where clerk_user_id = 'idleDone'));
select t.ok('owner with a pending post is NOT listed', not exists (select 1 from public.idle_schedule_key_owners(50) where clerk_user_id = 'idleBusy'));
select t.fails_with('only the service role can list idle owners', $$set local role authenticated; select * from public.idle_schedule_key_owners(5)$$, 'permission denied');
reset role;
select t.eq('the sweep deletes the idle owner key', public.delete_schedule_key_if_idle('idleDone'), true);
select t.eq('and refuses to delete a key still needed', public.delete_schedule_key_if_idle('idleBusy'), false);

-- ---- reconnect resumes already-due destinations that never reached muapi
select public.save_schedule_key('recon', 'k');
do $$
declare due_unsent uuid; due_sent uuid; future uuid; marker_set uuid; v text;
begin
  due_unsent := t.mk('recon', 'youtube', 1, 'authorization_required', now() - interval '2 hours');
  due_sent   := t.mk('recon', 'youtube', 2, 'authorization_required', now() - interval '2 hours');
  future     := t.mk('recon', 'youtube', 3, 'authorization_required', now() + interval '2 hours');
  marker_set := t.mk('recon', 'youtube', 4, 'authorization_required', now() - interval '2 hours');
  update public.scheduled_post_targets set error_code = 'authorization_revoked' where id in (due_unsent, due_sent, future);
  update public.scheduled_post_targets set error_code = 'invalid_key', submit_started_at = now() - interval '2 hours' where id = marker_set;
  update public.scheduled_post_targets set request_id = 'already-sent' where id = due_sent;
  perform public.resume_after_authorization('recon');
  select status into v from public.scheduled_post_targets where id = due_unsent;
  perform t.eq('already-due, never sent: resumes (goes out in a minute)', v, 'scheduled');
  perform t.ok('and is not sent before the one-minute delay', (select next_attempt_at > now() from public.scheduled_post_targets where id = due_unsent));
  select status into v from public.scheduled_post_targets where id = due_sent;
  perform t.eq('a destination that already has a muapi request id is NEVER resumed', v, 'authorization_required');
  select status into v from public.scheduled_post_targets where id = future;
  perform t.eq('a future destination resumes at its own time', v, 'scheduled');
  perform t.ok('its own time is kept', (select next_attempt_at = run_at from public.scheduled_post_targets where id = future));
  select status || '/' || coalesce(submit_started_at::text, 'null') into v from public.scheduled_post_targets where id = marker_set;
  perform t.eq('a rejected key (401) sent nothing: its submit marker is cleared and it resumes', v, 'scheduled/null');
end $$;
select 'REVIEW FIX ASSERTIONS PASSED';
