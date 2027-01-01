// tests/e2e/smart-speech-feat1-update-line.spec.js
// VAR-021 Automatic regeneration of changed segments: the quality check "Update the spoken line", driven to the end in the REAL Personalization Modal.
// A line that says the offer is voiced (real Piper, timing by real Whisper) and added; the offer is then changed ($50 -> $75); step 4 warns that the
// voice still says the old offer; "Update the spoken line" opens Smart Speech with ONLY the sentence that says the offer rewritten; Preview, Verify
// timing and Add voice it; the old voiceover is replaced (one track left), the warning clears, and Whisper hears the new offer in the track that is in the mix.
//   APP=http://127.0.0.1:3481 W3_SPEC=smart-speech-feat1-update-line W3_OUT=docs/evidence/smart-speech/feat1/update-line node scripts/speech-live/run-locked.mjs feat1 npx playwright test --config=playwright.w3.config.js
import { test, expect, chromium } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { disableTours, watchNetwork, watchPage, openPersonalizationModal, goToStep3, run, expectNoPaid, warmDevServer } from './smart-speech-helpers.js';

const APP = process.env.APP || 'http://127.0.0.1:3481';
const OUT = process.env.W3_OUT || path.join(process.cwd(), 'docs/evidence/smart-speech/feat1/update-line');
const PROFILE = process.env.SS_PROFILE || '/tmp/ss-managed/feat1-profile';
const LINE = 'Welcome to Acme Dental. Teeth whitening for $50. Call us today.';
test.setTimeout(60 * 60 * 1000);

const rowsOf = (root) => root.locator('[data-testid="project-qa"] li[data-status]').evaluateAll((els) => els.map((e) => ({ id: e.getAttribute('data-testid'), status: e.getAttribute('data-status'), text: e.innerText.replace(/\s+/g, ' ').slice(0, 320) })));
const passedOf = (root) => root.locator('[data-testid="project-qa"] [data-testid*="-pass-"], [data-testid="project-qa-passed"] [data-testid]').evaluateAll((els) => els.map((e) => ({ id: e.getAttribute('data-testid'), status: 'pass', text: e.innerText.replace(/\s+/g, ' ').slice(0, 200) })));

async function voice(page, modal, { verify = true } = {}) {
  const prev = await modal.locator('audio.speech-modal__audio').evaluate((el) => el.src).catch(() => '');
  await modal.locator('[data-act="preview"]').click();
  const t0 = Date.now();
  for (;;) {
    const src = await modal.locator('audio.speech-modal__audio').evaluate((el) => (el.hidden ? '' : el.src)).catch(() => '');
    if (src && src !== prev) break;
    const errs = await modal.locator('.speech-modal__errors li:not(.is-busy)').allTextContents().catch(() => []);
    if (errs.length) throw new Error('Smart Speech reported: ' + errs.join(' | '));
    if (Date.now() - t0 > 15 * 60 * 1000) throw new Error('generation timeout');
    await page.waitForTimeout(1500);
  }
  if (verify) { await modal.locator('[data-act="verify"]').click(); await expect(modal.locator('[data-timing-label][data-verified="true"]')).toBeVisible({ timeout: 10 * 60000 }); }
}
async function addAndWait(page, modal) {
  await modal.locator('[data-act="add"]').click();
  for (let k = 0; k < 4; k++) { if (await modal.waitFor({ state: 'detached', timeout: 25000 }).then(() => true).catch(() => false)) break; await modal.locator('[data-act="add"]').click().catch(() => {}); }
  await page.waitForTimeout(2500);
}

test('Update the spoken line: only the changed sentence is rewritten, voiced and added; the old voiceover is replaced; the warning clears', async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const R = {}; const log = []; const note = (k, v) => { log.push({ t: new Date().toISOString(), k, v }); console.log('[feat1u]', k, typeof v === 'string' ? v : JSON.stringify(v)?.slice(0, 300)); };
  const proxy = process.env.HTTPS_PROXY || process.env.https_proxy;
  const ctx = await chromium.launchPersistentContext(PROFILE, { viewport: { width: 1500, height: 1100 }, acceptDownloads: true, args: ['--no-sandbox', '--disable-gpu'], executablePath: process.env.PW_CHROMIUM_PATH || undefined, ...(proxy ? { proxy: { server: proxy, bypass: 'localhost,127.0.0.1' } } : {}) });
  let net;
  try {
    await disableTours(ctx); await warmDevServer(ctx, APP);
    net = watchNetwork(ctx);
    const page = await ctx.newPage(); watchPage(page, note);
    page.on('dialog', (d) => { d.accept().catch(() => {}); });
    const root = await openPersonalizationModal(page, APP, note);
    await root.locator('#guided-business-name-step1').fill('Acme Dental');
    await goToStep3(page, root);
    await root.locator('#guided-offer').fill('Teeth whitening for $50');
    await root.locator('#guided-cta').fill('Call us today');
    // earlier runs of this profile may have left voiceovers: none to start
    const clickNav = async (n) => { const b = root.locator('button', { hasText: new RegExp(`STEP ${n}\\s*$`, 'i') }).first(); await b.scrollIntoViewIfNeeded().catch(() => {}); await b.click({ timeout: 30000 }); await page.waitForTimeout(1000); };
    const qa = root.locator('[data-testid="project-qa"]');
    const settle = async () => { for (let i = 0; i < 60; i++) { await page.waitForTimeout(700); if ((await qa.getAttribute('data-computing')) === 'false') { await page.waitForTimeout(500); if ((await qa.getAttribute('data-computing')) === 'false') return; } } };
    const all = async () => { await settle(); return [...(await rowsOf(root)), ...(await passedOf(root))]; };
    const tracks = async () => { const t = root.locator('[data-testid="audio-toggle-panel"]').first(); if ((await t.getAttribute('aria-expanded')) !== 'true') await t.click(); return root.locator('[data-testid="audio-track"]').count(); };

    // 1. the first line, with the offer in it
    await root.locator('[data-testid="free-content-toggle"]').click();
    await root.locator('[data-testid="fc-script"]').fill(LINE);
    await root.locator('[data-testid="fc-speak-script"]').click();
    let modal = page.locator('.speech-modal'); await modal.waitFor({ timeout: 30000 });
    await modal.locator('[data-provider="piper"]').click();
    await modal.locator('[data-k="text"]').fill(LINE);
    await voice(page, modal);
    await addAndWait(page, modal);

    await clickNav(4);
    await qa.waitFor({ timeout: 60000 });
    R.tracksBefore = await tracks();
    let rows = await all();
    R.before = rows.filter((r) => /stale/.test(r.id ?? ''));
    note('stale rows before the change', R.before);
    await page.screenshot({ path: path.join(OUT, '1-before.png') });

    // 2. the offer changes: the voice still says the old one
    await clickNav(3);
    await root.locator('#guided-offer').fill('Teeth whitening for $75');
    await clickNav(4);
    await qa.waitFor({ timeout: 30000 });
    rows = await all();
    const stale = rows.find((r) => /qa-stale-/.test(r.id ?? ''));
    R.stale = stale;
    note('stale row', stale);
    await page.screenshot({ path: path.join(OUT, '2-warns.png') });
    expect(stale?.status).toBe('warn');
    const ids = await qa.locator('button[data-testid*="-action-"]').evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')));
    const hit = ids.find((i) => /action-stale-/.test(i));
    R.buttonLabel = (await qa.locator(`[data-testid="${hit}"]`).innerText()).replace(/\s+/g, ' ');

    // 3. "Update the spoken line": the window opens with the changed sentence rewritten, the others kept as spoken
    await qa.locator(`[data-testid="${hit}"]`).click();
    modal = page.locator('.speech-modal'); await modal.waitFor({ timeout: 30000 });
    R.windowText = await modal.locator('[data-k="text"]').inputValue();
    R.actionResult = (await qa.innerText().catch(() => '')).replace(/\s+/g, ' ').match(/Opened Smart Speech[^.]*\./)?.[0];
    note('window text', R.windowText);
    await page.screenshot({ path: path.join(OUT, '3-window-updated.png') });
    expect(R.windowText).toContain('$75');
    expect(R.windowText).not.toContain('$50');
    expect(R.windowText).toContain('Welcome to Acme Dental.');
    expect(R.windowText).toContain('Call us today.');
    // 4. voice it, time it, add it: it takes the old voiceover's place
    await modal.locator('[data-provider="piper"]').click();
    await voice(page, modal);
    await addAndWait(page, modal);
    await clickNav(4).catch(() => {});
    await qa.waitFor({ timeout: 30000 });
    R.tracksAfter = await tracks();
    rows = await all();
    R.after = rows.filter((r) => /stale/.test(r.id ?? ''));
    note('stale rows after', R.after);
    await page.screenshot({ path: path.join(OUT, '4-after.png') });
    // 5. what is in the mix now is the new line: Whisper on that audio
    const url = await root.locator('[data-testid="sync-preview"]').first().getAttribute('data-audio-url');
    const b64 = await page.evaluate(async (u) => { const blob = await (await fetch(u)).blob(); return await new Promise((res) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(',')[1]); fr.readAsDataURL(blob); }); }, url);
    const raw = path.join(OUT, 'mix-track.bin'); fs.writeFileSync(raw, Buffer.from(b64, 'base64'));
    run('ffmpeg', ['-y', '-v', 'error', '-i', raw, '-ac', '1', '-ar', '16000', path.join(OUT, 'mix-en.wav')]);
    fs.rmSync(raw, { force: true });
    fs.writeFileSync(path.join(OUT, 'mix-samples.json'), JSON.stringify({ en: 'Welcome to Acme Dental. Teeth whitening for 75 dollars. Call us today.' }));
    run('node', ['scripts/speech-live/whisper-verify.mjs', OUT, 'mix', path.join(OUT, 'mix-samples.json')]);
    R.whisper = JSON.parse(fs.readFileSync(path.join(OUT, 'mix-whisper.json'), 'utf8'));
    fs.rmSync(path.join(OUT, 'mix-en.wav'), { force: true });
    note('whisper', R.whisper);
  } finally {
    fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify({ result: R, hosts: net ? [...net.seen].sort() : [], paid: net?.paid ?? [], log: log.slice(-40) }, null, 2));
    await ctx.close().catch(() => {});
  }
  expectNoPaid(net);
  expect(R.tracksBefore).toBe(1);
  expect(R.tracksAfter, 'the new line replaced the old voiceover').toBe(1);
  expect(R.after.find((r) => /stale/.test(r.id ?? ''))?.status, 'the warning clears').toBe('pass');
  expect(R.whisper.rows.map((r) => r.heard).join(' ')).toMatch(/75|seventy/i);
  expect(R.whisper.rows.map((r) => r.heard).join(' ')).not.toMatch(/\b50\b|fifty/i);
});
