# Evidence: spend release, resume for every batch, 200-row limit

Local rig, not live. Real Chromium (Chrome) against a locally built Next app and the real host code (Vite dev server serving the working tree), the real Postmill backend and frontend build with patch 0149, and these stand-ins (all disclosed):

* a fake host shell and fake sign-in (no real Clerk), a local PostgREST-like stand-in over a throwaway Postgres for the spend ledger, throwaway signing keys, no real keys anywhere;
* a MuAPI mock (`mock-gen`) instead of the real provider, an OpenAI stub, DNS-only shims for the `.test` hostnames;
* the daily cap of the rig is 4.5 USD and each approval reserves up to 2 USD; a 5-row Hybrid batch really costs 0.10 USD in the mock;
* rendered videos are not kept (no mp4 in this folder);
* the legacy `pm-<hash>` batch shape with the old bridge meta exists only in the OpenHiggsBolt unit tests; the browser run seeds the old shape of the stored record (no `renderAll`, no `approved`) in the SmartVideo AI host rig.

## 1. Daily cap (logs `cap-before.log`, `cap-after.log`, `cap-overspend.log`)

* Before (old token endpoint, no release): ledger 2.00 after batch 1 and stays 2.00 when it ends, 4.00 after batch 2; at batch 3 Hybrid is disabled with "Daily spend limit reached. Try again tomorrow or contact support." although only 0.20 USD was really spent (`cap-before-3-dialog.jpg`, `cap-before-3-end.jpg`).
* After (new endpoint): ledger 0.10, 0.20, 0.30, 0.40 after batches 1 to 4; all four ran with one provider request each (`cap-after-1-end.jpg`, `cap-after-4-end.jpg`). The database held `bridge:<id>` entries marked released and `bridge:<id>:settled` entries for the returned part.
* Over-spend still refused: three approvals opened and never used reserve 2.40 and 4.40, the third is refused `daily_cap` because 4.40 + 2 > 4.5 (`cap-overspend-3-dialog.jpg`).

## 2. Resume and Render next (log `t2.log`)

Two stored unfinished batches: A in the old record shape (no `renderAll`, no `approved`, rows 3 to 5 not rendered), B in the new shape (newest, rows 4 and 5 not rendered). Persistent browser profile, so the stored files survive the reload as in a real browser.

* After a reload B resumes by itself; A shows "Resume (3 left)" and the hint that it lines up behind the running batch (`T2-1-after-reload.jpg`). Pressing Resume shows "Waiting for the other batch to finish, then this one carries on." with Cancel waiting (`T2-2-queued.jpg`). A then runs by itself, both finish (`T2-3-phase1-done.jpg`).
* Rows rendering at the same time, sampled every 0.4 s from the stored records: at most 1 (104 samples). Uploads after the reload: B rows 4 and 5, A rows 3, 4 and 5, no path twice, nothing of the rows that were already done.
* Phase 2: B resumes alone; on A (old shape) "Render next 1" renders only row 3 (`T2-6-render-next-1.jpg`); A becomes `renderAll=false`, and after another reload nothing renders by itself and Render next is still offered (`T2-8-reload-no-autorun.jpg`). Uploads: B rows 4, 5 and A row 3 only, no duplicates.
* Note on an earlier run: a first run in a non-persistent browser profile lost the stored video files on reload and so re-rendered "done" rows; that was the rig, not the code (a persistent profile fixes it, and the unit specs cover the same path).

## 3. Row limit (log `t3.log`)

* 201-row CSV, video output: the dialog says "Your file has 201 rows. Personalized video batches are limited to 200 rows. Split the file into smaller files and run them one after another.", shows no Create button, and 0 project saves were sent (`T3-1-201-refused.jpg`). The only bridge-token request was the dialog-open handshake (Free mode, no approval, no spend).
* Same file, static output: upstream's own sentence "Bulk Create is limited to 200 data rows." (`T3-2-201-static.jpg`).
* 200-row CSV, video output: accepted, "Create 200 projects" (`T3-3-200-ready.jpg`); with rendering set to 0 exactly 200 projects were saved and nothing rendered (`T3-4-200-projects-created.jpg`).

## Not proven here

Real SmartVideo GO AI (Next + Clerk) browser run, the legacy `pm-` records in a browser, live MuAPI, live spend ledger. The 15 non-English texts of the new row-limit message are machine translations that need a native review.
