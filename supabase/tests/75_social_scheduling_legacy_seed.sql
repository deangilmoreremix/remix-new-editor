-- Seeds legacy (Netlify design) rows into a database shaped like PRODUCTION (20261125120000_scheduled_posts.sql +
-- 20261126120000_scheduled_publishing.sql applied, 20261211120000 NOT yet). Run before the consolidation migration.
\set ON_ERROR_STOP on
insert into public.scheduled_posts (id, clerk_user_id, media_url, media_type, platforms, caption, scheduled_for, status, auto_publish, jobs, results, cancelled_at)
values
 -- L1: pending automatic job (youtube + instagram), nothing sent yet
 ('00000000-0000-0000-0000-0000000000a1', 'legacyA', 'https://cdn.example.com/l1.mp4', 'video', '{youtube,instagram}', 'c1', now() + interval '3 hours', 'scheduled', true,
  '[{"platform":"youtube","account_id":11,"payload":{"title":"L1"}},{"platform":"instagram","account_id":12,"payload":{"caption":"L1"}}]', '[]', null),
 -- L2: in flight: youtube accepted by MuAPI (request id known), instagram was mid-send (ambiguous)
 ('00000000-0000-0000-0000-0000000000a2', 'legacyA', 'https://cdn.example.com/l2.mp4', 'video', '{youtube,instagram}', 'c2', now() - interval '5 minutes', 'publishing', true,
  '[{"platform":"youtube","account_id":21,"payload":{"title":"L2"}},{"platform":"instagram","account_id":22,"payload":{}}]',
  '[{"platform":"youtube","account_id":21,"status":"processing","request_id":"req-yt-21"},{"platform":"instagram","account_id":22,"status":"submitting"}]', null),
 -- L3: finished: tiktok published
 ('00000000-0000-0000-0000-0000000000a3', 'legacyB', 'https://cdn.example.com/l3.mp4', 'video', '{tiktok}', 'c3', now() - interval '2 days', 'posted', true,
  '[{"platform":"tiktok","account_id":31,"payload":{"title":"L3"}}]',
  '[{"platform":"tiktok","account_id":31,"status":"published","url":"https://www.tiktok.com/@x/video/1","published_at":"2026-12-09T10:00:00Z"}]', null),
 -- L4: pending, with one platform the app no longer offers (linkedin) and one retryable failure
 ('00000000-0000-0000-0000-0000000000a4', 'legacyB', 'https://cdn.example.com/l4.mp4', 'video', '{linkedin,facebook}', 'c4', now() + interval '1 hour', 'scheduled', true,
  '[{"platform":"linkedin","account_id":41,"payload":{}},{"platform":"facebook","account_id":42,"payload":{"caption":"L4"}}]',
  '[{"platform":"facebook","account_id":42,"status":"failed","retryable":true,"attempts":1,"retry_at":"2099-01-01T00:00:00Z","error":"rate limited"}]', null),
 -- L5: cancelled
 ('00000000-0000-0000-0000-0000000000a5', 'legacyC', 'https://cdn.example.com/l5.mp4', 'video', '{youtube}', 'c5', now() + interval '6 hours', 'cancelled', true,
  '[{"platform":"youtube","account_id":51,"payload":{"title":"L5"}}]', '[]', now()),
 -- L6: reminder-only row from the old "Schedule post" window (auto_publish = false): must be left exactly as it is
 ('00000000-0000-0000-0000-0000000000a6', 'legacyC', 'https://cdn.example.com/l6.mp4', 'image', '{instagram}', 'reminder', now() + interval '1 day', 'scheduled', false, null, '[]', null);
