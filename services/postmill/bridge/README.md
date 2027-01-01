# SmartVideo <-> Postmill rendering bridge

Lets the ORIGINAL upstream Bulk Create dialog (`vendor/postmill/.../designer/bulk-create-dialog.tsx`) produce **personalized
videos** through the SmartVideo renderer instead of static PNGs. No second wizard: the dialog's own spreadsheet upload and
column-mapping UI is reused, and a new `Output: Static PNG (original) | Personalized video (SmartVideo)` selector chooses the path.
PNG output is untouched (it still posts to `/media/designs/bulk-create`). Video output never calls that endpoint: it hands the
mapped rows to the host window over `postMessage`, and the host renders them with its existing in-browser engine.

```
Postmill (iframe / popup)                              Host app (smartvid.app | go.smartvid.app)
  Bulk Create dialog ── hello ───────────────────────▶  verifier ─▶ issueToken (host backend, Ed25519)
  bulk-video/client.ts ◀─────────────── capabilities ──  masters, fields, aspects, modes, spendAuthorization, token
                       ── start-batch (+token) ───────▶  runner ─▶ buildFactoryProjects ─▶ createBulkRenderQueue
                       ◀── progress / row-done / error ─  (one render at a time) exportPersonalizedVideo ─▶ upload
                       ── cancel | retry-row (+token) ─▶
```

## Messages

Envelope: `{ v:1, type, appId:'smartvid'|'go', batchId, nonce, expiresAt(ms, <= 60 s ahead), token?, payload }`.

| type | direction | payload |
| --- | --- | --- |
| `hello` | Postmill -> host | `{client, protocol:1}`; no token |
| `capabilities` | host -> Postmill | `{token, tokenExpiresAt, aspectRatios, modes, fields, masters, maxRows, spendAuthorization?, features?}` (`features`: `status`, `retry-all`; a host without it is an older host and the dialog hides what needs it) |
| `start-batch` | Postmill -> host | `{masterId, mode:'free'\|'hybrid'\|'full', aspectRatios, fieldMap, rows}` (rows already keyed by video field) |
| `progress` | host -> Postmill | `{state, counts, current?}` |
| `row-done` | host -> Postmill | `{rowIndex, aspect\|null, status:'done'\|'failed'\|'invalid'\|'cancelled', label, error?, issues?, delivery?}` |
| `channels.request` | Postmill -> host | `{reason:'load'\|'refresh'}`. AG-01. **Tokenless** (nothing is rendered or spent); the origin allow-list, envelope, expiry and replay checks still apply, and a host answers at most 6 a minute per origin, sharing one MuAPI read between concurrent requests. |
| `channels.snapshot` | host -> Postmill | `{status:'ok'\|'empty'\|'no_key'\|'rate_limited'\|'provider_error'\|'unauthorized', accounts:[{id, platform, name?, usable}] (max 200), ignored, fetchedAt}`. Ids, platforms and names only: never a key, URL or organisation. The Postmill frontend posts it to its own backend (`POST /smartvideo/channels/sync`, patch 0008); only `ok` / `empty` change the stored channels. |
| `cancel` / `status` | Postmill -> host | `{}` (token required). `status` is the dialog's liveness poll: the host answers `progress`, or `error unknown-batch` if it no longer knows the batch. |
| `retry-row` | Postmill -> host | `{rowIndex, aspect?}` or `{all:true}` (token required). Retries `failed` **and `cancelled`** rows only (finished rows are never re-rendered); `{all:true}` needs the `retry-all` feature. Answers `error nothing-to-retry` / `busy` / `unknown-batch`. |
| `error` | host -> Postmill | `{code, message, fatal}` |

## Security model (host side, `verifier.ts` + `token.ts`)

1. `event.origin` must be in the exact-origin allow-list of the message's `appId` (no wildcards, `null`, or non-https except loopback).
2. Envelope shape, direction, expiry (<= 60 s), nonce/batch formats, then the **content guard**: no API keys or secrets (by key name
   and by value shape), no functions/symbols/accessors/class instances, no `__proto__`, no URL whose scheme is not allowed
   (Postmill -> host: `https` only; host -> Postmill: `https` and `blob`). Credentials in URL query strings are refused too.
3. Everything except `hello` needs the short-lived scoped token (compact JWT, same shape as the broker's handoff JWT): Ed25519
   (public key on the page, private key on the host backend) or HS256 (server/tests only). Bound to appId, batchId, the Postmill
   origin and scopes (`render`, `generate`); lifetime hard-capped at 15 min; header `alg` is never trusted.
4. Replay: every accepted nonce is remembered until it would have expired; the cache fails closed when full.
5. Spend: `hybrid`/`full` need the `generate` scope **and** a `spend` claim in the verified token **and** a host `generate` hook.
   The spend authorization can never come from the message. Without all three the batch is refused before anything renders.
   The token endpoints add `generate` + `spend` only with `POSTMILL_BRIDGE_PAID_GENERATION=1` and both ceilings (`POSTMILL_BRIDGE_MAX_JOBS`,
   `POSTMILL_BRIDGE_MAX_SPEND_USD`), clamping the person's request to them (`src/spendPolicy.ts`); the ceilings are per batch, there is no per-account
   running total. A refused paid start ends as a finished empty batch with the error code (`spend-not-authorized`, `generation-unavailable`,
   `generation-failed`), so the dialog never hangs. The host `generate` hook is `bulkGeneration.ts` (see `docs/postmill/BULK_VIDEO_FACTORY.md`).

## Result delivery (`row-done.payload.delivery`)

* `uploaded` (preferred): the host uploaded the MP4 through its existing storage (`uploadPersonalizationAsset`, durable https URL)
  and sends only that URL. This is the only form Postmill can open. `downloadUrl` (optional, https, same origin as `url`) is a URL the
  storage serves as an attachment; the runner derives it for clean Supabase public-object URLs (`?download=<name>`), and the dialog
  uses it as a plain "Download" link (cross-origin `<a download>` is ignored by browsers, and a script fetch is blocked by Postmill's
  CSP `connect-src` and needs CORS, so neither is assumed). Without it the dialog tries a CORS fetch into a blob and, if the browser
  blocks that, says so and keeps "Open video".
* `blob-url` (fallback, no uploader): a `blob:` URL created in the host window. Blob URLs are origin-scoped, so Postmill shows the
  row as rendered but cannot fetch it; the file stays in the host window. File bytes are never sent over `postMessage`.

## Host restarts (`unknown-batch`)

While a batch runs the client polls `status` (every 4 s). If the host window was reloaded and does not know the batch it answers
`unknown-batch`: the dialog shows "Reconnecting to SmartVideo..." for 20 s (a host that resumes the SAME batch id answers `progress`
and the dialog re-attaches by itself), then "The SmartVideo window restarted; this batch is no longer running there." with
"Start a new batch". No answer at all for 45 s ends the same way. Finished rows keep their links.

## Host wiring

```ts
import { startHostBridge } from '<repo>/services/postmill/bridge/src/hostAdapters';
const stop = startHostBridge({
  verifier: { apps: { smartvid: { origins: ['https://postmill.smartvid.app'], key: { alg: 'EdDSA', publicKey: BRIDGE_PUBLIC_JWK } } } },
  issueToken: (req) => fetch('/api/postmill-bridge-token', { method: 'POST', body: JSON.stringify(req) }).then((r) => r.json()),
  masters: [{ id: 'default', label: 'Current project' }],
  resolveMaster: async (id) => loadMasterInputProps(id),
  getApiKey: () => currentUserKey(), // storage upload only; never sent over the bridge
});
```

`services/postmill/bridge/src/hostAdapters.ts` is the ONLY file that differs between remix-new-editor and OpenHiggsBolt (import
prefix). The token-minting backend endpoint (`issueToken`) and the Postmill-side host-origin env var
`NEXT_PUBLIC_SMARTVIDEO_BRIDGE_HOSTS` are deployment work, not part of this module.

## Tests and the patch

```
npx vitest run --config services/postmill/bridge/vitest.config.mjs   # from the repo root (root configs exclude services/postmill)
node services/postmill/bridge/scripts/patchSync.mjs                  # after editing protocol.ts / client.ts / videoOptions.ts
```

`patches/0002-smartvideo-bulk-create-video-output.patch` edits the dialog and CREATES `bulk-video/{protocol,client,videoOptions}.ts`
as byte copies of `src/` (a test fails on drift). `apply-patches.sh` applies it with the other patches to a copy of the snapshot.
