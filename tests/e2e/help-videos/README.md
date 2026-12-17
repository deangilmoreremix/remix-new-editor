# Help videos recorder

Records 12 help clips of the SmartVideo Timeline Editor on production with the QA account. Work dir: `HELPVIDS_DIR` (default
`/tmp/claude-0/s/047907950628/scratchpad/helpvids`); it holds `state.json` (QA login, never commit) and everything generated.

    node tests/e2e/help-videos/setup.mjs      # publishes "Help Video Demo", imports sample contacts, 7 viewing sessions, 3 leads -> setup.json
    node tests/e2e/help-videos/record.mjs     # all 12 chapters; CHAPTERS=id1,id2 limits them
    node tests/e2e/help-videos/cleanup.mjs    # restores alert preferences, deletes leads/links/notifications/analytics, unpublishes and deletes the project

Output: `out/clips/NN-<id>.mp4`, `out/chapters.json`, `out/steps.json`, `out/failures/` (screenshots of failed steps), `out/downloads/`.
Narration timing: put `narration/durations.json` ({chapter: {step: seconds}}) in the work dir; each step is held that long + 0.5 s (else 900 ms).
Run only one recorder at a time. The recorder never presses Create follow-up, Publish to social, Send, Connect, Generate or push; see `lib.mjs` (REFUSE).
Production finding: the owner Leads list is requested with the anonymous key (the functions client misses the sign-in token), so the app shows 0 leads; the recorder re-sends that one request with the page's own token (`installLeadListAuth`).
See STEPS.md for the step names and what each shows.

## Batch 2: silent clips

`setup2.mjs` makes a browser-local demo project and saves its login and IndexedDB to `world2.json`; `record2.mjs` films 13 chapters with captions only (`captions.json`, hold times from `hold.mjs`, no audio); `cleanup2.mjs` deletes the uploads the run made and the local files. Publish with `SILENT=1 TIMELINE_DEMO_DIR=<dir>/out2 node scripts/timeline-demo/publish-clips.mjs`. Same rules as above: no generation, no send, no key typed.
