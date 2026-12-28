/* global process, console */
// Leaves the QA account as batch 2 found it. Safe to run any number of times, also after a failed run.
// What the batch-2 clips leave behind: (1) the files the app uploaded to the account's storage (the base video of "Help Clips Demo" and the two
// reference pictures typed into the new-element clip); (2) local browser state only: the project, elements, folders and settings live in the
// test browser copy (<dir>/world2.json), never on the account, so deleting that copy removes them. Nothing is published or sent.
// Env: CLEANUP_SINCE=<ISO time> removes uploads made since then (default: startedAt in setup2.json).
// Exit code 0 only when the account's storage holds nothing newer than that time. Usage: node tests/e2e/help-videos/cleanup2.mjs
import fs from 'node:fs';
import { chromium, dir, SITE } from './config.mjs';
import { sleep, skipWelcome, captureRest, waitRest, readJson } from './lib.mjs';

const setup = readJson(`${dir}/setup2.json`, null);
const since = process.env.CLEANUP_SINCE || setup?.startedAt;
if (!since) { console.log('STOP: no CLEANUP_SINCE and no setup2.json startedAt'); process.exit(2); }
const sinceMs = Date.parse(since);
const problems = [];
const browser = await chromium.launch({ args: ['--no-sandbox'] });
const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, storageState: `${dir}/state.json` });
const page = await ctx.newPage();
const api = captureRest(page);
await page.goto(`${SITE}/timeline`, { waitUntil: 'domcontentloaded' }); await sleep(6000); await skipWelcome(page);
await waitRest(api);
// The signed-in user's own folder in the "uploads" bucket (row-level security limits the listing and the deletes to it).
const sub = JSON.parse(Buffer.from(api.auth.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString()).sub;
const prefix = `smartvideo/${sub}`;
const headers = { apikey: api.apikey, Authorization: api.auth, 'Content-Type': 'application/json' };
const list = async () => {
  const all = [];
  for (let offset = 0; ; offset += 100) {
    const r = await fetch(`${api.base}/storage/v1/object/list/uploads`, { method: 'POST', headers, body: JSON.stringify({ prefix, limit: 100, offset, sortBy: { column: 'created_at', order: 'desc' } }) });
    if (!r.ok) throw new Error(`list -> ${r.status}`);
    const rows = await r.json(); all.push(...rows); if (rows.length < 100) break;
  }
  return all.filter((o) => o.name && Date.parse(o.created_at) >= sinceMs);
};
try {
  const mine = await list();
  console.log(`${mine.length} upload(s) since ${since}`);
  for (const o of mine) {
    const r = await fetch(`${api.base}/storage/v1/object/uploads/${prefix}/${o.name}`, { method: 'DELETE', headers: Object.fromEntries(Object.entries(headers).filter(([k]) => k.toLowerCase() !== 'content-type')) });
    if (!r.ok) problems.push(`delete ${o.name}: ${r.status} ${(await r.text()).slice(0,160)}`);
  }
  await sleep(1500);
  const left = await list();
  if (left.length) problems.push(`${left.length} upload(s) still listed`); else console.log('uploads removed (confirmed by listing again)');
} catch (e) { problems.push(String(e.message || e)); }
await browser.close();
if (!problems.length) {
  for (const f of ['world2.json', 'setup2.json', 'crash-state.json']) fs.rmSync(f === 'crash-state.json' ? `${dir}/out2/${f}` : `${dir}/${f}`, { force: true });
  console.log('local test browser copy and setup2.json removed');
}
for (const p of problems) console.log(`PROBLEM: ${p}`);
console.log(problems.length ? `CLEANUP INCOMPLETE (${problems.length} problem(s))` : 'CLEANUP OK: the account is as it was found');
process.exit(problems.length ? 3 : 0);
