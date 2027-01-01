// tests/e2e/smart-speech-extra-Z-sec-batch-clear.spec.js
//
// SEC-005 "Safe recipient storage": a real 2-recipient batch is made in the Personalization Modal (Kokoro voice, nothing mocked). Before "Clear batch" the browser's storage
// (every IndexedDB database and store, localStorage, sessionStorage, Cache Storage, OPFS) is scanned for the recipients' names, businesses and e-mail addresses: they ARE there
// (the scan can see them). After "Clear batch" the same scan finds none of them, no stored audio or video of the batch, and no batch id in localStorage.
//   APP=http://127.0.0.1:3471 node scripts/speech-live/run-locked.mjs feat2 npx playwright test -c playwright.smart-speech.config.js tests/e2e/smart-speech-extra-Z-sec-batch-clear.spec.js
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { newAppContext, watchNetwork, watchPage, warmDevServer, openPersonalizationModal, goToStep3, tickFeature, expectNoPaid } from './smart-speech-helpers.js';

const APP = process.env.APP || 'http://127.0.0.1:3471';
const OUT = process.env.SS_OUT || path.join(process.cwd(), 'test-results/feat2-sec-batch');
const EV = path.join(process.cwd(), 'docs/evidence/smart-speech/feat2');
const PEOPLE = [['Sarah', 'Maple Dental', 'sarah.zq1@example.test'], ['Marcus', 'Iron Anchor Roofing', 'marcus.zq2@example.test']];
const MARKERS = ['Sarah', 'Marcus', 'Maple Dental', 'Iron Anchor', 'sarah.zq1', 'marcus.zq2'];
test.setTimeout(60 * 60 * 1000);

/** Everything the page keeps: returns { hits: [{where, marker}], stores: [...], blobs: [...] } */
const scanFn = async ({ markers }) => {
  const out = { hits: [], stores: [], bigBlobs: [], localStorage: {}, sessionStorage: {}, cacheNames: [], opfs: [] };
  const look = (where, v) => {
    let s = '';
    try { s = typeof v === 'string' ? v : JSON.stringify(v, (k, x) => (x instanceof Blob ? `[blob ${x.size}]` : x instanceof ArrayBuffer ? `[buffer ${x.byteLength}]` : ArrayBuffer.isView(x) ? `[view ${x.byteLength}]` : x)) || ''; } catch { s = String(v); }
    for (const m of markers) if (s.toLowerCase().includes(m.toLowerCase())) out.hits.push({ where, marker: m });
  };
  const blobsIn = (where, v) => { if (v instanceof Blob && v.size > 20000) out.bigBlobs.push({ where, size: v.size, type: v.type }); else if (v instanceof ArrayBuffer && v.byteLength > 20000) out.bigBlobs.push({ where, size: v.byteLength, type: 'buffer' }); else if (ArrayBuffer.isView(v) && v.byteLength > 20000) out.bigBlobs.push({ where, size: v.byteLength, type: 'view' }); else if (v && typeof v === 'object' && !(v instanceof Blob)) { for (const k of Object.keys(v)) { try { blobsIn(where + '.' + k, v[k]); } catch { /* skip */ } } } };
  const dbs = (await indexedDB.databases?.()) ?? [];
  for (const info of dbs) {
    await new Promise((resolve) => {
      const req = indexedDB.open(info.name);
      req.onerror = () => resolve();
      req.onsuccess = async () => {
        const db = req.result;
        for (const name of [...db.objectStoreNames]) {
          await new Promise((res) => {
            const tx = db.transaction(name, 'readonly'); const st = tx.objectStore(name);
            const keys = st.getAllKeys(); const vals = st.getAll();
            tx.oncomplete = () => { out.stores.push({ db: info.name, store: name, entries: keys.result.length }); keys.result.forEach((k, i) => { const w = `idb:${info.name}/${name}/${String(k).slice(0, 80)}`; look(w, k); look(w, vals.result[i]); blobsIn(w, vals.result[i]); }); res(); };
            tx.onerror = tx.onabort = () => res();
          });
        }
        db.close(); resolve();
      };
    });
  }
  for (const [store, key] of [[localStorage, 'localStorage'], [sessionStorage, 'sessionStorage']]) for (let i = 0; i < store.length; i++) { const k = store.key(i); out[key][k] = String(store.getItem(k)).slice(0, 80); look(`${key}:${k}`, k); look(`${key}:${k}`, store.getItem(k)); }
  try { out.cacheNames = await caches.keys(); for (const n of out.cacheNames) { const c = await caches.open(n); for (const r of await c.keys()) look(`cache:${n}`, r.url); } } catch { /* none */ }
  try { const walk = async (dir, p) => { for await (const [name, h] of dir.entries()) { out.opfs.push(p + name); look('opfs:' + p + name, name); if (h.kind === 'directory') await walk(h, p + name + '/'); } }; await walk(await navigator.storage.getDirectory(), ''); } catch { /* none */ }
  return out;
};

test('SEC-005: after Clear batch nothing of the recipients is left in the browser', async ({ browser }) => {
  fs.mkdirSync(OUT, { recursive: true }); fs.mkdirSync(EV, { recursive: true });
  const log = []; const note = (k, v) => { log.push({ t: new Date().toISOString(), k, v }); console.log('[sec-batch]', k, typeof v === 'string' ? v : JSON.stringify(v)?.slice(0, 600) ?? ''); };
  const ctx = await newAppContext(browser); await warmDevServer(ctx, APP);
  const net = watchNetwork(ctx); const page = await ctx.newPage(); watchPage(page, note);
  page.on('dialog', (d) => { d.accept().catch(() => {}); });
  const root = await openPersonalizationModal(page, APP, note);
  await goToStep3(page, root);
  await tickFeature(root, 'batch-video-mp4');
  const panel = root.locator('[data-testid="batchvid-panel"]'); await panel.waitFor({ timeout: 30000 });
  const clear = panel.locator('[data-testid="batchvid-clear"]');
  if (await clear.isVisible({ timeout: 3000 }).catch(() => false)) await clear.click();
  await panel.locator('[data-testid="batchvid-provider"]').selectOption('local');
  const csv = ['First name,Business,Email,Offer,CTA', ...PEOPLE.map(([n, b, e]) => `${n},"${b}",${e},10 percent off,Call today`)].join('\n');
  await panel.locator('[data-testid="batchvid-csv-text"]').fill(csv);
  await panel.locator('[data-testid="batchvid-csv-read"]').click();
  await panel.locator('[data-testid="batchvid-mapping"]').waitFor();
  await panel.locator('[data-testid="batchvid-script"]').fill('Hi {{firstName}}, this video is for {{businessName}}.');
  await panel.locator('[data-testid="batchvid-size"]').selectOption('360');
  await panel.locator('[data-testid="batchvid-concurrency"]').selectOption('1');
  await panel.locator('[data-testid="batchvid-consent"]').check();
  await expect(panel.locator('[data-testid="batchvid-summary-pre"]')).toContainText('2 recipients · 2 ready');
  await panel.locator('[data-testid="batchvid-approve"]').check();
  await panel.locator('[data-testid="batchvid-start"]').click();
  const t0 = Date.now(); let summary = '';
  for (;;) {
    summary = await panel.locator('[data-testid="batchvid-summary"]').innerText({ timeout: 8000 }).catch(() => '');
    if (/Finished · 2 of 2 done/.test(summary)) break;
    if (/Finished/.test(summary)) throw new Error('finished with failures: ' + summary);
    if (Date.now() - t0 > 40 * 60 * 1000) throw new Error('not finished: ' + summary);
    await page.waitForTimeout(3000);
  }
  note('batch finished', summary);
  const before = await page.evaluate(scanFn, { markers: MARKERS });
  note('BEFORE Clear batch', { hits: before.hits.length, markersFound: [...new Set(before.hits.map((h) => h.marker))], bigBlobs: before.bigBlobs.length, stores: before.stores, localStorage: before.localStorage });
  await page.screenshot({ path: path.join(EV, 'sec-batch-before-clear.png') });
  expect(before.hits.length, 'the scan can see the recipients while the batch exists (positive control)').toBeGreaterThan(0);
  await panel.locator('[data-testid="batchvid-clear"]').click();
  await expect(panel.locator('[data-testid="batchvid-job"]')).toHaveCount(0, { timeout: 30000 });
  await page.waitForTimeout(3000);
  const after = await page.evaluate(scanFn, { markers: MARKERS });
  note('AFTER Clear batch', { hits: after.hits, bigBlobs: after.bigBlobs, stores: after.stores, localStorage: after.localStorage, cacheNames: after.cacheNames, opfs: after.opfs });
  await page.screenshot({ path: path.join(EV, 'sec-batch-after-clear.png') });
  const batchKeys = Object.keys(after.localStorage).filter((k) => /batch|video-run|last-run/i.test(k));
  fs.writeFileSync(path.join(EV, 'sec-batch-clear.json'), JSON.stringify({ summary, markers: MARKERS, before: { hits: before.hits.length, found: [...new Set(before.hits.map((h) => h.marker))], whereSample: before.hits.slice(0, 8), bigBlobs: before.bigBlobs, stores: before.stores }, after: { hits: after.hits, bigBlobs: after.bigBlobs, stores: after.stores, localStorageBatchKeys: batchKeys, cacheNames: after.cacheNames, opfs: after.opfs }, hosts: [...net.seen].sort() }, null, 2));
  expect(after.hits, 'no recipient name, business or e-mail is left anywhere in the browser').toEqual([]);
  expect(after.bigBlobs.filter((b) => /batch|video|speech/i.test(b.where)), 'no stored audio or video of the batch is left').toEqual([]);
  expect(batchKeys, 'no batch id is left in localStorage').toEqual([]);
  expectNoPaid(net);
  await ctx.close();
});
