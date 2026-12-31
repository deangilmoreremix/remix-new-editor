// tests/e2e/smart-speech-extra-Z-sec-memory.spec.js
//
// SEC-012 "Memory management": for each free engine (Piper, Supertonic, Kokoro) the whole browser's resident memory (every Chromium process, read from /proc) is measured
// with the model idle (before), with the model loaded after a real line was spoken (loaded), and after the engine was released (the run mode "Low memory" releases it as
// soon as its job ends, and a second engine starting releases an idle one). Released memory must fall back near the "before" figure.
//   APP=http://127.0.0.1:3601 node scripts/speech-live/run-locked.mjs feat2 npx playwright test -c playwright.smart-speech.config.js tests/e2e/smart-speech-extra-Z-sec-memory.spec.js
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { newAppContext, watchPage, warmDevServer } from './smart-speech-helpers.js';

const APP = process.env.APP || 'http://127.0.0.1:3471';
const EV = path.join(process.cwd(), 'docs/evidence/smart-speech/gap1');
const ENGINES = (process.env.ENGINES || 'piper,multi,local').split(',');
const CFG = { piper: { provider: 'piper', voice: 'en_US-amy-low' }, multi: { provider: 'multi', voice: 'F1' }, local: { provider: 'local', voice: 'af_heart' } };
const LINE = 'Hello, welcome to Acme Dental. Your appointment is confirmed for Tuesday at nine in the morning.';
test.setTimeout(60 * 60 * 1000);

test('SEC-012: memory is given back when an engine is released', async ({ browser }) => {
  fs.mkdirSync(EV, { recursive: true });
  const log = []; const note = (k, v) => { log.push({ t: new Date().toISOString(), k, v }); console.log('[sec-mem]', k, typeof v === 'string' ? v : JSON.stringify(v)?.slice(0, 700) ?? ''); };
  const ctx = await newAppContext(browser); await warmDevServer(ctx, APP);
  const cdp = await browser.newBrowserCDPSession();
  const rss = async () => {
    const { processInfo } = await cdp.send('SystemInfo.getProcessInfo');
    let kb = 0; for (const p of processInfo) { try { kb += Number(/VmRSS:\s+(\d+)/.exec(fs.readFileSync(`/proc/${p.id}/status`, 'utf8'))?.[1] || 0); } catch { /* gone */ } }
    return Math.round(kb / 1024);
  };
  const page = await ctx.newPage(); watchPage(page, () => {});
  page.on('dialog', (d) => { d.accept().catch(() => {}); });
  await page.goto(`${APP}/outcomes?dev`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(6000);
  if (process.env.ORT_PROXY) await page.evaluate((v) => localStorage.setItem('remix.models.ortProxy', v), process.env.ORT_PROXY);
  const setMode = (m) => page.evaluate((v) => localStorage.setItem('remix.models.runMode', v), m);
  const gen = (c, text) => page.evaluate(async ({ c, text }) => { const { generateAudio } = await import('/src/lib/editor/agent/audioGen.js'); const url = await generateAudio('tts', { ...c, language: 'en', text, speed: 1 }); return (await (await fetch(url)).blob()).size; }, { c, text });
  const gate = () => page.evaluate(() => { const g = window.__heavyGate; return g ? { states: g.states(), tail: g.log.slice(-4).map((x) => `${x.event}:${x.engine}`) } : null; });
  const settle = async (ms = 4000) => { await page.waitForTimeout(ms); return rss(); };
  const results = {};
  await setMode('performance');
  for (const e of ENGINES) {
    const c = CFG[e];
    const before = await settle(2500);
    await setMode('performance');
    await gen(c, LINE);
    const loaded = await settle(3000);
    const gLoaded = await gate();
    await setMode('low-memory');
    await gen(c, 'Short line.');
    const released = await settle(6000);
    const gReleased = await gate();
    results[e] = { beforeMB: before, loadedMB: loaded, releasedMB: released, deltaLoadedMB: loaded - before, stillHeldMB: released - before, freedMB: loaded - released, freedShare: loaded - before > 0 ? +((loaded - released) / (loaded - before)).toFixed(2) : null, gateLoaded: gLoaded, gateReleased: gReleased };
    note(`engine ${e}`, results[e]);
    await setMode('performance');
  }
  fs.writeFileSync(path.join(EV, process.env.SEC_MEM_OUT || 'sec-memory.json'), JSON.stringify({ method: 'sum of VmRSS of every process of this Chromium (SystemInfo.getProcessInfo + /proc), MB', results }, null, 2));
  for (const e of ENGINES) {
    expect(results[e].deltaLoadedMB, `${e}: loading the model uses memory (the measurement can see it)`).toBeGreaterThan(30);
    expect(results[e].freedShare, `${e}: at least half of the memory the model used is given back after release`).toBeGreaterThanOrEqual(0.5);
  }
  await ctx.close();
});
