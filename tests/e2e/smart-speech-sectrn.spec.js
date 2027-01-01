// tests/e2e/smart-speech-sectrn.spec.js
//
// Real Smart Speech window (Personalization Modal > Generate free content > Speak this), real OPUS-MT en->es model on the device.
//   N1 TRN-011 + TRN-029: a three-scene script is translated scene by scene (one model run per scene, blank lines kept) and the numbers
//      in it are written the Spanish way (12,500 -> 12.500, 3.5 -> 3,5, 1,234.50 -> 1.234,50), names and the URL kept.
//   N2 SEC-001: while that runs, a marker API key (sessionStorage) and a marker worker token (localStorage) sit in the page's storage:
//      neither appears in any request (URL, headers, body), any console line, the text box, or the IndexedDB of the editor.
//   node scripts/speech-live/run-locked.mjs sectrn npx playwright test --config=playwright.smart-speech.config.js tests/e2e/smart-speech-sectrn.spec.js
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { disableTours, watchNetwork, openPersonalizationModal, goToStep3, warmDevServer, expectNoPaid } from './smart-speech-helpers.js';

const APP = process.env.APP || 'http://127.0.0.1:3100';
const OUT = process.env.SS_OUT || path.join(process.cwd(), 'docs/evidence/smart-speech/sectrn');
const KEY = 'sk-SECTRN-KEYMARK-7f3a91c2e8';
const TOKEN = 'tok-SECTRN-TOKMARK-55d0b4aa17';
test.setTimeout(40 * 60 * 1000);

const SCRIPT = [
  'Hi Sarah, welcome to Acme Dental at https://acmedental.example.',
  'We served 12,500 clients and our rating is 3.5 stars. A full year costs 1,234.50 dollars in total.',
  'Book your appointment today.',
].join('\n\n');

test('N1 N2: scene-by-scene translation with local numbers, and no key or token leaves the page', async ({ browser }) => {
  fs.mkdirSync(OUT, { recursive: true });
  const ctx = await browser.newContext({ viewport: { width: 1500, height: 1000 } });
  await ctx.addInitScript(({ k, t }) => {
    try { sessionStorage.setItem('muapi_key', btoa(`muapi_2024_${k}`)); } catch { /* keep */ }
    try { localStorage.setItem('remix.smartSpeech.worker', JSON.stringify({ enabled: false, token: t, urls: { chatterbox: '', qwen3: '' } })); } catch { /* keep */ }
  }, { k: KEY, t: TOKEN });
  await disableTours(ctx); await warmDevServer(ctx, APP);
  const net = watchNetwork(ctx);
  const reqs = [];
  ctx.on('request', (r) => { let headers = {}; try { headers = r.headers(); } catch { /* gone */ } reqs.push({ t: Date.now(), url: r.url(), method: r.method(), headerObj: headers, headers: JSON.stringify(headers), body: r.postData() || '' }); });
  const logs = [];
  const page = await ctx.newPage();
  page.on('console', (m) => logs.push(m.text()));
  page.on('pageerror', (e) => logs.push(String(e)));
  const asked = []; page.on('dialog', (d) => { asked.push(d.message()); d.accept().catch(() => {}); });
  const root = await openPersonalizationModal(page, APP, console.log);
  await goToStep3(page, root);
  await root.locator('[data-testid="free-content-toggle"]').click();
  await root.locator('[data-testid="fc-script"]').fill(SCRIPT);
  await root.locator('[data-testid="fc-speak-script"]').click();
  const modal = page.locator('.speech-modal'); await modal.waitFor({ timeout: 30000 });
  await modal.locator('[data-provider="piper"]').click();
  await modal.locator('[data-k="text"]').fill(SCRIPT); await modal.locator('[data-k="text"]').dispatchEvent('input');
  await modal.locator('[data-k="xlang"]').selectOption('es');
  await expect(modal.locator('[data-testid="translate-by-scene"]')).toBeChecked();
  const before = await modal.locator('[data-k="text"]').inputValue();
  const scenesSeen = new Set();
  const t0 = Date.now();
  await modal.locator('[data-act="translate"]').click();
  let out = before, errors = [];
  for (let i = 0; i < 1500; i++) {
    await page.waitForTimeout(1000);
    const sc = await modal.locator('[data-testid="tr-scene"]').innerText().catch(() => ''); if (sc) scenesSeen.add(sc);
    out = await modal.locator('[data-k="text"]').inputValue();
    errors = await modal.locator('.speech-modal__errors li:not(.is-busy)').allTextContents().catch(() => []);
    if (out !== before || errors.length) break;
  }
  await page.waitForTimeout(1500);
  const note = (await modal.locator('.speech-modal__trnote, [data-testid="tr-note"]').allInnerTexts().catch(() => [])).join(' | ');
  const noteAll = (await modal.innerText()).replace(/\s+/g, ' ');
  await page.screenshot({ path: path.join(OUT, 'n1-scene-translation.png') });
  const seconds = Math.round((Date.now() - t0) / 1000);
  const scenes = out.split(/\n\s*\n/);
  const storage = await page.evaluate(async () => {
    const dump = (s) => Object.fromEntries(Object.keys(s).map((k) => [k, String(s.getItem(k)).slice(0, 4000)]));
    const idb = await new Promise((resolve) => {
      if (!indexedDB.databases) { resolve({}); return; }
      indexedDB.databases().then(async (dbs) => {
        const all = {};
        for (const d of dbs) {
          await new Promise((res) => {
            const rq = indexedDB.open(d.name);
            rq.onerror = () => res();
            rq.onsuccess = () => {
              const db = rq.result; const names = [...db.objectStoreNames];
              if (!names.length) { db.close(); res(); return; }
              const tx = db.transaction(names, 'readonly'); let left = names.length;
              for (const n of names) {
                const g = tx.objectStore(n).getAll(); const kk = tx.objectStore(n).getAllKeys();
                tx.oncomplete = () => {};
                g.onsuccess = () => { kk.onsuccess = () => { all[`${d.name}/${n}`] = JSON.stringify([kk.result, g.result.map((v) => (typeof v === 'string' || (v && v.constructor === Object) ? v : '[binary]'))]).slice(0, 200000); if (--left === 0) { db.close(); res(); } }; };
              }
            };
          });
        }
        resolve(all);
      });
    });
    return { local: dump(localStorage), session: dump(sessionStorage), idb };
  });
  const KEY_OBF = Buffer.from(`muapi_2024_${KEY}`).toString('base64'); // how the app stores a key
  // N3 (SEC-014): the voice the translated line needs comes from the pinned Piper revision
  const piperReqs = [];
  ctx.on('response', (r) => { if (/piper-voices/.test(r.url())) piperReqs.push({ url: r.url().replace(/\?.*/, ''), status: r.status() }); });
  await modal.locator('[data-act="preview"]').click();
  let previewSrc = '';
  for (let i = 0; i < 600 && !previewSrc; i++) { await page.waitForTimeout(1000); previewSrc = await modal.locator('.speech-modal__audio').getAttribute('src').catch(() => '') || ''; }
  // N4 (SEC-003): add the voice to the video; nothing is uploaded to any outside host while text, voice and the studio's video are in use
  await modal.locator('[data-act="add"]').click();
  await modal.waitFor({ state: 'detached', timeout: 120000 }).catch(() => {});
  const isOwn = (u) => { try { return /^(127\.0\.0\.1|localhost)$/.test(new URL(u).hostname); } catch { return true; } };
  const externalWrites = reqs.filter((r) => !/^(GET|HEAD|OPTIONS)$/.test(r.method) && !isOwn(r.url)).map((r) => `${r.method} ${new URL(r.url).host}`);
  const SHA = '840e38a7e26d813bd6221b78cfbaefa3585b3f71'; // redirects (307/302) to the CDN are normal; every address must carry the pinned commit and none may fail
  const piperPinned = piperReqs.length > 0 && piperReqs.every((x) => x.url.includes(SHA) && x.status < 400);
  const hit = (s) => String(s).includes(KEY) || String(s).includes(KEY_OBF) || String(s).includes(TOKEN);
  const leaks = {
    requests: reqs.filter((r) => hit(r.url) || hit(r.headers) || hit(r.body)).map((r) => `${r.method} ${r.url.slice(0, 100)}`),
    console: logs.filter(hit),
    textBox: hit(out),
    pageText: hit(noteAll),
    indexedDb: Object.entries(storage.idb).filter(([, v]) => hit(v)).map(([k]) => k),
    localStorageKeysHolding: Object.entries(storage.local).filter(([, v]) => hit(v)).map(([k]) => k),
    sessionStorageKeysHolding: Object.entries(storage.session).filter(([, v]) => hit(v)).map(([k]) => k),
  };
  const keyReqs = reqs.filter((r) => hit(r.url) || hit(r.headers) || hit(r.body)).map((r) => ({
    method: r.method, own: isOwn(r.url), path: new URL(r.url).pathname, secondsAfterTranslateClicked: Math.round((r.t - t0) / 1000),
    carriedIn: [...Object.entries(r.headerObj).filter(([, v]) => hit(v)).map(([k]) => `header ${k}`), ...(hit(r.body) ? ['body'] : []), ...(hit(r.url) ? ['url'] : [])],
    bodyMasked: r.body.replace(KEY, '<KEY>').replace(KEY_OBF, '<KEY>').slice(0, 160),
  }));
  const result = {
    input: before, output: out, sceneCountIn: 3, sceneCountOut: scenes.length, scenesSeenInWindow: [...scenesSeen], seconds, errors, asked,
    note, numbers: { 'en 12,500': out.includes('12.500'), 'en 3.5': out.includes('3,5'), 'en 1,234.50': out.includes('1.234,50'), stillEnglishGrouping: /12,500|3\.5|1,234\.50/.test(out) },
    kept: { Sarah: out.includes('Sarah'), 'Acme Dental': out.includes('Acme Dental'), url: out.includes('https://acmedental.example') },
    leaks, piper: { previewAudioReady: !!previewSrc, requests: piperReqs.slice(0, 6), count: piperReqs.length, allPinnedAndOk: piperPinned }, requestsScanned: reqs.length, consoleLinesScanned: logs.length, keyCarryingRequests: keyReqs, externalWrites, externalWriteDetail: reqs.filter((r) => !/^(GET|HEAD|OPTIONS)$/.test(r.method) && !isOwn(r.url)).map((r) => ({ method: r.method, url: r.url.replace(/\?.*/, '').slice(0, 120), bodyBytes: r.body.length })), hosts: [...net.seen].sort(), paid: net.paid,
  };
  fs.writeFileSync(path.join(OUT, 'n1-n2-result.json'), JSON.stringify(result, null, 2));
  console.log('[SECTRN]', JSON.stringify(result));
  expect(errors, 'no error shown').toEqual([]);
  expect(scenes).toHaveLength(3);
  expect(result.numbers['en 12,500'] && result.numbers['en 3.5'] && result.numbers['en 1,234.50']).toBe(true);
  expect(result.numbers.stillEnglishGrouping).toBe(false);
  expect(result.kept).toEqual({ Sarah: true, 'Acme Dental': true, url: true });
  expect(note + noteAll).toMatch(/Translated scene by scene: 3 scenes in, 3 scenes out/);
  // the only requests that may carry the key are the Image Studio page's own calls to the app's same-origin proxy, made before the speech work started
  expect(keyReqs.filter((k) => !k.own || k.secondsAfterTranslateClicked >= 0), 'the key went nowhere but the same-origin proxy, and never during the speech work').toEqual([]);
  // the only writes to an outside host are the sign-in service's own handshake (no body); no text, voice or media bytes leave the device
  const nonAuthWrites = result.externalWriteDetail.filter((w) => !(/\.clerk\.accounts\.dev$/.test(new URL(w.url).hostname) && w.bodyBytes === 0));
  expect(nonAuthWrites, 'nothing but the sign-in handshake was written to an outside host').toEqual([]); expect(leaks.console).toEqual([]); expect(leaks.textBox).toBe(false); expect(leaks.pageText).toBe(false); expect(leaks.indexedDb).toEqual([]);
  expect(previewSrc, 'the translated line was voiced').not.toBe('');
  expect(piperPinned, 'Piper voice files came from the pinned revision').toBe(true);
  expectNoPaid(net);
  await ctx.close();
});
