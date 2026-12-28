// tests/e2e/wave8-word-edit-persist.spec.js
//
// Finalization Task 03, item 2 (b): a word time edited BY HAND in the Smart Speech window (Word times table) survives Add, a save, a page reload and reopening the project.
// Real Timeline Editor, real Piper voice, real Whisper "Verify timing". The edit is read back three ways: the table (edited flag), the saved project (IndexedDB, clip.tts.timing),
// and the editor after the reload ("Captions from narration" makes the caption cue from the saved timing; its start is the edited word's time).
//   W3_SPEC=wave8-word APP=http://127.0.0.1:3281 NODE_USE_ENV_PROXY=1 node scripts/speech-live/run-locked.mjs <owner> npx playwright test -c playwright.w3.config.js
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { disableTours, watchNetwork, expectNoPaid, makeTestVideo, warmDevServer } from './smart-speech-helpers.js';

const APP = process.env.APP || 'http://127.0.0.1:3281';
const OUT = process.env.SS_OUT || path.join(process.cwd(), 'docs/evidence/smart-speech/wave8-word-edit-persist');
const LINE = 'Hi Sarah, welcome to Acme Dental.';
test.setTimeout(40 * 60 * 1000);

const dumpStore = () => new Promise((resolve) => {
  const req = indexedDB.open('remix-cinegen-web');
  req.onerror = () => resolve({});
  req.onsuccess = () => {
    const db = req.result; const out = {};
    if (!db.objectStoreNames.contains('kv')) { resolve({}); return; }
    const tx = db.transaction('kv', 'readonly'); const st = tx.objectStore('kv');
    const keys = st.getAllKeys(); const vals = st.getAll();
    tx.oncomplete = () => { keys.result.forEach((k, i) => { out[String(k)] = typeof vals.result[i] === 'string' ? vals.result[i] : '[binary]'; }); db.close(); resolve(out); };
  };
});

test('a hand-edited word time persists: Add, save, reload, reopen, captions from the saved timing', async ({ browser }) => {
  fs.mkdirSync(OUT, { recursive: true });
  const log = []; const note = (k, v) => { log.push({ t: new Date().toISOString(), k, v }); console.log('[w8w]', k, typeof v === 'string' ? v : JSON.stringify(v ?? '').slice(0, 800)); };
  const source = makeTestVideo(OUT);
  const context = await browser.newContext({ viewport: { width: 1500, height: 1000 }, acceptDownloads: true });
  await disableTours(context); await warmDevServer(context, APP);
  const net = watchNetwork(context);
  const page = await context.newPage();
  page.on('dialog', (d) => d.accept());
  page.on('pageerror', (e) => note('pageerror', String(e).slice(0, 160)));
  const open = async () => {
    await page.goto(`${APP}/?dev#/timeline`, { waitUntil: 'domcontentloaded' });
    const skip = page.getByRole('button', { name: 'Skip for now' });
    await skip.waitFor({ timeout: 8000 }).then(() => skip.click()).catch(() => {});
  };
  await open();
  const editTab = page.locator('.top-nav__tab', { hasText: /^\s*EDIT\s*$/i });
  const newProject = page.getByRole('button', { name: 'New Project', exact: true });
  await Promise.race([editTab.waitFor({ timeout: 90000 }), newProject.waitFor({ timeout: 90000 })]).catch(() => {});
  if (!(await editTab.isVisible().catch(() => false))) {
    await newProject.click();
    const nameBox = page.getByRole('textbox').first();
    if (await nameBox.isVisible({ timeout: 3000 }).catch(() => false)) await nameBox.fill('Word edit persist');
    const create = page.getByRole('button', { name: /^(create|start|ok|continue)/i }).first();
    if (await create.isVisible({ timeout: 3000 }).catch(() => false)) await create.click();
  }
  await editTab.click({ timeout: 120000 });
  await page.locator('[data-testid="overlay-lane"]').waitFor({ timeout: 60000 });
  const chooser = page.waitForEvent('filechooser', { timeout: 30000 });
  await page.getByText('Add your video', { exact: true }).first().click();
  await (await chooser).setFiles(source);
  await page.waitForTimeout(5000);

  // the picture goes onto the V1 lane (drag from the media pool) so the line has a real scene to fit
  const lb = await page.getByText('V1', { exact: true }).first().boundingBox();
  const ab = await page.getByText('source-video.mp4', { exact: false }).first().boundingBox();
  await page.mouse.move(ab.x + ab.width / 2, ab.y + ab.height / 2); await page.mouse.down();
  await page.mouse.move(lb.x + 160, lb.y + lb.height / 2, { steps: 15 }); await page.mouse.up();
  await page.waitForTimeout(3000);
  // playhead at the start and the video clip selected: the scene is the whole 12 s picture
  const ruler = await page.locator('.timeline-editor__ruler-row').first().boundingBox();
  const zeroX = (await page.locator('.clip-card').filter({ hasNotText: '(audio)' }).first().boundingBox())?.x;
  if (ruler && zeroX != null) await page.mouse.click(zeroX + 3, ruler.y + ruler.height / 2);
  await page.waitForTimeout(500);
  await page.locator('.clip-card').filter({ hasNotText: '(audio)' }).first().click({ position: { x: 120, y: 10 } }).catch(() => note('video clip not clicked'));
  await page.locator('[data-testid="overlay-lane"] button[aria-label^="Smart Speech"]').click({ timeout: 30000 });
  const modal = page.locator('.speech-modal');
  await modal.waitFor({ timeout: 30000 });
  await modal.locator('[data-provider="piper"]').click();
  await modal.locator('[data-k="text"]').fill(LINE);
  await modal.locator('[data-act="preview"]').click();
  for (let i = 0; i < 450; i++) {
    if (await modal.locator('audio.speech-modal__audio').evaluate((el) => !el.hidden && !!el.src).catch(() => false)) break;
    const errs = await modal.locator('.speech-modal__errors li:not(.is-busy)').allTextContents().catch(() => []);
    if (errs.length) throw new Error('Smart Speech reported: ' + errs.join(' | '));
    await page.waitForTimeout(2000);
  }
  await modal.locator('[data-fit-status]').waitFor({ timeout: 120000 });
  // the scene may be extended, so the line is not spoken faster again (a new recording would be timed again and drop the hand correction, see the audit)
  await modal.locator('[data-testid="fit-length-mode"]').selectOption('flexible', { timeout: 10000 }).catch(() => note('no flexible mode'));
  await modal.locator('[data-testid="fit-extend-limit"]').selectOption('10', { timeout: 10000 }).catch(() => note('no extend limit'));
  note('fit status', await modal.locator('[data-fit-status]').innerText().catch(() => ''));
  await page.waitForTimeout(2500);
  await modal.locator('[data-act="verify"]').click();
  note('verify clicked');
  await expect(modal.locator('[data-timing-label][data-verified="true"]')).toBeVisible({ timeout: 6 * 60 * 1000 });
  note('timing', await modal.locator('[data-timing-label]').innerText());
  // the Word times table: edit the word "Sarah" (row 1) so it starts 0.40 s later
  const openWords = async () => { for (let k = 0; k < 4 && !(await modal.locator('input[data-word-i="1"][data-word-edge="start"]').isVisible().catch(() => false)); k++) { await modal.locator('[data-word-times] summary').click(); await page.waitForTimeout(500); } };
  await openWords();
  const row = 1;
  const startIn = modal.locator(`input[data-word-i="${row}"][data-word-edge="start"]`);
  const endIn = modal.locator(`input[data-word-i="${row}"][data-word-edge="end"]`);
  const word = (await modal.locator(`[data-word-row="${row}"] th`).innerText()).trim();
  note('word row', { word, s0v: await startIn.inputValue() });
  const s0 = Number(await startIn.inputValue()), e0 = Number(await endIn.inputValue());
  const s1 = Math.round((s0 + 0.4) * 100) / 100, e1 = Math.round((e0 + 0.4) * 100) / 100;
  await openWords(); await endIn.fill(String(e1), { timeout: 15000 }); await endIn.blur();
  await openWords(); await startIn.fill(String(s1), { timeout: 15000 }); await startIn.blur();
  await page.waitForTimeout(800);
  const edited = await modal.locator(`[data-word-row="${row}"]`).getAttribute('data-edited');
  const label = await modal.locator('[data-timing-label]').innerText();
  note('word edited in the table', { word, was: [s0, e0], now: [s1, e1], editedFlag: edited, label });
  expect(edited).toBe('true');
  expect(label).toMatch(/adjusted by hand/);
  for (let k = 0; k < 4; k++) {
    await modal.locator('[data-act="add"]').click();
    if (await modal.waitFor({ state: 'detached', timeout: 20000 }).then(() => true).catch(() => false)) break;
    note('Add asked again', (await modal.locator('.speech-modal__errors').innerText().catch(() => '')).slice(0, 140));
  }
  await modal.waitFor({ state: 'detached', timeout: 60000 });
  await page.waitForTimeout(6000);
  const clipsOf = (store) => { const k = Object.keys(store).find((x) => /project\.json$/.test(x)); const pj = JSON.parse(store[k]); return pj.timelines?.[0]?.clips ?? []; };
  const ttsOf = (c) => { try { return JSON.parse(c.stage1_json || 'null')?.tts ?? null; } catch { return null; } };
  const wordOf = (tts) => (tts?.timing?.words ?? []).find((w, i) => i === row);
  const before = clipsOf(await page.evaluate(dumpStore));
  const bClip = before.find((c) => /^Speech:/.test(c.name));
  expect(bClip, 'the narration clip is saved').toBeTruthy();
  const bW = wordOf(ttsOf(bClip));
  note('saved before reload', { word: bW });
  expect(String(bW?.word).replace(/[^a-z]/gi, '').toLowerCase()).toBe(word.replace(/[^a-z]/gi, '').toLowerCase());
  expect(Math.abs(bW.startSec - s1), 'the saved start is the edited one').toBeLessThan(0.011);
  expect(Math.abs(bW.endSec - e1)).toBeLessThan(0.011);
  note('saved word record', bW);

  await open();
  await page.waitForTimeout(3000);
  const editTab2 = page.locator('.top-nav__tab', { hasText: /^\s*EDIT\s*$/i });
  if (!(await page.locator('[data-testid="overlay-lane"]').isVisible().catch(() => false))) {
    if (!(await editTab2.isVisible().catch(() => false))) { await page.getByText('Word edit persist').first().click({ timeout: 30000 }); const openBtn = page.getByRole('button', { name: 'Open', exact: true }); if (await openBtn.isVisible().catch(() => false)) await openBtn.click(); }
    await editTab2.click({ timeout: 120000 });
  }
  await page.locator('[data-testid="overlay-lane"]').waitFor({ timeout: 60000 });
  await page.waitForTimeout(4000);
  const after = clipsOf(await page.evaluate(dumpStore));
  const aClip = after.find((c) => c.id === bClip.id);
  expect(aClip, 'the narration clip is back after the reload').toBeTruthy();
  const aW = wordOf(ttsOf(aClip));
  note('saved after reload', { word: aW });
  expect(aW).toEqual(bW);
  // the editor uses the saved timing: select the narration clip and make captions from it; the cue that holds the edited word starts where the person put it
  await page.locator('.clip-card[data-tts="true"]').first().click({ position: { x: 20, y: 10 } });
  await page.locator('[data-testid="tl-captions"]').click();
  await page.waitForTimeout(1500);
  const cues = await page.locator('[data-testid="caption-cue"]').evaluateAll((els) => els.map((e) => ({ t: (e.textContent || '').replace('×', ''), s: Number(e.getAttribute('data-start-ms')), e: Number(e.getAttribute('data-end-ms')) })));
  const clipStartMs = Math.round(aClip.start_time * 1000);
  note('caption cues made from the reloaded timing', { cues, clipStartMs });
  await page.screenshot({ path: path.join(OUT, 'after-reload-captions.png') });
  const words = (ttsOf(aClip).timing.words);
  const cue = cues.find((c) => c.t.toLowerCase().includes(word.toLowerCase().replace(/[^a-z]/g, '')));
  note('cue holding the edited word', cue);
  expect(cue, 'a caption cue holds the edited word').toBeTruthy();
  // words are grouped into phrases: the edited word must lie inside its cue, at the edited (not the original) time
  expect(cue.s, 'the cue is not earlier than the first word').toBeGreaterThanOrEqual(clipStartMs + Math.round(words[0].startSec * 1000) - 30);
  const wordAbs = clipStartMs + Math.round(s1 * 1000);
  expect(wordAbs >= cue.s - 30 && wordAbs <= cue.e + 30, 'the edited time lies inside the cue').toBe(true);
  const verdict = expectNoPaid(net);
  note('paid-request check', { captured: verdict.total, paid: verdict.paid });
  fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify({ word, was: [s0, e0], now: [s1, e1], savedBefore: bW, savedAfter: aW, cues, clipStartMs, log }, null, 2));
  await context.close();
});
