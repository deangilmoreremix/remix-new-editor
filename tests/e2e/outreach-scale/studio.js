/* global process, console, window, document, localStorage, URL */
// Shared by the retry spec: a recording, the studio opened with a seeded draft, and a few readers. (Test only.)
import { chromium } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { installBackend } from './backend.js';

export const HARNESS = '/tests/e2e/outreach-scale/harness.html';
/** The address the studio is served from when a test needs an https origin (Video Pages refuses a video that is not https). */
export const HTTPS_ORIGIN = 'https://smartvid.test';

export function makeRecording(dir) {
  const out = path.join(dir, 'recording.webm');
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc=duration=6:size=640x360:rate=25', '-f', 'lavfi', '-i', 'sine=frequency=220:duration=6',
    '-c:v', 'libvpx', '-b:v', '300k', '-c:a', 'libvorbis', '-shortest', out]);
  return out;
}

export async function startSiteRenderer() {
  const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH || undefined, args: ['--no-sandbox'] });
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
  return { browser, page };
}

/** @param {{ contacts:object[], greeting?:string, lipsync?:boolean, recording:string, sitePage:import('@playwright/test').Page, draftExtra?:object, deviceScaleFactor?:number }} o */
export async function openStudio(browser, baseURL, { contacts, greeting = 'Hi {{firstname}} at {{company}}', lipsync = false, recording, sitePage, draftExtra = {}, deviceScaleFactor = 1, https = false }) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor, acceptDownloads: true });
  const devServer = baseURL;
  if (https) baseURL = HTTPS_ORIGIN;
  const backend = await installBackend(context, { origin: baseURL, recording, siteBrowserPage: sitePage });
  if (https) {
    // The page is served from an https address that exists only in this test: every request for it is answered by the local dev server,
    // except the ones the stand-in backend answers (registered first, so they are reached with fallback()).
    await context.routeWebSocket(/smartvid\.test/, () => { /* Vite's live-reload socket: accepted and left silent, so nothing tries to reach the made-up address */ });
    await context.route(`${HTTPS_ORIGIN}/**`, async (route) => {
      const u = new URL(route.request().url());
      if (/^\/__vite_ping/.test(u.pathname)) return route.abort(); // Vite's reload-when-the-server-comes-back check must never fire
      if (/^\/(__stub\/|api\/outreach\/site-shot|api\/agent-audio|functions\/v1\/)/.test(u.pathname) || /hybrid-supabase\.js$/.test(u.pathname)) return route.fallback();
      try {
        const res = await route.fetch({ url: `${devServer}${u.pathname}${u.search}` });
        return await route.fulfill({ response: res });
      } catch { /* the tab was closed while this was loading */ }
    });
  }
  const draft = {
    name: 'Retry test campaign', kind: 'variables', language: 'English', greeting,
    header: 'Hi {{firstname}}, I made this for {{company}}', message: 'Here is how we can help {{company}}.',
    fallbacks: { firstname: 'there', company: 'your company' },
    video: { url: backend.recordingUrl, duration: 6, width: 640, height: 360, type: 'upload', hasAudio: true },
    sourceVideo: { url: backend.recordingUrl, duration: 6, width: 640, height: 360 },
    voice: { mode: 'stock', stockVoice: 'Wise_Woman', consent: null, fallbackUrl: backend.fallbackAudioUrl, fallbackDuration: 1.2, lipsync },
    cta: { enabled: true, label: 'Book a demo', url: 'https://calendly.com/scale-test/demo', live: false, abTest: false, labelB: '' },
    sender: { name: 'Scale Tester', title: 'Founder', company: 'Test Co' },
    background: { mode: 'website', fallbackSite: 'https://fallback-site.test/', bubble: { mode: 'fixed', corner: 'bottom-left' }, scroll: true, scrollBack: false, onMissing: 'fallback' },
    captions: { lang: 'en', lines: [{ startMs: 0, endMs: 2000, text: 'Hi, I looked at your website.' }, { startMs: 2000, endMs: 5000, text: 'Here are three quick ideas.' }] },
    contacts,
    ...draftExtra,
  };
  await context.addInitScript((d) => { if (!localStorage.getItem('outreach-draft-v1')) localStorage.setItem('outreach-draft-v1', JSON.stringify(d)); }, draft);
  const page = await context.newPage();
  const errors = []; const dialogs = [];
  page.on('pageerror', (e) => errors.push(String(e.message || e).slice(0, 300)));
  page.on('dialog', (d) => { dialogs.push(d.message()); d.accept(); });
  await page.goto(`${baseURL}${HARNESS}`);
  await page.waitForFunction(() => window.__harnessReady === true, null, { timeout: 60_000 });
  return { context, page, backend, errors, dialogs };
}

export const savedDraft = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('outreach-draft-v1') || 'null'));
export const stubDb = (page) => page.evaluate(() => ({ tables: Object.fromEntries(Object.entries(window.__stubDb?.tables || {}).map(([k, v]) => [k, v.length])), uploads: window.__stubDb?.uploads || 0 }));

/** Presses a button on the Generate step and waits until the studio shows `finished` and a NEW "published at" time. */
export async function run(page, buttonName, finished, timeout = 10 * 60_000) {
  const before = (await savedDraft(page))?.campaign?.publishedAt || '';
  await page.getByRole('button', { name: buttonName }).click();
  await page.waitForFunction(([was, re]) => {
    const d = JSON.parse(localStorage.getItem('outreach-draft-v1') || 'null');
    return !!d?.campaign?.publishedAt && d.campaign.publishedAt !== was && new RegExp(re).test(document.body?.innerText || '');
  }, [before, finished.source], { timeout, polling: 500 });
}

export const log = (...a) => console.log('  ', ...a);

/**
 * Prime the dev server before any test. Vite finds some dependencies only when the code that needs them first runs (the thumbnail
 * encoder, the video renderer, the lip-sync cutter), then re-optimizes and RELOADS the page, which would cut a test's generation in
 * half. So this runs one tiny real generation, again and again, until one finishes without the page being reloaded. Do it once
 * without lip-sync and once with it. (After the first time, the dependencies are cached and this is quick.)
 */
export async function warmUp(browser, baseURL, { recording, sitePage }) {
  const one = [{ id: 'w1', firstName: 'Wu', lastName: 'Warm', email: 'wu@warm.test', company: 'Warm', website: 'https://warm.test' }];
  for (const lipsync of [false, true]) {
    for (let attempt = 0; attempt < 4; attempt += 1) {
      const { context, page } = await openStudio(browser, baseURL, { contacts: one, lipsync, recording, sitePage });
      let reloaded = false;
      page.on('framenavigated', (f) => { if (f === page.mainFrame()) reloaded = true; });
      try {
        await page.getByRole('button', { name: /Generate & share/ }).first().click();
        await page.getByRole('button', { name: 'Generate campaign' }).click({ timeout: 30_000 });
        await page.waitForFunction(() => /Campaign published/.test(document.body?.innerText || ''), null, { timeout: 150_000 });
        await page.waitForTimeout(3000); // a late reload would still show up here
        if (!reloaded) break;
      } catch { /* the page was reloaded or the run was cut: try again */ } finally { await context.close(); }
    }
  }
}
