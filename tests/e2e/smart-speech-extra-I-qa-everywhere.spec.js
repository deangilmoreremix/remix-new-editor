// tests/e2e/smart-speech-extra-I-qa-everywhere.spec.js
//
// The quality check where the customer meets it, wired to real project state, with real clicks and the real Whisper model:
//  I1 Personalization Modal: Smart Speech window (paid-request line, "Listen and check" asks before downloading, wrong price after an edit
//     is a warning with a fix) -> add to the mix -> the project list's own "Listen and check" on the voiceover -> Render -> the export
//     panel's "Listen and check" on the finished MP4 -> the same MP4 is heard by Whisper in node as an independent check.
//  I2 Timeline Editor: Smart Speech from the overlay lane -> the quality dialog's "Listen and check" -> Export tab -> Render -> the
//     "Checked the finished video" block under the render (container, streams, length, levels, paid, listen).
// Nothing is mocked. The whole browser console of each run is searched for the customer's script (no logging of personalized text).
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { disableTours, watchNetwork, makeTestVideo, verifyMp4, warmDevServer, openPersonalizationModal, goToStep3, renderFromStep3, probeFile, volume } from './smart-speech-helpers.js';
import { withBrowserLock } from '../../scripts/speech-live/browserLock.mjs';

const APP = process.env.APP || 'http://127.0.0.1:3100';
const OUT = process.env.SS_OUT || path.join(process.cwd(), 'docs/evidence/smart-speech/qa-everywhere');
const LINE = 'Hi Sarah, welcome to Acme Dental. Book your cleaning for $50 at acmedental.com today.';
test.setTimeout(60 * 60 * 1000);
test.describe.configure({ mode: 'serial' });

/** Records dialogs (their text) and answers yes, the way a customer who agrees to the model download does. */
function watch(page, note, sink) {
  page.on('dialog', (d) => { sink.dialogs.push(d.message()); note('dialog', d.message().slice(0, 200)); d.accept().catch(() => {}); });
  page.on('pageerror', (e) => note('pageerror', String(e).slice(0, 200)));
  page.on('console', (m) => sink.console.push(m.text()));
  page.on('crash', () => note('PAGE CRASHED'));
}
/** Nothing the customer typed may appear in the console. */
function noScriptInConsole(sink, note) {
  const text = sink.console.join('\n');
  const leaked = ['Sarah', 'Acme Dental', 'acmedental.com', 'cleaning', '$50'].filter((n) => text.includes(n));
  note('console lines', sink.console.length);
  if (leaked.length) { const hits = sink.console.filter((l) => leaked.some((n) => l.includes(n))); note('console lines that contain script text', hits.map((l) => l.slice(0, 400))); fs.writeFileSync(path.join(OUT, 'console-leak.txt'), hits.join('\n---\n')); }
  expect(leaked, `console contains script text: ${leaked.join(', ')}`).toEqual([]);
}
const rowsOf = (loc) => loc.evaluateAll((els) => els.map((e) => ({ id: e.getAttribute('data-qa-id') || e.getAttribute('data-testid'), cls: e.className || e.getAttribute('data-status'), text: (e.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 240) })));

test('I1a: Smart Speech window: paid-request line, Listen and check (asks first), wrong price after an edit', async ({ browser }) => {
  const dir = path.join(OUT, 'I1a-window'); fs.mkdirSync(dir, { recursive: true });
  const log = []; const note = (k, v) => { log.push({ t: new Date().toISOString(), k, v }); console.log('[I1a]', k, typeof v === 'string' ? v : JSON.stringify(v) ?? ''); };
  const sink = { dialogs: [], console: [] };
  await withBrowserLock('agent-C-I1a', async () => {
    const ctx = await browser.newContext({ viewport: { width: 1500, height: 1000 }, acceptDownloads: true });
    await disableTours(ctx); await warmDevServer(ctx, APP);
    const net = watchNetwork(ctx);
    const page = await ctx.newPage(); watch(page, note, sink);
    const root = await openPersonalizationModal(page, APP, note);
    await goToStep3(page, root);
    await root.locator('[data-testid="free-content-toggle"]').click();
    await root.locator('[data-testid="fc-script"]').fill(LINE);
    await root.locator('[data-testid="fc-speak-script"]').click();
    const modal = page.locator('.speech-modal'); await modal.waitFor({ timeout: 30000 });
    await modal.locator('[data-provider="piper"]').click();
    await modal.locator('[data-k="text"]').fill(LINE);
    await modal.locator('[data-act="preview"]').click();
    await modal.locator('audio.speech-modal__audio').waitFor({ state: 'attached', timeout: 15 * 60000 });
    await expect.poll(() => modal.locator('audio.speech-modal__audio').evaluate((el) => !el.hidden && !!el.src), { timeout: 15 * 60000, intervals: [2000] }).toBe(true);
    // (a) the quality section is there with the paid-request line and an unlistened line
    const qa = modal.locator('[data-qa]'); await qa.waitFor({ timeout: 60000 });
    const paid = await modal.locator('[data-qa-paid]').getAttribute('data-status');
    note('window: paid-request line', { status: paid, text: await modal.locator('[data-qa-paid]').innerText() });
    expect(['pass', 'not-checked']).toContain(paid);
    await page.screenshot({ path: path.join(dir, 'a-window-before-listen.png') });
    // (b) Listen and check: asks first (a real browser confirm naming the size), then the real Whisper model hears the real audio
    const t0 = Date.now();
    await modal.locator('[data-act="listen"]').click();
    await (expect.poll(async () => (await modal.locator('[data-listen-results]').count()) || ((await modal.locator('[data-listen-note]').innerText().catch(() => '')).startsWith('The check could not run') ? -1 : 0), { timeout: 4 * 60000, intervals: [2000], message: 'listen finishes with rows' }).not.toBe(0)).catch(async (e) => { note('window: listen note at failure', await modal.locator('[data-listen-note]').innerText().catch(() => '(none)')); throw e; });
    expect(await modal.locator('[data-listen-results]').count(), 'listen produced rows, note: ' + await modal.locator('[data-listen-note]').innerText().catch(() => '')).toBeGreaterThan(0);
    note('window: first listen', { seconds: (Date.now() - t0) / 1000, dialogs: sink.dialogs });
    expect(sink.dialogs.some((m) => /80 MB/.test(m) && /downloaded once/.test(m) && /what is actually spoken/.test(m)), 'a confirmation that names the size and the purpose came first').toBe(true);
    const first = await rowsOf(modal.locator('[data-listen-results] li'));
    note('window: listen rows (clean line)', first);
    await page.screenshot({ path: path.join(dir, 'b-window-listen-clean.png') });
    expect(first.some((r) => r.id === 'heard-agree')).toBe(true);
    expect(first.filter((r) => /is-fail/.test(r.cls)), 'a clean Piper line has no failure').toEqual([]);
    const heard1 = await modal.locator('[data-listen-note]').innerText();
    note('window: heard', heard1);
    // (c) the customer changes the line (a different price) but keeps the audio: the check recalculates against the new text
    await modal.locator('[data-k="text"]').fill(LINE.replace('$50', '$15'));
    await modal.locator('[data-act="listen"]').click();
    await expect.poll(async () => (await rowsOf(modal.locator('[data-listen-results] li.is-warn, [data-listen-results] li.is-review'))).filter((r) => /price|Uncertain/.test(r.text)).length, { timeout: 5 * 60000, intervals: [1500] }).toBeGreaterThan(0);
    const wrong = await rowsOf(modal.locator('[data-listen-results] li'));
    note('window: listen rows (price changed, old audio)', wrong);
    await page.screenshot({ path: path.join(dir, 'c-window-wrong-price.png') });
    const priceRow = wrong.find((r) => r.id === 'say-price');
    expect(priceRow, 'the wrong spoken price is named').toBeTruthy();
    expect(priceRow.cls).toMatch(/is-warn|is-review/);
    // closing the window (no Add): nothing is left running, and the console holds no script text
    await modal.locator('.speech-modal__close, [aria-label="Close"], button:has-text("✕")').first().click();
    await modal.waitFor({ state: 'detached', timeout: 30000 });
    fs.writeFileSync(path.join(dir, 'network-hosts.json'), JSON.stringify({ hosts: [...net.seen].sort(), paid: net.paid }, null, 2));
    expect(net.paid, `paid hosts: ${net.paid}`).toEqual([]);
    noScriptInConsole(sink, note);
    fs.writeFileSync(path.join(dir, 'run-log.json'), JSON.stringify(log, null, 2));
    fs.writeFileSync(path.join(dir, 'console-lines.txt'), sink.console.map((l) => l.slice(0, 300)).join('\n'));
    await ctx.close();
  });
});

test('I1b: Smart Speech add -> project list (listen) -> Render -> export panel (listen) -> same MP4 through Whisper in node', async ({ browser }) => {
  const dir = path.join(OUT, 'I1b-project-export'); fs.mkdirSync(dir, { recursive: true });
  const log = []; const note = (k, v) => { log.push({ t: new Date().toISOString(), k, v }); console.log('[I1b]', k, typeof v === 'string' ? v : JSON.stringify(v) ?? ''); };
  const sink = { dialogs: [], console: [] };
  await withBrowserLock('agent-C-I1b', async () => {
    const ctx = await browser.newContext({ viewport: { width: 1500, height: 1000 }, acceptDownloads: true });
    await disableTours(ctx); await warmDevServer(ctx, APP);
    const net = watchNetwork(ctx);
    const page = await ctx.newPage(); watch(page, note, sink);
    const root = await openPersonalizationModal(page, APP, note);
    await goToStep3(page, root);
    await root.locator('[data-testid="free-content-toggle"]').click();
    await root.locator('[data-testid="fc-script"]').fill(LINE);
    await root.locator('[data-testid="fc-speak-script"]').click();
    const modal = page.locator('.speech-modal'); await modal.waitFor({ timeout: 30000 });
    await modal.locator('[data-provider="piper"]').click();
    await modal.locator('[data-k="text"]').fill(LINE);
    await modal.locator('[data-act="preview"]').click();
    await modal.locator('audio.speech-modal__audio').waitFor({ state: 'attached', timeout: 15 * 60000 });
    await expect.poll(() => modal.locator('audio.speech-modal__audio').evaluate((el) => !el.hidden && !!el.src), { timeout: 15 * 60000, intervals: [2000] }).toBe(true);
    // add it to the mix
    await modal.locator('[data-act="add"]').click();
    // the app's own timing guard may ask for a second Add ("was not found in the timed words ... Press Add again to add the line anyway")
    await expect.poll(async () => (await modal.count()) === 0 || /Press Add again/.test(await modal.innerText().catch(() => '')), { timeout: 120000, intervals: [1000] }).toBe(true);
    if (await modal.count()) { note('timing guard', 'pressed Add a second time, as the message says'); await modal.locator('[data-act="add"]').click(); }
    const closed = await modal.waitFor({ state: 'detached', timeout: 120000 }).then(() => true, () => false);
    if (!closed) { await page.screenshot({ path: path.join(dir, 'x-add-did-not-close.png') }); note('add did not close the window', (await modal.innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 900)); }
    expect(closed, 'Add to timeline closed the window').toBe(true);
    note('added to the mix');
    // (d) step 4: the project list names the voiceover as not listened to; its own button listens
    const r = await renderFromStep3(page, root, path.join(dir, 'i1.mp4'), note, OUT);
    const panel = root.locator('[data-testid="project-qa"]'); await panel.waitFor({ timeout: 60000 });
    const listenBtn = panel.locator('[data-testid^="qa-action-listen-"]').first();
    await listenBtn.waitFor({ timeout: 90000 });
    note('project list: listen button', await listenBtn.innerText());
    await page.screenshot({ path: path.join(dir, 'd-project-before-listen.png') });
    await listenBtn.click();
    await panel.locator('[data-testid^="qa-heard-agree-"], [data-testid^="qa-pass-heard-agree-"]').first().waitFor({ state: 'attached', timeout: 10 * 60000 });
    const projRows = await rowsOf(panel.locator('li[data-testid^="qa-"]'));
    note('project list after listen', projRows.filter((x) => /heard|say-|listen/.test(x.id)));
    await page.screenshot({ path: path.join(dir, 'e-project-after-listen.png') });
    expect(projRows.some((x) => /heard-agree/.test(x.id))).toBe(true);
    // (e) Render -> the export panel reads the finished file back and offers to listen to it
    const out = await r.approveAndRender();
    note('rendered', out);
    const ex = root.locator('[data-testid="export-qa"]'); await ex.waitFor({ timeout: 120000 });
    const exBtn = ex.locator('[data-testid="export-qa-action-exportHeard"]'); await exBtn.waitFor({ timeout: 60000 });
    await page.screenshot({ path: path.join(dir, 'f-export-before-listen.png') });
    await exBtn.click();
    await ex.locator('[data-testid^="export-qa-heard-agree"], [data-testid^="export-qa-pass-heard-agree"]').first().waitFor({ state: 'attached', timeout: 10 * 60000 });
    const exRows = await rowsOf(ex.locator('li[data-testid^="export-qa-"]'));
    note('export panel after listen', exRows);
    await page.screenshot({ path: path.join(dir, 'g-export-after-listen.png') });
    expect(exRows.some((x) => /container|videoStream|audioStream/.test(x.id)) || (await ex.innerText()).includes('File can be opened')).toBe(true);
    expect(exRows.some((x) => /heard-agree/.test(x.id))).toBe(true);
    // (f) independent: the same downloaded file through ffprobe, ffmpeg levels and Whisper in node
    const v = verifyMp4(path.join(dir, 'i1.mp4'), dir, LINE, 'i1', note, ['sarah', 'dental']);
    note('independent check of the MP4', { whisper: v.whisper });
    fs.writeFileSync(path.join(dir, 'network-hosts.json'), JSON.stringify({ hosts: [...net.seen].sort(), paid: net.paid }, null, 2));
    expect(net.paid, `paid hosts: ${net.paid}`).toEqual([]);
    noScriptInConsole(sink, note);
    fs.writeFileSync(path.join(dir, 'run-log.json'), JSON.stringify(log, null, 2));
    fs.writeFileSync(path.join(dir, 'console-lines.txt'), sink.console.map((l) => l.slice(0, 300)).join('\n'));
    await ctx.close();
  });
});

test('I2: Timeline Editor quality dialog and Export tab check the finished file', async ({ browser }) => {
  const dir = path.join(OUT, 'I2-timeline'); fs.mkdirSync(dir, { recursive: true });
  const log = []; const note = (k, v) => { log.push({ t: new Date().toISOString(), k, v }); console.log('[I2]', k, typeof v === 'string' ? v : JSON.stringify(v) ?? ''); };
  const sink = { dialogs: [], console: [] };
  const source = makeTestVideo(dir);
  await withBrowserLock('agent-C-I2', async () => {
    const ctx = await browser.newContext({ viewport: { width: 1500, height: 1000 }, acceptDownloads: true });
    await disableTours(ctx); await warmDevServer(ctx, APP);
    const net = watchNetwork(ctx);
    const page = await ctx.newPage(); watch(page, note, sink);
    await page.goto(`${APP}/?dev#/timeline`, { waitUntil: 'domcontentloaded' });
    const skip = page.getByRole('button', { name: 'Skip for now' });
    await skip.waitFor({ timeout: 8000 }).then(() => skip.click()).catch(() => {});
    await page.evaluate(() => document.querySelectorAll('div.fixed.inset-0').forEach((e) => { if (/API keys/.test(e.innerText)) e.remove(); })).catch(() => {});
    const editTab = page.locator('.top-nav__tab', { hasText: /^\s*EDIT\s*$/i });
    const newProject = page.getByRole('button', { name: 'New Project', exact: true });
    await Promise.race([editTab.waitFor({ timeout: 90000 }), newProject.waitFor({ timeout: 90000 })]).catch(() => {});
    if (!(await editTab.isVisible().catch(() => false))) {
      await newProject.click();
      const nameBox = page.getByRole('textbox').first();
      if (await nameBox.isVisible({ timeout: 3000 }).catch(() => false)) await nameBox.fill('QA everywhere');
      const create = page.getByRole('button', { name: /^(create|start|ok|continue)/i }).first();
      if (await create.isVisible({ timeout: 3000 }).catch(() => false)) await create.click();
    }
    await editTab.click({ timeout: 120000 });
    await page.locator('[data-testid="overlay-lane"]').waitFor({ timeout: 60000 });
    const chooser = page.waitForEvent('filechooser', { timeout: 30000 });
    await page.getByText('Add your video', { exact: true }).first().click();
    await (await chooser).setFiles(source);
    await page.waitForTimeout(6000);
    const asset = page.getByText('source-video.mp4', { exact: false }).first();
    const v1Label = page.getByText('V1', { exact: true }).first();
    const lb = await v1Label.boundingBox(); const ab = await asset.boundingBox();
    if (!lb || !ab) throw new Error('could not find the media pool item or the V1 track');
    await page.mouse.move(ab.x + ab.width / 2, ab.y + ab.height / 2); await page.mouse.down();
    await page.mouse.move(lb.x + 160, lb.y + lb.height / 2, { steps: 15 }); await page.mouse.up();
    await page.waitForTimeout(3000);
    await page.locator('[data-testid="overlay-lane"] button[aria-label^="Smart Speech"]').click({ timeout: 30000 });
    const modal = page.locator('.speech-modal'); await modal.waitFor({ timeout: 30000 });
    await modal.locator('[data-provider="piper"]').click();
    await modal.locator('[data-k="text"]').fill(LINE);
    await modal.locator('[data-act="preview"]').click();
    await expect.poll(() => modal.locator('audio.speech-modal__audio').evaluate((el) => !el.hidden && !!el.src).catch(() => false), { timeout: 15 * 60000, intervals: [2000] }).toBe(true);
    await modal.locator('[data-act="add"]').click();
    await modal.waitFor({ state: 'detached', timeout: 120000 }).catch(() => {});
    await page.waitForTimeout(2500);
    // the quality dialog (it may already be open after the add): open it from the lane's own button and listen
    if (!(await page.locator('[data-testid="timeline-qa"]').isVisible().catch(() => false))) await page.locator('[data-testid="timeline-qa-open"]').click({ timeout: 30000 });
    const dlg = page.locator('[data-testid="timeline-qa"]'); await dlg.waitFor({ timeout: 30000 });
    const btn = dlg.locator('[data-testid^="tqa-action-listen-"]').first();
    await btn.waitFor({ timeout: 120000 });
    note('timeline dialog: listen button', await btn.innerText());
    await page.screenshot({ path: path.join(dir, 'a-timeline-dialog-before.png') });
    await btn.click();
    await dlg.locator('[data-testid^="tqa-heard-agree-"], [data-testid^="tqa-pass-heard-agree-"]').first().waitFor({ state: 'attached', timeout: 10 * 60000 });
    const rows = await rowsOf(dlg.locator('li[data-testid^="tqa-"]'));
    note('timeline dialog after listen', rows.filter((x) => /heard|say-|paid/.test(x.id)));
    await page.screenshot({ path: path.join(dir, 'b-timeline-dialog-after.png') });
    expect(rows.some((x) => /heard-agree/.test(x.id))).toBe(true);
    await dlg.locator('[data-testid="timeline-qa-close"]').click();
    // Export tab -> Render -> the block under the progress bar
    await page.locator('.top-nav__tab', { hasText: /^\s*EXPORT\s*$/i }).click();
    const render = page.locator('.export-settings__render-btn');
    await expect(render).toBeEnabled({ timeout: 60000 });
    await render.click();
    const done = page.locator('.render-progress__download-btn');
    await done.waitFor({ timeout: 25 * 60000 });
    const ex = page.locator('[data-testid="timeline-export-qa"]'); await ex.waitFor({ timeout: 120000 });
    await expect(ex).toHaveAttribute('data-ok', /true|false/, { timeout: 120000 });
    await page.screenshot({ path: path.join(dir, 'c-export-tab-checked.png') });
    note('export tab: file checks', await rowsOf(ex.locator('li[data-testid^="tl-export-qa-"]')));
    const exBtn = ex.locator('[data-testid="tl-export-qa-action-exportHeard"]'); await exBtn.waitFor({ timeout: 60000 });
    await exBtn.click();
    await ex.locator('[data-testid^="tl-export-qa-heard-agree"], [data-testid^="tl-export-qa-pass-heard-agree"]').first().waitFor({ state: 'attached', timeout: 10 * 60000 });
    const after = await rowsOf(ex.locator('li[data-testid^="tl-export-qa-"]'));
    note('export tab after listen', after);
    await page.screenshot({ path: path.join(dir, 'd-export-tab-listened.png') });
    expect(after.some((x) => /heard-agree/.test(x.id))).toBe(true);
    expect(after.some((x) => /pass-container/.test(x.id) && /File can be opened/.test(x.text)), 'the exported file was read back').toBe(true);
    fs.writeFileSync(path.join(dir, 'network-hosts.json'), JSON.stringify({ hosts: [...net.seen].sort(), paid: net.paid }, null, 2));
    expect(net.paid).toEqual([]);
    noScriptInConsole(sink, note);
    fs.writeFileSync(path.join(dir, 'run-log.json'), JSON.stringify(log, null, 2));
    await ctx.close();
  });
});
