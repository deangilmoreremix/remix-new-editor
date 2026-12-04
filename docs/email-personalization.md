# Email personalization (merge-tag links)

Send ONE video link in an email campaign; the email provider fills in each recipient's details when it sends, and the
watch page personalizes the video from those details. No per-recipient rendering, no provider keys stored in the app.

```
https://<watch-host>/v/<id>?c=*|UNIQID|*&firstName=*|FNAME|*&company=*|COMPANY|*&utm_source=email&utm_medium=email&utm_campaign=spring
```

## Where it lives

| Surface | What you get |
| --- | --- |
| Editor → Share panel → Email | provider picker, copyable link, email snippet (poster image or button), "before you send" checks, recipient list upload |
| Personalization modal → Email tab (both this repo and OpenHiggsBolt) | provider picker + link for the `{{tokens}}` used in the generated text, per-lead CSV |

Code: `src/lib/editor/personalize/emailMergeLink.js` + `emailProviders.json` (catalogue), `src/lib/editor/publish/shareEmailBridge.js`
(Share-panel wiring, kept out of the protected `TimelineEditorPage.jsx`), `src/lib/editor/publish/publishClient.js` (recipient CSV,
save/lookup), `src/pages/WatchPage.jsx` (reads the query).

## Providers

`emailProviders.json` has 101 providers: 15 checked against vendor docs, 86 imported from the upstream editor and marked `unverified`
(shown under "More providers (not checked)" in the picker, ISC attribution in `THIRD_PARTY_NOTICES.md`). Each entry is
`{ key, label, open, close, fields, tags?, custom, recipientId?, unverified? }`; a token without a built-in field becomes a custom field
named by `custom` ({ case: upper | lower | snake | as-is, prefix, suffix }), and the panel tells the sender to create that field.
Users can also define their own provider ("Custom"), saved in the browser.

The same JSON is kept byte-identical in OpenHiggsBolt (`src/shared/personalization/emailProviders.json`). After editing, copy it over and run:

```bash
node scripts/check-email-providers-sync.mjs ../OpenHiggsBolt
```

## Privacy defaults

- `email` / `phone` are left out of the link unless the sender opts in (they would sit in plain sight and travel with forwarded links).
- Image tokens can't be merge tags and are skipped.
- A merge tag the provider did not replace (preview, forwarded to a non-subscriber) is ignored by the player, never printed.
- The recipient id (`?c=`) is used for per-recipient analytics and lookup; both are skipped under Do-Not-Track / GPC / consent off.

## Recipient lookup (`?c=`)

Optional: the owner uploads a CSV (first column = the recipient id exactly as the provider emits it, other columns = token names).
`save_video_recipients` sanitizes it (name-like keys only, no email/phone, values capped at 200 chars, max 2000 rows per call) into
`video_campaign_recipients`; the player calls the public `video_recipient_values(video, recipient)` for ONE row. The link can then carry only
`?c=<id tag>` and no personal values.

Risk: a provider with sequential ids (e.g. AWeber) makes ids enumerable one at a time. Only name-like details are ever stored or returned,
and the feature is opt-in per link.

### `?p=` vs `?c=` — when to use which

| | `?p=<id>` (stored personal link) | `?c=<id>` (merge-tag campaign) |
| --- | --- | --- |
| Made by | the app, one link per contact (`video_personalizations`, `get_personalization`) | you paste ONE link; the provider fills the tags |
| Use when | you have the contact in the app and want a unique, revocable link | you send from an email tool and the provider owns the list |
| Values | stored server-side | in the query (`firstName=*|FNAME|*`) or looked up from the id |

Both are supported; a link with `?p=` never uses the `?c=` lookup.

## Database migration

`supabase/migrations/20261130000000_video_recipients.sql` creates `video_campaign_recipients` and three functions
(`save_video_recipients`, `clear_video_recipients`, `video_recipient_values`). The table is named `video_campaign_recipients` because
the live Supabase project already has an unrelated `public.video_recipients` table (per-recipient link tokens: `token`, `variables`,
`clerk_user_id`); a same-named `create table if not exists` would be skipped silently and the functions would then fail.

Apply like any migration (`supabase db push`, or paste into the SQL editor). Check first:

```sql
select to_regclass('public.video_campaign_recipients');   -- expect NULL before applying
```

Verification done: the asserting tests in `supabase/tests/55_recipients_assertions.sql` pass on a throwaway local Postgres
(`supabase/tests/run-assertions.sh`); read-only checks against the live project found no clashing table or function names.
The migration has NOT been applied to the live project from this PR.

Only recipient lists / `?c=` lookup need it; campaign links with the values in the link work without it.

## Live-test checklist (needs your provider account)

For each provider you use:

1. In the Share panel pick the provider, copy the link, add it to a test campaign.
2. Send the test to yourself and open the link from the email.
3. The name/company render (not the raw tag). Open the same link outside the email: no raw tag shows.
4. With a recipient list uploaded: the link with only `?c=` shows the right name, and views appear per recipient in the Share panel.
5. Unchecked (imported) providers: also confirm the tag syntax against the provider's docs.

## OpenHiggsBolt

OpenHiggsBolt has the Email tab but no public watch page. Point its "Video link" at a video published from this editor (the player here
reads the token params), or set `NEXT_PUBLIC_PERSONALIZED_VIDEO_BASE_URL` to prefill it.
