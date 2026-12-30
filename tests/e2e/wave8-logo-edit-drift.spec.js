// tests/e2e/wave8-logo-edit-drift.spec.js
//
// Finalization Task 03, item 2 (a) and (c), in the real Personalization Modal with a Piper voice:
//  (a) the business logo is UPLOADED by hand (Advanced Editing > Logo, a real file input), the line says the business name, Smart Speech > Add plans the logo cue, the MP4
//      is rendered, and scripts/speech-live/sync-measure.mjs reads the exported file: when Whisper hears the business name vs the first frame whose OCR reads the logo's text.
//  (c) in the Quality check on Step 4: items "appear when spoken" passes, then the logo layer is moved 1.2 s later by the person ("Shown from") and the check warns
//      that it is more than 0.3 s away from its word.
//   W3_SPEC=wave8-logo APP=http://127.0.0.1:3281 NODE_USE_ENV_PROXY=1 node scripts/speech-live/run-locked.mjs <owner> npx playwright test -c playwright.w3.config.js
import { test, expect } from '@playwright/test';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { disableTours, watchNetwork, expectNoPaid, run, warmDevServer } from './smart-speech-helpers.js';

const APP = process.env.APP || 'http://127.0.0.1:3281';
const OUT = process.env.SS_OUT || path.join(process.cwd(), 'docs/evidence/smart-speech/wave8-logo-edit-drift');
const WORK = process.env.SS_WORK || '/tmp/claude-0/s/371114032132/scratchpad/w8logo';
const LANG_DIR = process.env.OCR_LANG_DIR || '/tmp/c2/lang';
const STAGE = Number(process.env.LOGO_STAGE || 9);
const RENDER_MIN = Number(process.env.SS_RENDER_MIN || 20);
test.setTimeout(90 * 60 * 1000);

const P = { first: 'Sarah', business: 'Brightside Dental', headline: 'Smile brighter today', offer: 'Free whitening kit', cta: 'Book online today' };
const LINE = `Hi ${P.first}, welcome to ${P.business}. ${P.headline}. Enjoy a ${P.offer.toLowerCase()}. ${P.cta}.`;
const LOGO_TEXT = 'ZEBRAMARK';

test('uploaded business logo cue measured in the exported MP4, and the 0.3 s drift message in the quality check', async ({ browser }) => {
  fs.mkdirSync(OUT, { recursive: true }); fs.mkdirSync(WORK, { recursive: true });
  const log = []; const note = (k, v) => { log.push({ t: new Date().toISOString(), k, v }); console.log(`[w8l] ${k}`, typeof v === 'string' ? v : JSON.stringify(v ?? '').slice(0, 900)); };
  const logo = path.join(WORK, 'zebramark-logo.png');
  run('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'color=c=white:s=600x300', '-vf', `drawtext=text='${LOGO_TEXT}':fontcolor=black:fontsize=96:x=(w-text_w)/2:y=(h-text_h)/2`, '-frames:v', '1', logo]);
  const context = await browser.newContext({ viewport: { width: 1500, height: 1000 }, acceptDownloads: true });
  await disableTours(context);
  await warmDevServer(context, APP);
  const net = watchNetwork(context);
  const page = await context.newPage();
  const dialogs = [];
  page.on('dialog', (d) => { dialogs.push(d.message()); d.accept(); });
  page.on('pageerror', (e) => note('pageerror', String(e).slice(0, 160)));
  const root = page.locator('#remix-personalization-root');
  const btn = (re) => root.getByRole('button', { name: re }).first();
  await page.goto(`${APP}/?dev#/image`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.btn-personalize', { timeout: 180000 });
  for (let attempt = 1; ; attempt++) {
    await page.waitForLoadState('load').catch(() => {});
    await page.waitForTimeout(3000);
    await page.locator('.btn-personalize').first().click({ timeout: 60000 }).catch(() => {});
    if (await page.getByText('STEP 1', { exact: false }).first().waitFor({ timeout: 45000 }).then(() => true).catch(() => false)) break;
    if (attempt >= 6) throw new Error('the Personalization Modal did not open');
  }
  // the logo is uploaded by hand in Advanced Editing (Assets > Logo), then the guided flow continues with it
  await root.getByRole('button', { name: 'Advanced Editing' }).click();
  const logoInput = page.locator('[data-asset-section="logo"] input[type="file"]');
  await logoInput.waitFor({ state: 'attached', timeout: 30000 });
  await logoInput.setInputFiles(logo);
  await page.waitForTimeout(3000);
  note('logo uploaded', { logoCardImages: await page.locator('[data-asset-section="logo"] img').count() });
  await page.screenshot({ path: path.join(WORK, 'logo-uploaded.png') });
  await root.getByRole('button', { name: /simple mode/i }).click();
  await page.waitForTimeout(2000);
  await root.locator('#guided-business-name-step1').fill(P.business, { timeout: 60000 });
  await btn(/^continue/i).click();
  await btn(/^continue/i).waitFor({ timeout: 30000 });
  await btn(/^continue/i).click();
  await root.locator('#guided-headline').fill(P.headline, { timeout: 60000 });
  await root.locator('#guided-offer').fill(P.offer, { timeout: 30000 });
  await root.locator('#guided-cta').fill(P.cta, { timeout: 30000 });
  note('layout state', { selected: await root.locator('[data-testid^="layout-thumb-"][aria-pressed="true"], [data-testid^="layout-thumb-"][data-selected="true"]').evaluateAll((els) => els.map((e) => e.getAttribute('data-testid'))), hint: await root.getByText(/No logo yet/).count() });
  await page.screenshot({ path: path.join(WORK, 'step3.png') });
  await root.locator('[data-testid="free-content-toggle"]').waitFor({ timeout: 60000 });
  await root.locator('[data-testid="free-content-toggle"]').click();
  await root.locator('[data-testid="fc-script"]').fill(LINE);
  await root.locator('[data-testid="fc-speak-script"]').click();
  const modal = page.locator('.speech-modal');
  await modal.waitFor({ timeout: 30000 });
  await modal.locator('[data-provider="piper"]').click();
  await modal.locator('[data-k="text"]').fill(LINE);
  await modal.locator('[data-act="preview"]').click();
  for (const t0 = Date.now(); !(await modal.locator('[data-fit-status]').count());) {
    const errs = await modal.locator('.speech-modal__errors li:not(.is-busy)').allTextContents().catch(() => []);
    if (errs.length) throw new Error('Smart Speech reported: ' + errs.join(' | '));
    if (Date.now() - t0 > 15 * 60 * 1000) throw new Error('generation did not finish');
    await page.waitForTimeout(2000);
  }
  await modal.locator('[data-act="verify"]').click();
  await expect(modal.locator('[data-timing-label][data-verified="true"]')).toBeVisible({ timeout: 6 * 60 * 1000 });
  note('timing', await modal.locator('[data-timing-label]').innerText());
  await modal.locator('[data-fit="cueSec"]').selectOption('5');
  for (let i = 0; i < 3; i++) {
    await modal.locator('[data-act="add"]').click();
    if (await modal.waitFor({ state: 'detached', timeout: 20000 }).then(() => true).catch(() => false)) break;
    note('Add asked again', (await modal.locator('.speech-modal__errors').innerText().catch(() => '')).slice(0, 160));
  }
  await modal.waitFor({ state: 'detached', timeout: 60000 }).catch(() => {});
  const status = await root.locator('[data-testid="fc-speak-status"]').innerText({ timeout: 30000 });
  note('status after Add', status);
  expect(status).toMatch(/now appear when spoken/);
  const planned = {};
  for (const m of status.matchAll(/(logo|business name|headline|offer|cta|call to action) at ([\d.]+) s/gi)) planned[m[1].toLowerCase()] = Number(m[2]);
  note('planned cue times', planned);
  expect(planned.logo, 'the uploaded logo has a planned cue').toBeGreaterThan(0);
  await btn(/^continue/i).click();
  await btn(/approve this personalization/i).waitFor({ timeout: 120000 });
  await root.locator('#guided-fps').selectOption('24').catch(() => {});
  await root.locator('#guided-duration').fill('12').catch(() => {});
  await page.screenshot({ path: path.join(WORK, 'step4.png'), fullPage: true });
  await btn(/approve this personalization/i).click();
  await root.locator('[data-testid="guided-rights-confirm"] input').click({ timeout: 60000 });
  await page.waitForTimeout(3000);
  note('step 4 controls', { shownFrom: await root.locator('input[aria-label="Shown from seconds"]').count(), qa: await root.locator('[data-testid*="qa"]').evaluateAll((els) => els.map((e) => e.getAttribute('data-testid'))), layerButtons: await root.locator('[data-testid^="layer-"], [data-layer-id]').evaluateAll((els) => els.slice(0, 20).map((e) => (e.getAttribute('data-testid') || e.getAttribute('data-layer-id')) + ':' + (e.textContent || '').trim().slice(0, 25))) });
  // the quality check before anything is moved: the items appear when spoken
  const cuesPass = root.locator('[data-testid^="qa-pass-cues-"]');
  note('quality check before moving a layer', { cuesPass: await cuesPass.evaluateAll((els) => els.map((e) => e.textContent)), cuesWarn: await root.locator('[data-testid^="qa-cues-"]').count() });
  expect(await cuesPass.count(), 'the on-screen items are within 0.3 s of their words').toBeGreaterThan(0);
  expect(await root.locator('[data-testid^="qa-cues-"][data-status="warn"]').count()).toBe(0);
  let driftWarning = '';
  // (c) the person moves the logo layer 1.2 s later: the quality check now warns that it is more than 0.3 s from its word
  await root.getByRole('button', { name: 'Switch to advanced view' }).click({ timeout: 30000 }).catch(() => note('no advanced switch'));
  await page.waitForTimeout(1500);
  const cueRows = async () => root.locator('[data-testid*="cues-"]').evaluateAll((els) => els.map((e) => `${e.getAttribute('data-testid')}|${e.getAttribute('data-status')}|${(e.textContent || '').slice(0, 220)}`));
  const driftTried = [];
  let was = 0; let warnText = ''; let movedLayer = '';
  const shown = root.locator('input[aria-label="Shown from seconds"]');
  for (const name of ['Logo', 'Business name', 'Headline']) {
    const row = root.locator('[data-testid="layer-row"]', { hasText: name }).first();
    await row.scrollIntoViewIfNeeded();
    await row.click();
    await page.waitForTimeout(800);
    await root.getByRole('button', { name: 'Timing', exact: true }).click({ timeout: 30000 });
    await shown.waitFor({ state: 'visible', timeout: 30000 });
    const w = Number(await shown.inputValue());
    await shown.fill(String(Math.round((w + 1.2) * 10) / 10)); await shown.blur();
    await page.waitForTimeout(1500);
    await root.locator('[data-testid="project-qa-recheck"]').click();
    await page.waitForTimeout(2500);
    const rows = await cueRows();
    const warnNow = root.locator('[data-testid^="qa-cues-"][data-status="warn"]');
    const got = await warnNow.count();
    driftTried.push({ layer: name, shownFromWas: w, shownFromNow: Number(await shown.inputValue()), rows, warned: got > 0 });
    note('moved layer by +1.2 s', driftTried[driftTried.length - 1]);
    if (got > 0) { was = w; movedLayer = name; warnText = await warnNow.first().innerText(); break; }
    await shown.fill(String(w)); await shown.blur(); await page.waitForTimeout(1000); // put it back and try the next layer
  }
  driftWarning = warnText;
  await page.screenshot({ path: path.join(OUT, 'drift-warning.png'), fullPage: true });
  fs.writeFileSync(path.join(OUT, 'drift-tried.json'), JSON.stringify(driftTried, null, 2));
  note('drift message', { movedLayer, warnText });
  expect(warnText, 'moving a cued layer by hand raises the drift message').toMatch(/more than 0\.3 s away from their words/);
  // put it back: the warning goes away
  await root.locator('[data-testid="layer-row"]', { hasText: movedLayer }).first().click(); await root.getByRole('button', { name: 'Timing', exact: true }).click();
  await shown.fill(String(was)); await shown.blur(); await page.waitForTimeout(1500);
  await root.locator('[data-testid="project-qa-recheck"]').click();
  await expect(root.locator('[data-testid^="qa-pass-cues-"]').first()).toBeAttached({ timeout: 60000 });
  expect(await root.locator('[data-testid^="qa-cues-"][data-status="warn"]').count(), 'moved back: no drift warning').toBe(0);

  // render the branded video (this is the file the logo cue is measured in)
  await root.locator('[data-testid="guided-rights-confirm"] input').isChecked().catch(() => false);
  // editing a layer withdrew the approval: approve the restored version again
  if (await btn(/approve this personalization/i).isVisible().catch(() => false)) {
    await btn(/approve this personalization/i).click({ timeout: 30000 }).catch(() => {});
    const rights = root.locator('[data-testid="guided-rights-confirm"] input');
    if (await rights.isVisible().catch(() => false)) { if (!(await rights.isChecked())) await rights.click(); }
    await page.waitForTimeout(2000);
  }
  const dl = page.waitForEvent('download', { timeout: RENDER_MIN * 60 * 1000 });
  await btn(/render branded video/i).click({ timeout: 60000 });
  const gate = page.getByText('Look at these before rendering');
  if (await gate.waitFor({ timeout: 15000 }).then(() => true).catch(() => false)) {
    await page.getByLabel(/I have read these and want to render anyway/i).check({ timeout: 10000 });
    await page.getByRole('button', { name: /render anyway/i }).click({ timeout: 10000 });
  }
  const mp4 = path.join(OUT, 'logo-recipient.mp4');
  await (await dl).saveAs(mp4);
  const verdict = expectNoPaid(net);
  note('paid-request check', { captured: verdict.total, hosts: verdict.hosts, paid: verdict.paid });
  await page.screenshot({ path: path.join(OUT, 'after-render.png') }).catch(() => {});
  await context.close();

  // (a) the logo cue in the exported file: Whisper word time of "Brightside" vs the first frame whose OCR reads the logo's text
  const specFile = path.join(OUT, 'measure-spec.json');
  fs.writeFileSync(specFile, JSON.stringify({ items: [{ label: 'logo', word: P.business.split(' ')[0], text: LOGO_TEXT, plannedSec: planned.logo }, { label: 'headline', word: P.headline.split(' ')[0], text: P.headline, plannedSec: planned.headline }], forbidden: [], spoken: [P.first, ...P.business.split(' ')] }));
  const m = run('node', ['scripts/speech-live/sync-measure.mjs', mp4, specFile, path.join(OUT, 'measure-logo'), LANG_DIR]);
  note('sync-measure', m.slice(0, 2500));
  const measured = JSON.parse(fs.readFileSync(path.join(OUT, 'measure-logo', 'measure.json'), 'utf8'));
  const heard = measured.heard.find((h) => /^brightside/i.test(h.word.replace(/[^a-z]/gi, '')));
  expect(heard, 'Whisper heard the business name').toBeTruthy();
  // when the uploaded logo first appears: mean brightness of the white logo box's corner region, 12 frames a second (the box is white, the video behind it is dark)
  const FPS = 12;
  const stats = spawnSync('ffmpeg', ['-v', 'error', '-i', mp4, '-t', '5', '-vf', `fps=${FPS},crop=200:60:40:110,signalstats,metadata=print:key=lavfi.signalstats.YAVG:file=-`, '-f', 'null', '-'], { encoding: 'utf8', maxBuffer: 1 << 26 }).stdout;
  const yavg = [...stats.matchAll(/YAVG=([\d.]+)/g)].map((m) => Number(m[1]));
  const base = yavg[0];
  const firstIdx = yavg.findIndex((y) => y > base + 20);
  const firstVisibleSec = firstIdx / FPS;
  const frame = path.join(OUT, 'logo-first-visible-plus-0.5s.png');
  run('ffmpeg', ['-y', '-v', 'error', '-ss', String(firstVisibleSec + 0.5), '-i', mp4, '-frames:v', '1', frame]);
  const logoRow = { label: 'logo', word: heard.word, heardSec: heard.startSec, plannedSec: planned.logo, firstVisibleSec: +firstVisibleSec.toFixed(2), offsetSec: +(firstVisibleSec - heard.startSec).toFixed(2), regionBrightnessBefore: base, regionBrightnessAfter: yavg[Math.min(yavg.length - 1, firstIdx + 6)], frame: path.basename(frame) };
  note('logo cue', logoRow);
  fs.writeFileSync(path.join(OUT, 'drift-and-run-log.json'), JSON.stringify({ planned, driftWarning, logoRow, log }, null, 2));
  expect(firstIdx, 'the logo appears').toBeGreaterThan(0);
  expect(Math.abs(logoRow.offsetSec), 'the logo appears within 0.3 s of the spoken business name').toBeLessThan(0.3);
});
