# Analytics

What is measured for Video Pages and Video Outreach, and what each number can and cannot say. Tracker rows PG-16, OS-32 to OS-35.

## On a published page or watch page

- Views, plays, watch duration and percent, completion, drop-off, button clicks and leads, per video and per prospect (`src/pages/WatchPage.jsx`, `src/lib/landingPages/heat.js`, `src/lib/outreach/campaignStats.js`). Pause and replay events are recorded and reported per prospect.
- **Consent.** Do Not Track, Global Privacy Control and `?consent=off` or `?consent=anonymous` are respected. With consent off, or in anonymous mode, no viewer id is kept and no thumbnail click is sent. The viewer sees a "What this page records" note that matches what the client does.
- **Unique viewers** are estimated from a random id kept in the viewer's browser, hashed again on the server. There is no fingerprinting.

## Outreach engagement report

`src/lib/outreach/engagementReport.js` and `src/components/outreach/EngagementReport.js` show, per prospect and per campaign, inside 7, 30, 90 days or all time:

- opened, watched, finished, clicks and leads, with a rate only when its denominator is real;
- campaign comparison and thumbnail comparison, naming a leader only when each side has 10 or more opened prospects or clicks;
- filter by prospect name, business or email text;
- CSV export of exactly the rows on screen, with cells starting with `=`, `+`, `-` or `@` neutralised.

The thumbnail comparison needs links made after the thumbnail tag (`?tv=`) was added. The report needs migration `20261216130000_outreach_engagement_thumbnail_clicks.sql` and says unavailable until it is applied. Follow-up ranking (`src/lib/outreach/followUp.js`) adds up recorded signals and shows the reason for every point; a prospect with no activity scores 0. A hot-prospect alert is raised once when a prospect's points first reach the owner's threshold.

## Not built or not verified

- A custom date-range picker (presets only), and business names for campaigns other than the one open in this browser.
- Booking detection for calendars other than Calendly.
- The Outreach studio does not show the page heatmap (it lives in Projects > Analytics).
- Everything was tested with stand-in services and scratch Postgres (`supabase/tests/80_outreach_engagement_assertions.sql`); no number here was produced by a live campaign.
