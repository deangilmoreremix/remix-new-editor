// tests/e2e/smart-speech-extra-D-persist.spec.js
//
// Persistence through the REAL Timeline Editor: new project -> upload a video -> real Smart Speech narration -> the project is saved
// (IndexedDB) -> the page is reloaded -> the project is reopened from the Project Manager -> the narration clip, its timing and its
// captions are back, and the restored clip's audio still plays. Nothing mocked.
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { newAppContext, watchNetwork, watchPage, makeTestVideo, expectNoPaid } from './smart-speech-helpers.js';

const APP = process.env.APP || 'http://127.0.0.1:3100';
const OUT = process.env.SS_OUT || path.join(process.cwd(), 'docs/evidence/smart-speech/real-app-extra/D-persist');
const LINE = 'Hi Sarah, welcome to Acme Dental. Schedule your appointment today.';
test.setTimeout(40 * 60 * 1000);

// every JSON value stored by the editor's web store (IndexedDB database "remix-cinegen-web", store "kv")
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

test('D: save a project with speech, reload, narration / timing / captions are restored', async ({ browser }) => {
  fs.mkdirSync(OUT, { recursive: true });
  const log = []; const note = (k, v) => { log.push({ t: new Date().toISOString(), k, v }); console.log('[D]', k, typeof v === 'string' ? v : JSON.stringify(v) ?? ''); };
  const source = makeTestVideo(OUT);
  const ctx = await newAppContext(browser); const net = watchNetwork(ctx);
  const page = await ctx.newPage(); watchPage(page, note);
  const open = async () => {
    await page.goto(`${APP}/?dev#/timeline`, { waitUntil: 'domcontentloaded' });
    const skip = page.getByRole('button', { name: 'Skip for now' });
    await skip.waitFor({ timeout: 8000 }).then(() => skip.click()).catch(() => {});
    await page.evaluate(() => document.querySelectorAll('div.fixed.inset-0').forEach((e) => { if (/API keys/.test(e.innerText)) e.remove(); })).catch(() => {});
  };
  await open();
  const editTab = page.locator('.top-nav__tab', { hasText: /^\s*EDIT\s*$/i });
  const newProject = page.getByRole('button', { name: 'New Project', exact: true });
  await Promise.race([editTab.waitFor({ timeout: 90000 }), newProject.waitFor({ timeout: 90000 })]).catch(() => {});
  if (!(await editTab.isVisible().catch(() => false))) {
    await newProject.click();
    const nameBox = page.getByRole('textbox').first();
    if (await nameBox.isVisible({ timeout: 3000 }).catch(() => false)) await nameBox.fill('Persist test project');
    const create = page.getByRole('button', { name: /^(create|start|ok|continue)/i }).first();
    if (await create.isVisible({ timeout: 3000 }).catch(() => false)) await create.click();
  }
  await editTab.click({ timeout: 120000 });
  await page.locator('[data-testid="overlay-lane"]').waitFor({ timeout: 60000 });
  const chooser = page.waitForEvent('filechooser', { timeout: 30000 });
  await page.getByText('Add your video', { exact: true }).first().click();
  await (await chooser).setFiles(source);
  await page.waitForTimeout(5000);
  note('video uploaded');

  await page.locator('[data-testid="overlay-lane"] button[aria-label^="Smart Speech"]').click({ timeout: 30000 });
  const modal = page.locator('.speech-modal');
  await modal.waitFor({ timeout: 30000 });
  await modal.locator('[data-provider="piper"]').click();
  await modal.locator('[data-k="text"]').fill(LINE);
  await modal.locator('[data-act="preview"]').click();
  for (let i = 0; i < 300; i++) {
    if (await modal.locator('audio.speech-modal__audio').evaluate((el) => !el.hidden && !!el.src).catch(() => false)) break;
    const errs = await modal.locator('.speech-modal__errors li:not(.is-busy)').allTextContents().catch(() => []);
    if (errs.length) throw new Error('Smart Speech reported: ' + errs.join(' | '));
    await page.waitForTimeout(2000);
  }
  await modal.locator('[data-act="add"]').click();
  await modal.waitFor({ state: 'detached', timeout: 60000 }).catch(() => {});
  await page.waitForTimeout(6000); // let the editor save
  await page.screenshot({ path: path.join(OUT, 'd1-before-reload.png') });
  note('narration added');

  const clipsOf = (store) => { const k = Object.keys(store).find((x) => /project\.json$/.test(x)); const pj = JSON.parse(store[k]); return { key: k, pj, clips: (pj.timelines?.[0]?.clips ?? []) }; };
  const ttsOf = (c) => { try { return JSON.parse(c.stage1_json || 'null')?.tts ?? null; } catch { return null; } };
  const before = await page.evaluate(dumpStore);
  fs.writeFileSync(path.join(OUT, 'store-before-reload.json'), JSON.stringify(before, null, 1));
  const b = clipsOf(before);
  const bClip = b.clips.find((c) => /^Speech:/.test(c.name));
  note('stored keys', Object.keys(before).map((k) => `${k} (${before[k].length} chars)`));
  expect(bClip, 'the narration clip is saved in the project').toBeTruthy();
  const bTts = ttsOf(bClip);
  note('saved tts', bTts);
  expect(bTts, 'the narration settings (tts) are saved with the clip').toBeTruthy();
  expect(bTts.text).toBe(LINE);
  expect(String(bTts.provider ?? bTts.engine ?? '')).toMatch(/piper/i);
  const laneBefore = await page.locator('[data-testid="overlay-lane"]').innerText();
  note('overlay lane before', laneBefore.replace(/\s+/g, ' ').slice(0, 300));

  await open();
  await page.waitForTimeout(3000);
  // reopen the project from the Project Manager when the editor does not come back on its own
  const editTab2 = page.locator('.top-nav__tab', { hasText: /^\s*EDIT\s*$/i });
  if (!(await page.locator('[data-testid="overlay-lane"]').isVisible().catch(() => false))) {
    if (!(await editTab2.isVisible().catch(() => false))) { await page.getByText('Persist test project').first().click({ timeout: 30000 }); const openBtn = page.getByRole('button', { name: 'Open', exact: true }); if (await openBtn.isVisible().catch(() => false)) await openBtn.click(); }
    await editTab2.click({ timeout: 120000 });
  }
  await page.locator('[data-testid="overlay-lane"]').waitFor({ timeout: 60000 });
  await page.waitForTimeout(4000);
  await page.screenshot({ path: path.join(OUT, 'd2-after-reload.png') });
  const after = await page.evaluate(dumpStore);
  fs.writeFileSync(path.join(OUT, 'store-after-reload.json'), JSON.stringify(after, null, 1));
  const a = clipsOf(after);
  const aClip = a.clips.find((c) => c.id === bClip.id);
  expect(aClip, 'the same narration clip is still in the project after reload').toBeTruthy();
  expect(ttsOf(aClip), 'narration settings and timing are the same after reload').toEqual(bTts);
  expect(aClip.duration).toBeCloseTo(bClip.duration, 3);
  expect(aClip.start_time).toBe(bClip.start_time);
  const laneAfter = await page.locator('[data-testid="overlay-lane"]').innerText();
  note('overlay lane after', laneAfter.replace(/\s+/g, ' ').slice(0, 300));
  expect(await page.getByText(/Speech: Hi Sarah/).first().isVisible().catch(() => false), 'narration clip is drawn on the timeline after reload').toBeTruthy();
  // the restored clip's audio is playable: its asset url (re-minted blob) decodes in the page with the saved length
  const playable = await page.evaluate(async () => {
    const urls = [...document.querySelectorAll('audio,video')].map((e) => e.currentSrc || e.src).filter((u) => u && u.startsWith('blob:'));
    const out = [];
    for (const u of urls) { try { const buf = await (await fetch(u)).arrayBuffer(); const ctx = new AudioContext(); const d = await ctx.decodeAudioData(buf.slice(0)); out.push({ dur: d.duration }); ctx.close(); } catch (e) { out.push({ err: String(e) }); } }
    return out;
  });
  note('blob media decodable after reload', playable);
  // the narration file itself is kept in the browser's media store (IndexedDB "cinegen-local-media") under the clip's asset id and decodes to the saved length
  const kept = await page.evaluate(async (assetId) => {
    const e = await new Promise((resolve) => { const r = indexedDB.open('cinegen-local-media'); r.onerror = () => resolve(null); r.onsuccess = () => { const db = r.result; if (!db.objectStoreNames.contains('blobs')) { resolve(null); return; } const q = db.transaction('blobs').objectStore('blobs').get(assetId); q.onsuccess = () => resolve(q.result ?? null); q.onerror = () => resolve(null); }; });
    if (!e) return { found: false };
    try { const ctx = new AudioContext(); const d = await ctx.decodeAudioData(await e.blob.arrayBuffer()); ctx.close(); return { found: true, dur: d.duration, size: e.size, type: e.type }; } catch (err) { return { found: true, err: String(err) }; }
  }, bClip.asset_id);
  note('narration file kept in browser media store', kept);
  expect(kept.found, 'the narration audio is stored for the next session').toBeTruthy();
  expect(Math.abs(kept.dur - bClip.duration)).toBeLessThan(0.2);
  const ok = playable.filter((p) => p.dur && Math.abs(p.dur - bClip.duration) < 0.2);
  note('restored narration audio length matches', ok.length);
  expect(ok.length, 'the restored narration audio still decodes and has its saved length').toBeGreaterThan(0);
  expectNoPaid(net);
  fs.writeFileSync(path.join(OUT, 'run-log.json'), JSON.stringify(log, null, 2));
});
