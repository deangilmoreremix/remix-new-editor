// tests/e2e/smart-speech-extra-Z-sec-project-integrity.spec.js
//
// SEC-004 "Secure project persistence": a project saved by the REAL Timeline Editor carries a SHA-256 checksum in the browser's store (IndexedDB "remix-cinegen-web").
// The checksum equals the hash of the stored text (computed here independently with SubtleCrypto). The stored project is then changed by hand (a damaged or edited store):
// the app refuses to open it and says why, while an untouched project opens normally. Nothing mocked.
//   APP=http://127.0.0.1:3471 node scripts/speech-live/run-locked.mjs feat2 npx playwright test -c playwright.smart-speech.config.js tests/e2e/smart-speech-extra-Z-sec-project-integrity.spec.js
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { newAppContext, watchNetwork, watchPage } from './smart-speech-helpers.js';

const APP = process.env.APP || 'http://127.0.0.1:3471';
const EV = path.join(process.cwd(), 'docs/evidence/smart-speech/feat2');
test.setTimeout(20 * 60 * 1000);

const dump = () => new Promise((resolve) => {
  const req = indexedDB.open('remix-cinegen-web');
  req.onerror = () => resolve({});
  req.onsuccess = () => {
    const db = req.result; const out = {};
    const tx = db.transaction('kv', 'readonly'); const st = tx.objectStore('kv'); const keys = st.getAllKeys(); const vals = st.getAll();
    tx.oncomplete = () => { keys.result.forEach((k, i) => { out[String(k)] = vals.result[i]; }); db.close(); resolve(out); };
  };
});
const sha = async (text) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))].map((b) => b.toString(16).padStart(2, '0')).join('');

test('SEC-004: a saved project is checksummed, and a project whose stored data changed is refused', async ({ browser }) => {
  fs.mkdirSync(EV, { recursive: true });
  const log = []; const note = (k, v) => { log.push({ t: new Date().toISOString(), k, v }); console.log('[sec-project]', k, typeof v === 'string' ? v : JSON.stringify(v)?.slice(0, 700) ?? ''); };
  const ctx = await newAppContext(browser); const net = watchNetwork(ctx);
  const page = await ctx.newPage(); watchPage(page, note);
  page.on('dialog', (d) => { note('dialog', d.message().slice(0, 200)); d.accept().catch(() => {}); });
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
    if (await nameBox.isVisible({ timeout: 3000 }).catch(() => false)) await nameBox.fill('Integrity test project');
    const create = page.getByRole('button', { name: /^(create|start|ok|continue)/i }).first();
    if (await create.isVisible({ timeout: 3000 }).catch(() => false)) await create.click();
  }
  await editTab.click({ timeout: 120000 });
  await page.locator('[data-testid="overlay-lane"]').waitFor({ timeout: 60000 });
  await page.waitForTimeout(6000); // let the editor save
  await page.screenshot({ path: path.join(EV, 'sec-project-1-saved.png') });

  // 1. the stored project and its checksum
  const store = await page.evaluate(dump);
  const key = Object.keys(store).find((k) => /^projects\/[^/]+\/project\.json$/.test(k));
  expect(key, 'a project is stored').toBeTruthy();
  const stored = store[key]; const checksum = store[`${key}.sha256`];
  const expected = await page.evaluate(sha, stored);
  note('stored project', { key, chars: stored.length, checksum, independentSha256: expected });
  expect(checksum, 'the stored checksum is the SHA-256 of the stored text').toBe(expected);
  const name = JSON.parse(stored).project.name;

  // reopen the project from the Project Manager, the way a person does after the page was reloaded
  const reopen = async (title) => {
    await open(); await page.waitForTimeout(3000);
    if (await page.locator('[data-testid="overlay-lane"]').isVisible().catch(() => false)) return true;
    if (!(await editTab.isVisible().catch(() => false))) {
      await page.getByText(title).first().click({ timeout: 30000 }).catch(() => {});
      const openBtn = page.getByRole('button', { name: 'Open', exact: true });
      if (await openBtn.isVisible({ timeout: 3000 }).catch(() => false)) await openBtn.click();
      await page.waitForTimeout(2500);
    }
    if (await editTab.isVisible().catch(() => false)) { await editTab.click({ timeout: 30000 }).catch(() => {}); }
    return page.locator('[data-testid="overlay-lane"]').waitFor({ timeout: 20000 }).then(() => true).catch(() => false);
  };
  // 2. an untouched project reopens
  const opensClean = await reopen('Integrity test project');
  note('untouched project after reload', { opensClean });
  await page.screenshot({ path: path.join(EV, 'sec-project-2-reopened.png') });
  expect(opensClean, 'the untouched project opens').toBeTruthy();

  // 3. the stored data is changed by hand (the checksum is left as it was)
  const tampered = stored.replace(`"name":"${name}"`, `"name":"${name} (edited outside the app)"`);
  expect(tampered).not.toBe(stored);
  await page.evaluate(({ key: k, text }) => new Promise((resolve) => { const r = indexedDB.open('remix-cinegen-web'); r.onsuccess = () => { const db = r.result; const tx = db.transaction('kv', 'readwrite'); tx.objectStore('kv').put(text, k); tx.oncomplete = () => { db.close(); resolve(); }; }; }), { key, text: tampered });
  const openedTampered = await reopen('Integrity test project');
  await page.waitForTimeout(2000);
  await page.screenshot({ path: path.join(EV, 'sec-project-3-tampered.png') });
  // ask the store the way the app does, and read what the screen says
  const body = (await page.locator('body').innerText()).replace(/\s+/g, ' ');
  const stillOpened = openedTampered || /Integrity test project \(edited outside the app\)/.test(body);
  const said = /integrity check/i.test(body);
  const result = await page.evaluate(async (k) => { try { const api = window.electronAPI || window.api; if (!api) return { noApi: true }; return { keys: Object.keys(api).slice(0, 20) }; } catch (e) { return { err: String(e) }; } }, key);
  note('after tampering', { stillOpened, said, result, bodyStart: body.slice(0, 400) });
  fs.writeFileSync(path.join(EV, 'sec-project-integrity.json'), JSON.stringify({ key, checksum, independentSha256: expected, matches: checksum === expected, untouchedReopened: opensClean, tampered: { stillOpenedTamperedProject: stillOpened, screenSaysIntegrity: said }, bodyStart: body.slice(0, 600), hosts: [...net.seen].sort() }, null, 2));
  expect(stillOpened, 'the changed project is not opened').toBe(false);
  expect(said, 'the screen says the project failed its integrity check').toBe(true);
  await ctx.close();
});
