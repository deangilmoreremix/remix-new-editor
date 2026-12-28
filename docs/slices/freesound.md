# Freesound provider: BLOCKED (not built)

Read on 2026-12-16 via WebFetch (the fetch tool returns excerpts from a small model; quotes below are as returned, not independently diffed against the page).

## What was read
Source: https://freesound.org/help/tos_api/
- "Use of the API is for interaction with your application only. Do not make full copies of the database."
- "Unless otherwise agreed with Freesound, the license is temporary and may be withdrawn by Freesound at any time." / "API use is discretionary and we may cancel your use on notice to you."
- "Terms for commercial use of the API will be negotiated on a case by case basis with UPF, including limits regarding the volume of use of the Platform."
- "You will be provided with one Access Key per Application." / "The Access Keys are our property and may be revoked if you share them with any third party"
- Section 4 "You will not facilitate or enable others to:" ... (d) "Use, copy, distribute or modify the API or Content in any "service bureau" or "timesharing" business to end users that are not logged on to the Platform with valid user credentials and live session;" (h) "Sublicense the API for use by a third party, e.g. by creating an Application that functions substantially the same as the Freesound APIs and offer it for use by third parties." (f) no robots, spiders or scraping.
- "The number of Freesound API calls you will be permitted to make during any given period may be limited."

Source: https://freesound.org/docs/api/authentication.html
- "You should get a different API key for every application you develop." Token auth needs only an API credential; OAuth2 resources are marked "OAuth2 required" in the resources page.

Source: https://freesound.org/docs/api/resources_apiv2.html
- Sound instance has `license` ("The Creative Commons license under which the sound is available to you"), `username`, `url`, `name`, and `previews` (preview-hq-mp3, preview-lq-mp3, plus ogg).
- Download Sound: "It requires OAuth2 authentication".

## What remains unknown or problematic
- Attribution: the API terms page does not address it (only "in accordance with the applicable Content license/s").
- Previews/downloads: the API terms page does not say whether an app may play previews to its users.
- Commercial use: the terms say commercial API use is negotiated case by case. smartvid.app is a commercial product, so a BYOK client inside it is not clearly covered by a free key.
- Serving users: clause 4(d) limits delivery to end users who are not logged on to Freesound; a BYOK key helps but the "one Access Key per Application" wording (the app, not each end user, registers) is unresolved.
- Not read: the CC licence help pages and docs/api overview were not separately verified.

## Decision
Blocked. Per the slice rule, no provider was built. Needed: written confirmation from Freesound (UPF) that a commercial editor may let users with their own keys search and preview sounds, or a decision that users must log in with Freesound OAuth2.
