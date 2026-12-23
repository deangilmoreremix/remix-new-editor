# Lead generation

How leads get from a Video Page to the owner, and what the code does with them. Tracker rows PG-11 to PG-15.

## Capturing leads

- **Forms.** Page forms (including the multi-step form) send answers through the `lead-capture` Supabase function (`supabase/functions/lead-capture/index.ts`, `logic.ts`). It runs a spam check, saves the lead, and can hand the lead to a webhook or a mailing list (MailerLite or Kit mapping lives in the owner-only form settings, not in the public page config). The client side is `src/lib/landingPages/leadPipeline.js`: answers are keyed by the field label in upper case so the same Leads sections, filters and CSV columns work for pages and for the timeline's List Builder and Lead Generator.
- **Video replies.** A page can include a "Video response request" component. The visitor records or chooses a short reply (30 to 120 seconds, the page sets the cap), must tick a consent box, and the take goes to the `video-response` function, which checks the page is live and stores the file in the private `page-video-responses` bucket. The owner sees replies in the Leads tab and plays or downloads them through links that last 120 seconds. Files: `src/lib/landingPages/videoResponse.js`, `src/lib/landingPages/editor/videoResponse.jsx`, `src/components/landingPages/videoRepliesPanel.js`, `supabase/functions/video-response/`.
- **Booking.** A calendar embed on the page works; booking is detected only for Calendly (`src/lib/outreach/bookingTrack.js`).

## Scoring and testing

- **Lead scoring** (`src/lib/landingPages/leadScoring.js`): the owner writes rules, the code adds the points and shows which rules fired. It is labelled "Score from your rules" and is never a prediction. A "sent a video reply" rule exists.
- **Form abandonment** (`src/lib/landingPages/formFunnel.js`): counts forms started, completed and abandoned. Only the event kind is sent, no field names or values.
- **Headline and button A/B test** (`src/lib/landingPages/pageAbTest.js`): a visitor keeps the same version through a stable hash of a browser-only session id. No winner is named before each version has 500 views and the gap is statistically significant; under 100 views per version it warns the sample is too small.

## Publishing controls

Pages can be scheduled with a go-live time and an expiry time, enforced in the database (`supabase/migrations/20261216090000_landing_page_schedule_expiry.sql`, display helpers in `src/lib/landingPages/availability.js`). After expiry a visitor sees only that the page is scheduled or expired, plus the owner's message or https redirect.

## Limits

- Tests are unit and jsdom, plus real-Chromium runs with stand-ins for the multi-step form and the video reply component (`tests/e2e/interactive-video.spec.js`, `tests/e2e/video-response.spec.js`). The live functions were not exercised by any test in the repo.
- Conversions are form leads, not sales.
- The funnel and A/B cards depend on migration `20261216100000_page_form_funnel_ab_events.sql`; until it is applied they say unavailable.
- Qualification calculators and proposal acknowledgement are not built.
