/* global process, console, document */
// Records the Retarget demo as five scenes, one clip per scene plus one full cut:
//   01-attach          publish a real video with Retarget on and map its sections to interests
//   02-alert-level     choose when Retarget alerts you (High-interest threshold)
//   03-viewer          a signed-out viewer watches the whole video
//   04-stats           Analytics Overview, Engagement and the Retarget tab
//   05-alert-audience  the high-interest alert, then the Audience tab
// Usage: node tests/e2e/retarget-demo/record.mjs [workdir]   (see README.md; run signin.mjs first, cleanup.mjs after)
import fs from 'node:fs';
import { encodeAll } from './encode.mjs';
import { launch, sleep, caption, glide, wheel, openPanel, createRecorder } from './lib.mjs';
import { workDir, VIDEO, TITLE, SECTIONS, ALERT_THRESHOLD, sectionsText, durationSeconds } from './config.mjs';

const dir = workDir(process.argv[2]);
fs.mkdirSync(dir, { recursive: true });

// The real video that gets published (see config.mjs). Nothing is generated.
const clip = VIDEO;
if (!fs.existsSync(clip)) throw new Error(`Demo video not found: ${clip} (set RETARGET_DEMO_VIDEO)`);
const clipSeconds = durationSeconds(clip);
const out = `${dir}/out`;
fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out, { recursive: true });

const browser = await launch();

const { results, scenes, runScene } = createRecorder({ browser, dir, out });

// Published & analytics -> open the video (its tabs are Overview / Analytics / Audience / Retarget / Notifications ...), then go to `tab`.
// The card's primary button reads "Analytics", or "Retarget" once there are alerts to act on, so it is matched by class, not by name.
const CARD_OPEN = 'button.prj-primary';
async function openVideo(page, tab = 'Analytics') {
  await glide(page, page.getByText('Published & analytics', { exact: true }));
  await sleep(3000);
  await glide(page, page.locator(CARD_OPEN));
  await sleep(2500);
  await glide(page, page.getByText(tab, { exact: true }));
  await sleep(2500);
}


let watchUrl = null;

const abort = async (why) => {
  results.aborted = why;
  console.log(JSON.stringify(results, null, 1));
  console.log('\nStopped early. Run cleanup.mjs to restore the alert threshold and delete the test project.');
  await browser.close();
  process.exit(2);
};

// ---------------- 01 attach: publish with Retarget on, map sections ----------------
await runScene('01-attach', true, async (page, shot) => {
  await openPanel(page);
  await caption(page, 'Step 1 · Publish a video with Retarget turned on');
  await sleep(1800);
  await glide(page, page.getByText('Published & analytics', { exact: true }));
  await sleep(1500);
  await glide(page, page.getByText('Add a video from elsewhere', { exact: true }));
  await sleep(1200);
  await glide(page, page.getByLabel('Title', { exact: true }));
  await page.getByLabel('Title', { exact: true }).pressSequentially(TITLE, { delay: 55 });
  await sleep(500);
  await page.getByLabel('Video file').setInputFiles(clip);
  await sleep(900);
  await glide(page, page.getByLabel('Sections'));
  await page.getByLabel('Sections').pressSequentially(sectionsText(), { delay: 22 });
  await sleep(1200);
  await caption(page, 'Sections tie parts of the video to interests Retarget can follow');
  await sleep(1800);
  await glide(page, page.getByRole('button', { name: 'Publish with Retarget' }));
  await page.getByText(/Published with Retarget on/).first().waitFor({ timeout: 90000 });
  await caption(page, 'Published with Retarget on. The video now has a public link');
  await sleep(2500);
  watchUrl = await page.locator('a[href*="/watch/"]').first().getAttribute('href');
  results.watchUrl = watchUrl;
  await shot('published');
  await caption(page, 'Open the video’s Retarget tab');
  await glide(page, page.locator(CARD_OPEN));
  await sleep(2500);
  await glide(page, page.getByText('Retarget', { exact: true }));
  await sleep(2500);
  await caption(page, 'Map each section to an interest Retarget can follow');
  await wheel(page, 900);
  await sleep(1500);
  for (const [i, sec] of SECTIONS.entries()) {
    const inp = page.locator(`input[data-label="${i}"]`);
    await glide(page, inp, { pause: 250 });
    await inp.pressSequentially(sec.label, { delay: 55 });
    await page.locator(`select[data-type="${i}"]`).selectOption(sec.type);
    await sleep(500);
  }
  await sleep(800);
  await glide(page, page.locator('[data-save-map]'));
  await sleep(2500);
  await shot('mapped');
});
if (!watchUrl) await abort('scene 01 did not publish the video');
if (watchUrl.startsWith('/')) watchUrl = 'https://smartvid.app' + watchUrl;

// ---------------- 02 alert level: when should Retarget alert you? ----------------
// The threshold is an ACCOUNT-WIDE setting. The previous value is saved to prefs-before.json so cleanup.mjs can restore it.
const ok2 = await runScene('02-alert-level', true, async (page, shot) => {
  await openPanel(page);
  await caption(page, 'Step 2 · Choose when Retarget alerts you');
  await openVideo(page, 'Notifications');
  await sleep(500);
  const form = page.locator('form[data-prefs]');
  if (await form.locator('input[name=email]').isChecked()) throw new Error('"Email alerts" is ON for this account; refusing to continue (no email may be sent)');
  const thr = form.locator('input[name=threshold]');
  const before = await thr.inputValue();
  fs.writeFileSync(`${dir}/prefs-before.json`, JSON.stringify({ interest_threshold: Number(before) }));
  await caption(page, `High-interest threshold: alert when a viewer’s interest score reaches ${ALERT_THRESHOLD} (default ${before})`);
  await glide(page, thr);
  await thr.press('Control+a');
  await thr.pressSequentially(String(ALERT_THRESHOLD), { delay: 150 });
  await sleep(1200);
  await glide(page, form.locator('button[type=submit]'));
  await page.waitForFunction(() => /saved/i.test(document.querySelector('[data-prefs-msg]')?.textContent || ''), null, { timeout: 20000 });
  results.thresholdSaved = { before: Number(before), after: ALERT_THRESHOLD };
  await sleep(2500);
  await shot('saved');
});
if (!ok2) await abort('scene 02 could not save the alert threshold');

// ---------------- 03 viewer: a signed-out viewer watches ----------------
await runScene('03-viewer', false, async (page, shot) => {
  const events = [];
  page.on('response', (r) => { if (/video-events/.test(r.url())) events.push(r.status()); });
  await page.goto(watchUrl, { waitUntil: 'domcontentloaded' });
  await sleep(2500);
  await caption(page, 'Step 3 · A viewer opens the public link (no account needed)');
  await sleep(2500);
  await glide(page, page.getByRole('button', { name: 'Play video' }));
  await caption(page, 'Every play, watch and click is recorded for the owner');
  await sleep(Math.round((clipSeconds + 2.5) * 1000)); // the whole clip plays, then a short pause
  await shot('watched');
  // Stay on the page: the tracker ships the final watch time + completion on its normal 15s flush.
  try { await glide(page, page.getByText('What this page records', { exact: false }), { pause: 300 }); } catch { /* the disclosure is optional */ }
  await caption(page, 'The page is transparent about what it records');
  await sleep(17500);
  await shot('records');
  results.eventResponses = events;
});
await sleep(12000); // let the ingest function settle

// ---------------- 04 stats: Analytics + Retarget ----------------
await runScene('04-stats', true, async (page, shot) => {
  await openPanel(page);
  await caption(page, 'Step 4 · Back in the dashboard, the view shows up');
  await glide(page, page.getByText('Published & analytics', { exact: true }));
  await sleep(3500);
  await shot('panel');
  await glide(page, page.locator(CARD_OPEN));
  await sleep(2500);
  await glide(page, page.getByText('Analytics', { exact: true }));
  await sleep(3500);
  await caption(page, 'Overview: plays, unique viewers, completion, watch time');
  await wheel(page, 480);
  await sleep(2500);
  await shot('overview');
  await wheel(page, 480);
  await sleep(2000);
  await wheel(page, -960);
  await sleep(800);
  await caption(page, 'Engagement: where viewers stay');
  await glide(page, page.getByRole('button', { name: 'Engagement', exact: true }));
  await sleep(2500);
  await wheel(page, 480);
  await sleep(2500);
  await shot('engagement');
  await wheel(page, -480);
  await caption(page, 'Retarget: what this viewer was interested in');
  await glide(page, page.getByText('Retarget', { exact: true }));
  await sleep(3000);
  await shot('retarget');
  await wheel(page, 480);
  await sleep(2500);
});

// ---------------- 05 alert + audience ----------------
await runScene('05-alert-audience', true, async (page, shot) => {
  await openPanel(page);
  await caption(page, 'Step 5 · The viewing raised an alert');
  await openVideo(page, 'Notifications');
  const alert = page.getByText('High-interest viewers', { exact: true });
  // The alert is created on the viewer's final flush; if it is not listed yet, re-open the tab a few times.
  for (let i = 0; i < 4 && !(await alert.first().isVisible({ timeout: 4000 }).catch(() => false)); i += 1) {
    await page.getByText('Retarget', { exact: true }).filter({ visible: true }).first().click();
    await sleep(1500);
    await page.getByText('Notifications', { exact: true }).filter({ visible: true }).first().click();
  }
  await alert.first().waitFor({ timeout: 15000 });
  await caption(page, 'A high-interest alert with the viewer’s strongest interest and score');
  await sleep(3500);
  await shot('alert');
  await caption(page, 'Open the engagement view for this alert');
  await glide(page, page.getByRole('button', { name: 'View engagement' }));
  await page.getByText('Audience insights', { exact: true }).first().waitFor({ timeout: 20000 });
  await sleep(2500);
  await caption(page, 'Audience: viewer segments from the same viewing');
  await shot('audience');
  await wheel(page, 480);
  await sleep(2500);
  await caption(page, 'Interest in your topics: the sections mapped in Retarget');
  await shot('interests');
  await sleep(2500);
});

fs.writeFileSync(`${out}/results.json`, JSON.stringify(results, null, 1));
await browser.close();

// ---------------- Encode one clip per scene, then join them into the full cut (see encode.mjs) ----------------
const failed = scenes.filter((s) => !s.ok);
if (failed.length) {
  console.log(JSON.stringify(results, null, 1));
  console.log(`\nScenes failed: ${failed.map((s) => s.name).join(', ')}. No clips were encoded. Run cleanup.mjs.`);
  process.exit(1);
}
Object.assign(results, encodeAll(out));
fs.writeFileSync(`${out}/results.json`, JSON.stringify(results, null, 1));
console.log(JSON.stringify(results, null, 1));
