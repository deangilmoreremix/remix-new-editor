// tests/e2e/smart-speech-extra-fixa-aln.spec.js
//
// ALN-026 Locked scene boundaries, proof with a control. Timeline Editor, real Chromium, real Piper, nothing mocked.
// Scene 1 (0.5-4.0 s of a two-scene video) is SELECTED, then Smart Speech is opened; a line far longer than the scene is generated and added.
// Run A: scene lock ON. Run B: scene lock OFF (same line, same scene, same steps). Every clip on the timeline is measured before and after.
//   APP=http://127.0.0.1:3641 SS_LOCK_POLL_MS=1000 npx playwright test --config=playwright.smart-speech.config.js tests/e2e/smart-speech-extra-fixa-aln.spec.js
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { watchNetwork, watchPage, warmDevServer, expectNoPaid } from './smart-speech-helpers.js';
import { withBrowserLock } from '../../scripts/speech-live/browserLock.mjs';
import { newContext, openEditor, uploadViaCard, dragAssetToTrack, makeTwoSceneVideo, generateInModal, addFromModal } from './tln-helpers.js';

const APP = process.env.APP || 'http://127.0.0.1:3641';
const OUT = process.env.SS_OUT || path.join(process.cwd(), 'docs/evidence/smart-speech/fixa/aln');
test.setTimeout(75 * 60 * 1000);
test.describe.configure({ mode: 'serial' });
const LINE = 'Hi Sarah, welcome to Acme Dental. We have cared for local families for more than twenty years, and we would love to see you this week for a free whitening consultation, a gentle cleaning and a full checkup, so please call us today to book your visit.';
const write = (name, obj) => { fs.mkdirSync(OUT, { recursive: true }); fs.writeFileSync(path.join(OUT, name), JSON.stringify(obj, null, 2)); };

async function run(browser, mode) {
  const locked = mode === 'locked';
  const log = []; const note = (k, v) => { log.push({ t: new Date().toISOString(), k, v }); console.log(`[aln26-${mode}]`, k, typeof v === 'string' ? v : JSON.stringify(v)?.slice(0, 700) ?? ''); };
  fs.mkdirSync(OUT, { recursive: true });
  const source = makeTwoSceneVideo(OUT);
  const res = { mode, line: LINE }; let net;
  await withBrowserLock(`fixa-aln26-${mode}`, async () => {
    const ctx = await newContext(browser); await warmDevServer(ctx, APP);
    net = watchNetwork(ctx);
    const page = await ctx.newPage(); watchPage(page, note);
    page.on('dialog', (d) => { d.accept().catch(() => {}); });
    try {
      await openEditor(page, `ALN-026 ${mode}`);
      await uploadViaCard(page, source);
      await dragAssetToTrack(page, 'two-scenes.mp4', 'V1');
      const rowOf = (label) => page.locator('.track-row').filter({ has: page.locator('.track-row__label-text', { hasText: new RegExp(`^${label}$`) }) }).first();
      const v1 = () => rowOf('V1').locator('.clip-card');
      const geom = (loc) => loc.evaluateAll((els) => els.map((e) => ({ id: e.getAttribute('data-clip-id'), start: Number(e.getAttribute('data-start')), end: Number(e.getAttribute('data-end')), locked: e.getAttribute('data-scene-locked') === 'true' })));
      const all = async () => ({ video: await geom(v1()), speech: await geom(page.locator('.clip-card[data-tts="true"]')) });
      const fmt = (a) => a.map((c) => `${c.start.toFixed(2)}-${c.end.toFixed(2)}${c.locked ? ' LOCKED' : ''}`);
      await expect(v1().first()).toBeVisible({ timeout: 30000 });
      const laneX = async () => (await page.locator('.track-row__clips').first().boundingBox()).x;
      const k = (await v1().evaluateAll((els) => els.map((e) => e.getBoundingClientRect().width))).reduce((a, b) => a + b, 0) / 8;
      await page.locator('button[title^="Blade Tool"]').click();
      const vb = await v1().first().boundingBox(); const lx = await laneX();
      await page.mouse.click(lx + 4.0 * k, vb.y + vb.height / 2); await page.waitForTimeout(800);
      await page.locator('button[title^="Selection Tool"]').click();
      expect((await geom(v1())).length, 'two scenes').toBe(2);
      await v1().first().click({ position: { x: 30, y: 10 } });
      if (locked) { await page.locator('[data-testid="tl-scene-lock"]').click(); await expect(v1().first()).toHaveAttribute('data-scene-locked', 'true'); }
      else await expect(v1().first()).not.toHaveAttribute('data-scene-locked', 'true');
      const before = await all(); res.before = { video: fmt(before.video), speech: fmt(before.speech), raw: before.video };
      note('before', res.before);
      await page.locator('[data-testid="overlay-lane"] button[aria-label^="Smart Speech"]').click({ timeout: 30000 });
      const modal = page.locator('.speech-modal'); await modal.waitFor({ timeout: 30000 });
      res.sceneLockBoxWhenOpened = await modal.locator('[data-fit="sceneLock"]').isChecked().catch(() => null);
      note('"Lock this scene\'s length" when the window opens', res.sceneLockBoxWhenOpened);
      expect(res.sceneLockBoxWhenOpened, 'window mirrors the scene lock').toBe(locked);
      // the video length is set to Flexible in BOTH runs, so the scene lock is the only difference between them
      await modal.locator('[data-fit="lengthMode"]').selectOption('flexible');
      // allow the video to grow by up to 10 s in both runs (the lock must still win in run A)
      await modal.locator('[data-testid="fit-extend-limit"]').selectOption('10').catch(() => {});
      res.sceneLockBoxAfterFlexible = await modal.locator('[data-fit="sceneLock"]').isChecked().catch(() => null);
      expect(res.sceneLockBoxAfterFlexible, 'choosing Flexible does not clear the scene lock').toBe(locked);
      await generateInModal(page, modal, LINE);
      res.fitPanel = (await modal.locator('[data-fit-panel]').innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 1500);
      res.windowText = (await modal.innerText().catch(() => '')).replace(/\s+/g, ' ').match(/[^.]*(overflow|too long|does not fit|cut off|will not fit|room|longer than)[^.]*\./gi)?.slice(0, 6) ?? [];
      note('fit panel', res.fitPanel); note('warnings', res.windowText);
      await page.screenshot({ path: path.join(OUT, `aln026-${mode}-1-window.png`) });
      await addFromModal(page, modal);
      const qa = page.locator('[data-testid="timeline-qa"]');
      if (await qa.isVisible({ timeout: 4000 }).catch(() => false)) { res.qualityCheck = (await qa.innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 500); await page.locator('[data-testid="timeline-qa-close"]').click().catch(() => {}); }
      await page.waitForTimeout(3000);
      res.status = (await page.locator('[data-testid="tl-status"]').innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 400);
      const after = await all(); res.after = { video: fmt(after.video), speech: fmt(after.speech), raw: after.video };
      note('after', res.after);
      await page.screenshot({ path: path.join(OUT, `aln026-${mode}-2-after.png`) });
      const s1b = before.video[0]; const s1a = after.video.find((c) => c.id === s1b.id);
      res.scene1 = { startBefore: s1b.start, endBefore: s1b.end, startAfter: s1a?.start, endAfter: s1a?.end };
      res.videoEndBefore = Math.max(...before.video.map((c) => c.end)); res.videoEndAfter = Math.max(...after.video.map((c) => c.end));
      res.videoClipsBefore = before.video.length; res.videoClipsAfter = after.video.length;
      res.sceneTwoStartBefore = before.video[1].start; res.sceneTwoStartAfter = after.video.find((c) => c.id === before.video[1].id)?.start;
      res.boundaryMoved = Math.abs((s1a?.end ?? 0) - s1b.end) > 0.03 || Math.abs((res.sceneTwoStartAfter ?? 0) - res.sceneTwoStartBefore) > 0.03 || res.videoEndAfter - res.videoEndBefore > 0.03 || res.videoClipsAfter !== res.videoClipsBefore;
      res.speechLen = after.speech[0] ? after.speech[0].end - after.speech[0].start : null;
    } finally {
      write(`aln026-${mode}.json`, { ...res, hosts: net ? [...net.seen].sort() : [], paid: net?.paid ?? [] });
      write(`aln026-${mode}-log.json`, log);
      await ctx.close().catch(() => {});
    }
  });
  expectNoPaid(net);
  return res;
}

test('ALN-026 run A: scene lock ON, long line over the selected scene', async ({ browser }) => { await run(browser, 'locked'); });
test('ALN-026 run B: scene lock OFF (control), same line, same scene', async ({ browser }) => { await run(browser, 'unlocked'); });
test('ALN-026 verdict: the two runs differ', async () => {
  const a = JSON.parse(fs.readFileSync(path.join(OUT, 'aln026-locked.json'), 'utf8')); const b = JSON.parse(fs.readFileSync(path.join(OUT, 'aln026-unlocked.json'), 'utf8'));
  const verdict = { lockedBoundaryMoved: a.boundaryMoved, unlockedBoundaryMoved: b.boundaryMoved, locked: { scene1: a.scene1, sceneTwoStart: [a.sceneTwoStartBefore, a.sceneTwoStartAfter], videoEnd: [a.videoEndBefore, a.videoEndAfter], clips: [a.videoClipsBefore, a.videoClipsAfter] }, unlocked: { scene1: b.scene1, sceneTwoStart: [b.sceneTwoStartBefore, b.sceneTwoStartAfter], videoEnd: [b.videoEndBefore, b.videoEndAfter], clips: [b.videoClipsBefore, b.videoClipsAfter] }, lockedWarning: a.windowText, lockedFitPanel: a.fitPanel };
  write('aln026-verdict.json', verdict); console.log('[aln26] verdict', JSON.stringify(verdict));
  expect(a.boundaryMoved, 'locked: scene boundary held').toBe(false);
  expect(b.boundaryMoved, 'unlocked control: the boundary moved').toBe(true);
});
