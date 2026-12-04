# OpenGrab downloader: status against the master prompt

Last updated with the remix-new-editor adapter and UI. "Verified" means run for real; "tested" means automated tests only.

## remix-new-editor (this repo)

| Capability | State |
|---|---|
| Shared worker (`services/opengrab-worker`) on Beam | Built, deployed, verified with real downloads |
| Adapter routes `/api/media-download/*` (Express) | Built, tested (13 tests), verified against the real worker with a stand-in for sign-in |
| Feature flag `MEDIA_DOWNLOADER=opengrab` | Built; off by default, VidBee stays the downloader until it is set |
| Downloader UI in `/media-hub` (Quick Download, Clip, History) | Built, tested (16 tests); not yet seen in a browser against production |
| Add to Library (existing Content Library upload path) | Built, tested with test doubles |
| Real progress, cancel, retry, delete, refresh recovery | Built, tested; progress is polled |
| Per-user private jobs, signed links, private storage | Verified |
| Permission notice before download | Built (required tick box) |

## Not built (do not treat as working)

Playlist download, batch download, subtitles and caption import, thumbnail import, duplicate detection, storage quotas, SSE stream,
the DNS-rebinding/redirect egress proxy, "import into timeline/editor" actions in the studios, resumable uploads, browser-native extras
(waveforms, local thumbnails, notifications), OpenHiggsBolt integration, screenshots, VidBee removal.

## Known limits and decisions needed

- Supabase's project upload limit is about 50 MB, so downloads are capped at 48 MB until that limit is raised.
- Beam URLs change on every deploy. Solved with an address registry (`public.service_endpoints`): `scripts/beam-deploy-registered.mjs` registers each new address and the apps look it up at runtime, so a deploy needs no other change. See `docs/opengrab/DEPLOY.md`. (Beam's own stable address needs a workspace-wide token, which should not live on app servers.)
- YouTube and similar sites may refuse downloads from cloud servers; this is the same limit VidBee had.
- Audio clips can run a few seconds longer than requested.
- Sign-in verification (Supabase token check) was not exercised end to end: password sign-in is not enabled on the project, so the full real-token run still needs a real signed-in session.
