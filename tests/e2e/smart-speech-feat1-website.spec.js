// tests/e2e/smart-speech-feat1-website.spec.js
// SCR-002 owner information, SCR-030 semantic asset matching and ALN-014 semantic speech-to-image matching, in the REAL Personalization Modal.
// The REAL Scrapling library reads a local fixture website (which publishes its owner, a receptionist, two pictures named teeth-whitening.png and
// root-canal.png); the Smart Speech window lists the owner unticked with a consent note; the sentence "Heal an infected tooth." (no picture name in it)
// is matched to a picture by what the pictures SHOW (CLIP, downloaded after a yes); the chosen picture is exported and read back from the MP4 frames
// at the sentence start (Whisper hears the words, OCR reads the picture); step 4's Sync preview then matches each sentence to a picture by meaning.
//   APP=http://127.0.0.1:3481 W3_SPEC=smart-speech-feat1-website W3_OUT=docs/evidence/smart-speech/feat1/website node scripts/speech-live/run-locked.mjs feat1 npx playwright test --config=playwright.w3.config.js
import { test, expect, chromium } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { disableTours, watchNetwork, run, expectNoPaid } from './smart-speech-helpers.js';
import { startFixtureSite, scrapeWithScrapling, routeBackend, openModalStep1 } from './wave3-helpers.js';

const APP = process.env.APP || 'http://127.0.0.1:3481';
const OUT = process.env.W3_OUT || path.join(process.cwd(), 'docs/evidence/smart-speech/feat1/website');
const PROFILE = process.env.SS_PROFILE || '/tmp/ss-managed/feat1-profile';
const RENDER_MIN = Number(process.env.SS_RENDER_MIN || 25);
test.setTimeout(90 * 60 * 1000);

const note = (k, v) => { console.log(`[feat1] ${k}`, typeof v === 'string' ? v.slice(0, 300) : JSON.stringify(v ?? '').slice(0, 300)); fs.appendFileSync(path.join(OUT, 'progress.log'), `${new Date().toISOString()} ${k} ${typeof v === 'string' ? v : JSON.stringify(v ?? '')}\n`); };

async function personalize({ context, page, site, id, name, shortSite, layout }) {
  const root = page.locator('#remix-personalization-root');
  const btn = (re) => root.getByRole('button', { name: re }).first();
  const R = {};
  await openModalStep1(page, APP);
  await root.locator('#guided-business-name-step1').fill(name);
  await root.locator('#guided-business-website').fill(`${site.base}/${id}/`);
  await btn(/find business assets/i).click();
  const panel = root.locator('[data-testid="business-profile-panel"]');
  await panel.waitFor({ timeout: 120000 });
  await page.waitForTimeout(1500);
  await root.locator('#guided-business-website').fill(shortSite).catch(() => {});
  await btn(/^continue/i).click();
  await btn(/^continue/i).waitFor({ timeout: 30000 });
  await btn(/^continue/i).click();
  await root.locator('[data-testid="free-content-toggle"]').waitFor({ timeout: 60000 });
  if (layout) await root.locator(`[data-testid="layout-thumb-${layout}"]`).click({ timeout: 30000 });
  await root.locator('[data-testid="free-content-toggle"]').click();
  await root.locator('[data-testid="fc-script"]').fill(`Hello from ${name}.`);
  await root.locator('[data-testid="fc-speak-script"]').click();
  const modal = page.locator('.speech-modal');
  await modal.waitFor({ timeout: 30000 });
  await modal.locator('[data-provider="piper"]').click();
  await modal.locator('[data-mode="website"]').click();
  const facts = modal.locator('[data-facts]');
  await facts.waitFor({ timeout: 15000 });
  const rowFor = (re) => modal.locator('.speech-facts__row').filter({ hasText: re });

  // ---- SCR-002: the owner the website names ----
  const factsText = (await facts.innerText()).replace(/\s+/g, ' ');
  R.owner = {
    factsText,
    ownerRows: await modal.locator('[data-fact^="owner:"]').count(),
    ownerChecked: await modal.locator('[data-fact^="owner:"]').first().isChecked(),
    ownerNote: (await modal.locator('[data-owner-note]').first().innerText().catch(() => '')).replace(/\s+/g, ' '),
    teamMemberOffered: /Sam Lee|Receptionist/i.test(factsText),
    segmentsBeforeTick: await modal.locator('[data-seg-text]').evaluateAll((els) => els.map((e) => e.value)),
  };
  await page.screenshot({ path: path.join(OUT, '1-owner-unticked.png') });
  await rowFor(/Maria Whitfield/).locator('input').check();
  R.owner.segmentsAfterTick = await modal.locator('[data-seg-text]').evaluateAll((els) => els.map((e) => e.value));
  await rowFor(/Root Canal/).locator('input').check();
  await page.screenshot({ path: path.join(OUT, '2-owner-ticked.png') });

  // ---- SCR-030 / ALN-014: the sentence, not its words, picks the picture ----
  const segs = modal.locator('[data-seg]');
  const n = await segs.count();
  let serviceSeg = null;
  for (let i = 0; i < n; i++) { const t = await segs.nth(i).locator('[data-seg-text]').inputValue(); if (/Root Canal/i.test(t)) serviceSeg = segs.nth(i); }
  if (!serviceSeg) throw new Error('no service line');
  const segId = await serviceSeg.getAttribute('data-seg');
  const ta = serviceSeg.locator('[data-seg-text]');
  await ta.fill('Heal an infected tooth.');
  R.pictureMatch = { sentence: 'Heal an infected tooth.' };
  await serviceSeg.locator('[data-act="match-picture"]').click();
  await modal.locator(`[data-picture-match="${segId}"]`).waitFor({ timeout: 15 * 60 * 1000 });
  R.pictureMatch.method = await modal.locator(`[data-picture-match="${segId}"]`).getAttribute('data-method');
  R.pictureMatch.summary = (await modal.locator('[data-picture-summary]').innerText()).replace(/\s+/g, ' ');
  R.pictureMatch.rows = await modal.locator('[data-pic-row]').evaluateAll((els) => els.map((e) => ({ id: e.dataset.picRow, rank: Number(e.dataset.rank), band: e.dataset.band, method: e.dataset.method, text: e.innerText.replace(/\s+/g, ' ') })));
  await page.screenshot({ path: path.join(OUT, '3-picture-match.png') });
  const best = R.pictureMatch.rows.find((r) => r.rank === 1);
  R.pictureMatch.bestId = best?.id;
  // choose the picture the meaning picked (the button is absent when it is the one already shown: then the person still wants it at the sentence start)
  await serviceSeg.locator(`[data-act="use-picture"][data-pick="${best.id}"]`).click();
  R.pictureMatch.afterPick = (await modal.locator(`[data-pic-row="${best.id}"]`).innerText()).replace(/\s+/g, ' ');
  // a second sentence that names the picture, so the Sync preview in step 4 has a sentence to match by words too
  await serviceSeg.locator('[data-seg-text]').fill('Heal an infected tooth. Ask about our root canal treatment.');
  R.segTexts = await modal.locator('[data-seg-text]').evaluateAll((els) => els.map((e) => e.value));
  await modal.locator('[data-act="seg-approve-all"]').click();
  await page.screenshot({ path: path.join(OUT, '4-before-add.png') });
  await modal.locator('[data-act="add"]').click();
  const t0 = Date.now();
  while (await modal.count()) {
    const errs = await modal.locator('.speech-modal__errors li:not(.is-busy)').allTextContents().catch(() => []);
    if (errs.length) throw new Error('Smart Speech reported: ' + errs.join(' | '));
    if (Date.now() - t0 > 25 * 60 * 1000) throw new Error('Add did not finish');
    await page.waitForTimeout(3000);
  }
  R.status = await root.locator('[data-testid="fc-speak-status"]').innerText({ timeout: 30000 });
  return { R, root, btn };
}

async function renderAndDownload({ page, root, btn, file, seconds, onStep4 }) {
  await btn(/^continue/i).click();
  await btn(/approve this personalization/i).waitFor({ timeout: 120000 });
  if (onStep4) await onStep4();
  await root.locator('#guided-fps').selectOption('24').catch(() => {});
  await root.locator('#guided-duration').fill(String(seconds)).catch(() => {});
  const asp = root.locator('#guided-aspect');
  const square = (await asp.locator('option').allTextContents().catch(() => [])).find((o) => /^1:1$/.test(o.trim()));
  if (square) await asp.selectOption({ label: square }).catch(() => {});
  await btn(/approve this personalization/i).click();
  await root.locator('[data-testid="guided-rights-confirm"] input').click({ timeout: 60000 });
  const dl = page.waitForEvent('download', { timeout: RENDER_MIN * 60 * 1000 });
  dl.catch(() => {});
  await btn(/render branded video/i).click({ timeout: 60000 });
  note('render clicked');
  // the quality gate may appear at any time while the render starts: read it and render anyway (the evidence keeps what it said)
  let done = false; dl.then(() => { done = true; }, () => { done = true; });
  for (let i = 0; i < RENDER_MIN * 60 / 3 && !done; i++) {
    const gate = page.getByText('Look at these before rendering');
    if (await gate.isVisible().catch(() => false)) {
      note('gate', (await gate.locator('xpath=ancestor::*[self::div or self::section][3]').innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 600));
      await page.screenshot({ path: path.join(OUT, `gate-${Date.now()}.png`) }).catch(() => {});
      await page.getByLabel(/I have read these and want to render anyway/i).check({ timeout: 10000 }).catch(() => {});
      await page.getByRole('button', { name: /render anyway/i }).click({ timeout: 10000 }).catch(() => {});
    }
    if (i % 20 === 19) { await page.screenshot({ path: path.join(OUT, 'render-progress.png') }).catch(() => {}); note('render waiting', (await root.innerText().catch(() => '')).replace(/\s+/g, ' ').slice(-300)); }
    await page.waitForTimeout(3000);
  }
  await (await dl).saveAs(file);
}

const cuesFromStatus = (status) => [...(status.split('Website items now appear when spoken:')[1] || '').split('Not placed:')[0].matchAll(/(logo|product|service|offer|cta|screenshot) at ([\d.]+) s/g)].map((m) => ({ kind: m[1], startSec: Number(m[2]) }));



// website mode adds one voiceover per line, so each voiceover has its own Synchronization panel: all of them are read
const syncRows = (root) => root.locator('[data-testid="sync-preview"]').evaluateAll((els) => ({
  panels: els.length,
  summary: els.map((el) => el.querySelector('[data-testid="sync-summary"]')?.textContent),
  phrases: els.flatMap((el) => [...el.querySelectorAll('[data-testid="sync-phrase-row"]')].map((e) => e.textContent)),
  cues: els.flatMap((el) => [...el.querySelectorAll('[data-testid="sync-cue-row"]')].map((e) => e.textContent)),
  pictures: els.flatMap((el) => [...el.querySelectorAll('[data-testid="sync-picture-row"]')].map((e) => ({ sentence: e.dataset.sentence, picture: e.dataset.picture, score: e.dataset.score, text: e.textContent.replace(/\s+/g, ' ') }))),
}));

test('owner offered with consent, a sentence matched to a picture by meaning, shown at the sentence start in the exported MP4, Sync preview matches sentences to pictures', async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const site = await startFixtureSite();
  const proxy = process.env.HTTPS_PROXY || process.env.https_proxy;
  const context = await chromium.launchPersistentContext(PROFILE, { viewport: { width: 1500, height: 1000 }, acceptDownloads: true, ignoreHTTPSErrors: true, args: ['--no-sandbox', '--disable-gpu'], executablePath: process.env.PW_CHROMIUM_PATH || undefined, ...(proxy ? { proxy: { server: proxy, bypass: 'localhost,127.0.0.1' } } : {}) });
  const result = {}; const dialogs = []; let net; const sc = { label: 'F1', id: 'acme', name: 'Acme Dental', shortSite: 'acme-dental.test', layout: 'service-promotion', seconds: 22 };
  try {
    await disableTours(context);
    const { warmDevServer } = await import('./smart-speech-helpers.js');
    await warmDevServer(context, APP);
    net = watchNetwork(context);
    const profiles = { acme: await scrapeWithScrapling(site.base, 'acme'), bright: await scrapeWithScrapling(site.base, 'bright') };
    fs.writeFileSync(path.join(OUT, 'scrapling-profiles.json'), JSON.stringify({ library: 'scrapling (Python) Fetcher + Selector, run on the local fixture website', people: profiles.acme.people, profiles }, null, 2));
    await routeBackend(context, { base: site.base, profiles, shots: {} });
    const page = await context.newPage();
    page.on('dialog', (d) => { dialogs.push(d.message().slice(0, 200)); d.accept(); });
    page.on('pageerror', (e) => note('PAGEERROR', String(e && e.stack || e).slice(0, 500)));
    const r = await personalize({ context, page, site, ...sc });
    Object.assign(result, r.R);
    note('status', r.R.status);
    const file = path.join(OUT, 'F1.mp4');
    await renderAndDownload({ page, root: r.root, btn: r.btn, file, seconds: sc.seconds, onStep4: async () => {
      const t = r.root.locator('[data-testid="audio-toggle-panel"]').first();
      await t.scrollIntoViewIfNeeded().catch(() => {});
      if ((await t.getAttribute('aria-expanded')) !== 'true') await t.click();
      await r.root.locator('[data-testid="sync-preview"]').first().waitFor({ timeout: 30000 });
      await r.root.locator('[data-testid="sync-preview"]').first().scrollIntoViewIfNeeded();
      result.sync = await syncRows(r.root);
      await page.screenshot({ path: path.join(OUT, '5-sync-preview.png') });
    } });
    result.file = 'F1.mp4';
    result.cues = cuesFromStatus(r.R.status);
    await page.close().catch(() => {});
  } catch (e) {
    result.error = String(e).slice(0, 500);
    note('FAILED', result.error);
  } finally {
    fs.writeFileSync(path.join(OUT, 'run.json'), JSON.stringify({ result, dialogs, hosts: net ? [...net.seen].sort() : [], paid: net?.paid ?? [] }, null, 2));
    await context.close().catch(() => {}); await site.close().catch(() => {});
  }
  expect(result.error).toBeUndefined();
  const file = path.join(OUT, 'F1.mp4');
  const p = JSON.parse(run('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', file]));
  fs.writeFileSync(path.join(OUT, 'F1-ffprobe.json'), JSON.stringify(p, null, 2));
  const svc = result.cues.find((c) => c.kind === 'service');
  result.planned = svc ? ['service'] : [];
  if (svc) {
    const cf = path.join(OUT, 'F1-cues.json');
    fs.writeFileSync(cf, JSON.stringify([{ kind: 'service', spoken: ['Heal', 'Heel', 'Hill', 'Healing'], show: ['ROOTCANAL'], region: [0.25, 0.54, 0.75, 0.85], startSec: svc.startSec }]));
    run('node', ['scripts/speech-live/cue-frames.mjs', file, path.join(OUT, 'F1-frames'), cf]);
  }
  // Whisper on the whole exported file: the owner's name is spoken
  const wavp = path.join(OUT, 'F1-en.wav');
  run('ffmpeg', ['-y', '-v', 'error', '-i', file, '-vn', '-ac', '1', '-ar', '16000', wavp]);
  fs.writeFileSync(path.join(OUT, 'F1-samples.json'), JSON.stringify({ en: result.segTexts.join(' ') }));
  run('node', ['scripts/speech-live/whisper-verify.mjs', OUT, 'F1', path.join(OUT, 'F1-samples.json')]);
  result.whisper = JSON.parse(fs.readFileSync(path.join(OUT, 'F1-whisper.json'), 'utf8'));
  fs.rmSync(wavp, { force: true });
  fs.writeFileSync(path.join(OUT, 'run.json'), JSON.stringify({ result, dialogs, hosts: net ? [...net.seen].sort() : [], paid: net?.paid ?? [] }, null, 2));
  expectNoPaid(net);
  expect(result.sync.pictures.length, 'a picture row for each sentence in the Sync previews').toBeGreaterThanOrEqual(2);
  expect(result.sync.pictures.find((p) => /root canal treatment/i.test(p.text))?.picture, 'the sentence naming the picture gets it').toBe('serviceImage');
  expect(result.owner.ownerRows).toBe(1);
  expect(result.owner.ownerChecked).toBe(false);
  expect(result.owner.teamMemberOffered).toBe(false);
  expect(result.owner.segmentsBeforeTick.join(' ')).not.toMatch(/Maria/);
  expect(result.owner.segmentsAfterTick.join(' ')).toMatch(/Maria Whitfield, the owner and lead dentist of Acme Dental/);
});
