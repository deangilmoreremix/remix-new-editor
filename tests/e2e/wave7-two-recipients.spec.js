// tests/e2e/wave7-two-recipients.spec.js
//
// Finalization Task 02: two DIFFERENT businesses go through the real Personalization Modal -> Smart Speech window (real Piper voice, Whisper "Verify timing")
// -> Add (captions + on-screen items timed to the spoken words) -> branded MP4. Each MP4 is then measured by scripts/speech-live/sync-measure.mjs:
// Whisper word times of the exported audio vs the first frame where each item shows (and OCR of which text it is), no text of the other recipient anywhere
// (OCR of a frame per second and the transcript), audio and video stream lengths, and the paid-request check run on the requests captured in this same test.
//   W3_SPEC=wave7-two APP=http://127.0.0.1:3281 NODE_USE_ENV_PROXY=1 node scripts/speech-live/run-locked.mjs <owner> npx playwright test -c playwright.w3.config.js
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { disableTours, watchNetwork, expectNoPaid, run, warmDevServer } from './smart-speech-helpers.js';

const APP = process.env.APP || 'http://127.0.0.1:3281';
const OUT = process.env.SS_OUT || path.join(process.cwd(), 'docs/evidence/smart-speech/wave7-sync');
const LANG_DIR = process.env.OCR_LANG_DIR || '/tmp/c2/lang';
const RENDER_MIN = Number(process.env.SS_RENDER_MIN || 20);
test.setTimeout(90 * 60 * 1000);

const PEOPLE = {
  A: { id: 'A', first: 'Sarah', business: 'Brightside Dental', headline: 'Smile brighter today', offer: 'Free whitening kit', cta: 'Book online today' },
  B: { id: 'B', first: 'Marcus', business: 'Redwood Roofing', headline: 'Stronger roofs always', offer: 'Free roof inspection', cta: 'Call us tomorrow' },
};
const lineFor = (p) => `Hi ${p.first}, welcome to ${p.business}. ${p.headline}. Enjoy a ${p.offer.toLowerCase()}. ${p.cta}.`;

async function openModalToStep3(page, root, btn, p) {
  await page.goto(`${APP}/?dev#/image`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.btn-personalize', { timeout: 180000 });
  for (let attempt = 1; ; attempt++) {
    await page.waitForLoadState('load').catch(() => {});
    await page.waitForTimeout(3000);
    await page.locator('.btn-personalize').first().click({ timeout: 60000 }).catch(() => {});
    if (await page.getByText('STEP 1', { exact: false }).first().waitFor({ timeout: 45000 }).then(() => true).catch(() => false)) break;
    if (attempt >= 6) throw new Error('the Personalization Modal did not open');
  }
  await root.locator('#guided-business-name-step1').fill(p.business, { timeout: 60000 });
  await btn(/^continue/i).click();
  await btn(/^continue/i).waitFor({ timeout: 30000 });
  await btn(/^continue/i).click();
  await root.locator('#guided-headline').fill(p.headline, { timeout: 60000 });
  await root.locator('#guided-offer').fill(p.offer, { timeout: 30000 });
  await root.locator('#guided-cta').fill(p.cta, { timeout: 30000 });
  // the layout that shows the headline, the offer and the call to action (the layers the offer/CTA cues are for)
  const thumb = root.locator('[data-testid="layout-thumb-special-offer"]');
  if (await thumb.count()) await thumb.first().click({ timeout: 30000 });
  await root.locator('[data-testid="free-content-toggle"]').waitFor({ timeout: 60000 });
}

async function one(browser, context, net, p, note) {
  const page = await context.newPage();
  const dialogs = [];
  page.on('dialog', (d) => { dialogs.push(d.message()); d.accept(); });
  page.on('pageerror', (e) => note(`${p.id} pageerror`, String(e).slice(0, 160)));
  const root = page.locator('#remix-personalization-root');
  const btn = (re) => root.getByRole('button', { name: re }).first();
  await openModalToStep3(page, root, btn, p);
  await root.locator('[data-testid="free-content-toggle"]').click();
  await root.locator('[data-testid="fc-script"]').fill(lineFor(p));
  await root.locator('[data-testid="fc-speak-script"]').click();
  const modal = page.locator('.speech-modal');
  await modal.waitFor({ timeout: 30000 });
  await modal.locator('[data-provider="piper"]').click();
  await modal.locator('[data-k="text"]').fill(lineFor(p));
  await modal.locator('[data-act="preview"]').click();
  for (const t0 = Date.now(); !(await modal.locator('[data-fit-status]').count());) {
    const errs = await modal.locator('.speech-modal__errors li:not(.is-busy)').allTextContents().catch(() => []);
    if (errs.length) throw new Error('Smart Speech reported: ' + errs.join(' | '));
    if (Date.now() - t0 > 15 * 60 * 1000) throw new Error('generation did not finish');
    await page.waitForTimeout(2000);
  }
  await modal.locator('[data-act="verify"]').click();
  await expect(modal.locator('[data-timing-label][data-verified="true"]')).toBeVisible({ timeout: 6 * 60 * 1000 });
  note(`${p.id} timing`, await modal.locator('[data-timing-label]').innerText());
  await modal.locator('[data-fit="cueSec"]').selectOption('5');
  // a line a little longer than the room asks "Press Add again to add it anyway; nothing is cut off" (and the quality check may ask once): answer each (cut-off name, room, quality check), up to 4 presses
  for (let i = 0; i < 4; i++) {
    await modal.locator('[data-act="add"]').click();
    if (await modal.waitFor({ state: 'detached', timeout: 20000 }).then(() => true).catch(() => false)) break;
    note(`${p.id} Add asked again`, (await modal.locator('.speech-modal__errors').innerText().catch(() => '')).slice(0, 160));
  }
  await modal.waitFor({ state: 'detached', timeout: 60000 }).catch(() => {});
  const status = await root.locator('[data-testid="fc-speak-status"]').innerText({ timeout: 30000 });
  note(`${p.id} status after Add`, status);
  expect(status).toMatch(/now appear when spoken/);
  const planned = {};
  for (const m of status.matchAll(/(logo|business name|headline|offer|cta|call to action) at ([\d.]+) s/gi)) planned[m[1].toLowerCase()] = Number(m[2]);
  note(`${p.id} planned cue times`, planned);
  await btn(/^continue/i).click();
  await btn(/approve this personalization/i).waitFor({ timeout: 120000 });
  await root.locator('#guided-fps').selectOption('24').catch(() => {});
  await root.locator('#guided-duration').fill('12').catch(() => {});
  await btn(/approve this personalization/i).click();
  await root.locator('[data-testid="guided-rights-confirm"] input').click({ timeout: 60000 });
  const dl = page.waitForEvent('download', { timeout: RENDER_MIN * 60 * 1000 });
  await btn(/render branded video/i).click({ timeout: 60000 });
  const gate = page.getByText('Look at these before rendering');
  if (await gate.waitFor({ timeout: 15000 }).then(() => true).catch(() => false)) {
    await page.getByLabel(/I have read these and want to render anyway/i).check({ timeout: 10000 });
    await page.getByRole('button', { name: /render anyway/i }).click({ timeout: 10000 });
  }
  const file = path.join(OUT, `recipient-${p.id}.mp4`);
  await (await dl).saveAs(file);
  await page.close();
  return { file, planned, status };
}

test('two recipients, two businesses: speech, visuals, captions and cue timing measured in the exported MP4s', async ({ browser }) => {
  fs.mkdirSync(OUT, { recursive: true });
  const log = [];
  const note = (k, v) => { log.push({ t: new Date().toISOString(), k, v }); console.log(`[w7] ${k}`, typeof v === 'string' ? v : JSON.stringify(v ?? '')); };
  const context = await browser.newContext({ viewport: { width: 1500, height: 1000 }, acceptDownloads: true });
  await disableTours(context);
  await warmDevServer(context, APP);
  const net = watchNetwork(context);
  const results = {};
  for (const id of ['A', 'B']) {
    const p = PEOPLE[id], other = PEOPLE[id === 'A' ? 'B' : 'A'];
    const r = await one(browser, context, net, p, note);
    const spec = {
      items: [
        { label: 'headline', word: p.headline.split(' ')[0], text: p.headline, plannedSec: r.planned.headline },
        { label: 'offer', word: p.offer.split(' ')[0], text: p.offer, plannedSec: r.planned.offer },
        { label: 'cta', word: p.cta.split(' ')[0], text: p.cta, plannedSec: r.planned.cta ?? r.planned['call to action'] },
      ],
      forbidden: [other.first, other.business, other.headline, other.offer, other.cta],
      spoken: [p.first, ...p.business.split(' '), ...p.offer.split(' ')],
    };
    const specFile = path.join(OUT, `spec-${id}.json`); fs.writeFileSync(specFile, JSON.stringify(spec, null, 2));
    const m = run('node', ['scripts/speech-live/sync-measure.mjs', r.file, specFile, path.join(OUT, `measure-${id}`), LANG_DIR]);
    note(`${id} measured`, m.replace(/\s+/g, ' ').slice(0, 900));
    results[id] = JSON.parse(fs.readFileSync(path.join(OUT, `measure-${id}`, 'measure.json'), 'utf8'));
    results[id].planned = r.planned; results[id].statusAfterAdd = r.status;
  }
  const verdict = expectNoPaid(net); // same test as the generations; fails on an empty capture or any paid endpoint
  note('paid-request check', { captured: verdict.total, hosts: verdict.hosts, paid: verdict.paid });
  fs.writeFileSync(path.join(OUT, 'wave7-two-recipients-results.json'), JSON.stringify({ people: PEOPLE, results, paid: verdict, log }, null, 2));
  for (const id of ['A', 'B']) {
    const r = results[id];
    expect(r.leaks, `${id}: nothing of the other recipient in the video or the transcript`).toEqual([]);
    expect(r.missingSpoken, `${id}: the speech has this recipient's name, business and offer`).toEqual([]);
    expect(r.avDriftSec, `${id}: audio and video stream lengths`).toBeLessThanOrEqual(0.1);
    for (const it of r.items) {
      expect(it.heardSec, `${id} ${it.label}: Whisper heard the word`).not.toBeNull();
      expect(it.shownAfter, `${id} ${it.label}: this recipient's text is on screen after the cue`).toBe(true);
      expect(Math.abs(it.offsetSec), `${id} ${it.label}: first visible frame within 0.7 s of the spoken word`).toBeLessThanOrEqual(0.7);
    }
  }
});
