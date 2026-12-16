// tests/e2e/smart-speech-cues.spec.js  (test 2 passes; test 1's render + cue-check part has NOT passed yet on the shared machine, see docs/evidence/smart-speech/cues/README.txt)
//
// Smart Speech target + visual cues + timing honesty through the REAL app (nothing mocked):
//   test 1  real Personalization Modal -> Smart Speech window with a target -> real Piper voice -> fit panel -> "Verify timing"
//           (the model name and size are shown in the confirmation, which is read here) -> real Whisper -> Add with a cue length ->
//           render -> the downloaded MP4: ffprobe, audio level, and (cue-check.mjs) the word is HEARD when the picture changes.
//   test 2  a REAL decode failure in Chromium (corrupt audio) shows a visible warning and is never labelled verified.
//
//   DEV_UI_PORT=3150 node scripts/dev-ui-check.mjs &
//   APP=http://127.0.0.1:3150 NODE_USE_ENV_PROXY=1 npx playwright test --config=playwright.smart-speech-cues.config.js
// Env: APP, SS_OUT (evidence dir), SS_RENDER_MIN.
import { test, expect, chromium } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { disableTours, watchNetwork, run, warmDevServer } from './smart-speech-helpers.js';

const APP = process.env.APP || 'http://127.0.0.1:3150';
const LINE = 'Hi Sarah, welcome to Acme Dental. Schedule your appointment today.';
const RENDER_MIN = Number(process.env.SS_RENDER_MIN || 20);
const OUT = process.env.SS_OUT || path.join(process.cwd(), 'test-results/smart-speech-cues-evidence');
test.setTimeout(40 * 60 * 1000);

async function openModalToStep3(page, root, btn, note = () => {}) {
  await page.goto(`${APP}/?dev#/image`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.btn-personalize', { timeout: 180000 });
  for (let attempt = 1; ; attempt++) {
    await page.waitForLoadState('load').catch(() => {});
    await page.waitForTimeout(3000);
    await page.locator('.btn-personalize').first().click({ timeout: 60000 }).catch(() => {});
    if (await page.getByText('STEP 1', { exact: false }).first().waitFor({ timeout: 45000 }).then(() => true).catch(() => false)) break;
    if (attempt >= 6) throw new Error('the Personalization Modal did not open');
  }
  // the business the line is for: its name is what the on-screen businessName layer shows, and what the narration says
  note('modal open, step 1');
  await root.locator('#guided-business-name-step1').fill('Acme Dental', { timeout: 60000 });
  await btn(/^continue/i).click();
  await btn(/^continue/i).waitFor({ timeout: 30000 });
  // the headline layer shows this text; the window times it to the moment the words are spoken
  note('step 2');
  await btn(/^continue/i).click();
  // step 3 (StepPersonalize) holds the headline field
  note('step 3');
  await root.locator('#guided-headline').fill('Schedule your appointment today', { timeout: 60000 });
  await root.locator('[data-testid="free-content-toggle"]').waitFor({ timeout: 60000 });
}

test('target, fit result, Verify timing, cue length -> a rendered MP4 whose picture changes when the word is heard', async ({ browser }) => {
  fs.mkdirSync(OUT, { recursive: true });
  const log = [];
  const note = (k, v) => { log.push({ t: new Date().toISOString(), k, v }); console.log(`[cues] ${k}`, v ?? ''); fs.appendFileSync(path.join(OUT, 'progress.log'), `${new Date().toISOString()} ${k} ${typeof v === 'string' ? v : JSON.stringify(v ?? '')}\n`); };
  // SS_PROFILE=<dir> keeps the browser profile (the Piper and Whisper downloads) between runs, so a re-run does not download them again.
  const proxy = process.env.HTTPS_PROXY || process.env.https_proxy;
  const context = process.env.SS_PROFILE
    ? await chromium.launchPersistentContext(process.env.SS_PROFILE, { viewport: { width: 1500, height: 1000 }, acceptDownloads: true, args: ['--no-sandbox', '--disable-gpu'], executablePath: process.env.PW_CHROMIUM_PATH || undefined, ...(proxy ? { proxy: { server: proxy, bypass: 'localhost,127.0.0.1' } } : {}) })
    : await browser.newContext({ viewport: { width: 1500, height: 1000 }, acceptDownloads: true });
  await disableTours(context);
  await warmDevServer(context, APP);
  const net = watchNetwork(context);
  const page = await context.newPage();
  const dialogs = [];
  page.on('dialog', (d) => { dialogs.push(d.message()); note('dialog', d.message().slice(0, 220)); d.accept(); });
  page.on('pageerror', (e) => note('pageerror', String(e).slice(0, 160)));
  const root = page.locator('#remix-personalization-root');
  const btn = (re) => root.getByRole('button', { name: re }).first();
  note('start');
  await openModalToStep3(page, root, btn, note);
  note('modal at step 3');

  await root.locator('[data-testid="free-content-toggle"]').click();
  await root.locator('[data-testid="fc-script"]').fill(LINE);
  await root.locator('[data-testid="fc-speak-script"]').click();
  const modal = page.locator('.speech-modal');
  await modal.waitFor({ timeout: 30000 });

  // the window knows where the line will land, before anything is generated
  const panel = modal.locator('[data-fit-panel]');
  await panel.waitFor({ timeout: 10000 });
  const room = await panel.locator('h4').innerText();
  note('room', room);
  expect(room).toMatch(/\d+(\.\d)? s of room/);
  await expect(modal.locator('[data-fit-panel] [data-fit="sceneLock"]')).toBeVisible();
  await expect(modal.locator('[data-fit-panel] [data-fit="manualRate"]')).toBeVisible();

  await modal.locator('[data-provider="piper"]').click();
  await modal.locator('[data-k="text"]').fill(LINE);
  await modal.locator('[data-act="preview"]').click();
  const deadline = Date.now() + 15 * 60 * 1000;
  while (!(await modal.locator('[data-fit-status]').count())) {
    const errs = await modal.locator('.speech-modal__errors li:not(.is-busy)').allTextContents().catch(() => []);
    if (errs.length) throw new Error('Smart Speech reported: ' + errs.join(' | '));
    if (Date.now() > deadline) throw new Error('generation did not finish');
    await page.waitForTimeout(2000);
  }
  const fitText = await modal.locator('[data-fit-status]').innerText();
  note('fit result', { status: await modal.locator('[data-fit-status]').getAttribute('data-fit-status'), fitText });
  await page.screenshot({ path: path.join(OUT, 'cues-1-fit-panel.png') });

  // timing honesty: not measured -> never "verified"; the button names the model and size; the confirmation says so too
  const label0 = modal.locator('[data-timing-label]');
  expect(await label0.getAttribute('data-verified')).toBe('false');
  expect(await label0.innerText()).not.toMatch(/Timing verified/);
  expect(await modal.locator('[data-verify-note]').innerText()).toMatch(/Whisper base \(about 80 MB/);
  dialogs.length = 0;
  await modal.locator('[data-act="verify"]').click();
  await expect(modal.locator('[data-timing-label][data-verified="true"]')).toBeVisible({ timeout: 5 * 60 * 1000 });
  const verifyAsk = dialogs.find((m) => /Whisper/.test(m));
  note('verify confirmation', verifyAsk);
  expect(verifyAsk, 'the person was asked before the download, naming the model and size').toMatch(/Whisper base[\s\S]*80 MB/);
  note('timing label after verify', await modal.locator('[data-timing-label]').innerText());
  await page.screenshot({ path: path.join(OUT, 'cues-2-verified.png') });

  // cue length, then Add
  await modal.locator('[data-fit="cueSec"]').selectOption('5');
  await modal.locator('[data-act="add"]').click();
  await modal.waitFor({ state: 'detached', timeout: 120000 }).catch(() => {});
  const status = await root.locator('[data-testid="fc-speak-status"]').innerText({ timeout: 30000 });
  note('status after add', status);
  fs.writeFileSync(path.join(OUT, 'cues-status.txt'), status);
  expect(status).toMatch(/now appear when spoken/);
  const cueMatch = /headline at ([\d.]+) s/.exec(status);
  expect(cueMatch, 'the headline got a cue time').toBeTruthy();

  // render the real MP4
  await btn(/^continue/i).click();
  await btn(/approve this personalization/i).waitFor({ timeout: 120000 });
  await root.locator('#guided-fps').selectOption('24').catch(() => {});
  await root.locator('#guided-duration').fill('12').catch(() => {});
  const asp = root.locator('#guided-aspect');
  const square = (await asp.locator('option').allTextContents().catch(() => [])).find((o) => /^1:1$/.test(o.trim()));
  if (square) await asp.selectOption({ label: square }).catch(() => {});
  await btn(/approve this personalization/i).click();
  await root.locator('[data-testid="guided-rights-confirm"] input').click({ timeout: 60000 });
  const dl = page.waitForEvent('download', { timeout: RENDER_MIN * 60 * 1000 });
  await btn(/render branded video/i).click({ timeout: 60000 });
  const gate = page.getByText('Look at these before rendering');
  if (await gate.waitFor({ timeout: 15000 }).then(() => true).catch(() => false)) {
    await page.getByLabel(/I have read these and want to render anyway/i).check({ timeout: 10000 });
    await page.getByRole('button', { name: /render anyway/i }).click({ timeout: 10000 });
  }
  const file = path.join(OUT, 'cues.mp4');
  await (await dl).saveAs(file);
  note('downloaded', fs.statSync(file).size);

  const probe = JSON.parse(run('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', file]));
  fs.writeFileSync(path.join(OUT, 'cues-ffprobe.json'), JSON.stringify(probe, null, 2));
  expect(probe.streams.find((s) => s.codec_type === 'video')?.codec_name).toBe('h264');
  expect(probe.streams.find((s) => s.codec_type === 'audio')?.codec_name).toBe('aac');
  // the real output: when is "Schedule" HEARD in the exported audio (Whisper word times), and when does the exported picture change?
  const check = run('node', ['scripts/speech-live/cue-check.mjs', file, 'Schedule', OUT, cueMatch[1]]);
  note('cue-check', check.replace(/\s+/g, ' ').slice(0, 400));
  const cc = JSON.parse(fs.readFileSync(path.join(OUT, 'cue-check.json'), 'utf8'));
  expect(cc.heard, 'Whisper heard the word in the exported audio').toBeTruthy();
  expect(Math.abs(cc.changeAtSec - cc.heard.startSec), 'the picture changes within 0.5 s of the word being heard').toBeLessThanOrEqual(0.5);
  expect(Math.abs(cc.changeAtSec - Number(cueMatch[1])), 'and at the time the app planned').toBeLessThanOrEqual(0.5);
  fs.writeFileSync(path.join(OUT, 'cues-network-hosts.json'), JSON.stringify([...net.seen].sort(), null, 2));
  fs.writeFileSync(path.join(OUT, 'cues-run-log.json'), JSON.stringify({ expectedCueSec: cueMatch ? Number(cueMatch[1]) : null, log }, null, 2));
  expect(net.paid, `paid hosts contacted: ${net.paid.join(', ')}`).toEqual([]);
});

test('a real audio decode failure is a visible warning, and nothing is labelled verified', async ({ browser }) => {
  fs.mkdirSync(OUT, { recursive: true });
  const context = await browser.newContext({ viewport: { width: 1300, height: 900 } });
  await disableTours(context);
  const page = await context.newPage();
  page.on('dialog', (d) => d.accept());
  await page.goto(`${APP}/?dev#/image`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.btn-personalize', { timeout: 180000 });
  await page.waitForLoadState('load').catch(() => {});
  await page.waitForTimeout(3000);
  // the real window, real Chromium decoder, a file that is not audio
  const shown = await page.evaluate(async () => {
    const { openSmartSpeechModal } = await import('/src/lib/editor/agent/smartSpeechModal.js');
    const { resolveSpeechTarget } = await import('/src/lib/editor/agent/speechTarget.js');
    const bad = URL.createObjectURL(new Blob([new Uint8Array(4000).map((_, i) => (i * 37) % 251)], { type: 'audio/wav' }));
    let added = null;
    const m = openSmartSpeechModal({ hasKey: () => false, initialProvider: 'local', cueControls: true,
      getTarget: () => resolveSpeechTarget({ videoSec: 12, playheadSec: 2 }),
      generate: async () => ({ url: bad, duration: 4 }), add: (c) => { added = c; } });
    m.el.querySelector('[data-provider="multi"]').click();
    const ta = m.el.querySelector('[data-k="text"]'); ta.value = 'Hi Sarah, welcome to Acme Dental.'; ta.dispatchEvent(new Event('input', { bubbles: true }));
    m.el.querySelector('[data-act="preview"]').click();
    for (let i = 0; i < 100 && !m.el.querySelector('[data-fit-status]'); i++) await new Promise((r) => setTimeout(r, 100));
    m.el.querySelector('[data-act="verify"]').click();
    for (let i = 0; i < 100 && !m.el.querySelector('[data-timing-warning]'); i++) await new Promise((r) => setTimeout(r, 100));
    const warn = m.el.querySelector('[data-timing-warning]')?.textContent ?? '';
    const verified = m.el.querySelector('[data-timing-label]')?.getAttribute('data-verified');
    const label = m.el.querySelector('[data-timing-label]')?.textContent ?? '';
    return { warn, verified, label };
  });
  fs.writeFileSync(path.join(OUT, 'decode-failure.json'), JSON.stringify(shown, null, 2));
  await page.screenshot({ path: path.join(OUT, 'decode-failure.png') });
  expect(shown.warn).toMatch(/could not be decoded/);
  expect(shown.verified).toBe('false');
  expect(shown.label).not.toMatch(/Timing verified/);
});
