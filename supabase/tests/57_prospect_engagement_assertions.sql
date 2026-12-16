-- Prospect engagement scores + hot-prospect alert (20261209100000_prospect_engagement_scores): every check raises on failure.
-- Run after the run-assertions.sh migrations (needs video analytics, retargeting, notifications core and landing pages).
\set ON_ERROR_STOP on
\pset format unaligned
\pset tuples_only on

create schema if not exists t;
create or replace function t.ok(label text, cond boolean) returns void language plpgsql as $$
begin if cond is distinct from true then raise exception 'ASSERTION FAILED: %', label; end if; raise notice 'ok - %', label; end $$;
create or replace function t.fails(label text, stmt text) returns void language plpgsql as $$
begin
  begin execute stmt; exception when others then raise notice 'ok - % (%)', label, left(sqlerrm, 60); return; end;
  raise exception 'ASSERTION FAILED (statement succeeded): %', label;
end $$;
grant usage on schema t to authenticated, service_role;
grant execute on all functions in schema t to authenticated, service_role;

-- owner eA: threshold 60. owner eB: alerts off (scores must still count).
insert into public.retarget_preferences (clerk_user_id, in_app, push, hot_prospect_threshold) values ('eA', true, false, 60), ('eB', false, false, 60), ('eC', true, false, 100);
insert into public.published_videos (id, title, project, clerk_user_id) values
  ('engvidA001', 'Promo', '{"timelineSeconds":20,"tracks":[{"items":[{"id":"pr","type":"cta","buttonText":"Get a quote"},{"id":"ct","type":"cta","buttonText":"Learn more"}]}]}', 'eA'),
  ('engvidB001', 'Promo B', '{"timelineSeconds":20,"tracks":[]}', 'eB');

select t.ok('threshold is bounded (20..1000)', (select count(*) from pg_constraint where conname = 'retarget_preferences_hot_prospect_threshold_check') = 1);
select t.fails('threshold below 20 rejected', $q$update public.retarget_preferences set hot_prospect_threshold = 5 where clerk_user_id = 'eC'$q$);
select t.fails('threshold above 1000 rejected', $q$update public.retarget_preferences set hot_prospect_threshold = 5000 where clerk_user_id = 'eC'$q$);

-- ===== points are earned once per milestone, however often the event repeats
set role service_role;
select ingest_video_events('engvidA001', 'sess-engagement0001', 'abcdef0123456789abcdef0123456789', 'zq9contact', 'desktop', null,
  '[{"type":"page_open","seq":0},{"type":"play","seq":1}]');
reset role;
select t.ok('view (2) + play (5) = 7', (select score from public.prospect_engagement where clerk_user_id = 'eA' and prospect_key = 'c:zq9contact') = 7);
set role service_role;
select ingest_video_events('engvidA001', 'sess-engagement0002', 'abcdef0123456789abcdef0123456789', 'zq9contact', 'desktop', null,
  '[{"type":"page_open","seq":0},{"type":"play","seq":1}]'); -- a second visit: same milestones again
select ingest_video_events('engvidA001', 'sess-engagement0001', 'abcdef0123456789abcdef0123456789', 'zq9contact', 'desktop', null,
  '[{"type":"page_open","seq":0},{"type":"play","seq":1}]'); -- a retry of the first batch
reset role;
-- the second visit is recorded as a return visit by the ingest itself (+15, once); view and play earn nothing a second time
select t.ok('a second visit adds only the return bonus (15); repeated view/play earn nothing, a retry adds nothing', (select score from public.prospect_engagement where clerk_user_id = 'eA' and prospect_key = 'c:zq9contact') = 22);
select t.ok('one award per milestone (view, play, return)', (select count(*) from public.prospect_engagement_awards where clerk_user_id = 'eA' and prospect_key = 'c:zq9contact') = 3);
select t.ok('below the threshold: no alert yet', (select count(*) from public.owner_notifications where clerk_user_id = 'eA' and type = 'hot_prospect_reached') = 0);

-- ===== crossing the threshold raises exactly one alert
set role service_role;
select ingest_video_events('engvidA001', 'sess-engagement0002', 'abcdef0123456789abcdef0123456789', 'zq9contact', 'desktop', null,
  '[{"type":"progress_50","seq":2},{"type":"progress_90","seq":3},{"type":"cta_click","seq":4,"clip":"pr"}]');
reset role;
-- 22 + watch50 10 + watch90 20 + pricing click 30 = 82
select t.ok('watch 50%, 90% and a pricing click add 10 + 20 + 30', (select score from public.prospect_engagement where clerk_user_id = 'eA' and prospect_key = 'c:zq9contact') = 82);
select t.ok('hot_at is set once the threshold (60) is reached', (select hot_at is not null from public.prospect_engagement where clerk_user_id = 'eA' and prospect_key = 'c:zq9contact'));
select t.ok('exactly one hot-prospect alert', (select count(*) from public.owner_notifications where clerk_user_id = 'eA' and type = 'hot_prospect_reached') = 1);
select t.ok('alert is in the hot_prospects category, high priority, with a stable dedupe key',
  (select category || priority || dedupe_key from public.owner_notifications where clerk_user_id = 'eA' and type = 'hot_prospect_reached') = 'hot_prospectshighhotp:c:zq9contact');
select t.ok('alert text carries no contact id, no address and no link',
  (select title || ' ' || summary from public.owner_notifications where clerk_user_id = 'eA' and type = 'hot_prospect_reached') !~* '(zq9contact|@|https?:|www\.)');
set role service_role;
select ingest_video_events('engvidA001', 'sess-engagement0003', 'abcdef0123456789abcdef0123456789', 'zq9contact', 'desktop', null,
  '[{"type":"lead_submit","seq":0},{"type":"return","seq":1},{"type":"replay","seq":2}]');
reset role;
-- lead 40 + re-watch 15; the explicit return event earns nothing (already earned)
select t.ok('a hotter prospect keeps counting', (select score from public.prospect_engagement where clerk_user_id = 'eA' and prospect_key = 'c:zq9contact') = 82 + 40 + 15);
select t.ok('...but is never alerted a second time', (select count(*) from public.owner_notifications where clerk_user_id = 'eA' and type = 'hot_prospect_reached') = 1);

-- ===== different CTAs earn separately; the same CTA only once
set role service_role;
select ingest_video_events('engvidA001', 'sess-engagement0004', 'fedcba9876543210fedcba9876543210', null, 'mobile', null,
  '[{"type":"cta_click","seq":0,"clip":"ct"},{"type":"cta_click","seq":1,"clip":"ct"},{"type":"cta_click","seq":2,"clip":"pr"}]');
reset role;
select t.ok('anonymous viewer is scored by viewer hash: one "learn more" click (25) + one pricing click (30)',
  (select score from public.prospect_engagement where clerk_user_id = 'eA' and prospect_key = 'v:fedcba9876543210fedcba9876543210') = 55);
select t.ok('...and is not hot (55 < 60), so no second alert', (select count(*) from public.owner_notifications where clerk_user_id = 'eA' and type = 'hot_prospect_reached') = 1);

-- ===== custom weights are honoured (Retarget rules), alerts off still scores
insert into public.retarget_rules (clerk_user_id, weights) values ('eB', '{"lead":70,"click":5}');
set role service_role;
select ingest_video_events('engvidB001', 'sess-engagement0005', 'abcdefabcdefabcdefabcdefabcdefab', 'bobcontact1', 'desktop', null,
  '[{"type":"lead_submit","seq":0}]');
reset role;
select t.ok('owner weights apply (lead = 70)', (select score from public.prospect_engagement where clerk_user_id = 'eB' and prospect_key = 'c:bobcontact1') = 70);
select t.ok('with in-app alerts off the score still counts and hot_at is set', (select hot_at is not null from public.prospect_engagement where clerk_user_id = 'eB' and prospect_key = 'c:bobcontact1'));
select t.ok('...but no alert is stored', (select count(*) from public.owner_notifications where clerk_user_id = 'eB' and type = 'hot_prospect_reached') = 0);

-- ===== events that earn nothing, and events with nobody to score
set role service_role;
select ingest_video_events('engvidA001', 'sess-engagement0006', null, null, 'desktop', null, '[{"type":"page_open","seq":0},{"type":"pause","seq":1}]');
reset role;
select t.ok('a session with no contact and no viewer hash scores nobody', (select count(*) from public.prospect_engagement where clerk_user_id = 'eA') = 2);

-- ===== privacy: owners see only their own scores; the award log is closed
set role authenticated; set request.jwt.claims = '{"sub":"eA"}';
select t.ok('owner eA sees only their own prospects', (select count(*) from public.prospect_engagement) = 2 and (select count(*) from public.prospect_engagement where clerk_user_id <> 'eA') = 0);
select t.fails('owner cannot write scores', $q$update public.prospect_engagement set score = 9999$q$);
select t.fails('owner cannot insert scores', $q$insert into public.prospect_engagement (clerk_user_id, prospect_key, score) values ('eA', 'c:fake', 500)$q$);
select t.fails('award log is not readable by owners', $q$select count(*) from public.prospect_engagement_awards$q$);
set request.jwt.claims = '{"sub":"eC"}';
select t.ok('another owner sees none of it', (select count(*) from public.prospect_engagement) = 0);
reset role;
set role anon;
select t.fails('anon cannot read scores', $q$select count(*) from public.prospect_engagement$q$);
select t.fails('anon cannot call the scoring function', $q$select public._award_engagement('eA','c:x',null,null,'view:x','view')$q$);
reset role;
set role authenticated; set request.jwt.claims = '{"sub":"eA"}';
select t.fails('owners cannot call the scoring function', $q$select public._award_engagement('eA','c:x',null,null,'view:x','view')$q$);
reset role;

-- ===== landing page contacts earn through their page events (skipped where landing pages are not installed)
do $$
begin
  if to_regclass('public.landing_page_events') is null then raise notice 'skip - landing pages not installed'; return; end if;
  insert into public.landing_pages (id, clerk_user_id, video_url) values ('lpengage01', 'eA', 'https://example.com/v.mp4');
  insert into public.landing_page_contacts (id, page_id, clerk_user_id, fields) values ('lpcontact1', 'lpengage01', 'eA', '{}');
  insert into public.landing_page_events (page_id, contact_id, kind) values
    ('lpengage01', 'lpcontact1', 'view'), ('lpengage01', 'lpcontact1', 'view'), ('lpengage01', 'lpcontact1', 'play'),
    ('lpengage01', 'lpcontact1', 'progress_25'), ('lpengage01', 'lpcontact1', 'progress_50'), ('lpengage01', 'lpcontact1', 'cta_click'),
    ('lpengage01', null, 'view'), ('lpengage01', 'lpcontact1', 'complete');
  perform t.ok('landing page: view 2 + play 5 + 50% 10 + click 25 + finished 20 = 62 (repeats and 25% earn nothing)',
    (select score from public.prospect_engagement where clerk_user_id = 'eA' and prospect_key = 'p:lpcontact1') = 62);
  perform t.ok('landing page contact crossed 60: one more hot-prospect alert', (select count(*) from public.owner_notifications where clerk_user_id = 'eA' and type = 'hot_prospect_reached') = 2);
  perform t.ok('events with no contact score nobody', (select count(*) from public.prospect_engagement where clerk_user_id = 'eA') = 3);
end $$;

-- ===== re-applying the migration changes nothing
\i supabase/migrations/20261209100000_prospect_engagement_scores.sql
select t.ok('re-applied: scores intact', (select count(*) from public.prospect_engagement where clerk_user_id = 'eA') >= 2);
select t.ok('re-applied: still one trigger per table', (select count(*) from pg_trigger where tgname = 'video_events_engagement') = 1);

\echo ALL ENGAGEMENT ASSERTIONS PASSED
