// tests/e2e/wave9-music-ducking-export.spec.js
//
// The Audio panel has ONE ducking control ("Lower the music while the voiceover speaks"). In the real Personalization window: a real Piper line is added as the voiceover,
// a steady 7 kHz music tone (far from the voice, so it can be measured while the voice speaks) is added, the control is switched on with 80 % depth, and the exported MP4 is measured with ffmpeg (7 kHz band-pass level per time window) in two exports of the same project, ducking off and then on:
// the music is about 14 dB lower while the voice speaks and is back at its own level after the release; the narration is still heard (Whisper); the old simple control is gone.
//   W3_SPEC=wave9-music-ducking APP=http://127.0.0.1:3281 NODE_USE_ENV_PROXY=1 node scripts/speech-live/run-locked.mjs <owner> npx playwright test -c playwright.w3.config.js
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { newAppContext, watchNetwork, watchPage, warmDevServer, openPersonalizationModal, goToStep3, renderFromStep3, addSpeechFromStep3, probeFile, whisperFiles, expectNoPaid } from './smart-speech-helpers.js';

const APP = process.env.APP || 'http://127.0.0.1:3281';
const OUT = process.env.SS_OUT || path.join(process.cwd(), 'docs/evidence/smart-speech/wave9-music-ducking-export');
const LINE = 'Welcome to Brightside Dental. Book online today.';
test.setTimeout(60 * 60 * 1000);

const sh = (cmd) => { try { return execFileSync('sh', ['-c', cmd], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] }); } catch (e) { return String(e.stdout || '') + String(e.stderr || ''); } };
const q = (f) => JSON.stringify(f);
const band = (file, t0, t1, hz) => {
  const m = /mean_volume: (-?[\d.]+) dB/.exec(sh(`ffmpeg -hide_banner -ss ${t0} -t ${t1 - t0} -i ${q(file)} -vn -af "bandpass=f=${hz}:width_type=h:w=120,volumedetect" -f null - 2>&1`));
  return m ? Number(m[1]) : -91;
};

test('one ducking control lowers the music under the narration in the exported MP4 (off vs on, same project)', async ({ browser }) => {
  fs.mkdirSync(OUT, { recursive: true });
  const log = []; const note = (k, v) => { log.push({ k, v }); console.log('[duck]', k, typeof v === 'string' ? v : JSON.stringify(v)?.slice(0, 500) ?? ''); };
  const music = path.join(OUT, 'music-7khz.wav');
  sh(`ffmpeg -y -v error -f lavfi -t 14 -i sine=f=7000:r=48000 -af volume=0.3 -ac 2 ${q(music)}`);
  const ctx = await newAppContext(browser); await warmDevServer(ctx, APP);
  const net = watchNetwork(ctx);
  const levels = {};
  for (const mode of ['off', 'on']) {
    const page = await ctx.newPage(); watchPage(page, note);
    const root = await openPersonalizationModal(page, APP, note);
    await goToStep3(page, root);
    await addSpeechFromStep3(page, root, LINE, 'piper', note, OUT);
    const mp4 = path.join(OUT, `ducking-${mode}.mp4`);
    const r = await renderFromStep3(page, root, mp4, note, OUT, { renderSeconds: '10' });
    const panel = root.locator('[data-testid="audio-panel"]');
    await panel.scrollIntoViewIfNeeded();
    if (!(await root.locator('[data-testid="audio-video-volume"]').isVisible().catch(() => false))) await root.locator('[data-testid="audio-toggle-panel"]').click();
    await root.locator('[data-testid="audio-video-volume"]').waitFor({ timeout: 30000 });
    const tracks = root.locator('[data-testid="audio-track"]');
    const before = await tracks.count();
    const chooser = page.waitForEvent('filechooser', { timeout: 30000 });
    await root.locator('[data-testid="audio-add-music"]').click();
    (await chooser).setFiles(music);
    await expect(tracks).toHaveCount(before + 1, { timeout: 90000 });
    // ONE control, never two
    await expect(root.locator('[data-testid="audio-ducking"]')).toHaveCount(1);
    await expect(root.locator('[data-testid="audio-duck"]')).toHaveCount(0);
    await expect(root.locator('[data-testid="audio-duck-level"]')).toHaveCount(0);
    if (mode === 'on') {
      await root.locator('[data-testid="audio-ducking-on"]').check();
      await root.locator('[data-testid="audio-duck-depth"]').fill('80');
      await root.locator('[data-testid="audio-duck-depth"]').blur();
      await root.locator('[data-testid="audio-ducking"]').screenshot({ path: path.join(OUT, 'one-ducking-control.png') });
    }
    await r.approveAndRender();
    const { duration } = probeFile(mp4);
    levels[mode] = { during: band(mp4, 0.8, 2.6, 7000), afterRelease: band(mp4, 5.5, 8, 7000), duration };
    note(`7 kHz music level (dB) with ducking ${mode}`, levels[mode]);
    if (mode === 'on') {
      const heard = whisperFiles(OUT, 'ducking-on', [{ id: 'on', file: mp4, text: LINE }]);
      note('whisper', heard);
      expect(JSON.stringify(heard).toLowerCase(), 'the narration is still clear').toContain('brightside');
      levels.heard = heard;
    }
    await page.close();
  }
  const drop = levels.off.during - levels.on.during;
  const back = levels.on.afterRelease - levels.off.afterRelease;
  note('music drop under the narration (dB), level after the release vs off (dB)', { drop, back });
  expect(levels.off.afterRelease, 'the music is audible when nothing lowers it').toBeGreaterThan(-60);
  expect(drop, 'music is about 14 dB lower under the narration (80 % depth)').toBeGreaterThan(10);
  expect(drop).toBeLessThan(18);
  expect(Math.abs(back), 'after the release the music is back at its own level').toBeLessThan(1.5);
  const paid = expectNoPaid(net);
  fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify({ levels, drop, back, paid, log }, null, 2));
});
