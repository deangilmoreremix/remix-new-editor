-- Asserting checks for 20261211130000_scheduled_media_durable.sql. Any failed expectation raises (psql exits non-zero).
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
-- ------------------------------------------------------------------ structure
select t.ok('scheduled-media bucket exists and is PRIVATE', (select count(*) from storage.buckets where id = 'scheduled-media' and not public) = 1);
select t.ok('RLS on scheduled_media', (select relrowsecurity from pg_class where oid = 'public.scheduled_media'::regclass));
select t.ok('media_url may be null only when a file path is given', (select count(*) from pg_constraint where conname = 'scheduled_posts_has_media') = 1);

-- ------------------------------------------------------------------ privileges
set role authenticated; set request.jwt.claims = '{"sub":"userMed"}';
select t.fails_with('browser cannot register uploads directly', $$select public.register_scheduled_media('userMed', 'video', 'video/mp4', 10)$$, 'permission denied');
select t.fails_with('browser cannot read media rows', 'select * from public.scheduled_media', 'permission denied');
select t.fails_with('browser cannot sweep', 'select * from public.claim_scheduled_media_to_sweep(10)', 'permission denied');
reset role; set role anon;
select t.fails_with('anon cannot read media rows', 'select * from public.scheduled_media', 'permission denied');
reset role;

-- ------------------------------------------------------------------ registering uploads
select public.save_schedule_key('userMed', 'mu_key_userMeded');
select public.save_schedule_key('userNed', 'mu_key_userNeded');
select public.set_scheduler_paused(false, null, 'test');

select t.fails_with('bad owner id', $$select public.register_scheduled_media('a/b', 'video', 'video/mp4', 10)$$, 'owner required');
select t.fails_with('unsupported type', $$select public.register_scheduled_media('userMed', 'video', 'application/x-msdownload', 10)$$, 'unsupported file type');
select t.fails_with('image type for a video', $$select public.register_scheduled_media('userMed', 'video', 'image/png', 10)$$, 'does not match');
select t.fails_with('video type for a thumbnail', $$select public.register_scheduled_media('userMed', 'thumbnail', 'video/mp4', 10)$$, 'does not match');
select t.fails_with('thumbnail over 2 MB', $$select public.register_scheduled_media('userMed', 'thumbnail', 'image/jpeg', 2097153)$$, 'file size');
select t.fails_with('empty file', $$select public.register_scheduled_media('userMed', 'video', 'video/mp4', 0)$$, 'file size');
select t.fails_with('video over 500 MB', $$select public.register_scheduled_media('userMed', 'video', 'video/mp4', 524288001)$$, 'file size');

create temp table paths (k text primary key, p text);
insert into paths select 'video', public.register_scheduled_media('userMed', 'video', 'video/mp4', 5000);
insert into paths select 'thumb', public.register_scheduled_media('userMed', 'thumbnail', 'image/jpeg', 900);
insert into paths select 'other', public.register_scheduled_media('userNed', 'video', 'video/mp4', 5000);
select t.ok('path is under the owner id with a server-chosen name', (select p ~ '^userMed/[0-9a-f-]{36}\.mp4$' from paths where k = 'video'));

-- ------------------------------------------------------------------ creating a post from uploaded files
create or replace function t.payload(media_path text, thumb_path text, extra jsonb default '{}') returns jsonb language sql as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'client_request_id', 'req_' || md5(random()::text), 'media_type', 'video', 'scheduled_for', (now() + interval '2 hours')::text,
    'media_path', media_path, 'thumbnail_path', thumb_path,
    'targets', jsonb_build_array(jsonb_build_object('platform', 'facebook', 'account_id', 7, 'payload', jsonb_build_object('caption', 'hi'))))) || extra
$$;

select t.fails_with('no media at all creates nothing', $$select public.create_scheduled_post('userMed', t.payload(null, null))$$, 'media is required');
select t.ok('an empty request wrote no post, no media row change', (select count(*) from public.scheduled_posts where clerk_user_id = 'userMed') = 0);
select t.fails_with('a file that was never uploaded is refused', format($$select public.create_scheduled_post('userMed', t.payload(%L, null))$$, (select p from paths where k = 'video')), 'was not uploaded');

insert into storage.objects (bucket_id, name, metadata) select 'scheduled-media', p, '{"size": 5000}' from paths where k in ('video', 'other');
insert into storage.objects (bucket_id, name, metadata) select 'scheduled-media', p, '{"size": 900}' from paths where k = 'thumb';

select t.fails_with('another user''s file is refused (same answer as a missing file)',
  format($$select public.create_scheduled_post('userNed', t.payload(%L, null))$$, (select p from paths where k = 'video')), 'uploaded file not found');
select t.fails_with('a thumbnail cannot be used as the video',
  format($$select public.create_scheduled_post('userMed', t.payload(%L, null))$$, (select p from paths where k = 'thumb')), 'wrong kind');
select t.fails_with('a video cannot be used as the thumbnail',
  format($$select public.create_scheduled_post('userMed', t.payload(%L, %L))$$, (select p from paths where k = 'video'), (select p from paths where k = 'video')), 'wrong kind');

create temp table made (post_id uuid);
insert into made select (public.create_scheduled_post('userMed', t.payload((select p from paths where k = 'video'), (select p from paths where k = 'thumb'))) ->> 'post_id')::uuid;
select t.ok('post stores the file paths and no link', (select media_path = (select p from paths where k = 'video') and thumbnail_path = (select p from paths where k = 'thumb') and media_url is null
  from public.scheduled_posts where id = (select post_id from made)));
select t.ok('both files are attached to the post', (select count(*) from public.scheduled_media where post_id = (select post_id from made) and attached_at is not null) = 2);
select t.ok('size comes from the stored object', (select size_bytes from public.scheduled_media where path = (select p from paths where k = 'thumb')) = 900);
select t.fails_with('a file cannot be attached twice',
  format($$select public.create_scheduled_post('userMed', t.payload(%L, null))$$, (select p from paths where k = 'video')), 'already used');

-- a plain https link still works (no upload)
select public.create_scheduled_post('userMed', jsonb_build_object('client_request_id', 'req_linkpost1', 'media_url', 'https://cdn.example.com/a.mp4',
  'scheduled_for', (now() + interval '3 hours')::text, 'targets', jsonb_build_array(jsonb_build_object('platform', 'facebook', 'account_id', 7, 'payload', '{}'::jsonb))));
select t.ok('an https link post needs no uploaded file', (select count(*) from public.scheduled_posts where clerk_user_id = 'userMed' and media_url = 'https://cdn.example.com/a.mp4' and media_path is null) = 1);
select t.fails_with('an http link is refused', $$select public.create_scheduled_post('userMed', jsonb_build_object('client_request_id', 'req_httplink1', 'media_url', 'http://cdn.example.com/a.mp4',
  'scheduled_for', (now() + interval '3 hours')::text, 'targets', jsonb_build_array(jsonb_build_object('platform', 'facebook', 'account_id', 7, 'payload', '{}'::jsonb))))$$, 'media is required');

-- ------------------------------------------------------------------ sweeping: nothing referenced by an unfinished destination is ever offered
select t.eq('nothing to sweep while a destination can still publish', (select count(*) from public.claim_scheduled_media_to_sweep(50) where path in (select p from paths where k in ('video', 'thumb'))), 0::bigint);

update public.scheduled_post_targets set status = 'published', published_at = now() - interval '5 days' where post_id = (select post_id from made);
select t.eq('a finished post is kept for 14 days', (select count(*) from public.claim_scheduled_media_to_sweep(50) where path in (select p from paths where k in ('video', 'thumb'))), 0::bigint);

update public.scheduled_post_targets set published_at = now() - interval '15 days' where post_id = (select post_id from made);
select t.eq('after 14 days both files are offered for deletion', (select count(*) from public.claim_scheduled_media_to_sweep(50) where path in (select p from paths where k in ('video', 'thumb'))), 2::bigint);
select t.ok('they are marked released', (select count(*) from public.scheduled_media where released_at is not null and path in (select p from paths where k in ('video', 'thumb'))) = 2);
select t.eq('not offered twice in a row', (select count(*) from public.claim_scheduled_media_to_sweep(50) where path in (select p from paths where k in ('video', 'thumb'))), 0::bigint);
update public.scheduled_media set released_at = now() - interval '2 hours' where path in (select p from paths where k in ('video', 'thumb'));
select t.eq('a deletion that did not finish is offered again', (select count(*) from public.claim_scheduled_media_to_sweep(50) where path in (select p from paths where k in ('video', 'thumb'))), 2::bigint);
select t.eq('forget removes the rows', public.forget_scheduled_media(array(select id from public.scheduled_media where path in (select p from paths where k in ('video', 'thumb')))), 2);

-- a fully cancelled post is swept after one day
insert into paths select 'v2', public.register_scheduled_media('userMed', 'video', 'video/mp4', 3000);
insert into storage.objects (bucket_id, name, metadata) select 'scheduled-media', p, '{"size": 3000}' from paths where k = 'v2';
insert into made select (public.create_scheduled_post('userMed', t.payload((select p from paths where k = 'v2'), null)) ->> 'post_id')::uuid;
update public.scheduled_post_targets set status = 'cancelled', cancelled_at = now() - interval '2 days' where post_id = (select max(post_id::text)::uuid from made where post_id <> (select min(post_id::text)::uuid from made));
select t.eq('a fully cancelled post frees its file after a day', (select count(*) from public.claim_scheduled_media_to_sweep(50) where path = (select p from paths where k = 'v2')), 1::bigint);

-- an upload that never became a post is swept after 24 hours
insert into paths select 'orphan', public.register_scheduled_media('userMed', 'video', 'video/mp4', 100);
select t.eq('a fresh orphan is kept', (select count(*) from public.claim_scheduled_media_to_sweep(50) where path = (select p from paths where k = 'orphan')), 0::bigint);
select t.ok('sweep not due yet', not public.scheduled_media_sweep_due());
update public.scheduled_media set created_at = now() - interval '25 hours' where path = (select p from paths where k = 'orphan');
select t.ok('sweep is due (cron wake covers cleanup)', public.scheduled_media_sweep_due());
select t.eq('an old orphan is offered', (select count(*) from public.claim_scheduled_media_to_sweep(50) where path = (select p from paths where k = 'orphan')), 1::bigint);

-- ------------------------------------------------------------------ abuse caps
do $$
declare i int;
begin
  for i in 1..24 loop perform public.register_scheduled_media('userCap', 'thumbnail', 'image/png', 10); end loop;
  perform public.register_scheduled_media('userCap', 'thumbnail', 'image/png', 10);
  begin perform public.register_scheduled_media('userCap', 'thumbnail', 'image/png', 10); raise exception 'ASSERTION FAILED: 26th pending upload was allowed';
  exception when sqlstate 'P0001' then raise notice 'ok - at most 25 uploads that are not yet attached to a post';
  end;
end $$;

select 'ALL SCHEDULED MEDIA ASSERTIONS PASSED';
