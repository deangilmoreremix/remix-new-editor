// tests/e2e/personalization-tour/signin.mjs
//
// One-off QA sign-in for the personalization tour (AGENT_GUIDE.md "Testing Signed In on Production").
// Two phases so the emailed code can be read with the Gmail connector in between:
//   1. node signin.mjs request  -> asks Clerk to email a code to QA_TEST_EMAIL, then waits for <STATE_DIR>/code.txt
//   2. (operator writes the 6-digit code into <STATE_DIR>/code.txt)  -> the script finishes sign-in and saves storageState
//
// STATE_DIR must be OUTSIDE the repo (the scratchpad). The saved file is a live full-access session:
// never commit, upload or print it, and delete it when the recording is done. Codes and cookies are never logged.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const SITE = process.env.TOUR_SITE || 'https://smartvid.app';
const STATE_DIR = process.env.TOUR_STATE_DIR;
const EMAIL = process.env.QA_TEST_EMAIL;
if (!STATE_DIR || !EMAIL) {
  console.error('Set TOUR_STATE_DIR (outside the repo) and QA_TEST_EMAIL.');
  process.exit(2);
}
// The repository root comes from this file's own location, not the current directory: running the script from
// inside the repo (or from its own folder) must not let a state dir inside the working tree pass the check.
const REPO_ROOT = fs.realpathSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..'));
const insideRepo = (dir) => {
  const rel = path.relative(REPO_ROOT, dir);
  // ".." only means "outside" as a whole path segment: a folder literally named "..qa-state" inside the repo
  // also gives a relative path that starts with two dots.
  const outside = path.isAbsolute(rel) || rel === '..' || rel.startsWith(`..${path.sep}`);
  return !outside;
};
if (insideRepo(path.resolve(STATE_DIR))) {
  console.error('TOUR_STATE_DIR must be outside the repository.');
  process.exit(2);
}
fs.mkdirSync(STATE_DIR, { recursive: true });
if (insideRepo(fs.realpathSync(STATE_DIR))) {
  console.error('TOUR_STATE_DIR resolves to a folder inside the repository.');
  process.exit(2);
}
const CODE_FILE = path.join(STATE_DIR, 'code.txt');
const STATE_FILE = path.join(STATE_DIR, 'qa-state.json');
fs.rmSync(CODE_FILE, { force: true });

const browser = await chromium.launch({
  args: ['--no-sandbox'],
  ...(process.env.PW_CHROMIUM_PATH ? { executablePath: process.env.PW_CHROMIUM_PATH } : {}),
});
const context = await browser.newContext();
const page = await context.newPage();
await page.goto(`${SITE}/sign-in`, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => window.Clerk && window.Clerk.loaded, null, { timeout: 60000 });

await page.evaluate(async (email) => {
  const si = await window.Clerk.client.signIn.create({ identifier: email });
  const f = si.supportedFirstFactors.find((x) => x.strategy === 'email_code');
  if (!f) throw new Error('email_code sign-in is not available for this account');
  await si.prepareFirstFactor({ strategy: 'email_code', emailAddressId: f.emailAddressId });
}, EMAIL);
console.log(`code requested; waiting for ${CODE_FILE}`);

let code = '';
for (let i = 0; i < 300 && !code; i++) { // up to ~10 minutes
  if (fs.existsSync(CODE_FILE)) code = fs.readFileSync(CODE_FILE, 'utf8').trim();
  if (!code) await new Promise((r) => setTimeout(r, 2000));
}
fs.rmSync(CODE_FILE, { force: true });
if (!/^\d{6}$/.test(code)) { console.error('no valid code supplied'); await browser.close(); process.exit(1); }

await page.evaluate(async (c) => {
  const r = await window.Clerk.client.signIn.attemptFirstFactor({ strategy: 'email_code', code: c });
  if (r.status !== 'complete') throw new Error(`sign-in not complete: ${r.status}`);
  await window.Clerk.setActive({ session: r.createdSessionId });
}, code);

await page.waitForFunction(() => window.Clerk?.user, null, { timeout: 30000 });
await context.storageState({ path: STATE_FILE });
fs.chmodSync(STATE_FILE, 0o600);
console.log('signed in; session saved to the state dir');
await browser.close();
