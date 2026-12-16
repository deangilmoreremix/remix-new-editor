# Real-browser check of the Personalization modal

`scripts/check-modal-browser.mts` drives the REAL `DemoPersonalizeProvider` and modal in headless Chromium, from Simple Mode (find the business, pick a service, apply the plan, preview) into Advanced Editing and back. Only the network is faked: `/api/personalization/*` answers from a saved worker output (a plumber fixture site's crawl) and remote images answer with generated pictures.

```bash
bash scripts/build-modal-browser-check.sh     # about 2 minutes: bundles the modal and the app's style sheet
npx tsx scripts/check-modal-browser.mts       # 26 checks; screens go to docs/personalization/evidence/modal-browser/
```

The browser comes from `/opt/pw-browsers/chromium` (override with `PW_CHROMIUM`) because the repo's Playwright version differs from the preinstalled browser.

Last run (this repo, this branch): 26 of 26 checks passed, 0 page errors. This is a browser run on fixture data: it does not read a real website, spend credits, use a signed-in account or touch the live worker. The same script runs in OpenHiggsBolt with the same result.
