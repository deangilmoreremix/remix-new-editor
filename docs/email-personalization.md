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

`emailProviders.json` has 99 providers: 15 checked by hand against vendor docs, 24 more verified against the vendor's own documentation
(`source: "vendor-docs"`, each with a `docUrl`), and 60 imported from the upstream editor and still marked `unverified` because no usable
public docs were found (shown under "More providers (not checked)" in the picker, ISC attribution in `THIRD_PARTY_NOTICES.md`). Two imported
providers (Mad Mimi, Leanplum) were dropped because they are discontinued. Each entry is
`{ key, label, open, close, fields, tags?, custom, recipientId?, unverified?, source?, docUrl? }`; a token without a built-in field becomes a custom field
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

**Status: applied to the production Supabase project on 2026-12-10** as migration `20261210125511 video_recipients` (the file's own
timestamp sorts before versions already applied there, so it was applied through the Supabase MCP `apply_migration`, not `db push`).
For any other database, apply it like any migration (`supabase db push`, or paste into the SQL editor), checking first:

```sql
select to_regclass('public.video_campaign_recipients');   -- expect NULL before applying, the table name after
```

Verification:
- The asserting tests in `supabase/tests/55_recipients_assertions.sql` pass on a throwaway local Postgres (`supabase/tests/run-assertions.sh`).
- Production, read-only after applying: row-level security on, two owner policies (read, delete), anon/authenticated hold only SELECT and DELETE
  on the table (no direct INSERT/UPDATE), the four functions exist, `video_recipient_values` returns null for unknown ids, and the unrelated
  `public.video_recipients` table is untouched.
- Production, behaviour test inside one transaction that was rolled back (no rows left behind): the owner saved a list and contact keys
  (`email`, `phone`, `Mobile`) and nested values were dropped; a row with only contact data and a row with an invalid id were skipped; the public lookup
  returned only `firstName` and `company`; unknown ids, unpublished videos and malformed video ids returned null; a non-owner or signed-out `save`
  and a non-owner `clear` raised `not_found`; a direct INSERT as `anon` was denied; the owner's `clear` removed the rows.
- Supabase's security advisor lists `save_video_recipients`, `clear_video_recipients` and `video_recipient_values` as `anon`-executable
  `SECURITY DEFINER` functions. That is intended: the lookup must be public for the watch page, and save/clear check the video's owner inside.

Not covered: the browser path (Share panel upload, then opening a `?c=` link) has not been run against production data.

### Rollback

Only needed if the feature must be removed. It touches the new objects only, never `public.video_recipients`:

```sql
drop function if exists public.video_recipient_values(text, text);
drop function if exists public.clear_video_recipients(text);
drop function if exists public.save_video_recipients(text, jsonb, boolean);
drop function if exists public.sanitize_recipient_details(jsonb);
drop table if exists public.video_campaign_recipients;
```

Rolling back loses the saved recipient lists; links that carry their values in the URL keep working.

Only recipient lists / `?c=` lookup need it; campaign links with the values in the link work without it.

## Live-test checklist (needs your provider account)

For each provider you use:

1. In the Share panel pick the provider, copy the link, add it to a test campaign.
2. Send the test to yourself and open the link from the email.
3. The name/company render (not the raw tag). Open the same link outside the email: no raw tag shows.
4. With a recipient list uploaded: the link with only `?c=` shows the right name, and views appear per recipient in the Share panel.
5. Unchecked (imported) providers: also confirm the tag syntax against the provider's docs.
6. Vendor-docs providers were verified from documentation only, not by a live send. A real test send is still the final proof.

### What has and has not been live-tested

No test email has been sent through any provider. All 15 hand-checked and all 24 vendor-docs providers are verified against the vendor's documentation only, and the other 60 are unchecked imports. An attempt to send test emails through Kit and MailerLite on 2026-12-11 did not complete: the Kit test was left as an unsent draft (since deleted) and MailerLite refused to add a recipient because its account was in the wrong status. Anyone using a provider should run the checklist above with their own account before a real campaign.

## OpenHiggsBolt

OpenHiggsBolt has the Email tab but no public watch page. Point its "Video link" at a video published from this editor (the player here
reads the token params), or set `NEXT_PUBLIC_PERSONALIZED_VIDEO_BASE_URL` to prefill it.

## Decisions

- **OpenHiggsBolt has no watch page of its own (final).** Its Email links point at a video published from remix-new-editor, or at
  `NEXT_PUBLIC_PERSONALIZED_VIDEO_BASE_URL`. Revisit only if OpenHiggsBolt gets its own published-video store and player.
- **No shared package (final).** The provider catalogue and link builder stay as two copies, guarded by
  `scripts/check-email-providers-sync.mjs`. Revisit only if a separate repo for shared code is created.
