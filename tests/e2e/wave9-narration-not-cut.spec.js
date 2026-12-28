// tests/e2e/wave9-narration-not-cut.spec.js
//
// Smart Speech must never cut the end of a line off. A line that the real Piper voice speaks LONGER than the scene (the two-recipient run: 0.24 s and 0.45 s over)
// is added through the real Smart Speech window with the length left alone, rendered, and measured in the exported MP4:
//   1. the generated audio's MEASURED length decides the video length: the video is made exactly as long as the line needs (the status says so),
//   2. the last spoken words (the call to action) are in the exported audio (Whisper), and audio and video lengths agree,
//   3. the same line with "Lock this scene's length" ticked keeps the length and says plainly what would be cut off (never "nothing was cut off" and then cutting it),
//   4. nothing paid was contacted (non-empty capture). The length is read from the file that was generated; the line is not spoken again to learn it (unit test speech-overrun.test.js).
//   W3_SPEC=wave9-narration APP=http://127.0.0.1:3281 NODE_USE_ENV_PROXY=1 node scripts/speech-live/run-locked.mjs <owner> npx playwright test -c playwright.w3.config.js
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { watchNetwork, expectNoPaid, newAppContext, watchPage, openPersonalizationModal, goToStep3, warmDevServer, probeFile, verifyMp4 } from './smart-speech-helpers.js';

const APP = process.env.APP || 'http://127.0.0.1:3281';
const OUT = process.env.SS_OUT || path.join(process.cwd(), 'docs/evidence/smart-speech/wave9-narration-not-cut');
const RENDER_MIN = Number(process.env.SS_RENDER_MIN || 20);
test.setTimeout(60 * 60 * 1000);
const LINE = 'Hi Marcus, welcome to Redwood Roofing. We build stronger roofs for every home in your street, and every job is finished on time. Enjoy a free roof inspection this month. Call us tomorrow.';
const LAST_WORDS = ['call', 'tomorrow'];

async function speak(page, root, locked, note) {
  await root.locator('[data-testid="free-content-toggle"]').click();
  await root.locator('[data-testid="fc-script"]').fill(LINE);
  await root.locator('[data-testid="fc-speak-script"]').click();
  const modal = page.locator('.speech-modal');
  await modal.waitFor({ timeout: 30000 });
  await modal.locator('[data-provider="piper"]').click();
  await modal.locator('[data-k="text"]').fill(LINE);
  await modal.locator('[data-act="preview"]').click();
  for (const t0 = Date.now(); !(await modal.locator('[data-fit-status]').count());) {
    const errs = await modal.locator('.speech-modal__errors li:not(.is-busy)').allTextContents().catch(() => []);
    if (errs.length) throw new Error('Smart Speech reported: ' + errs.join(' | '));
    if (Date.now() - t0 > 10 * 60 * 1000) throw new Error('generation did not finish');
    await page.waitForTimeout(1500);
  }
  const room = await modal.locator('.speech-modal__fit h4, h4:has-text("Fit to the scene")').first().innerText().catch(() => '');
  const audioSec = await modal.locator('audio.speech-modal__audio').evaluate((el) => new Promise((r) => { if (el.duration > 0) return r(el.duration); el.addEventListener('loadedmetadata', () => r(el.duration), { once: true }); setTimeout(() => r(0), 15000); }));
  note('room', room.replace(/\s+/g, ' ')); note('generated audio sec', audioSec);
  if (locked) await modal.locator('[data-fit="sceneLock"]').check();
  let verified = false;
  if (await modal.locator('[data-act="verify"]').count()) { await modal.locator('[data-act="verify"]').click(); await expect(modal.locator('[data-timing-label][data-verified="true"]')).toBeVisible({ timeout: 6 * 60 * 1000 }); verified = true; }
  const asked = [];
  for (let i = 0; i < 5; i++) {
    await modal.locator('[data-act="add"]').click();
    if (await modal.waitFor({ state: 'detached', timeout: 20000 }).then(() => true).catch(() => false)) break;
    asked.push((await modal.locator('.speech-modal__errors').innerText().catch(() => '')).slice(0, 220));
  }
  await modal.waitFor({ state: 'detached', timeout: 60000 }).catch(() => {});
  const status = await root.locator('[data-testid="fc-speak-status"]').innerText({ timeout: 30000 });
  note(`status after Add (locked=${locked})`, status); note('Add asked again', asked);
  return { audioSec, status, asked, verified, room };
}

test('a line longer than the scene is never cut off: the video follows the measured audio; a locked length warns', async ({ browser }) => {
  fs.mkdirSync(OUT, { recursive: true });
  const log = [];
  const note = (k, v) => { log.push({ k, v }); console.log(`[w9] ${k}`, typeof v === 'string' ? v : JSON.stringify(v ?? '')); };
  const context = await newAppContext(browser);
  const net = watchNetwork(context);
  await warmDevServer(context, APP);
  const result = {};
  for (const locked of [false, true]) {
    const page = await context.newPage();
    watchPage(page, note);
    const root = await openPersonalizationModal(page, APP, note);
    await root.locator('#guided-business-name-step1').fill('Redwood Roofing', { timeout: 60000 }).catch(() => {});
    await goToStep3(page, root);
    const r = await speak(page, root, locked, note);
    result[locked ? 'locked' : 'unlocked'] = r;
    const btn = (re) => root.getByRole('button', { name: re }).first();
    if (!locked) {
      expect(r.status, 'the video is made longer so the whole line is heard').toMatch(/video was (made|extended)/i);
      const need = Number(/made ([\d.]+) s longer/.exec(r.status)?.[1] || /extended by ([\d.]+) s/.exec(r.status)?.[1] || 0);
      expect(need, 'the extension is the measured overrun').toBeGreaterThan(0);
      const lineSec = Number(/generated speech is ([\d.]+) s long/.exec(r.status)?.[1] || 0); // the length of the file that was added (after the fit), as measured
      note('speech added (s) / video made longer by (s)', { lineSec, need });
      expect(lineSec, 'the status names the measured length of the added speech').toBeGreaterThan(0);
      await btn(/^continue/i).click();
      await btn(/approve this personalization/i).waitFor({ timeout: 120000 });
      await root.locator('#guided-fps').selectOption('24').catch(() => {});
      const shownDuration = Number(await root.locator('#guided-duration').inputValue().catch(() => '0'));
      note('Duration field after the extension (s)', shownDuration);
      expect(shownDuration, 'the duration field follows the extended video').toBeGreaterThanOrEqual(lineSec - 0.05);
      await btn(/approve this personalization/i).click();
      await root.locator('[data-testid="guided-rights-confirm"] input').click({ timeout: 60000 });
      const dl = page.waitForEvent('download', { timeout: RENDER_MIN * 60 * 1000 });
      await btn(/render branded video/i).click({ timeout: 60000 });
      const gate = page.getByText('Look at these before rendering');
      if (await gate.waitFor({ timeout: 15000 }).then(() => true).catch(() => false)) {
        note('pre-render check', (await page.locator('[data-testid="qa-gate"]').innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 500));
        await page.getByLabel(/I have read these and want to render anyway/i).check({ timeout: 10000 });
        await page.getByRole('button', { name: /render anyway/i }).click({ timeout: 10000 });
      }
      const file = path.join(OUT, 'unlocked.mp4');
      await (await dl).saveAs(file);
      const { duration } = probeFile(file);
      const v = verifyMp4(file, OUT, LINE, 'unlocked', note, LAST_WORDS);
      const vs = Number(v.probe.streams.find((s) => s.codec_type === 'video')?.duration || duration);
      const as = Number(v.probe.streams.find((s) => s.codec_type === 'audio')?.duration || duration);
      note('exported video / audio seconds', { video: vs, audio: as, generatedAudio: r.audioSec });
      expect(vs, 'the exported video is at least as long as the added speech').toBeGreaterThanOrEqual(lineSec - 0.1);
      expect(Math.abs(vs - as), 'video and audio lengths agree within the encoder tolerance').toBeLessThan(0.15);
      result.unlockedExport = { videoSec: vs, audioSec: as, generatedAudioSec: r.audioSec, addedSpeechSec: lineSec, heard: v.whisper };
    } else {
      expect(r.status, 'a locked length says plainly what would be cut off').toMatch(/Warning: this line ends [\d.]+ s after the end of the video, so its last words would be cut off/);
      expect(r.status, 'it never claims the video was changed').not.toMatch(/video was (made|extended)/i);
    }
    await page.close();
  }
  result.paid = expectNoPaid(net);
  fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify({ result, log }, null, 2));
});
