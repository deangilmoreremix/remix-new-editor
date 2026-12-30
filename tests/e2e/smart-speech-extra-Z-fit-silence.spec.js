// tests/e2e/smart-speech-extra-Z-fit-silence.spec.js
//
// FIT-003 "Remove silence": in the REAL Smart Speech window (Personalization Modal), a line that is 0.11 s longer than the video is fitted by trimming the
// silence before the first word and after the last (measured timing from Whisper), nothing is sped up and no word is cut. The video is then rendered and the exported MP4 is read back:
// ffprobe/ffmpeg show the sound starts earlier than the untrimmed voice does, and Whisper hears the whole line (last words included).
//   APP=http://127.0.0.1:3471 node scripts/speech-live/run-locked.mjs feat2 npx playwright test -c playwright.smart-speech.config.js tests/e2e/smart-speech-extra-Z-fit-silence.spec.js
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { newAppContext, watchNetwork, watchPage, warmDevServer, openPersonalizationModal, goToStep3, renderFromStep3, probeFile, whisperFiles, expectNoPaid } from './smart-speech-helpers.js';

const APP = process.env.APP || 'http://127.0.0.1:3471';
const OUT = process.env.SS_OUT || path.join(process.cwd(), 'test-results/feat2-fit-silence');
const EV = path.join(process.cwd(), 'docs/evidence/smart-speech/feat2');
const LINE = 'Hi there, welcome to Acme Dental. We have cared for local families for years.';
const VIDEO_SEC = 5; // the studio sample is 5.0 s; Kokoro (deterministic) speaks this line in 5.45 s with 0.30 s of silence before the first word and 0.56 s after the last
test.setTimeout(60 * 60 * 1000);

const firstSoundSec = (file) => { // first moment the audio is above -40 dB
  const out = execFileSync('sh', ['-c', `ffmpeg -hide_banner -i "${file}" -vn -af silencedetect=noise=-40dB:d=0.03 -f null - 2>&1`], { encoding: 'utf8' });
  const m = /silence_end: ([\d.]+)/.exec(out); const s = /silence_start: ([\d.]+)/.exec(out);
  return s && Number(s[1]) < 0.01 && m ? Number(m[1]) : 0;
};

test('FIT-003: the silence around the words is trimmed to fit, and the exported MP4 keeps every word', async ({ browser }) => {
  fs.mkdirSync(OUT, { recursive: true }); fs.mkdirSync(EV, { recursive: true });
  const log = []; const note = (k, v) => { log.push({ t: new Date().toISOString(), k, v }); console.log('[fit-silence]', k, typeof v === 'string' ? v : JSON.stringify(v)?.slice(0, 500) ?? ''); };
  const ctx = await newAppContext(browser); await warmDevServer(ctx, APP);
  const net = watchNetwork(ctx); const page = await ctx.newPage(); watchPage(page, note);
  const root = await openPersonalizationModal(page, APP, note);
  await goToStep3(page, root);
  await root.locator('[data-testid="free-content-toggle"]').click();
  await root.locator('[data-testid="fc-script"]').fill(LINE);
  await root.locator('[data-testid="fc-speak-script"]').click();
  const modal = page.locator('.speech-modal'); await modal.waitFor({ timeout: 30000 });
  await modal.locator('[data-provider="local"]').click();
  await modal.locator('[data-k="text"]').fill(LINE);
  await modal.locator('[data-act="preview"]').click();
  for (const t0 = Date.now(); ;) {
    if (await modal.locator('audio.speech-modal__audio').evaluate((el) => !el.hidden && !!el.src).catch(() => false)) break;
    const errs = await modal.locator('.speech-modal__errors li:not(.is-busy)').allTextContents().catch(() => []);
    if (errs.length) throw new Error('Smart Speech reported: ' + errs.join(' | '));
    if (Date.now() - t0 > 15 * 60 * 1000) throw new Error('generation timeout');
    await page.waitForTimeout(2000);
  }
  await page.waitForTimeout(1500);
  const room = (await modal.locator('[data-fit-panel] h4').innerText()).replace(/\s+/g, ' ');
  const audioSec = await modal.locator('audio.speech-modal__audio').evaluate((a) => a.duration);
  const before = (await modal.locator('[data-fit-status]').innerText()).replace(/\s+/g, ' ');
  note('estimated timing (nothing is trimmed on a guess)', { room, audioSec, before });
  expect(audioSec, 'the line is longer than the video').toBeGreaterThan(VIDEO_SEC);
  expect(before, 'estimated timing trims nothing').not.toMatch(/silence/i);
  await modal.locator('[data-act="verify"]').click();
  await modal.locator('[data-timing-label][data-verified="true"]').waitFor({ timeout: 10 * 60000 });
  await page.waitForTimeout(1200);
  const words = await modal.locator('[data-word-row]').evaluateAll((r) => r.map((x) => ({ w: x.querySelector('th').textContent, s: Number(x.querySelectorAll('input')[0].value), e: Number(x.querySelectorAll('input')[1].value) })));
  const after = (await modal.locator('[data-fit-status]').innerText()).replace(/\s+/g, ' ');
  const steps = (await modal.locator('[data-fit-panel] small').allInnerTexts()).join(' | ').replace(/\s+/g, ' ');
  note('measured timing', { firstWordStart: words[0]?.s, lastWordEnd: words[words.length - 1]?.e, after, steps });
  await page.screenshot({ path: path.join(EV, 'fit-silence-panel.png') });
  expect(steps + after, 'the fit says the silence was trimmed').toMatch(/Removed [\d.]+s of silence/i);
  expect(steps, 'trimming alone was enough: nothing was sped up').not.toMatch(/Speed [\d.]+x/);
  expect(after, 'it fits now').not.toMatch(/Needs review/i);
  await modal.locator('[data-act="add"]').click();
  for (let i = 0; i < 3; i++) { if (await modal.isHidden().catch(() => true)) break; await page.waitForTimeout(2500); if (await modal.isVisible().catch(() => false)) await modal.locator('[data-act="add"]').click().catch(() => {}); }
  await modal.waitFor({ state: 'detached', timeout: 90000 }).catch(() => {});
  await page.waitForTimeout(1500);
  const hostNote = (await root.locator('[data-testid="spoken-status"], [role="status"]').allInnerTexts().catch(() => [])).join(' | ').replace(/\s+/g, ' ');
  note('host status after Add', hostNote);
  const r = await renderFromStep3(page, root, path.join(OUT, 'fit-silence.mp4'), note, OUT, { renderSeconds: String(Math.ceil(VIDEO_SEC)) });
  await r.approveAndRender();
  const mp4 = path.join(OUT, 'fit-silence.mp4');
  const p = probeFile(mp4);
  const wav = path.join(OUT, 'fit-silence.wav');
  execFileSync('ffmpeg', ['-y', '-v', 'error', '-i', mp4, '-vn', '-ac', '1', '-ar', '16000', wav]);
  const start = firstSoundSec(wav);
  const untrimmedStart = 0.30;
  note('export', { video: p.v?.codec_name, audio: p.a?.codec_name, duration: p.duration, firstSoundSec: start });
  const w = whisperFiles(OUT, 'fit-silence', [{ id: 'fs', file: mp4, text: LINE, lang: 'en' }]);
  note('whisper', w);
  const heard = String(w[0].heard).toLowerCase();
  expect(heard, 'the last words are not cut off').toMatch(/year/);
  expect(start, `the sound starts before the untrimmed voice would (${untrimmedStart} s)`).toBeLessThan(untrimmedStart - 0.1);
  fs.writeFileSync(path.join(EV, 'fit-silence.json'), JSON.stringify({ videoSec: VIDEO_SEC, untrimmedFirstSoundSec: untrimmedStart, audioSec, room, before, after, steps, firstWordStartMeasured: words[0]?.s, lastWordEndMeasured: words[words.length - 1]?.e, hostNote, exportProbe: { video: p.v?.codec_name, audio: p.a?.codec_name, duration: p.duration }, firstSoundInExportSec: start, whisper: w.map((x) => ({ heard: x.heard, similarity: x.similarity })), hosts: [...net.seen].sort() }, null, 2));
  expectNoPaid(net);
  await ctx.close();
});
