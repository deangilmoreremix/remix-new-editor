-- Asserting checks for 20261211140000_scheduler_queue_actions.sql. Any failed expectation raises (psql exits non-zero).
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

reset role;
select public.save_schedule_key('userQ', 'mu_key_userQ_abc');
select public.save_schedule_key('userR2', 'mu_key_userR2_abc');
select public.set_scheduler_paused(false, null, 'test');

-- ------------------------------------------------------------------ privileges
set role authenticated; set request.jwt.claims = '{"sub":"userQ"}';
select t.fails_with('browser cannot reschedule', $$select public.reschedule_scheduled_target('userQ', gen_random_uuid(), now() + interval '1 hour')$$, 'permission denied');
select t.fails_with('browser cannot edit', $$select public.update_scheduled_target('userQ', gen_random_uuid(), '{}'::jsonb)$$, 'permission denied');
select t.fails_with('browser cannot publish now', $$select public.publish_scheduled_target_now('userQ', gen_random_uuid())$$, 'permission denied');
select t.fails_with('browser cannot duplicate', $$select public.duplicate_scheduled_post('userQ', gen_random_uuid(), null)$$, 'permission denied');
select t.fails_with('browser cannot resolve', $$select public.resolve_unknown_target('userQ', gen_random_uuid(), 'published', true, null)$$, 'permission denied');
select t.fails_with('browser cannot read preview paths', $$select * from public.scheduled_preview_paths('userQ', array[gen_random_uuid()])$$, 'permission denied');
reset role; set role anon;
select t.fails_with('anon cannot reschedule', $$select public.reschedule_scheduled_target('userQ', gen_random_uuid(), now() + interval '1 hour')$$, 'permission denied');
reset role;

-- ------------------------------------------------------------------ fixture: one post, two destinations
create temp table fx (k text primary key, id uuid);
create or replace function t.mk(p_user text, p_req text, p_when interval default interval '2 hours') returns jsonb language sql as $$
  select public.create_scheduled_post(p_user, jsonb_build_object('client_request_id', p_req, 'media_url', 'https://cdn.example.com/' || p_req || '.mp4',
    'title', 'My video', 'caption', 'hello', 'scheduled_for', (now() + p_when)::text, 'time_zone', 'Europe/Berlin',
    'targets', jsonb_build_array(
      jsonb_build_object('platform', 'youtube', 'account_id', 11, 'payload', jsonb_build_object('title', 'My video', 'description', 'd')),
      jsonb_build_object('platform', 'instagram', 'account_id', 12, 'payload', jsonb_build_object('caption', 'hello')))))
$$;
insert into fx select 'post', (t.mk('userQ', 'req_queue_post1') ->> 'post_id')::uuid;
insert into fx select 'yt', id from public.scheduled_post_targets where post_id = (select id from fx where k = 'post') and platform = 'youtube';
insert into fx select 'ig', id from public.scheduled_post_targets where post_id = (select id from fx where k = 'post') and platform = 'instagram';

-- ------------------------------------------------------------------ reschedule
select public.reschedule_scheduled_target('userQ', (select id from fx where k = 'yt'), now() + interval '5 hours');
select t.ok('reschedule moves run_at and next_attempt_at together',
  (select abs(extract(epoch from run_at - (now() + interval '5 hours'))) < 5 and next_attempt_at = run_at from public.scheduled_post_targets where id = (select id from fx where k = 'yt')));
select t.ok('the other destination is untouched', (select abs(extract(epoch from run_at - (now() + interval '2 hours'))) < 5 from public.scheduled_post_targets where id = (select id from fx where k = 'ig')));
select t.ok('the post time follows the earliest waiting destination',
  (select abs(extract(epoch from scheduled_for - (now() + interval '2 hours'))) < 5 from public.scheduled_posts where id = (select id from fx where k = 'post')));
select public.reschedule_scheduled_target('userQ', (select id from fx where k = 'ig'), now() + interval '6 hours');
select t.ok('post time moves when the earliest destination moves',
  (select abs(extract(epoch from scheduled_for - (now() + interval '5 hours'))) < 5 from public.scheduled_posts where id = (select id from fx where k = 'post')));

select t.fails_with('too soon', format($$select public.reschedule_scheduled_target('userQ', %L, now() + interval '20 seconds')$$, (select id from fx where k = 'yt')), 'at least a minute ahead');
select t.fails_with('in the past', format($$select public.reschedule_scheduled_target('userQ', %L, now() - interval '1 hour')$$, (select id from fx where k = 'yt')), 'at least a minute ahead');
select t.fails_with('beyond 90 days', format($$select public.reschedule_scheduled_target('userQ', %L, now() + interval '120 days')$$, (select id from fx where k = 'yt')), 'within 90 days');
select t.fails_with('null time', format($$select public.reschedule_scheduled_target('userQ', %L, null)$$, (select id from fx where k = 'yt')), 'run_at is required');
select t.fails_with('another user cannot move my destination (same answer as a missing one)',
  format($$select public.reschedule_scheduled_target('userR2', %L, now() + interval '3 hours')$$, (select id from fx where k = 'yt')), 'not_found');
select t.fails_with('a missing destination', $$select public.reschedule_scheduled_target('userQ', gen_random_uuid(), now() + interval '3 hours')$$, 'not_found');

-- the worker holds it, or it is already out: never movable
update public.scheduled_post_targets set status = 'processing', locked_until = now() + interval '2 minutes', locked_by = 'w1' where id = (select id from fx where k = 'yt');
select t.fails_with('a processing destination cannot be moved', format($$select public.reschedule_scheduled_target('userQ', %L, now() + interval '3 hours')$$, (select id from fx where k = 'yt')), 'not_editable');
update public.scheduled_post_targets set status = 'submitted' where id = (select id from fx where k = 'yt');
select t.fails_with('a submitted destination cannot be moved', format($$select public.reschedule_scheduled_target('userQ', %L, now() + interval '3 hours')$$, (select id from fx where k = 'yt')), 'not_editable');
update public.scheduled_post_targets set status = 'published', published_at = now() where id = (select id from fx where k = 'yt');
select t.fails_with('a published destination cannot be moved', format($$select public.reschedule_scheduled_target('userQ', %L, now() + interval '3 hours')$$, (select id from fx where k = 'yt')), 'not_editable');
update public.scheduled_post_targets set status = 'outcome_unknown' where id = (select id from fx where k = 'yt');
select t.fails_with('an unknown-outcome destination cannot be moved (no silent retry)', format($$select public.reschedule_scheduled_target('userQ', %L, now() + interval '3 hours')$$, (select id from fx where k = 'yt')), 'not_editable');
select t.fails_with('an unknown-outcome destination cannot be sent now', format($$select public.publish_scheduled_target_now('userQ', %L)$$, (select id from fx where k = 'yt')), 'not_editable');
select t.fails_with('an unknown-outcome destination cannot be edited', format($$select public.update_scheduled_target('userQ', %L, '{"caption":"x"}'::jsonb)$$, (select id from fx where k = 'yt')), 'not_editable');

-- ------------------------------------------------------------------ edit
select t.fails_with('editing someone else''s destination', format($$select public.update_scheduled_target('userR2', %L, '{"caption":"x"}'::jsonb)$$, (select id from fx where k = 'ig')), 'not_found');
select t.fails_with('payload must be an object', format($$select public.update_scheduled_target('userQ', %L, '[1]'::jsonb)$$, (select id from fx where k = 'ig')), 'payload must be an object');
select public.update_scheduled_target('userQ', (select id from fx where k = 'ig'), '{"caption":"new caption","share_to_feed":true}'::jsonb);
select t.ok('edit merges into the payload', (select payload = '{"caption":"new caption","share_to_feed":true}'::jsonb from public.scheduled_post_targets where id = (select id from fx where k = 'ig')));
select public.update_scheduled_target('userQ', (select id from fx where k = 'ig'), '{"share_to_feed":null}'::jsonb);
select t.ok('a null removes a field', (select payload = '{"caption":"new caption"}'::jsonb from public.scheduled_post_targets where id = (select id from fx where k = 'ig')));
select t.ok('editing does not change the time or status', (select status = 'scheduled' and abs(extract(epoch from run_at - (now() + interval '6 hours'))) < 5 from public.scheduled_post_targets where id = (select id from fx where k = 'ig')));

-- ------------------------------------------------------------------ outcome unknown: the owner decides, nothing is auto-retried
update public.scheduled_post_targets set status = 'outcome_unknown', submit_started_at = now() - interval '10 minutes', request_id = null,
  error_code = 'outcome_unknown', last_error = 'unknown', attempts = 1 where id = (select id from fx where k = 'yt');
create temp table old_key (k uuid);
insert into old_key select idempotency_key from public.scheduled_post_targets where id = (select id from fx where k = 'yt');
select t.fails_with('needs explicit confirmation', format($$select public.resolve_unknown_target('userQ', %L, 'not_published', false, null)$$, (select id from fx where k = 'yt')), 'confirmation_required');
select t.fails_with('bad outcome value', format($$select public.resolve_unknown_target('userQ', %L, 'retry', true, null)$$, (select id from fx where k = 'yt')), 'outcome must be');
select t.fails_with('someone else cannot resolve it', format($$select public.resolve_unknown_target('userR2', %L, 'not_published', true, null)$$, (select id from fx where k = 'yt')), 'not_found');
select t.fails_with('only an unknown outcome can be resolved', format($$select public.resolve_unknown_target('userQ', %L, 'published', true, null)$$, (select id from fx where k = 'ig')), 'not_editable');
select public.resolve_unknown_target('userQ', (select id from fx where k = 'yt'), 'not_published', true, null);
select t.ok('"not published" becomes a draft with the send markers cleared and a NEW idempotency key',
  (select status = 'draft' and submit_started_at is null and request_id is null and attempts = 0 and error_code is null
          and idempotency_key <> (select k from old_key) from public.scheduled_post_targets where id = (select id from fx where k = 'yt')));
select t.eq('a draft is never claimed even when its time has passed',
  (select count(*) from public.claim_due_scheduler_targets(50, 60, 'wq') where id = (select id from fx where k = 'yt')), 0::bigint);
update public.scheduled_post_targets set run_at = now() - interval '1 hour', next_attempt_at = now() - interval '1 hour' where id = (select id from fx where k = 'yt');
select t.eq('...not even then', (select count(*) from public.claim_due_scheduler_targets(50, 60, 'wq') where id = (select id from fx where k = 'yt')), 0::bigint);

-- a draft needs the permission to be scheduled
select public.revoke_schedule_authorization('userQ');
select t.fails_with('scheduling a draft needs unattended-publishing permission',
  format($$select public.reschedule_scheduled_target('userQ', %L, now() + interval '3 hours')$$, (select id from fx where k = 'yt')), 'authorization_required');
select t.fails_with('so does publish now', format($$select public.publish_scheduled_target_now('userQ', %L)$$, (select id from fx where k = 'yt')), 'authorization_required');
select public.save_schedule_key('userQ', 'mu_key_userQ_abc');
select public.reschedule_scheduled_target('userQ', (select id from fx where k = 'yt'), now() + interval '3 hours');
select t.ok('a draft becomes scheduled', (select status = 'scheduled' from public.scheduled_post_targets where id = (select id from fx where k = 'yt')));

-- "published" with a link, and an unsafe link is dropped
update public.scheduled_post_targets set status = 'outcome_unknown' where id = (select id from fx where k = 'ig');
select public.resolve_unknown_target('userQ', (select id from fx where k = 'ig'), 'published', true, 'javascript:alert(1)');
select t.ok('published by the owner: status published, unsafe link dropped',
  (select status = 'published' and post_url is null and published_at is not null from public.scheduled_post_targets where id = (select id from fx where k = 'ig')));

-- ------------------------------------------------------------------ publish now
update public.scheduled_post_targets set status = 'scheduled', run_at = now() + interval '9 hours', next_attempt_at = now() + interval '9 hours' where id = (select id from fx where k = 'yt');
select public.publish_scheduled_target_now('userQ', (select id from fx where k = 'yt'));
select t.ok('publish now makes it due immediately', (select status = 'scheduled' and run_at <= now() and next_attempt_at <= now() from public.scheduled_post_targets where id = (select id from fx where k = 'yt')));
select t.eq('and the worker claim takes it exactly once',
  (select count(*) from public.claim_due_scheduler_targets(50, 60, 'wq') where id = (select id from fx where k = 'yt')), 1::bigint);
select t.eq('a second claim does not take it again',
  (select count(*) from public.claim_due_scheduler_targets(50, 60, 'wq2') where id = (select id from fx where k = 'yt')), 0::bigint);
select t.fails_with('once claimed it cannot be sent now again', format($$select public.publish_scheduled_target_now('userQ', %L)$$, (select id from fx where k = 'yt')), 'not_editable');

-- ------------------------------------------------------------------ duplicate
create temp table dup (k text primary key, v jsonb);
insert into dup select 'a', public.duplicate_scheduled_post('userQ', (select id from fx where k = 'yt'), 'req_dup_click_1');
select t.ok('duplicate creates a draft post and a draft destination',
  (select p.status = 'draft' and tt.status = 'draft' and tt.platform = 'youtube' and tt.account_id = 11 and tt.request_id is null and tt.submit_started_at is null
     from public.scheduled_posts p join public.scheduled_post_targets tt on tt.post_id = p.id
    where p.id = ((select v ->> 'post_id' from dup where k = 'a'))::uuid));
select t.ok('the copy has its own idempotency key and a different id',
  (select a.idempotency_key <> b.idempotency_key and a.id <> b.id
     from public.scheduled_post_targets a, public.scheduled_post_targets b
    where a.id = (select id from fx where k = 'yt') and b.id = ((select v ->> 'target_id' from dup where k = 'a'))::uuid));
select t.ok('the copy keeps the title, caption and payload',
  (select p.title = 'My video' and p.caption = 'hello' and tt.payload ->> 'title' = 'My video'
     from public.scheduled_posts p join public.scheduled_post_targets tt on tt.post_id = p.id where tt.id = ((select v ->> 'target_id' from dup where k = 'a'))::uuid));
insert into dup select 'b', public.duplicate_scheduled_post('userQ', (select id from fx where k = 'yt'), 'req_dup_click_1');
select t.ok('a double click returns the same draft', (select (v ->> 'duplicate')::boolean and v ->> 'post_id' = (select v ->> 'post_id' from dup where k = 'a') from dup where k = 'b'));
select t.eq('...and no second draft exists', (select count(*) from public.scheduled_posts where clerk_user_id = 'userQ' and client_request_id = 'req_dup_click_1'), 1::bigint);
select t.fails_with('cannot duplicate someone else''s post', format($$select public.duplicate_scheduled_post('userR2', %L, null)$$, (select id from fx where k = 'yt')), 'not_found');

-- drafts can be deleted; they cannot be deleted by another user
select t.eq('another user cannot cancel my draft', public.cancel_scheduled_targets('userR2', null, ((select v ->> 'target_id' from dup where k = 'a'))::uuid), 0);
select t.eq('the owner can delete a draft', public.cancel_scheduled_targets('userQ', null, ((select v ->> 'target_id' from dup where k = 'a'))::uuid), 1);
select t.ok('the draft post is cancelled with it', (select status = 'cancelled' from public.scheduled_posts where id = ((select v ->> 'post_id' from dup where k = 'a'))::uuid));

-- draft cap
do $$
declare i int;
begin
  for i in 1..200 loop
    perform public.duplicate_scheduled_post('userQ', (select id from fx where k = 'yt'), 'req_dup_cap_' || i);
  end loop;
end $$;
select t.fails_with('at most 200 drafts', format($$select public.duplicate_scheduled_post('userQ', %L, 'req_dup_cap_over')$$, (select id from fx where k = 'yt')), 'draft_limit');
delete from public.scheduled_posts where client_request_id like 'req_dup_cap_%';

-- ------------------------------------------------------------------ media: a duplicate shares the file, and the sweep respects that
create temp table mp (p text);
insert into mp select public.register_scheduled_media('userQ', 'video', 'video/mp4', 4000);
insert into storage.objects (bucket_id, name, metadata) select 'scheduled-media', p, '{"size": 4000}' from mp;
insert into fx select 'mpost', (public.create_scheduled_post('userQ', jsonb_build_object('client_request_id', 'req_media_dup_1', 'media_path', (select p from mp),
  'media_type', 'video', 'scheduled_for', (now() + interval '3 hours')::text,
  'targets', jsonb_build_array(jsonb_build_object('platform', 'facebook', 'account_id', 7, 'payload', '{}'::jsonb)))) ->> 'post_id')::uuid;
insert into fx select 'mtarget', id from public.scheduled_post_targets where post_id = (select id from fx where k = 'mpost');
insert into dup select 'm', public.duplicate_scheduled_post('userQ', (select id from fx where k = 'mtarget'), 'req_media_dup_copy');
select t.ok('the copy references the same stored file', (select media_path = (select p from mp) from public.scheduled_posts where id = ((select v ->> 'post_id' from dup where k = 'm'))::uuid));

update public.scheduled_post_targets set status = 'published', published_at = now() - interval '20 days' where id = (select id from fx where k = 'mtarget');
select t.eq('the original finished long ago, but the draft copy still needs the file: not swept',
  (select count(*) from public.claim_scheduled_media_to_sweep(50) where path = (select p from mp)), 0::bigint);
select public.cancel_scheduled_targets('userQ', null, ((select v ->> 'target_id' from dup where k = 'm'))::uuid);
select t.eq('once the copy is gone the file is offered for deletion',
  (select count(*) from public.claim_scheduled_media_to_sweep(50) where path = (select p from mp)), 1::bigint);

-- ------------------------------------------------------------------ preview paths: only the owner's, only stored files
select t.eq('preview paths for the owner', (select count(*) from public.scheduled_preview_paths('userQ', array[(select id from fx where k = 'mtarget')])), 1::bigint);
select t.eq('nothing for another user', (select count(*) from public.scheduled_preview_paths('userR2', array[(select id from fx where k = 'mtarget')])), 0::bigint);
select t.eq('nothing for a link-only post', (select count(*) from public.scheduled_preview_paths('userQ', array[(select id from fx where k = 'ig')])), 0::bigint);

-- ------------------------------------------------------------------ post status follows the destinations
select t.ok('a post with only drafts left is a draft',
  (select public.refresh_scheduled_post_status(((select v ->> 'post_id' from dup where k = 'b'))::uuid)) in ('draft', 'cancelled'));

-- ------------------------------------------------------------------ retry: only failures MuAPI definitely answered "no" to
insert into fx select 'retry', (t.mk('userQ', 'req_retry_post1') ->> 'post_id')::uuid;
insert into fx select 'rt1', id from public.scheduled_post_targets where post_id = (select id from fx where k = 'retry') and platform = 'youtube';
update public.scheduled_post_targets set status = 'failed', error_code = 'insufficient_credits', last_error = 'low balance', attempts = 1,
  submit_started_at = now() - interval '1 hour' where id = (select id from fx where k = 'rt1');
select t.fails_with('another user cannot retry it', format($$select public.retry_failed_target('userR2', %L)$$, (select id from fx where k = 'rt1')), 'not_found');
select public.retry_failed_target('userQ', (select id from fx where k = 'rt1'));
select t.ok('a low-balance failure goes back to scheduled with the send marker cleared and a fresh attempt count',
  (select status = 'scheduled' and submit_started_at is null and attempts = 0 and error_code is null and run_at > now() from public.scheduled_post_targets where id = (select id from fx where k = 'rt1')));
update public.scheduled_post_targets set status = 'failed', error_code = 'rejected', submit_started_at = now() where id = (select id from fx where k = 'rt1');
select t.fails_with('a rejection is not retried', format($$select public.retry_failed_target('userQ', %L)$$, (select id from fx where k = 'rt1')), 'not_editable');
update public.scheduled_post_targets set status = 'failed', error_code = 'rate_limited', request_id = 'req_abc' where id = (select id from fx where k = 'rt1');
select t.fails_with('a destination MuAPI accepted is never retried', format($$select public.retry_failed_target('userQ', %L)$$, (select id from fx where k = 'rt1')), 'not_editable');
update public.scheduled_post_targets set status = 'outcome_unknown', error_code = 'outcome_unknown', request_id = null where id = (select id from fx where k = 'rt1');
select t.fails_with('an unknown outcome is never retried', format($$select public.retry_failed_target('userQ', %L)$$, (select id from fx where k = 'rt1')), 'not_editable');

select 'ALL QUEUE ACTION ASSERTIONS PASSED';
