# Slice: Video response requests (Video Pages)

A visitor of a live Video Page records (or chooses) a short video reply; the page owner reviews it in the Leads tab.

## What was audited first, and reused

| Looked at | Finding | Decision |
|---|---|---|
| Leads tab (`src/components/landingPages/leadsPanel.js`) | Lists form leads, rule-based scoring, delivery settings. No video replies. | Added one card (`videoRepliesPanel.js`) and a one-line scoring flag; no second lead store. |
| `supabase/functions/lead-capture` | Public `pageId` branch: service role, live-window check, `rate_limit_check`. | Copied its pattern (same rate-limit RPC, same CORS style) in a new function; lead-capture is untouched. |
| "response / reply" in `src/lib/landingPages`, `src/lib/outreach` | Nothing for video replies (only e-mail auto-reply wording). | New. |
| Recorder (`src/lib/recorder/startRecorder.js`) | Tested `startMediaRecorder`, codec choice, OPFS/memory storage. Its bitrate is fixed at 32 Mbit/s (far over a 50 MB cap). | Reused it. Added one optional `recorderOptions` argument so a caller can lower bitrates; defaults unchanged. |
| editor config (`editor/config.jsx`) | Components are entries in `editorConfig.components`. | Added `VideoResponse` as its own component file plus 3 lines in `config.jsx` (import, category, entry). |
| Interactive-video work (other agent) | Not touched: `VideoPage.jsx` and the player are unchanged. | The component reads `?c=` from the URL itself instead of changing `handlers`. |

## Files

- `supabase/migrations/20261216120000_page_video_responses.sql` : table `landing_page_video_responses`, RLS, grants.
- `supabase/functions/video-response/index.ts` and `logic.ts` : the only way in, plus the owner's sign / delete.
- `src/lib/landingPages/videoResponse.js` : limits, take check, upload, owner helpers.
- `src/lib/landingPages/editor/videoResponse.jsx` : the editor component "Video response request" (category "Visitor replies").
- `src/components/landingPages/videoRepliesPanel.js` : owner list; `leadsPanel.js` mounts it and flags replied leads.
- `src/lib/landingPages/leadScoring.js` : new rule type `video_reply` ("Sent a video reply").
- `styles/page-editor.css` : `.pk-vr-*` rules. `src/data/askKb/video-pages.json` : guide lines.
- Tests: `src/test/video-response-logic.test.js`, `src/lib/landingPages/__tests__/videoResponse.test.jsx`, `.../videoRepliesPanel.test.js`, `tests/e2e/video-response.spec.js` (+ `playwright.video-response.config.js`, `tests/e2e/fixtures/videoResponseHarness.jsx`), `tests/sql/video_responses.scratch.sql`.

## How it works

Visitor: sees the prompt and two buttons. "Record a video reply" is the first time the browser is asked for camera and microphone, and shows a preview only. Recording starts only on "Start recording". The take stops by itself at the page's limit (30 to 120 s). The visitor previews, can "Record again", optionally gives name and e-mail, **must tick the consent box** (the wording is stored with the reply), then sends. If permission is denied, no camera exists, or `MediaRecorder` is missing, a plain message appears and a file picker (WebM or MP4) is offered instead. The camera is released as soon as the take ends.

Upload: multipart POST to `/functions/v1/video-response`. The function (service role) checks, in order: JSON fields and consent; page exists and `landing_page_is_live(published, go_live_at, expires_at)` (local copy of the same rule only as fallback if the RPC fails); the page really contains a `VideoResponse` component (its `maxSeconds` is the cap, never above 120); mime allow-list **and** a magic-byte check of the file (WebM EBML header or MP4 `ftyp`); size at most 50 MiB; duration at most the page limit plus 3 s; rate limit (40 per page per hour, 4 per visitor per 15 min, via the existing `rate_limit_check`); the personal link id must belong to that page. It writes `<pageId>/<random>.webm|mp4` to the private bucket, then inserts the row; if the insert fails the file is removed again.

Owner: Leads tab shows "Video replies" (hidden: archived by default). Play and Download ask the function for a signed URL at the moment of the click (valid 120 s; the function first reads the row with the owner's own token, so RLS decides ownership). Mark seen/new, Archive, Delete (confirm; the function deletes the file first, then the row, and keeps the row if the file could not be deleted). Playing a new reply marks it seen.

Scoring: no new engine. A new rule type `video_reply` in the existing rule list; the Leads tab marks a lead with answer `Video reply = yes` when a reply shares its personal link or its e-mail, and the owner's rule awards the points.

## Migration and DOWN

Up: `supabase/migrations/20261216120000_page_video_responses.sql` (additive, idempotent; touches no existing object).

DOWN (exact):

```sql
drop table if exists public.landing_page_video_responses cascade;
```

Empty the bucket separately if the recordings must go as well (dropping the table does not delete files).

## Bucket the lead must create (not done: no storage access here)

Dashboard, Storage, New bucket:

- Name `page-video-responses`
- **Private** (Public bucket off)
- File size limit `52428800` (50 MiB)
- Allowed MIME types `video/webm`, `video/mp4`
- Do **not** add any storage policies (only the service role in the edge function touches it).

Then deploy: apply the migration first, then `supabase functions deploy video-response` (JWT verification stays on, the same as lead-capture; the page sends the anon key). Optional secret `VIDEO_RESPONSE_ALLOWED_ORIGINS`. Then run `npm run docs:studios` (the guide text changed).

## What was run, and what was not

Run (in this worktree):

- Scratch Postgres 16 with stub `landing_pages` / `landing_page_contacts` and `auth.jwt()`: up, behaviour, idempotent re-run, DOWN. Results: 6 of 6 bad rows rejected by constraints; owner sees 1 row; **anon without a token sees 0; anon with a foreign `sub` sees 0; another signed-in user sees 0**; INSERT denied for anon and authenticated; owner can set `status` but not other columns (denied); a stranger cannot delete, the owner can; deleting the page cascades its rows; deleting a contact nulls `contact_id`; after DOWN the table and its policies are gone. Script: `tests/sql/video_responses.scratch.sql`.
- Vitest (targeted): `video-response-logic` (16), `videoResponse.test.jsx` (10: a mocked MediaRecorder recording, auto-stop at the limit, record again, denied camera, unsupported browser, server error keeps the take, wrong file type, unreadable length, editor preview never opens the camera), `videoRepliesPanel.test.js` (11: list, filter, play via signed link on click only, download, archive, confirm-then-delete, failure keeps the row, scoring flag, Leads tab integration). Existing recorder, editor, lead-scoring, leads panel and lead-capture tests re-run and pass (652 + 16).
- Real Chromium (Chrome for Testing 158, `--use-fake-device-for-media-stream --use-fake-ui-for-media-stream`): the real component, bundled with esbuild, records 3 s, previews, needs consent, and POSTs a multipart body to the (stubbed) endpoint; the test checks page id, consent, duration 2.8 to 4.5 s, body larger than 5 KB and real WebM/MP4 magic bytes. `npx playwright test --config=playwright.video-response.config.js`.
- `npx eslint` on every changed file: 0 errors.

Not run:

- The edge function itself (no Deno, no deployed function, no live database or bucket). Its pure rules (`logic.ts`) are unit tested; `index.ts` was written but never executed or type-checked. The first real run is the lead's deploy.
- Nothing was uploaded to a real bucket; signed URLs and storage deletion are untested against Supabase.
- Full lint, full vitest, build and `docs:studios` (told not to).

## Gaps and honest limits

- Duration is reported by the browser; the server cannot read it from the file (WebM from MediaRecorder carries none). The real guards are the 50 MiB cap and the rate limits. A hostile client can lie about duration, not about size or type.
- Deleting a whole page deletes its reply rows (cascade) but **not the files** (storage cannot be cleaned from SQL safely). Needs a small cleanup job or a delete-page hook; not built.
- The rate-limit scope names `video-response` and `video-response-client` share the existing `rate_limits` table.
- No e-mail notification to the owner on a new reply, and no transcript; replies are only in the Leads tab.
- The page editor can only be tested in jsdom here; the component was not clicked through inside the live editor.
- Contact matching for scoring uses the personal link id or an e-mail typed by the visitor (unverified).
- iOS Safari records MP4; very old browsers fall back to the file picker.

## Unified with OpenHiggsBolt (20261229120000_unify_video_replies.sql)

Both apps now store a visitor's reply the same way: private bucket `page-video-responses`, table `landing_page_video_responses`, the `video-response` edge function (RNE) or the same table written by OHB's server (service role). New nullable columns: `submission_id` (retry key, unique per page), `message`, `attribution` (utm fields), `lead_id`, `review` (approved / rejected, NULL = pending). The older OHB bucket `page-responses` is read-only legacy: the owner can still get a signed link for it with `{ action: 'sign', pageId, leadId }` (ownership is decided by the database: the function calls `owns_landing_page(pageId)` on the caller's own token, so PostgREST verifies the signature; the function itself runs with verify_jwt off and trusts no claim; the path must sit in that page's own folder). Apply the migration before deploying the function.

### Which prospect replied (`attribution.contactId`)

A reply sent from a personal link (`/p/<pageId>?c=<contactId>`) is stored with `attribution = { "contactId": "<id>", ...utm fields }`, the same key the lead form keeps in `video_leads.source.contactId`. The id is set by the `video-response` function only after it checks that the contact belongs to that page (`landing_page_contacts`, same rule as `lead-capture`). A `c` that is missing, made up, or another page's contact is ignored: the reply is still stored, unattributed. A `contactId` / `leadId` key sent by the visitor inside `attribution` is dropped, so a reply cannot be attributed to a contact the server did not verify. `lead_id` stays NULL on this path: the lead form writes `video_leads` (through `lead-capture`), while `lead_id` references `landing_page_leads`, which only OpenHiggsBolt's server writes, and `lead-capture` does not return a lead id to the page. Tests: `src/test/video-response-attribution.test.js`. Redeploy needed: the `video-response` function only (no migration).
