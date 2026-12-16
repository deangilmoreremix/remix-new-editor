-- Re-runnable legacy import (run ONCE, after the 76_ assertions and the re-push): a post whose old-worker lease is still live is
-- skipped, then imported after it drains.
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


-- ---- re-runnable import: a legacy post with a LIVE lease is skipped, then picked up once it has drained
insert into public.scheduled_posts (id, clerk_user_id, media_url, media_type, platforms, caption, scheduled_for, status, auto_publish, locked_until, jobs, results)
values ('00000000-0000-0000-0000-0000000000a7', 'legacyK', 'https://cdn.example.com/l7.mp4', 'video', '{youtube}', 'c7', now() + interval '2 hours', 'publishing', true, now() + interval '1 hour',
        '[{"platform":"youtube","account_id":71,"payload":{"title":"L7"}}]', '[]');
select public.save_schedule_key('legacyK', 'stub-key-for-test');
select t.eq('import skips a legacy post whose lease is still live', public.import_legacy_scheduled_posts(), 0);
select t.eq('L7 stays legacy with no destinations while the old worker holds it', (select scheduler || '/' || (select count(*) from public.scheduled_post_targets where post_id = scheduled_posts.id) from public.scheduled_posts where id = '00000000-0000-0000-0000-0000000000a7'), 'legacy/0');
update public.scheduled_posts set locked_until = now() - interval '1 minute', status = 'scheduled' where id = '00000000-0000-0000-0000-0000000000a7';
select t.eq('after it drains, a second run imports it', public.import_legacy_scheduled_posts(), 1);
select t.eq('L7 owner HAS a key: destination is simply scheduled', t.status_of('00000000-0000-0000-0000-0000000000a7', 'youtube'), 'scheduled');
select t.eq('a third run imports nothing (idempotent)', public.import_legacy_scheduled_posts(), 0);
select 'LEGACY IMPORT RERUN ASSERTIONS PASSED';
