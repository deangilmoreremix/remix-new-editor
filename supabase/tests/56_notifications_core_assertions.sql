-- Generic notifications (20261202090000_notifications_core): every check raises on failure.
-- Run after the run-assertions.sh migrations plus 20261202090000_notifications_core (and 20261118210000_web_push_notifications).
\set ON_ERROR_STOP on
\pset format unaligned
\pset tuples_only on

create schema if not exists t;
create or replace function t.ok(label text, cond boolean) returns void language plpgsql as $$
begin if cond is distinct from true then raise exception 'ASSERTION FAILED: %', label; end if; raise notice 'ok - %', label; end $$;
grant usage on schema t to authenticated, service_role;
grant execute on all functions in schema t to authenticated, service_role;

insert into public.retarget_preferences (clerk_user_id, in_app, enabled_types, push) values ('nA', true, array['new_lead'], false), ('nB', true, array['new_lead'], false);

-- ===== server-side emit
select t.ok('server emit creates a row', public.emit_notification_for('nA','studio.image.completed','image_production','Image ready','done','normal','/image?id=1','generation','g1','{"p":1}','k1') is not null);
select t.ok('same dedupe key updates, never duplicates', (select count(*) from public.owner_notifications where clerk_user_id='nA' and dedupe_key='k1') = 1);
select public.emit_notification_for('nA','studio.image.completed','image_production','Image ready v2','done','high','/image?id=1','generation','g1','{"p":2}','k1');
select t.ok('repeat refreshes title/priority/metrics in place', (select title||priority||(metrics->>'p') from public.owner_notifications where dedupe_key='k1') = 'Image ready v2high2');
select t.ok('bad type rejected', public.emit_notification_for('nA','Bad Type!','system','x','y') is null);
select t.ok('blank title rejected', public.emit_notification_for('nA','a.b','system','   ','y') is null);
select public.emit_notification_for('nA','a.b','system','Bad link','y','normal','//evil.example',null,null,'{}','kb1');
select public.emit_notification_for('nA','a.b','system','Bad link 2','y','normal','https://evil.example/x',null,null,'{}','kb2');
select public.emit_notification_for('nA','a.b','system','Bad link 3','y','normal','/\evil.example',null,null,'{}','kb3');
select t.ok('unsafe links are dropped, not stored', (select count(*) from public.owner_notifications where dedupe_key in ('kb1','kb2','kb3') and action_url is null) = 3);
do $$ begin
  begin insert into public.owner_notifications (clerk_user_id,type,title,summary,dedupe_key,action_url) values ('nA','a.b','t','s','kx','//evil.example');
        raise exception 'ASSERTION FAILED: unsafe action_url accepted'; exception when check_violation then null; end;
  begin insert into public.owner_notifications (clerk_user_id,type,title,summary,dedupe_key) values ('nA','NOT VALID','t','s','ky');
        raise exception 'ASSERTION FAILED: invalid type accepted'; exception when check_violation then null; end;
end $$;

-- ===== legacy alerts get a category and priority
select public._notify('nA', null, 'new_lead', 'T', 'S', null, null, '{}', 'k_legacy', false);
select t.ok('legacy _notify row gets category and priority', (select category||'/'||priority from public.owner_notifications where dedupe_key='k_legacy') = 'leads/high');

-- ===== preferences
update public.retarget_preferences set enabled_categories = array['leads'] where clerk_user_id='nA';
select t.ok('a switched-off category creates nothing', public.emit_notification_for('nA','a.b','image_production','x','y',p_dedupe=>'koff') is null);
update public.retarget_preferences set enabled_categories = null, in_app = false where clerk_user_id='nA';
select t.ok('in-app off creates nothing', public.emit_notification_for('nA','a.b','system','x','y',p_dedupe=>'koff2') is null);
update public.retarget_preferences set in_app = true where clerk_user_id='nA';

-- ===== signed-in emit, owner always the caller
set role authenticated; select set_config('request.jwt.claims','{"sub":"nB"}',false);
select t.ok('client emit works for the caller', public.emit_notification('studio.video.completed','video_production','Video ready','ok','normal','/video',null,null,'{}','kc1') is not null);
select t.ok('client rows are tagged src=client and owned by the caller', (select metrics->>'src'||clerk_user_id from public.owner_notifications where dedupe_key='kc1') = 'clientnB');
select t.ok('owner B cannot see A rows', (select count(*) from public.owner_notifications where clerk_user_id='nA') = 0);
select t.ok('unread count is own rows only', public.owner_unread_notifications() = 1);
select t.ok('unread by category', (select string_agg(category||':'||unread, ',') from public.owner_unread_by_category()) = 'video_production:1');
select t.ok('B cannot delete A rows', public.delete_notifications(null) = 1);  -- only its own single row
select t.ok('B cannot archive A rows', public.archive_notifications(null) = 0);
reset role;
select t.ok('A rows are untouched', (select count(*) from public.owner_notifications where clerk_user_id='nA') >= 5);

-- ===== read / unread / archive / restore
set role authenticated; select set_config('request.jwt.claims','{"sub":"nA"}',false);
select t.ok('mark read', public.mark_notifications_read((select array_agg(id) from public.owner_notifications where dedupe_key='k1')) = 1);
select t.ok('mark unread', public.mark_notifications_unread((select array_agg(id) from public.owner_notifications where dedupe_key='k1')) = 1);
select t.ok('archive', public.archive_notifications((select array_agg(id) from public.owner_notifications where dedupe_key='k1')) = 1);
select t.ok('archived rows leave the unread count', (select count(*) from public.owner_unread_by_category() where category='image_production') = 0);
select t.ok('restore', public.archive_notifications((select array_agg(id) from public.owner_notifications where dedupe_key='k1'), false) = 1);
do $$ begin
  begin update public.owner_notifications set title = 'hacked' where dedupe_key='k1'; raise exception 'ASSERTION FAILED: title was editable';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

-- ===== expiry and retention
select public.emit_notification_for('nA','a.b','system','Expired','y','normal',null,null,null,'{}','kexp', now() - interval '1 minute');
set role authenticated; select set_config('request.jwt.claims','{"sub":"nA"}',false);
select t.ok('expired rows are not counted unread', (select count(*) from public.owner_unread_by_category() where category='system') = 1 and (select unread from public.owner_unread_by_category() where category='system') = 3);
reset role;
select t.ok('prune removes only the expired row', public.prune_owner_notifications(90, 30) = 1);
select t.ok('the expired row is gone and the others stay', (select count(*) from public.owner_notifications where dedupe_key='kexp') = 0 and (select count(*) from public.owner_notifications where clerk_user_id='nA') >= 5);

-- ===== privileges: the server emitter is not callable by a signed-in user
do $$ begin
  set local role authenticated;
  begin perform public.emit_notification_for('nB','a.b','system','x','y'); raise exception 'ASSERTION FAILED: emit_notification_for callable by authenticated';
  exception when insufficient_privilege then null; end;
  begin perform public.prune_owner_notifications(1, 1); raise exception 'ASSERTION FAILED: prune callable by authenticated';
  exception when insufficient_privilege then null; end;
  reset role;
end $$;

-- ===== delivery log is owner-readable, service-written
insert into public.notification_delivery_log (notification_id, clerk_user_id, channel, status, attempts)
  select id, clerk_user_id, 'push', 'sent', 1 from public.owner_notifications where dedupe_key='k1';
set role authenticated; select set_config('request.jwt.claims','{"sub":"nB"}',false);
select t.ok('owner B cannot read A delivery log', (select count(*) from public.notification_delivery_log) = 0);
reset role;
select set_config('request.jwt.claims','{"sub":"nA"}',false);
do $$ begin
  set local role authenticated;
  begin insert into public.notification_delivery_log (notification_id, clerk_user_id, channel, status) select id,'nA','push','sent' from public.owner_notifications limit 1;
        raise exception 'ASSERTION FAILED: owner could write the delivery log'; exception when insufficient_privilege then null; end;
  reset role;
end $$;
select 'ALL NOTIFICATION CORE ASSERTIONS PASSED';
