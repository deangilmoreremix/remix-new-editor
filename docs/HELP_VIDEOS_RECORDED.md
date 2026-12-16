# Recorded on production (analytics, publish, leads, alerts)

These 12 clips were recorded on smartvid.app as the QA account with sample data (a published test video "Help Video Demo", 3 sample leads at example.com, 3 sample contacts), then cleaned up. Recorder: `tests/e2e/help-videos/` (see its README.md and STEPS.md). Narration: `tests/e2e/help-videos/narration.json`. Clips: `public/timeline-demo/<id>.mp4`, listed in `src/data/timelineClips.json`.

- analytics-views: the four views (Analytics, Audience, Retarget, Alerts), ending on Create follow-up (not pressed).
- analytics-overview: what each tile means and the period buttons.
- analytics-engagement: the retention curve, dips, forms and buttons, and the list of most engaged sections.
- analytics-heatmaps: the four heatmap types, device and button filters, CSV export; Print report is only pointed at.
- analytics-demo-videos: opening a demo, removing the demo videos and bringing them back.
- publish-share-leads (partial): publish state, copy link, custom link, tracked link with a campaign, QR end card. The custom domain field is not on the QA account's screen, so it is not shown or narrated.
- publish-social: source, shape filter, the Publish to Social window (nothing posted).
- publish-contacts: CSV import, source filter, search, download.
- publish-email (partial): the four steps are pointed at. The QA account has no MailerLite key, so connecting and adding contacts are not shown.
- leads-table (partial): totals, filters, score sort, search, status, tag, note, CSV and Excel. Merge repeat sign-ups is not shown (the sample has no repeat sign-ups).
- personal-links: create a link per contact, copy, edit, new address, turn off.
- alert-preferences (partial): alert and push per type, quiet hours, thresholds, digest, Save. Push stays off in a headless browser, so the test notification is only explained.

Still without a clip, so those help cards link to the closest older clip or to none: custom domain, MailerLite connect and send, merge repeat sign-ups, Send test notification, and the other areas below.
