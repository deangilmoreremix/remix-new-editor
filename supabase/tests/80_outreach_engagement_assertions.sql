-- Asserting checks for 20261216110000_outreach_engagement_thumbnail_clicks.sql: cross-user isolation, writer rules, report numbers.
-- Run with supabase/tests/run-outreach-engagement-assertions.sh (any failed expectation raises and exits non-zero).
\set ON_ERROR_STOP on
\pset format unaligned
\pset tuples_only on
create schema if not exists t;
create or replace function t.ok(label text, cond boolean) returns void language plpgsql as $$
begin
  if cond is distinct from true then raise exception 'ASSERTION FAILED: %', label; end if;
  raise notice 'ok - %', label;
end $$;
create or replace function t.fails(label text, stmt text) returns void language plpgsql as $$
begin
  begin execute stmt; exception when others then raise notice 'ok - % (%)', label, left(sqlerrm, 60); return; end;
  raise exception 'ASSERTION FAILED (statement succeeded): %', label;
end $$;
grant usage on schema t to anon, authenticated, service_role;
grant execute on all functions in schema t to anon, authenticated, service_role;

set role authenticated; set request.jwt.claims = '{"sub":"userA"}';
insert into published_videos(id,title,project) values ('vidEngA001','A campaign','{"timelineSeconds":20,"tracks":[]}');
set request.jwt.claims = '{"sub":"userB"}';
insert into published_videos(id,title,project) values ('vidEngB001','B campaign','{"timelineSeconds":20,"tracks":[]}');
reset role;

-- real ingest path (service role is the only writer): two prospects, one with a pause, a replay, a button click
set role service_role;
select ingest_video_events('vidEngA001','sessAAAAAAAAAAAAAAAA1','abcdef0123456789abcdef0123456789','acme','desktop',null,
 '[{"type":"page_open","seq":0},{"type":"play","seq":1,"t":0},{"type":"watch","seq":2,"t0":0,"t1":5},{"type":"pause","seq":3,"t":5},{"type":"resume","seq":4,"t":5},{"type":"cta_click","seq":5,"clip":"c1"}]');
select ingest_video_events('vidEngA001','sessAAAAAAAAAAAAAAAA2','abcdef0123456789abcdef0123456789','acme','desktop',null,
 '[{"type":"page_open","seq":0},{"type":"play","seq":1,"t":0},{"type":"replay","seq":2,"t":0},{"type":"pause","seq":3,"t":2}]');
select ingest_video_events('vidEngA001','sessAAAAAAAAAAAAAAAA3',null,'beta','mobile',null,'[{"type":"page_open","seq":0}]');
select ingest_video_events('vidEngB001','sessBBBBBBBBBBBBBBBB1',null,'zed','mobile',null,'[{"type":"page_open","seq":0},{"type":"play","seq":1,"t":0}]');
reset role;

-- writer rules (anon is the real caller)
set role anon; set request.jwt.claims = '{}';
select record_thumbnail_click('vidEngA001','acme','layoutA','sessAAAAAAAAAAAAAAAA1');
select record_thumbnail_click('vidEngA001','acme','layoutA','sessAAAAAAAAAAAAAAAA1');   -- repeat from one session: ignored
select record_thumbnail_click('vidEngA001','acme','layoutB','sessAAAAAAAAAAAAAAAA2');
select record_thumbnail_click('vidEngA001','beta','layoutB','sessAAAAAAAAAAAAAAAA3');
select record_thumbnail_click('vidEngA001','bad id!','layoutA','sessAAAAAAAAAAAAAAAA9');  -- bad contact id: kept as null
select record_thumbnail_click('vidEngA001','acme','bad variant!','sessAAAAAAAAAAAAAAAA8');  -- ignored
select record_thumbnail_click('vidEngA001','acme','layoutA','short');                        -- ignored
select record_thumbnail_click('nopenope12','acme','layoutA','sessAAAAAAAAAAAAAAAA7');       -- unknown video: ignored
reset role;
select t.ok('only valid, de-duplicated clicks are stored (4)', (select count(*) from video_thumbnail_clicks) = 4);
select t.ok('a bad contact id is stored as null', (select count(*) from video_thumbnail_clicks where contact_id is null) = 1);
select t.ok('no click stored for the unknown video', (select count(*) from video_thumbnail_clicks where video_id = 'nopenope12') = 0) ;

-- anon cannot read or call the owner reports
set role anon; set request.jwt.claims = '{}';
select t.ok('anon sees no thumbnail clicks (row-level rules)', (select count(*) from video_thumbnail_clicks) = 0);
select t.fails('anon cannot call video_contact_engagement', $q$select * from video_contact_engagement('vidEngA001', current_date - 1, current_date + 1)$q$);
select t.fails('anon cannot call video_thumbnail_performance', $q$select * from video_thumbnail_performance('vidEngA001', current_date - 1, current_date + 1)$q$);
select t.fails('anon cannot insert clicks directly', $q$insert into video_thumbnail_clicks(video_id,variant,session_key) values ('vidEngA001','x','sessAAAAAAAAAAAAAAAA6')$q$);
reset role;

-- owner A report
set role authenticated; set request.jwt.claims = '{"sub":"userA"}';
select t.ok('A sees own 4 clicks', (select count(*) from video_thumbnail_clicks) = 4);
select t.ok('acme: 2 sessions, 1 unique viewer', (select sessions = 2 and unique_viewers = 1 from video_contact_engagement('vidEngA001', current_date - 1, current_date + 1) where contact_id = 'acme'));
select t.ok('acme: pauses 2, replays 1, cta 1, thumbnail clicks 2', (select pauses = 2 and replays = 1 and cta_clicks = 1 and thumbnail_clicks = 2 from video_contact_engagement('vidEngA001', current_date - 1, current_date + 1) where contact_id = 'acme'));
select t.ok('beta: opened, never played, 1 thumbnail click', (select sessions = 1 and plays = 0 and thumbnail_clicks = 1 from video_contact_engagement('vidEngA001', current_date - 1, current_date + 1) where contact_id = 'beta'));
select t.ok('a range with no days returns nothing', (select count(*) from video_contact_engagement('vidEngA001', current_date - 30, current_date - 20)) = 0);
select t.ok('thumbnail comparison: layoutA 2 clicks (1 from a bad contact id), layoutB 2', (select count(*) from video_thumbnail_performance('vidEngA001', current_date - 1, current_date + 1)) = 2);
select t.ok('layoutB clicks played 1 of 2', (select clicks = 2 and played = 1 from video_thumbnail_performance('vidEngA001', current_date - 1, current_date + 1) where variant = 'layoutB'));
-- A asking for B's video gets nothing
select t.ok('A gets no rows for B''s video (engagement)', (select count(*) from video_contact_engagement('vidEngB001', current_date - 1, current_date + 1)) = 0);
select t.ok('A gets no rows for B''s video (thumbnails)', (select count(*) from video_thumbnail_performance('vidEngB001', current_date - 1, current_date + 1)) = 0);

-- owner B cannot see A's clicks or numbers
set request.jwt.claims = '{"sub":"userB"}';
select t.ok('B sees none of A''s clicks', (select count(*) from video_thumbnail_clicks) = 0);
select t.ok('B gets no rows for A''s video (engagement)', (select count(*) from video_contact_engagement('vidEngA001', current_date - 1, current_date + 1)) = 0);
select t.ok('B gets no rows for A''s video (thumbnails)', (select count(*) from video_thumbnail_performance('vidEngA001', current_date - 1, current_date + 1)) = 0);
select t.fails('B cannot insert a click for A directly', $q$insert into video_thumbnail_clicks(video_id,variant,session_key) values ('vidEngA001','x','sessBBBBBBBBBBBBBBBB5')$q$);
select t.ok('B still sees own data', (select count(*) from video_contact_engagement('vidEngB001', current_date - 1, current_date + 1)) = 1);
reset role;
\echo ALL OUTREACH ENGAGEMENT ASSERTIONS PASSED
