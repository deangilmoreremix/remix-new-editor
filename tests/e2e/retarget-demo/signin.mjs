/* global process, console, window, setTimeout */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';
const dir = process.argv[2] || process.env.RETARGET_DEMO_DIR || path.join(os.tmpdir(), 'retarget-demo');
fs.mkdirSync(dir, { recursive: true });
const email = process.env.QA_TEST_EMAIL;
const browser = await chromium.launch({ args: ['--no-sandbox'] });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
const page = await ctx.newPage();
await page.goto('https://smartvid.app/sign-in', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => window.Clerk && window.Clerk.loaded, null, { timeout: 60000 });
await page.evaluate(async (em) => {
  const si = await window.Clerk.client.signIn.create({ identifier: em });
  const f = si.supportedFirstFactors.find((x) => x.strategy === 'email_code');
  if (!f) throw new Error('email_code not available');
  await si.prepareFirstFactor({ strategy: 'email_code', emailAddressId: f.emailAddressId });
}, email);
fs.writeFileSync(`${dir}/code-requested`, '1');
console.log('code requested; waiting for code file');
const codeFile = `${dir}/code.txt`;
for (let i = 0; i < 300 && !fs.existsSync(codeFile); i++) await new Promise(r => setTimeout(r, 1000));
const code = fs.readFileSync(codeFile, 'utf8').trim();
fs.unlinkSync(codeFile);
await page.evaluate(async (c) => {
  const r = await window.Clerk.client.signIn.attemptFirstFactor({ strategy: 'email_code', code: c });
  if (r.status !== 'complete') throw new Error('sign-in not complete: ' + r.status);
  await window.Clerk.setActive({ session: r.createdSessionId });
}, code);
await page.waitForTimeout(1500);
await ctx.storageState({ path: `${dir}/state.json` });
fs.chmodSync(`${dir}/state.json`, 0o600);
console.log('signed in; state saved');
await browser.close();
