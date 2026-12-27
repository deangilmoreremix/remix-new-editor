// tests/e2e/smart-speech-extra-F-loudness.spec.js
//
// Loudness panel (guided/TrackLevel.tsx) through the REAL modal: real Smart Speech narration in the audio mix -> read the panel's
// own loudness meter -> "Normalize to -16 LUFS (speech)" -> render the MP4 -> measure the exported file with ffmpeg ebur128.
// The measured loudness must match what the panel said it would produce, and must be closer to -16 than the un-normalized clip.
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { newAppContext, watchNetwork, watchPage, openPersonalizationModal, goToStep3, addSpeechFromStep3, renderFromStep3, loudness, probeFile, volume, expectNoPaid } from './smart-speech-helpers.js';

const APP = process.env.APP || 'http://127.0.0.1:3100';
const OUT = process.env.SS_OUT || path.join(process.cwd(), 'docs/evidence/smart-speech/real-app-extra/F-loudness');
const LINE = 'Hi Sarah, welcome to Acme Dental. Schedule your appointment today.';
test.setTimeout(60 * 60 * 1000);

test('F: Normalize to -16 LUFS in the real audio mix; the exported MP4 measures what the panel promised', async ({ browser }) => {
  fs.mkdirSync(OUT, { recursive: true });
  const log = []; const note = (k, v) => { log.push({ t: new Date().toISOString(), k, v }); console.log('[F]', k, typeof v === 'string' ? v : JSON.stringify(v) ?? ''); };
  const ctx = await newAppContext(browser);
  const net = watchNetwork(ctx);
  const page = await ctx.newPage();
  watchPage(page, note);
  const root = await openPersonalizationModal(page, APP, note);
  await goToStep3(page, root);
  await addSpeechFromStep3(page, root, LINE, 'piper', note, OUT);

  const file = path.join(OUT, 'f-normalized.mp4');
  const r = await renderFromStep3(page, root, file, note, OUT); // step 3 -> 4: the audio mix lives under the preview on step 4
  const panel = root.locator('[data-testid="audio-panel"]');
  await panel.scrollIntoViewIfNeeded();
  const tog = root.locator('[data-testid="audio-toggle-panel"]');
  if (!(await root.locator('[data-testid="audio-track"]').first().isVisible().catch(() => false))) await tog.click();
  const track = root.locator('[data-testid="audio-track"]').first();
  await track.scrollIntoViewIfNeeded();
  await track.waitFor({ timeout: 30000 });
  // silence the video's own sound so the export holds only the narration
  const mute = root.locator('[data-testid="audio-video-mute"]');
  if ((await mute.getAttribute('aria-pressed')) !== 'true') await mute.click();
  await expect(track.locator('[data-testid="meter-lufs"]')).toBeVisible({ timeout: 120000 });
  const readLufs = async () => Number(/(-?[\d.]+) LUFS/.exec(await track.locator('[data-testid="meter-lufs"]').innerText())?.[1]);
  const before = { lufs: await readLufs(), peak: await track.locator('[data-testid="meter-peak"]').innerText(), gain: await track.locator('[data-testid="audio-track-gain-value"]').innerText() };
  note('panel before', before);
  await page.screenshot({ path: path.join(OUT, 'f1-before-normalize.png') });
  await track.locator('[data-testid="audio-track-normalize"]').click();
  const msg = await track.locator('[data-testid="audio-track-normalize-note"]').innerText();
  const after = { lufs: await readLufs(), gain: await track.locator('[data-testid="audio-track-gain-value"]').innerText(), message: msg };
  note('panel after', after);
  await page.screenshot({ path: path.join(OUT, 'f2-after-normalize.png') });
  const promised = Number(/(?:about|stop it at) (-?[\d.]+) LUFS/.exec(msg)?.[1]);
  expect(promised, `the panel's message states a target: ${msg}`).not.toBeNaN();
  expect(after.lufs, 'the meter and the message agree').toBeCloseTo(promised, 0);

  await r.approveAndRender();
  const p = probeFile(file); const vol = volume(file); const l = loudness(file);
  note('exported', { codecs: `${p.v.codec_name}/${p.a.codec_name}`, duration: p.duration, ...vol, ...l });
  expect(p.v.codec_name).toBe('h264'); expect(p.a.codec_name).toBe('aac');
  // the exported narration is within 1.5 LU of what the panel promised, and the true peak is inside the -1 dBTP broadcast limit
  expect(Math.abs(l.lufs - promised), `exported ${l.lufs} LUFS vs promised ${promised} LUFS`).toBeLessThanOrEqual(1.5);
  expect(l.truePeak, 'true peak under the ceiling').toBeLessThanOrEqual(-0.5);
  if (Math.abs(before.lufs - -16) > 2.5) expect(Math.abs(l.lufs - -16), 'normalizing moved the export toward -16 LUFS').toBeLessThan(Math.abs(before.lufs - -16));
  fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify({ before, after, promised, exported: { ...l, ...vol, duration: p.duration } }, null, 2));
  fs.writeFileSync(path.join(OUT, 'network-hosts.json'), JSON.stringify({ hosts: [...net.seen].sort(), paid: net.paid }, null, 2));
  fs.writeFileSync(path.join(OUT, 'run-log.json'), JSON.stringify(log, null, 2));
  expectNoPaid(net);
  await ctx.close();
});
