-- Scratch-Postgres proof for 20261216120000_page_video_responses.sql (stub tables, repo RLS style). Run with psql -v ON_ERROR_STOP=1.
do $$ begin create role anon nologin; exception when duplicate_object then null; end $$; do $$ begin create role authenticated nologin; exception when duplicate_object then null; end $$;
create schema auth;
create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
create table public.landing_pages (id text primary key, clerk_user_id text, published bool, config jsonb);
create table public.landing_page_contacts (id text primary key);
grant usage on schema public, auth to anon, authenticated;
grant select on public.landing_pages, public.landing_page_contacts to anon, authenticated;
insert into public.landing_pages values ('page00001','user_owner',true,'{}'),('page00002','user_other',true,'{}');
insert into public.landing_page_contacts values ('contact01');
\i supabase/migrations/20261216120000_page_video_responses.sql
-- service role (superuser here) inserts, as the edge function does
insert into public.landing_page_video_responses (page_id, clerk_user_id, contact_id, storage_path, mime, duration_s, size_bytes, consent_at, consent_text, name, email)
values ('page00001','user_owner','contact01','page00001/a1b2c3d4.webm','video/webm',31.5,1000000,now(),'I agree','Ann','ann@example.com'),
       ('page00002','user_other',null,'page00002/e5f6a7b8.mp4','video/mp4',10,500000,now(),'I agree',null,null);
\echo == constraints reject bad rows
do $$ declare ok int := 0; begin
  begin insert into public.landing_page_video_responses (page_id,clerk_user_id,storage_path,mime,duration_s,size_bytes,consent_at,consent_text) values ('page00001','user_owner','page00001/x.webm1234','video/avi',5,10,now(),'c'); exception when check_violation then ok := ok+1; end;
  begin insert into public.landing_page_video_responses (page_id,clerk_user_id,storage_path,mime,duration_s,size_bytes,consent_at,consent_text) values ('page00001','user_owner','page00001/y.webm1234','video/webm',5,99999999,now(),'c'); exception when check_violation then ok := ok+1; end;
  begin insert into public.landing_page_video_responses (page_id,clerk_user_id,storage_path,mime,duration_s,size_bytes,consent_at,consent_text) values ('page00001','user_owner','page00001/z.webm1234','video/webm',500,10,now(),'c'); exception when check_violation then ok := ok+1; end;
  begin insert into public.landing_page_video_responses (page_id,clerk_user_id,storage_path,mime,duration_s,size_bytes,consent_at,consent_text) values ('page00001','user_owner','page00001/../w.webm','video/webm',5,10,now(),'c'); exception when check_violation then ok := ok+1; end;
  begin insert into public.landing_page_video_responses (page_id,clerk_user_id,storage_path,mime,duration_s,size_bytes,consent_at,consent_text) values ('page00001','user_owner','page00001/v.webm1234','video/webm',5,10,null,'c'); exception when not_null_violation then ok := ok+1; end;
  begin insert into public.landing_page_video_responses (page_id,clerk_user_id,storage_path,mime,duration_s,size_bytes,consent_at,consent_text,status) values ('page00001','user_owner','page00001/u.webm1234','video/webm',5,10,now(),'c','bogus'); exception when check_violation then ok := ok+1; end;
  raise notice 'bad rows rejected: % of 6', ok;
  if ok <> 6 then raise exception 'constraint test failed'; end if;
end $$;

create function pg_temp.as_user(sub text, r text) returns void language plpgsql as $$ begin
  perform set_config('request.jwt.claims', case when sub is null then '' else json_build_object('sub', sub)::text end, false);
  execute format('set role %I', r);
end $$;
\echo == owner sees own row only
select pg_temp.as_user('user_owner','authenticated');
select count(*) as owner_rows from public.landing_page_video_responses;
reset role;
\echo == anon (no jwt) sees 0
select pg_temp.as_user(null,'anon');
select count(*) as anon_rows from public.landing_page_video_responses;
reset role;
\echo == anon with a foreign sub sees 0 (clerk token delivered as anon role)
select pg_temp.as_user('user_stranger','anon');
select count(*) as stranger_anon_rows from public.landing_page_video_responses;
reset role;
\echo == another signed-in user sees only their own (0 of the owners)
select pg_temp.as_user('user_stranger','authenticated');
select count(*) as stranger_rows from public.landing_page_video_responses;
reset role;
\echo == insert is denied to everyone
do $$ declare denied int := 0; r text; begin
  foreach r in array array['anon','authenticated'] loop
    perform pg_temp.as_user('user_owner', r);
    begin insert into public.landing_page_video_responses (page_id,clerk_user_id,storage_path,mime,duration_s,size_bytes,consent_at,consent_text) values ('page00001','user_owner','page00001/hack.webm12','video/webm',5,10,now(),'c');
    exception when insufficient_privilege then denied := denied+1; end;
    reset role;
  end loop;
  raise notice 'insert denied for % of 2 roles', denied; if denied <> 2 then raise exception 'insert not denied'; end if;
end $$;
\echo == owner can set status, cannot change other columns, cannot touch another owner row
select pg_temp.as_user('user_owner','authenticated');
update public.landing_page_video_responses set status='seen' where page_id='page00001';
select status from public.landing_page_video_responses;
do $$ begin
  begin update public.landing_page_video_responses set size_bytes = 1 where page_id='page00001'; raise exception 'column update allowed'; exception when insufficient_privilege then raise notice 'non-status column update denied'; end;
end $$;
update public.landing_page_video_responses set status='archived' where page_id='page00002';
reset role;
select status as other_owner_status_unchanged from public.landing_page_video_responses where page_id='page00002';
\echo == stranger cannot delete; owner can
select pg_temp.as_user('user_stranger','authenticated');
delete from public.landing_page_video_responses where page_id='page00001';
reset role;
select count(*) as still_there from public.landing_page_video_responses where page_id='page00001';
select pg_temp.as_user('user_owner','authenticated');
delete from public.landing_page_video_responses where page_id='page00001';
reset role;
select count(*) as after_owner_delete from public.landing_page_video_responses where page_id='page00001';
\echo == page delete cascades rows; contact delete nulls contact_id
insert into public.landing_page_video_responses (page_id,clerk_user_id,contact_id,storage_path,mime,duration_s,size_bytes,consent_at,consent_text) values ('page00001','user_owner','contact01','page00001/c1c2c3c4.webm','video/webm',5,10,now(),'c');
delete from public.landing_page_contacts where id='contact01';
select contact_id is null as contact_nulled from public.landing_page_video_responses where storage_path='page00001/c1c2c3c4.webm';
delete from public.landing_pages where id='page00001';
select count(*) as after_page_delete from public.landing_page_video_responses where page_id='page00001';
\echo == re-run is idempotent
\i supabase/migrations/20261216120000_page_video_responses.sql
\echo == DOWN
drop table if exists public.landing_page_video_responses cascade;
select to_regclass('public.landing_page_video_responses') as table_after_down;
select count(*) as policies_left from pg_policies where tablename='landing_page_video_responses';
drop table if exists public.landing_page_video_responses cascade;
