// Converts a real clip from the repo to WebM once per run (the test Chromium has no H.264 decoder).
// The clip lives in the OS temp dir, never in the repo; specs serve it through helpers.serveFixture().
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from '@playwright/test';
import { FIXTURE_DIR, FIXTURE_WEBM, SUBTITLES_SRT, HARNESS_URL, serveFixture } from './helpers.js';

const SRC_DIR = path.resolve('public/media/promptfeed/videos');

export default async function globalSetup() {
  fs.mkdirSync(FIXTURE_DIR, { recursive: true });
  const source = fs.readdirSync(SRC_DIR).find((f) => f.startsWith('3310_') && f.endsWith('.mp4'));
  if (!source) throw new Error(`viewer e2e: the sample clip 3310_*.mp4 is missing from ${SRC_DIR}`);
  if (!fs.existsSync(FIXTURE_WEBM)) {
    try {
      // 20 s, VP8 + Vorbis, a keyframe every second so seeking is exact; keeps the clip's real speech audio.
      execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-ss', '2', '-t', '20', '-i', path.join(SRC_DIR, source),
        '-c:v', 'libvpx', '-b:v', '1500k', '-g', '24', '-c:a', 'libvorbis', FIXTURE_WEBM]);
    } catch (e) {
      throw new Error(`viewer e2e needs ffmpeg on PATH to build its WebM fixture: ${e.message}`);
    }
  }
  await warmUp().catch((e) => console.warn(`viewer e2e warm-up skipped: ${e.message}`));
  fs.writeFileSync(SUBTITLES_SRT, '1\n00:00:00,500 --> 00:00:09,000\nThis smells so good. And it is still super hot.\n\n2\n00:00:10,000 --> 00:00:15,000\nSecond caption line.\n');
}

/**
 * The first time a heavy module is imported, Vite may re-optimise dependencies and reload the page, which would
 * break whichever test happens to be running. So load every module the specs use once, in a real browser, and repeat
 * until a full pass finishes without a reload. Best effort: a failure here only means the first test is slower.
 */
export async function warmUp() {
  const DEFAULT_CHROMIUM = '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome';
  const executablePath = process.env.PW_CHROMIUM_PATH || (fs.existsSync(DEFAULT_CHROMIUM) ? DEFAULT_CHROMIUM : undefined);
  const browser = await chromium.launch({ executablePath, args: ['--no-sandbox', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
  try {
    const context = await browser.newContext({ permissions: ['camera', 'microphone'] });
    const page = await context.newPage();
    await serveFixture(page);
    for (let attempt = 0; attempt < 4; attempt += 1) {
      let loads = 0;
      page.on('load', () => { loads += 1; });
      await page.goto(`http://127.0.0.1:3100${HARNESS_URL}`, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => window.harnessReady === true, null, { timeout: 120_000 });
      for (const step of ['openModal', 'mountEmbeds', 'mountResultView', 'mountPlayer', 'openTemplatePopup', 'openRecorder']) {
        await page.evaluate((name) => window.h[name]?.(), step).catch(() => {});
        await page.waitForTimeout(1500);
      }
      await page.waitForTimeout(2500);
      if (loads <= 1) break; // nothing reloaded during a full pass: everything is compiled and optimised
    }
  } finally {
    await browser.close();
  }
}
