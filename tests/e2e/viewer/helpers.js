import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const FIXTURE_DIR = path.join(os.tmpdir(), 'viewer-e2e');
export const FIXTURE_WEBM = path.join(FIXTURE_DIR, 'fixture.webm');
export const SUBTITLES_SRT = path.join(FIXTURE_DIR, 'captions.srt');
export const HARNESS_URL = '/tests/e2e/viewer/harness/index.html';

/** Serves the converted clip at /fixture.webm, with HTTP range support (hover thumbnails read byte ranges). */
export async function serveFixture(page) {
  const body = fs.readFileSync(FIXTURE_WEBM);
  await page.route('**/fixture.webm', (route) => {
    const range = route.request().headers().range;
    if (range) {
      const m = /bytes=(\d*)-(\d*)/.exec(range);
      const start = m[1] ? parseInt(m[1], 10) : 0;
      const end = m[2] ? Math.min(parseInt(m[2], 10), body.length - 1) : body.length - 1;
      return route.fulfill({
        status: 206, contentType: 'video/webm', body: body.subarray(start, end + 1),
        headers: { 'Accept-Ranges': 'bytes', 'Content-Range': `bytes ${start}-${end}/${body.length}` },
      });
    }
    return route.fulfill({ status: 200, contentType: 'video/webm', body, headers: { 'Accept-Ranges': 'bytes' } });
  });
}

/** Page and console errors, minus noise that is not about the viewer. */
export function collectErrors(page) {
  const errors = [];
  // 'API key too short' is the app's own dev-bypass seeding a placeholder key it then rejects (src/lib/apiKeyManager.js).
  const noise = /favicon|Failed to load resource|ERR_ABORTED|net::ERR_|sb\.test|clerk|posthog|sentry|API key too short/i;
  page.on('pageerror', (e) => { if (!noise.test(e.message)) errors.push(`pageerror: ${e.message}`); });
  page.on('console', (m) => { if (m.type() === 'error' && !noise.test(m.text())) errors.push(`console: ${m.text()}`); });
  return errors;
}

/** Opens the harness (real components + the app's real stylesheets) and waits for it to be ready. */
export async function openHarness(page) {
  await serveFixture(page);
  await page.goto(HARNESS_URL, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.harnessReady === true, null, { timeout: 90_000 });
}

export const waitPlayable = (page, selector = '.media-el') =>
  page.waitForFunction((sel) => { const v = document.querySelector(sel); return v && v.readyState >= 2; }, selector, { timeout: 30_000 });
