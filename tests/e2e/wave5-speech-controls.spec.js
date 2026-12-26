// Task 07: speech controls in the REAL Smart Speech window with real Piper audio.
//   Hear one sentence before the line is voiced; voice a line sentence by sentence; the pause is real silence (measured with ffprobe);
//   after an edit only the changed sentence is voiced; "Voice again" voices one sentence; the Volume slider reaches the audio track in the mix.
// APP=http://127.0.0.1:3223
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { newAppContext, watchNetwork, watchPage, openPersonalizationModal, goToStep3, probeFile, warmDevServer } from './smart-speech-helpers.js';

const APP = process.env.APP || 'http://127.0.0.1:3223';
const OUT = process.env.SS_OUT || path.join(process.cwd(), 'docs/evidence/smart-speech/wave5-speech-controls');
const LINE = 'Hi Sarah, welcome to Acme Dental. We would love to see you this week. Book your visit today.';
test.setTimeout(30 * 60 * 1000);

test('speech controls: hear a sentence first, pauses, voice one sentence again, volume', async ({ browser }) => {
  fs.mkdirSync(OUT, { recursive: true });
  const log = []; const note = (k, v) => { log.push({ k, v }); console.log('[w5]', k, typeof v === 'string' ? v : JSON.stringify(v)?.slice(0, 300) ?? ''); };
  const ctx = await newAppContext(browser);
  await warmDevServer(ctx, APP);
  const net = watchNetwork(ctx);
  const page = await ctx.newPage();
  watchPage(page, note);
  const root = await openPersonalizationModal(page, APP, note);
  await goToStep3(page, root);
  await root.locator('[data-testid="free-content-toggle"]').click();
  await root.locator('[data-testid="fc-script"]').fill(LINE);
  await root.locator('[data-testid="fc-speak-script"]').click();
  const modal = page.locator('.speech-modal');
  await modal.waitFor({ timeout: 30000 });
  await modal.locator('[data-provider="piper"]').click();
  await modal.locator('[data-k="voice"]').selectOption('en_US-ryan-medium');
  await modal.locator('[data-k="text"]').fill(LINE);
  const audio = modal.locator('audio.speech-modal__audio');
  const waitIdle = async () => { for (let i = 0; i < 2400; i++) { if (!(await modal.locator('.is-busy').count())) return; await page.waitForTimeout(200); } throw new Error('still busy'); };
  const fail = async () => { const e = await modal.locator('.speech-modal__errors li:not(.is-busy)').allTextContents(); if (e.length) throw new Error('window reported ' + e.join(' | ')); };
  const setRange = (sel, v) => modal.locator(sel).evaluate((el, x) => { el.value = String(x); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); }, v);
  const status = (i) => modal.locator(`[data-sentence="${i}"] [data-sentence-status]`).innerText();
  const preview = async () => {
    await audio.evaluate((el) => { el.removeAttribute('src'); el.hidden = true; });
    await modal.locator('[data-act="preview"]').click();
    for (let i = 0; i < 2400; i++) { if (await audio.evaluate((el) => !el.hidden && !!el.src).catch(() => false)) break; await fail(); await page.waitForTimeout(200); }
    await waitIdle(); await fail();
    const wavName = path.join(OUT, `line-${Date.now()}.wav`);
    const b64 = await audio.evaluate(async (el) => { const b = await (await fetch(el.src)).blob(); return await new Promise((res) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(',')[1]); fr.readAsDataURL(b); }); });
    fs.writeFileSync(wavName, Buffer.from(b64, 'base64'));
    return { ffprobeSec: probeFile(wavName).duration, report: (await modal.locator('[data-sentence-report]').innerText()).replace(/\s+/g, ' ') };
  };

  // 1. the controls, off by default
  expect(await modal.locator('[data-testid="by-sentence"]').isChecked()).toBe(false);
  await modal.locator('[data-testid="by-sentence"]').check();
  await modal.locator('[data-testid="sentence-list"]').waitFor();
  expect(await modal.locator('[data-sentence]').count()).toBe(3);
  for (let i = 0; i < 3; i++) expect(await status(i)).toBe('Not voiced yet');
  await page.screenshot({ path: path.join(OUT, '1-sentences-not-voiced.png') });

  // 2. hear one sentence before anything else is voiced (this downloads the Piper voice the first time)
  await modal.locator('[data-act="sent-hear"][data-i="1"]').click();
  await expect(modal.locator('[data-sentence="1"] [data-sentence-status]')).toContainText(/Voiced · [\d.]+ s/, { timeout: 15 * 60 * 1000 });
  await fail();
  const heard = Number(/([\d.]+) s/.exec(await status(1))[1]);
  expect(await status(0)).toBe('Not voiced yet');
  expect(await status(2)).toBe('Not voiced yet');
  note('heard sentence 2 alone', { seconds: heard });
  await page.screenshot({ path: path.join(OUT, '2-one-sentence-heard.png') });

  // 3. the whole line with no pause, then with a 1 s pause: the file gets longer by exactly two pauses
  await setRange('[data-testid="speech-pause"]', 0);
  const none = await preview();
  expect(none.report).toContain('3 sentences · 2 voiced now · 1 reused');
  note('pause 0', none);
  await setRange('[data-testid="speech-pause"]', 1);
  const one = await preview();
  expect(one.report).toContain('3 sentences · 0 voiced now · 3 reused');
  const gain = one.ffprobeSec - none.ffprobeSec;
  note('pause 1.0', { ...one, addedSec: gain });
  expect(Math.abs(gain - 2), 'two 1.0 s pauses were added to the file').toBeLessThan(0.08);
  expect(Math.abs(none.ffprobeSec - (await Promise.all([0, 1, 2].map(async (i) => Number(/([\d.]+) s/.exec(await status(i))[1])))).reduce((a, b) => a + b, 0)), 'no pause: the file is the three sentences joined').toBeLessThan(0.08);
  await page.screenshot({ path: path.join(OUT, '3-pause-one-second.png') });

  // 4. an edit voices only the changed sentence
  const edited = LINE.replace('Book your visit today.', 'Book your visit now.');
  await modal.locator('[data-k="text"]').fill(edited);
  const after = await preview();
  expect(after.report).toContain('3 sentences · 1 voiced now · 2 reused');
  note('after editing one sentence', after);

  // 5. "Voice again" voices one sentence only (the joined line is stale until previewed, then the other two are reused)
  await modal.locator('[data-act="sent-redo"][data-i="0"]').click();
  await expect(modal.locator('[data-sentence="0"] [data-sentence-status]')).toContainText(/Voiced · [\d.]+ s/, { timeout: 5 * 60 * 1000 });
  const again = await preview();
  expect(again.report).toContain('3 sentences · 0 voiced now · 3 reused');
  note('voiced one sentence again', again);

  // 6. volume reaches the track in the audio mix
  await setRange('[data-testid="speech-volume"]', 0.4);
  expect(await modal.locator('[data-out="volume"]').innerText()).toBe('40%');
  await modal.locator('[data-act="add"]').click();
  await modal.waitFor({ state: 'detached', timeout: 120000 }).catch(() => {});
  // the audio mix lives on step 4 (Preview and approve)
  await root.getByRole('button', { name: /^continue/i }).first().click();
  const toggle = root.locator('[data-testid="audio-toggle-panel"]');
  await toggle.waitFor({ timeout: 60000 });
  await toggle.scrollIntoViewIfNeeded();
  if (!(await root.locator('[data-testid="audio-track"]').first().isVisible().catch(() => false))) await toggle.click();
  const track = root.locator('[data-testid="audio-track"]').first();
  await track.waitFor({ timeout: 60000 });
  const level = Number(await track.locator('[data-testid="audio-track-volume"]').inputValue());
  note('track volume in the audio mix', level);
  expect(level).toBeCloseTo(0.4, 2);
  await page.screenshot({ path: path.join(OUT, '4-volume-in-audio-mix.png') });

  expect(net.paid, 'no paid host was contacted').toEqual([]);
  fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify({ heardSentenceSec: heard, noPause: none, onePausePerGap: one, pauseAddedSec: gain, afterEdit: after, voicedAgain: again, trackVolume: level, paid: net.paid, log }, null, 2));
});
