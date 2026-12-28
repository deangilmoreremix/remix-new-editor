// tests/e2e/smart-speech-extra-W3-align.spec.js
//
// ALN rows that need a real run: the voice's OWN word / phoneme / mouth-shape timing ("Timed voice", HeadTTS) read from the real Smart Speech
// window and checked against the real audio it made (first and last sound found with ffmpeg silencedetect), then added to the video, where the
// host builds captions from those words.
//   node scripts/speech-live/run-locked.mjs w3-mode npx playwright test --config=playwright.smart-speech.config.js tests/e2e/smart-speech-extra-W3-align.spec.js
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { newAppContext, watchNetwork, watchPage, warmDevServer, openPersonalizationModal, goToStep3, expectNoPaid } from './smart-speech-helpers.js';

const APP = process.env.APP || 'http://127.0.0.1:3224';
const OUT = process.env.SS_OUT || path.join(process.cwd(), 'docs/evidence/smart-speech/wave3-modes-align-audio/aln');
test.setTimeout(60 * 60 * 1000);
const LINE = 'Welcome to Acme Dental. Book a free whitening visit this week.';

const sh = (c) => { try { return execFileSync('sh', ['-c', c], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] }); } catch (e) { return String(e.stdout || '') + String(e.stderr || ''); } };

/** First and last moment of sound in a file (s), by ffmpeg silencedetect at -40 dB. */
function soundSpan(file) {
  const total = Number(sh(`ffprobe -v error -show_entries format=duration -of csv=p=0 "${file}"`).trim());
  const out = sh(`ffmpeg -hide_banner -i "${file}" -af silencedetect=noise=-40dB:d=0.12 -f null - 2>&1`);
  const starts = [...out.matchAll(/silence_start: (-?[\d.]+)/g)].map((m) => Number(m[1]));
  const ends = [...out.matchAll(/silence_end: ([\d.]+)/g)].map((m) => Number(m[1]));
  const first = starts.length && starts[0] <= 0.01 && ends.length ? ends[0] : 0;
  const last = starts.length && (starts.length > ends.length || Math.abs(ends[ends.length - 1] - total) < 0.05) ? starts[starts.length - 1] : total;
  return { first, last, total };
}

test('ALN native: the voice reports word, phoneme and mouth-shape times; they match the audio it made and drive the captions', async ({ browser }) => {
  fs.mkdirSync(OUT, { recursive: true });
  const log = []; const note = (k, v) => { log.push({ t: new Date().toISOString(), k, v }); console.log('[aln-native]', k, typeof v === 'string' ? v : JSON.stringify(v)?.slice(0, 600) ?? ''); };
  const ctx = await newAppContext(browser); await warmDevServer(ctx, APP);
  await ctx.addInitScript(() => {
    window.__audioBlobs = [];
    const orig = URL.createObjectURL.bind(URL);
    URL.createObjectURL = (b) => { const u = orig(b); if (b && b.size > 2000 && (/audio|wav|octet/.test(b.type || '') || !b.type)) window.__audioBlobs.push({ blob: b, type: b.type, size: b.size }); return u; };
  });
  const net = watchNetwork(ctx); const page = await ctx.newPage(); watchPage(page, note);
  const root = await openPersonalizationModal(page, APP, note);
  await goToStep3(page, root);
  await root.locator('[data-testid="free-content-toggle"]').click();
  const script = root.locator('[data-testid="fc-script"]');
  await script.waitFor({ timeout: 20000 });
  await script.fill(LINE);
  await root.locator('[data-testid="fc-speak-script"]').click();
  const modal = page.locator('.speech-modal');
  await modal.waitFor({ timeout: 30000 });
  const prov = modal.locator('[data-provider="head"]');
  await prov.waitFor({ timeout: 10000 });
  await prov.click();
  await modal.locator('[data-k="text"]').fill(LINE);
  await modal.locator('[data-act="preview"]').click();
  const t0 = Date.now();
  for (;;) {
    if (await modal.locator('audio.speech-modal__audio').evaluate((el) => !el.hidden && !!el.src).catch(() => false)) break;
    const errs = await modal.locator('.speech-modal__errors li:not(.is-busy)').allTextContents().catch(() => []);
    if (errs.length) throw new Error('Smart Speech reported: ' + errs.join(' | '));
    if (Date.now() - t0 > 25 * 60 * 1000) throw new Error('generation timeout');
    await page.waitForTimeout(3000);
  }
  note('generated in s', (Date.now() - t0) / 1000);
  await page.waitForTimeout(2500);
  // "Verify timing" with a voice that measured its own timing returns that timing at once (no recogniser is downloaded)
  await modal.locator('[data-act="verify"]').click();
  await expect(modal.locator('[data-timing-label]')).toHaveAttribute('data-verified', 'true', { timeout: 60000 });
  const label = (await modal.locator('[data-timing-label]').innerText()).replace(/\s+/g, ' ');
  const verified = await modal.locator('[data-timing-label]').getAttribute('data-verified');
  note('timing label', { label, verified });
  const details = modal.locator('[data-word-times]');
  await details.waitFor({ timeout: 10000 });
  const attrs = { source: await details.getAttribute('data-timing-source'), phonemes: Number(await details.getAttribute('data-phonemes')), visemes: Number(await details.getAttribute('data-visemes')) };
  await details.locator('summary').click();
  const rows = await details.locator('tbody tr').evaluateAll((trs) => trs.map((tr) => ({ word: tr.querySelector('th').textContent, start: Number(tr.querySelectorAll('input')[0].value), end: Number(tr.querySelectorAll('input')[1].value) })));
  note('word times from the voice', rows);
  await page.screenshot({ path: path.join(OUT, 'aln-native-window.png') });
  // the audio the window is playing, saved and measured
  const b64 = await page.evaluate(async () => { const a = document.querySelector('.speech-modal audio.speech-modal__audio'); const blob = await (await fetch(a.src)).blob(); return await new Promise((res) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(',')[1]); fr.readAsDataURL(blob); }); });
  const wav = path.join(OUT, 'aln-native-voice.wav');
  fs.writeFileSync(wav, Buffer.from(b64, 'base64'));
  const span = soundSpan(wav);
  note('sound in the audio (s)', span);
  const spokenStart = rows[0].start, spokenEnd = rows[rows.length - 1].end;
  const m = { label, verified, ...attrs, words: rows.length, spokenStart, spokenEnd, audioFirstSound: span.first, audioLastSound: span.last, audioTotal: span.total };
  fs.writeFileSync(path.join(OUT, 'aln-native-results.json'), JSON.stringify({ ...m, rows }, null, 2));
  expect(attrs.source, 'labelled native').toBe('native');
  expect(verified, 'native timing is measured by the voice model, so verified').toBe('true');
  expect(label).toMatch(/native/i);
  expect(rows.length, 'one row per word of the line').toBeGreaterThanOrEqual(LINE.split(/\s+/).length - 1);
  for (let i = 1; i < rows.length; i++) expect(rows[i].start, `word ${i} starts after the previous one starts`).toBeGreaterThanOrEqual(rows[i - 1].start - 0.001);
  expect(attrs.phonemes, 'phoneme times came from the voice').toBeGreaterThan(rows.length);
  expect(attrs.visemes, 'mouth-shape times came from the voice').toBeGreaterThan(rows.length);
  expect(Math.abs(spokenStart - span.first), 'first word starts where the sound starts (<=0.25 s)').toBeLessThanOrEqual(0.25);
  // the voice's last word interval must contain the last sound (its end may run on into the quiet tail of the file, never stop short of the sound)
  expect(rows[rows.length - 1].start, 'the last word starts before the last sound').toBeLessThan(span.last);
  expect(spokenEnd, 'the last word ends at or after the last sound').toBeGreaterThanOrEqual(span.last - 0.05);
  expect(spokenEnd, 'and not past the end of the file').toBeLessThanOrEqual(span.total + 0.1);
  // added to the video: captions are made from the voice's own words
  await modal.locator('[data-act="add"]').click();
  await modal.waitFor({ state: 'detached', timeout: 90000 }).catch(() => {});
  await page.waitForTimeout(2500);
  const status = (await root.locator('[data-testid="spoken-status"], [role="status"]').allInnerTexts().catch(() => [])).join(' | ').replace(/\s+/g, ' ');
  note('host status after Add', status);
  await page.screenshot({ path: path.join(OUT, 'aln-native-added.png') });
  expect(status).toMatch(/Captions were created from the spoken words|Your existing captions were kept/);
  expect(status, 'native timing is verified, so on-screen text is moved to the spoken words').not.toMatch(/timing is estimated/);
  fs.writeFileSync(path.join(OUT, 'aln-native-run-log.json'), JSON.stringify(log, null, 2));
  expectNoPaid(net);
  await ctx.close();
});
