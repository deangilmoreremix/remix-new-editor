# Bulk campaigns

One recording, many personalized outputs, as built in `src/lib/outreach/campaignReview.js`, `src/components/outreach/CampaignReviewPanel.js`, `src/lib/outreach/contactVideo.js` and `src/components/OutreachStudio.js`. Tracker rows OS-01 to OS-04, OS-43.

## Tiers and the safety plan

The studio places the contact list in a tier of 30, 100, 250 or 500 and shows a plain safety plan built from limits that already exist in the code: research batch sizes and parallel reads, the browser's 500-profile cap, the lip-sync parallel limit, the thumbnail size cap, the saved-draft size and free space (read from `navigator.storage.estimate` when the browser has it). Above 500 contacts the list is split into batches and held aside as a CSV. A contact is never dropped.

## Review before anything goes out

The review table shows, per prospect, whether there is an approved profile, a script, a thumbnail, video fields, a page link and a message. You can filter (ready, missing, failed, approved, needs an asset), approve one prospect or all that are ready, mark needs-an-asset exceptions, and write an override with a note. A decision goes stale when what was reviewed changes. Export is approved-only: a CSV of links, and a ZIP pack. Nothing is auto-sent and nothing is auto-published.

## Running, stopping and repeating

Cancel, resume and retry-failed leave finished prospects alone. Running a batch twice starts nothing new (`planBatch` in `src/lib/outreach/research/state.js`). One prospect's failed capture or lip-sync can be retried on its own (`src/lib/outreach/prospectRetry.js`). A single stored campaign video serves every prospect.

## Where the cost is

Free: tiers, review, thumbnails, GIFs, links, captions, local voice. Possibly paid and asked first: Deep or Complete research (Beam), cloud voice, cloud lip-sync. See `cost-optimisation.md`.

## What has and has not been run

- Real Chromium with stand-in services: 100 and 300 contacts (`tests/e2e/outreach-scale/outreach-scale.spec.js`) and a 30-contact review (`tests/e2e/outreach-scale/outreach-campaign-review.spec.js`).
- Not run: a 500-contact campaign end to end, any campaign against live services, any campaign on a phone or in another browser.
- The review decisions sync to the account through `src/lib/outreach/research/cloudSync.js`; that was tested against an in-memory stand-in, not a live signed-in session.
