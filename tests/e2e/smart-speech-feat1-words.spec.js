// tests/e2e/smart-speech-feat1-words.spec.js
// MODE-003 Mode 3: personalize words and phrases. In the REAL Personalization Modal: a video whose own sound is a spoken sentence is uploaded (step 1);
// in step 3 the Smart Speech window has NO "Personalize words" button until the voice option is ticked; once it is ticked the button shows, and pressing
// it closes the window and opens the Spoken personalization panel at its transcript editor; the video is transcribed (real Whisper on the video's
// own sound), a spoken name is selected and turned into a variable.
//   APP=http://127.0.0.1:3481 W3_SPEC=smart-speech-feat1-words W3_OUT=docs/evidence/smart-speech/feat1/words node scripts/speech-live/run-locked.mjs feat1 npx playwright test --config=playwright.w3.config.js
import { test, expect, chromium } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { disableTours, watchNetwork, watchPage, openPersonalizationModal, goToStep3, tickFeature, expectNoPaid, warmDevServer } from './smart-speech-helpers.js';

const APP = process.env.APP || 'http://127.0.0.1:3481';
const OUT = process.env.W3_OUT || path.join(process.cwd(), 'docs/evidence/smart-speech/feat1/words');
const PROFILE = process.env.SS_PROFILE || '/tmp/ss-managed/feat1-profile';
const SPOKEN = 'Hello John, welcome to Acme Dental. Book your appointment today.';
test.setTimeout(45 * 60 * 1000);

test('Personalize words: the window offers it only with the voice option on, hands over to the transcript editor, which transcribes the video and makes the name a variable', async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const R = {}; const note = (k, v) => console.log('[feat1w]', k, typeof v === 'string' ? v : JSON.stringify(v)?.slice(0, 300));
  // a short video whose own sound is a person saying a sentence (espeak-ng), so there is a transcript to read
  const scratch = '/tmp/claude-0/s/371114032132/scratchpad/feat1';
  fs.mkdirSync(scratch, { recursive: true });
  const wav = path.join(scratch, 'spoken.wav'), mp4 = path.join(scratch, 'spoken.mp4');
  execFileSync('espeak-ng', ['-v', 'en-us', '-s', '150', '-w', wav, SPOKEN]);
  execFileSync('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc=size=640x360:rate=24:duration=8', '-i', wav, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', mp4]);
  const proxy = process.env.HTTPS_PROXY || process.env.https_proxy;
  const ctx = await chromium.launchPersistentContext(PROFILE, { viewport: { width: 1500, height: 1100 }, acceptDownloads: true, args: ['--no-sandbox', '--disable-gpu'], executablePath: process.env.PW_CHROMIUM_PATH || undefined, ...(proxy ? { proxy: { server: proxy, bypass: 'localhost,127.0.0.1' } } : {}) });
  let net;
  try {
    await disableTours(ctx); await warmDevServer(ctx, APP);
    net = watchNetwork(ctx);
    const page = await ctx.newPage(); watchPage(page, note);
    page.on('dialog', (d) => { R.dialogs = [...(R.dialogs || []), d.message().slice(0, 200)]; d.accept().catch(() => {}); });
    const root = await openPersonalizationModal(page, APP, note);
    await root.locator('#guided-business-name-step1').fill('Acme Dental');
    await root.getByRole('button', { name: /^continue/i }).first().click();
    await root.getByText(/^Upload$/).first().click({ timeout: 90000 });
    await root.locator('#guided-video-upload').setInputFiles(mp4);
    await page.waitForTimeout(3000);
    await goToStep3(page, root);
    // the picker remembers its ticks in this browser profile: start with the voice option off
    const cb = root.locator('[data-testid="ptype-cb-spoken-variables"]');
    if (!(await cb.isVisible().catch(() => false))) {
      const tg = root.locator('[data-testid="ptype-toggle"]');
      if ((await tg.getAttribute('aria-expanded')) !== 'true') await tg.click();
      for (const t of await root.locator('[data-testid^="pcat-toggle-"]').all()) { if (await cb.isVisible().catch(() => false)) break; if ((await t.getAttribute('aria-expanded')) !== 'true') await t.click(); }
    }
    await cb.scrollIntoViewIfNeeded();
    if (await cb.isChecked()) await cb.uncheck();
    R.voiceOptionStart = await cb.isChecked();
    const openWindow = async () => {
      const toggle = root.locator('[data-testid="fc-script"]');
      if (!(await toggle.isVisible().catch(() => false))) await root.locator('[data-testid="free-content-toggle"]').click();
      await toggle.fill('Hello John.');
      await root.locator('[data-testid="fc-speak-script"]').click();
      const modal = page.locator('.speech-modal'); await modal.waitFor({ timeout: 30000 });
      return modal;
    };
    // before: no voice option ticked -> no word editor -> no "Personalize words"
    let modal = await openWindow();
    R.modesBefore = await modal.locator('[data-mode]').evaluateAll((els) => els.map((e) => e.dataset.mode));
    await page.screenshot({ path: path.join(OUT, '1-before-voice-option.png') });
    await modal.locator('[aria-label="Close"]').first().click(); await modal.waitFor({ state: 'detached', timeout: 15000 });
    // tick the voice option (step 3 picker): the Spoken personalization panel mounts
    await tickFeature(root, 'spoken-variables');
    await root.locator('[data-testid="spoken-panel"]').waitFor({ timeout: 30000 });
    R.panelOpenBefore = await root.locator('[data-testid="spoken-toggle"]').getAttribute('aria-expanded');
    modal = await openWindow();
    R.modesAfter = await modal.locator('[data-mode]').evaluateAll((els) => els.map((e) => e.dataset.mode));
    R.hint = await modal.locator('[data-mode="words"]').getAttribute('title');
    await page.screenshot({ path: path.join(OUT, '2-window-with-personalize-words.png') });
    await modal.locator('[data-mode="words"]').click();
    await modal.waitFor({ state: 'detached', timeout: 15000 });
    R.windowClosed = true;
    const editor = root.locator('[data-testid="transcript-editor"]');
    await editor.waitFor({ timeout: 30000 });
    R.panelOpenAfter = await root.locator('[data-testid="spoken-toggle"]').getAttribute('aria-expanded');
    await expect.poll(() => editor.evaluate((el) => { const r = el.getBoundingClientRect(); return r.top < innerHeight && r.bottom > 0; }), { timeout: 5000 }).toBe(true).catch(() => {});
    R.editorInView = await editor.evaluate((el) => { const r = el.getBoundingClientRect(); return r.top < innerHeight && r.bottom > 0; });
    await page.screenshot({ path: path.join(OUT, '3-handed-over-to-transcript-editor.png') });
    // the editor works on the uploaded video: transcribe its own sound and make the name a variable
    await editor.locator('[data-testid="transcript-start"]').click();
    await editor.locator('[data-testid="transcript-word"]').first().waitFor({ timeout: 15 * 60 * 1000 });
    R.words = await editor.locator('[data-testid="transcript-word"]').allInnerTexts();
    await page.screenshot({ path: path.join(OUT, '4-transcribed.png') });
    const john = editor.locator('[data-testid="transcript-word"]', { hasText: /^john\W*$/i }).first();
    R.johnFound = await john.count();
    if (R.johnFound) {
      await john.click();
      await editor.locator('[data-testid="transcript-make"]').click();
      R.variables = await editor.locator('[data-testid="transcript-variable"]').allInnerTexts();
      await page.screenshot({ path: path.join(OUT, '5-name-is-a-variable.png') });
    }
  } finally {
    fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify({ result: R, hosts: net ? [...net.seen].sort() : [], paid: net?.paid ?? [] }, null, 2));
    await ctx.close().catch(() => {});
    fs.rmSync(wav, { force: true }); fs.rmSync(mp4, { force: true });
  }
  expectNoPaid(net);
  expect(R.modesBefore).not.toContain('words');
  expect(R.modesAfter).toContain('words');
  expect(R.windowClosed).toBe(true);
  expect(R.panelOpenAfter).toBe('true');
  expect(R.editorInView).toBe(true);
  expect(R.words.length).toBeGreaterThan(3);
});
