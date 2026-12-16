# Help video steps (what the recording really shows)

Clip files: `<dir>/out/clips/NN-<chapter>.mp4` (1920x1080, H.264, no audio). Step names are the keys of `narration/durations.json`.
Test video: "Help Video Demo" (shown as "Timeline 1" in the Publish and Analytics screens), 24 s, 3 sections, 7 viewing sessions, 3 leads.
Captions are on-screen text only; the voice-over replaces them. Numbers on screen: 7 plays, 7 unique viewers, 71% completion, 0:20 average watch, 0 CTA clicks, 7 leads captured (sign-ups, repeats counted) vs 3 unique leads in the Leads table.

## 1 analytics-views (~36 s) OK
- open-analytics: the Analytics tab opens on the published video
- view-analytics: the Analytics view, scrolls through the tiles
- view-audience: Audience view (new vs returning viewers)
- view-retarget: Retarget view with a suggested follow-up
- view-alerts: Alerts view with the alert history
- back-to-retarget: back to Retarget
- create-follow-up: cursor rests on Create follow-up, NOT pressed

## 2 analytics-overview (~41 s) OK
- open-overview: Overview report
- tile-plays, tile-unique-viewers, tile-completion, tile-watch-time, tile-cta-clicks, tile-leads: cursor on each tile in turn (the app's own help card appears)
- plays-chart: the plays-per-day chart
- period-buttons: Today / 7 days / 30 days / 90 days pressed in turn, back to 7 days
- custom-range: the Custom period button (dates)

## 3 analytics-engagement (~29 s) OK
- open-engagement: Engagement sub-tab
- retention-curve: cursor on the retention curve (drops after the first third, falls at the end)
- read-the-dips: cursor moves along the curve
- forms-and-buttons: the "List Builder wall" marker under the curve
- section-list: video engagement explorer, attention bars and "Top engaged sections"
- jump-to-section: a section row is pressed (the preview has no thumbnail yet)

## 4 analytics-heatmaps (~42 s) OK
- open-heatmaps: Heatmaps sub-tab
- type-click, type-cta, type-video-engagement, type-scroll: the four heatmap types pressed in turn (click heatmap is an empty layout: no click data in the sample)
- filter-device: Device filter Mobile shows "Not enough data yet (2 sessions)", then back to All
- filter-button: the button filter on the click heatmap
- export-csv: Export CSV pressed (a local file is saved)
- print-report: cursor on Print report, NOT pressed

## 5 analytics-demo-videos (~35 s) OK
- open-analytics: three demo videos (sample data badge)
- open-a-demo: Roofing quote ad opens with example numbers
- demo-heatmaps: its Heatmaps sub-tab
- close-the-demo: pressed again to close
- remove-demo-videos: Remove demo videos pressed (the demo strip disappears; the page below looks empty, as the app does it)
- show-demo-videos: the small "Show demo videos" link brings them back

## 6 publish-share-leads (~36 s) PARTIAL
- open-publish: Publish > Share & Leads (publish card on the left, Leads table on the right)
- publish-state: "Live" badge, Update published video, Unpublish (cursor only)
- copy-link: the public link and its Copy button
- custom-link: types a business name, cursor on Save link (not saved), field cleared
- custom-domain: the custom domain field is not on this account's screen, so nothing is shown for this step (it is logged as failed); do not narrate it, or narrate it generally
- tracked-link: Email preset and campaign name typed, tracked link shown
- qr-end-card: cursor on Add QR end card (not pressed)

## 7 publish-social (~33 s) OK
- open-social: Publish > Social
- choose-source: Your exports (0) / Media pool / Template videos pressed
- filter-by-shape: Aspect ratio list set to 9:16, then back to all
- pick-a-video: a template video card is pressed; the "Publish to Social" window opens (Media step, Publish now, Publish button)
- stop-before-posting: held on that window; nothing is posted (the button is never pressed, window left open)

## 8 publish-contacts (~29 s) OK
- open-contacts: Contacts tab (6 contacts: 3 imported, 3 video leads)
- import-csv: a 2-row sample CSV is imported live (Import CSV button text is hard to read on the dark button in the app)
- filter-by-source: Imported / Video leads / Everyone
- search: types "chen"
- download-csv: Download CSV pressed

## 9 publish-email (~26 s) PARTIAL
- open-email: Publish > Email, the four steps on one page
- step-1-connect: cursor on the MailerLite token box (nothing typed)
- step-2-who: audience buttons (Everyone, Imported, Video leads, Landing pages) pointed at
- step-3-link: the video link box
- step-4-add: "Add them to MailerLite" is disabled ("Connect your MailerLite account first"); only pointed at. Connecting and adding contacts is NOT shown: the QA account has no key

## 10 leads-table (~63 s) PARTIAL
- open-leads: Publish > Share & Leads, scrolls to the Leads table
- totals-and-chart: Total leads KPI and leads-per-day chart
- filter-by-form: form chips
- filter-by-status: status chips (Any / New / Contacted ...)
- sort-by-score: Score header pressed three times
- search-leads: types "riley"
- set-status: first lead set to Contacted
- add-a-tag: tag "webinar" added
- write-a-note: a note is typed and saved
- merge-repeats: logged as failed (nothing shown): the "Merge repeat sign-ups" switch only appears when someone signed up twice on one form; the sample has none. Nothing shown; do not narrate it
- download-buttons: Download CSV and Download Excel pressed (local files)
- Note: the recorder adds the sign-in token to the leads request (see README); without it the app lists 0 leads for this account.

## 11 personal-links (~39 s) OK
- open-personal-links: Personal links card under the publish card
- create-links: "Create a link for each contact" creates 3 links (Sam Patel, Jamie Lee, Alex Rivera)
- copy-a-link: Copy link on the first row
- edit-a-link: Edit opens the fields, one is changed, Save changes
- new-address: New link pressed twice (first press asks "Sure? Old link stops")
- turn-off: Turn off on the first link (then it offers Turn on)

## 12 alert-preferences (~48 s) PARTIAL
- open-alerts: Analytics > Alerts, history then the Preferences card
- alert-and-push-per-type: Alert and Push boxes per type (New leads, Retarget, Video activity); the Push boxes are greyed until push is on for the device
- push-needs-a-device: help card: turn push on for this device first
- quiet-hours: Enable quiet hours, From/Until times and time zone (Europe/London)
- thresholds: High-interest threshold and Hot-prospect score changed
- digest: Digest set to Weekly
- save-preferences: Save preferences pressed ("Saved.")
- push-switch: Browser push notifications box at the bottom, NOT switched on (this headless browser says notifications are blocked)
- test-notification: not shown: the "Send test notification" button only exists once push is on, so it is only explained. Preferences are restored right after this chapter
