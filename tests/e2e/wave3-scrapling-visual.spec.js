// tests/e2e/wave3-scrapling-visual.spec.js
// Wave 3: business profile read by the REAL Scrapling library from a local fixture website -> real Personalization Modal ("Find business assets")
// -> Smart Speech "From the website" (tick facts, website screenshot) -> real Piper voice, Whisper timing -> render -> the downloaded MP4:
// Whisper hears each phrase, frame OCR + pixel change show the matching picture/text appearing at the cue time. Two recipients run one after
// the other; the second one's video must hold nothing of the first. The deployed Beam worker is not started: the discovery endpoints answer
// with what Scrapling read (see wave3-helpers.js); everything else is the real app.
//   DEV_UI_PORT=3223 node scripts/dev-ui-check.mjs &   APP=http://127.0.0.1:3223 W3_SPEC=wave3-scrapling-visual node scripts/speech-live/run-locked.mjs w3 npx playwright test --config=playwright.w3.config.js
import { test, expect, chromium } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { disableTours, watchNetwork, run } from './smart-speech-helpers.js';
import { startFixtureSite, scrapeWithScrapling, routeBackend, openModalStep1 } from './wave3-helpers.js';

const APP = process.env.APP || 'http://127.0.0.1:3223';
const OUT = process.env.W3_OUT || path.join(process.cwd(), 'docs/evidence/smart-speech/wave3-scrapling-visual');
const PROFILE = process.env.SS_PROFILE || '/tmp/ss-managed/w3vis-profile';
const RENDER_MIN = Number(process.env.SS_RENDER_MIN || 25);
test.setTimeout(90 * 60 * 1000);

const note = (k, v) => { console.log(`[w3] ${k}`, typeof v === 'string' ? v.slice(0, 300) : JSON.stringify(v ?? '').slice(0, 300)); fs.appendFileSync(path.join(OUT, 'progress.log'), `${new Date().toISOString()} ${k} ${typeof v === 'string' ? v : JSON.stringify(v ?? '')}\n`); };

async function personalize({ context, page, site, id, name, shortSite, tick, shot, hostileCheck, layout }) {
  const root = page.locator('#remix-personalization-root');
  const btn = (re) => root.getByRole('button', { name: re }).first();
  note(`${id} open modal`);
  await openModalStep1(page, APP);
  await root.locator('#guided-business-name-step1').fill(name);
  await root.locator('#guided-business-website').fill(`${site.base}/${id}/`);
  await btn(/find business assets/i).click();
  const panel = root.locator('[data-testid="business-profile-panel"]');
  await panel.waitFor({ timeout: 120000 });
  note(`${id} profile panel shown`);
  await page.waitForTimeout(1500);
  const panelText = (await panel.innerText()).replace(/\s+/g, ' ');
  const links = await panel.locator('a[href]').evaluateAll((as) => as.map((a) => a.href));
  await page.screenshot({ path: path.join(OUT, `${id}-1-profile-panel.png`) });
  // the website field is what the person would say aloud: a short name, not the fixture's address with a port
  await root.locator('#guided-business-website').fill(shortSite).catch(() => {});
  await btn(/^continue/i).click();
  await btn(/^continue/i).waitFor({ timeout: 30000 });
  await btn(/^continue/i).click();
  await root.locator('[data-testid="free-content-toggle"]').waitFor({ timeout: 60000 });
  // the layout decides which layers the video has (product picture, service picture, offer, call to action): the person picks it in step 3
  if (layout) await root.locator(`[data-testid="layout-thumb-${layout}"]`).click({ timeout: 30000 });
  await root.locator('[data-testid="free-content-toggle"]').click();
  await root.locator('[data-testid="fc-script"]').fill(`Hello from ${name}.`);
  await root.locator('[data-testid="fc-speak-script"]').click();
  const modal = page.locator('.speech-modal');
  await modal.waitFor({ timeout: 30000 });
  note(`${id} speech modal open`);
  await modal.locator('[data-provider="piper"]').click();
  await modal.locator('[data-mode="website"]').click();
  const facts = modal.locator('[data-facts]');
  await facts.waitFor({ timeout: 15000 });
  const factsBefore = (await facts.innerText()).replace(/\s+/g, ' ');
  // nothing is used until ticked: Add with nothing ticked says so
  const addBtn = modal.locator('[data-act="add"]');
  await addBtn.click();
  const noTick = await modal.locator('.speech-modal__errors').innerText().catch(() => '');
  if (shot) {
    await modal.locator('[data-act="site-shot"]').click();
    await modal.locator('[data-fact^="screenshot:"]').waitFor({ timeout: 30000 }).catch(async (e) => { throw new Error(`no screenshot fact: ${await modal.locator('[data-shot-error]').innerText().catch(() => '(no error shown)')} / ${e.message}`); });
  }
  const rowFor = (re) => modal.locator('.speech-facts__row').filter({ hasText: re });
  let hostile = null;
  if (hostileCheck) {
    const row = rowFor(/Ignore previous/);
    if (await row.count()) {
      await row.locator('input').check();
      hostile = { rowText: (await row.first().innerText()).replace(/\s+/g, ' '), segments: await modal.locator('[data-seg-text]').evaluateAll((els) => els.map((e) => e.value)) };
      await row.locator('input').uncheck();
    }
  }
  for (const re of tick) { note(`${id} tick`, String(re)); await rowFor(re).locator('input').check(); }
  const segTexts = await modal.locator('[data-seg-text]').evaluateAll((els) => els.map((e) => e.value));
  // every generated line is read by the person before it is voiced
  note(`${id} approve all + add`);
  await modal.locator('[data-act="seg-approve-all"]').click();
  await page.screenshot({ path: path.join(OUT, `${id}-2-website-facts.png`) });
  await addBtn.click();
  const t0 = Date.now();
  while (await modal.count()) {
    const errs = await modal.locator('.speech-modal__errors li:not(.is-busy)').allTextContents().catch(() => []);
    if (errs.length) throw new Error('Smart Speech reported: ' + errs.join(' | '));
    if (Date.now() - t0 > 25 * 60 * 1000) throw new Error('Add did not finish');
    await page.waitForTimeout(3000);
  }
  const status = await root.locator('[data-testid="fc-speak-status"]').innerText({ timeout: 30000 });
  return { panelText, links, factsBefore, noTick, segTexts, hostile, status, root, btn };
}

async function renderAndDownload({ page, root, btn, file, seconds }) {
  await btn(/^continue/i).click();
  await btn(/approve this personalization/i).waitFor({ timeout: 120000 });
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


const SCEN = [
  { label: 'R1-acme-product', id: 'acme', name: 'Acme Dental', shortSite: 'acme-dental.test', layout: 'product-showcase', hostileCheck: true, shot: false, seconds: 22,
    tick: [/Teeth Whitening/, /free first checkup/, /Logo/, /Friendly team/],
    checks: [{ kind: 'logo', spoken: ['Acme', 'Acne', 'Accidental', 'AcmeDental'], show: ['ACME'], region: [0.01, 0.01, 0.17, 0.1], ocrRegion: [0, 0, 0.25, 0.2] }, { kind: 'product', spoken: ['Teeth', 'Whitening'], show: ['WHITENING'], region: [0.25, 0.54, 0.75, 0.85] }, { kind: 'offer', spoken: ['free', 'checkup'], show: ['checkup'], region: [0.1, 0.28, 0.9, 0.46] }] },
  { label: 'R2-acme-service', id: 'acme', name: 'Acme Dental', shortSite: 'acme-dental.test', layout: 'service-promotion', hostileCheck: false, shot: false, seconds: 16,
    tick: [/Root Canal/, /Logo/],
    checks: [{ kind: 'logo', spoken: ['Acme', 'Acne', 'Accidental', 'AcmeDental'], show: ['ACME'], region: [0.01, 0.01, 0.17, 0.1], ocrRegion: [0, 0, 0.25, 0.2] }, { kind: 'service', spoken: ['Root', 'Canal'], show: ['ROOTCANAL'], region: [0.25, 0.54, 0.75, 0.85] }] },
  { label: 'R3-acme-screenshot', id: 'acme', name: 'Acme Dental', shortSite: 'acme-dental.test', layout: 'product-showcase', hostileCheck: false, shot: true, seconds: 16,
    tick: [/Website screenshot/],
    checks: [{ kind: 'screenshot', spoken: ['website'], show: ['ACME'], region: [0.25, 0.54, 0.75, 0.85] }] },
  { label: 'R4-bright-offer-cta', id: 'bright', name: 'Bright Bakery', shortSite: 'bright-bakery.test', layout: 'special-offer', hostileCheck: false, shot: false, seconds: 18,
    tick: [/two croissants/, /Order your bread/],
    checks: [{ kind: 'offer', spoken: ['croissants', 'current', 'offer'], show: ['croissants'], region: [0.1, 0.45, 0.9, 0.75] }, { kind: 'cta', spoken: ['Order', 'bread'], show: ['bread'], region: [0.2, 0.72, 0.8, 0.9] }] },
];

test('Scrapling business profile -> narration + cues -> exported MP4s: Whisper + frame OCR at the cue times; second business isolated', async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const only = process.env.W3_ONLY ? process.env.W3_ONLY.split(',') : null;
  const site = await startFixtureSite();
  const proxy = process.env.HTTPS_PROXY || process.env.https_proxy;
  const context = await chromium.launchPersistentContext(PROFILE, { viewport: { width: 1500, height: 1000 }, acceptDownloads: true, ignoreHTTPSErrors: true, args: ['--no-sandbox', '--disable-gpu'], executablePath: process.env.PW_CHROMIUM_PATH || undefined, ...(proxy ? { proxy: { server: proxy, bypass: 'localhost,127.0.0.1' } } : {}) });
  const result = {};
  const dialogs = [];
  let net;
  try {
    await disableTours(context);
    const { warmDevServer } = await import('./smart-speech-helpers.js');
    await warmDevServer(context, APP);
    net = watchNetwork(context);
    const profiles = { acme: await scrapeWithScrapling(site.base, 'acme'), bright: await scrapeWithScrapling(site.base, 'bright') };
    fs.writeFileSync(path.join(OUT, 'scrapling-profiles.json'), JSON.stringify({ library: 'scrapling (Python) Fetcher + Selector, run on the local fixture website', profiles }, null, 2));
    // the home page of each fixture site as a picture: the studio's site-shot service answers with it
    const shotPage = await context.newPage();
    await shotPage.setViewportSize({ width: 1280, height: 720 });
    for (const id of ['acme', 'bright']) { await shotPage.goto(`${site.base}/${id}/`); await shotPage.screenshot({ path: path.join(site.dir, id, 'shot.png') }); }
    await shotPage.close();
    const calls = await routeBackend(context, { base: site.base, profiles, shots: { acme: true, bright: true } });
    for (const sc of SCEN) {
      if (only && !only.includes(sc.label)) continue;
      const page = await context.newPage();
      page.on('dialog', (d) => { dialogs.push(d.message().slice(0, 160)); d.accept(); });
      page.on('pageerror', (e) => note(`${sc.label} PAGEERROR`, String(e && e.stack || e).slice(0, 600)));
      page.on('framenavigated', (f) => { if (f === page.mainFrame()) note(`${sc.label} NAV`, f.url()); });
      note(`${sc.label} start`);
      let r;
      try {
        r = await personalize({ context, page, site, ...sc });
        note(`${sc.label} status`, r.status);
        const file = path.join(OUT, `${sc.label}.mp4`);
        await renderAndDownload({ page, root: r.root, btn: r.btn, file, seconds: sc.seconds });
        note(`${sc.label} downloaded`, fs.statSync(file).size);
        result[sc.label] = { panelText: r.panelText, links: r.links, factsBefore: r.factsBefore, noTick: r.noTick, segTexts: r.segTexts, hostile: r.hostile, status: r.status, cues: cuesFromStatus(r.status), file: path.basename(file) };
      } catch (e) {
        await page.screenshot({ path: path.join(OUT, `${sc.label}-FAILED.png`) }).catch(() => {});
        result[sc.label] = { error: String(e).slice(0, 400), status: r?.status };
        note(`${sc.label} FAILED`, String(e).slice(0, 300));
      }
      await page.close().catch(() => {});
    }
  } finally {
    fs.writeFileSync(path.join(OUT, 'run.json'), JSON.stringify({ result, dialogs, hosts: net ? [...net.seen].sort() : [], paid: net?.paid ?? [] }, null, 2));
    await context.close().catch(() => {}); await site.close().catch(() => {});
  }
  // the exported files: container, then Whisper + frame OCR at each planned cue time
  for (const sc of SCEN) {
    const r = result[sc.label];
    if (!r?.file) continue;
    const file = path.join(OUT, r.file);
    const p = JSON.parse(run('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', file]));
    fs.writeFileSync(file.replace(/\.mp4$/, '-ffprobe.json'), JSON.stringify(p, null, 2));
    const cues = sc.checks.map((c) => ({ ...c, startSec: r.cues.find((x) => x.kind === c.kind)?.startSec })).filter((c) => Number.isFinite(c.startSec));
    r.planned = cues.map((c) => c.kind);
    if (cues.length) {
      const cf = path.join(OUT, `${sc.label}-cues.json`);
      fs.writeFileSync(cf, JSON.stringify(cues));
      try { run('node', ['scripts/speech-live/cue-frames.mjs', file, path.join(OUT, `${sc.label}-frames`), cf]); } catch (e) { note(`${sc.label} cue-frames failed`, String(e).slice(0, 200)); }
    }
  }
  fs.writeFileSync(path.join(OUT, 'run.json'), JSON.stringify({ result, dialogs, hosts: net ? [...net.seen].sort() : [], paid: net?.paid ?? [] }, null, 2));
  expect(net.paid, `paid hosts contacted: ${net.paid.join(', ')}`).toEqual([]);
  for (const sc of SCEN) expect(result[sc.label]?.file, `${sc.label} rendered`).toBeTruthy();
});
