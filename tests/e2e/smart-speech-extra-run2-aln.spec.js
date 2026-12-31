// tests/e2e/smart-speech-extra-run2-aln.spec.js
//
// ALN-027 Preserve approved timing (Personalization Modal) and ALN-026 Locked scene boundaries (Timeline Editor), real Chromium, real Piper voice, real Whisper
// timing, nothing mocked. Numbers are read from the plans the app publishes (window.__smartSpeechPlans) and from the clip cards the editor draws.
//   APP=http://127.0.0.1:3631 SS_LOCK_POLL_MS=1000 npx playwright test --config=playwright.smart-speech.config.js tests/e2e/smart-speech-extra-run2-aln.spec.js
//   ALN-027: line added, timing measured; words moved 0.4 s by hand; "Approve timing"; "Measure words again" -> the numbers do not change and the panel says so;
//            approval removed; the same button now replaces the words with the new measurement (control: it really measures).
//   ALN-026: a locked scene on the Timeline; the narration over it is regenerated with a much longer line: the scene's start and end do not change.
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { disableTours, watchNetwork, watchPage, warmDevServer, openPersonalizationModal, goToStep3, renderFromStep3, expectNoPaid } from './smart-speech-helpers.js';
import { withBrowserLock } from '../../scripts/speech-live/browserLock.mjs';
import { newContext, openEditor, uploadViaCard, dragAssetToTrack, makeTwoSceneVideo, generateInModal, addFromModal, addSpeechViaLane } from './tln-helpers.js';

const APP = process.env.APP || 'http://127.0.0.1:3631';
const OUT = process.env.SS_OUT || path.join(process.cwd(), 'docs/evidence/smart-speech/run2/aln');
test.setTimeout(75 * 60 * 1000);
test.describe.configure({ mode: 'serial' });
const write = (name, obj) => { fs.mkdirSync(OUT, { recursive: true }); fs.writeFileSync(path.join(OUT, name), JSON.stringify(obj, null, 2)); };

const INIT = () => {
  const log = []; window.__planLog = log;
  window.__smartSpeechPlans = new Proxy({}, { set(t, k, v) { t[k] = v; log.push({ id: String(k), plan: JSON.parse(JSON.stringify(v)) }); if (log.length > 400) log.shift(); return true; } });
};
const lastPlan = async (page) => page.evaluate(() => { const e = (window.__planLog || []).filter((x) => x.plan.where === 'sync-preview').pop(); return e ? { startSec: e.plan.startSec, words: e.plan.words } : null; });
const round = (n) => Math.round(n * 1000) / 1000;
const nums = (p) => p.words.map((w) => `${w.w}:${round(w.s)}`).join(' ');

test('ALN-027: approved timing is not replaced by a new measurement of the same audio', async ({ browser }) => {
  const log = []; const note = (k, v) => { log.push({ t: new Date().toISOString(), k, v }); console.log('[aln27]', k, typeof v === 'string' ? v : JSON.stringify(v)?.slice(0, 500) ?? ''); };
  const LINE = 'Welcome to Acme Dental. We whiten teeth gently and safely. Book a free visit this week.';
  const res = {}; let net;
  await withBrowserLock('run2-aln27', async () => {
    const ctx = await browser.newContext({ viewport: { width: 1500, height: 1100 }, acceptDownloads: true });
    await ctx.addInitScript(INIT); await disableTours(ctx); await warmDevServer(ctx, APP);
    net = watchNetwork(ctx);
    const page = await ctx.newPage(); watchPage(page, note);
    page.on('dialog', (d) => { d.accept().catch(() => {}); });
    try {
      const root = await openPersonalizationModal(page, APP, note);
      await goToStep3(page, root);
      await root.locator('[data-testid="free-content-toggle"]').click();
      await root.locator('[data-testid="fc-script"]').fill(LINE);
      await root.locator('[data-testid="fc-speak-script"]').click();
      const modal = page.locator('.speech-modal'); await modal.waitFor({ timeout: 30000 });
      await modal.locator('[data-provider="piper"]').click();
      await modal.locator('[data-k="text"]').fill(LINE);
      await modal.locator('[data-act="preview"]').click();
      await expect.poll(() => modal.locator('audio.speech-modal__audio').evaluate((el) => !el.hidden && !!el.src).catch(() => false), { timeout: 15 * 60000, intervals: [2000] }).toBe(true);
      await modal.locator('[data-act="verify"]').click();
      await expect(modal.locator('[data-timing-label][data-verified="true"]')).toBeVisible({ timeout: 10 * 60000 });
      await modal.locator('[data-act="add"]').click();
      for (let k = 0; k < 4; k++) { if (await modal.waitFor({ state: 'detached', timeout: 25000 }).then(() => true).catch(() => false)) break; await modal.locator('[data-act="add"]').click().catch(() => {}); }
      await page.waitForTimeout(2500);
      await renderFromStep3(page, root, null, note, OUT, { renderSeconds: '8' });
      const t = root.locator('[data-testid="audio-toggle-panel"]').first(); await t.waitFor({ timeout: 30000 }); await t.scrollIntoViewIfNeeded();
      if ((await t.getAttribute('aria-expanded')) !== 'true') await t.click();
      const sp = root.locator('[data-testid="sync-preview"]').first(); await sp.waitFor({ timeout: 30000 }); await sp.scrollIntoViewIfNeeded(); await page.waitForTimeout(1200);
      const noteOf = async () => (await sp.locator('[data-testid="sync-note"]').innerText().catch(() => '')).replace(/\s+/g, ' ');
      const measured = await lastPlan(page); res.measured = { source: await sp.getAttribute('data-source'), words: nums(measured), n: measured.words.length };
      note('measured by Whisper', res.measured);
      // words moved 0.4 s later by hand (this removes any approval), then the person approves THAT timing
      await sp.locator('[data-testid="sync-shift"]').fill('0.4'); await sp.locator('[data-testid="sync-shift-apply"]').click(); await page.waitForTimeout(1500);
      const moved = await lastPlan(page); res.moved = { words: nums(moved), firstWordShift: round(moved.words[0].s - measured.words[0].s) };
      expect(moved.words[0].s - measured.words[0].s, 'the words were moved 0.4 s later').toBeCloseTo(0.4, 1);
      await sp.locator('[data-testid="sync-approve"]').click(); await page.waitForTimeout(800);
      expect(await sp.getAttribute('data-approved'), 'timing is approved').toBe('true');
      const approved = await lastPlan(page); res.approved = { words: nums(approved), note: await noteOf() };
      await page.screenshot({ path: path.join(OUT, 'aln027-1-approved.png') });
      // a new measurement of the same audio
      await sp.locator('[data-testid="sync-remeasure"]').click();
      await expect.poll(noteOf, { timeout: 10 * 60000, intervals: [2000] }).toMatch(/approved timing was kept|Measured again|could not be measured|Could not measure/i);
      await page.waitForTimeout(1500);
      const afterKept = await lastPlan(page); res.afterRemeasureApproved = { words: nums(afterKept), note: await noteOf(), approvedStill: await sp.getAttribute('data-approved') };
      note('after "Measure words again" with approved timing', res.afterRemeasureApproved);
      await page.screenshot({ path: path.join(OUT, 'aln027-2-kept.png') });
      expect(res.afterRemeasureApproved.note).toMatch(/approved timing was kept/i);
      expect(nums(afterKept), 'every word is exactly where it was approved').toBe(nums(approved));
      expect(res.afterRemeasureApproved.approvedStill).toBe('true');
      // control: remove the approval, measure again: the same button replaces the words with what the recogniser hears
      await sp.locator('[data-testid="sync-approve"]').click(); await page.waitForTimeout(600);
      expect(await sp.getAttribute('data-approved')).toBe('false');
      await sp.locator('[data-testid="sync-remeasure"]').click();
      await expect.poll(noteOf, { timeout: 10 * 60000, intervals: [2000] }).toMatch(/Measured again|could not be measured|Could not measure/i);
      await page.waitForTimeout(1500);
      const replaced = await lastPlan(page); res.afterRemeasureUnapproved = { words: nums(replaced), note: await noteOf(), firstWordVsApproved: round(replaced.words[0].s - approved.words[0].s), firstWordVsFirstMeasurement: round(replaced.words[0].s - measured.words[0].s) };
      note('after "Measure words again" without approval', res.afterRemeasureUnapproved);
      await page.screenshot({ path: path.join(OUT, 'aln027-3-replaced.png') });
      expect(res.afterRemeasureUnapproved.note).toMatch(/Measured again/);
      expect(nums(replaced), 'without approval the new measurement replaces the moved words').not.toBe(nums(approved));
      expect(Math.abs(replaced.words[0].s - measured.words[0].s), 'and it equals the real measurement (not the 0.4 s hand move)').toBeLessThan(0.15);
    } finally {
      write('aln027-results.json', { line: LINE, ...res, hosts: net ? [...net.seen].sort() : [], paid: net?.paid ?? [] });
      await ctx.close().catch(() => {});
    }
  });
  expectNoPaid(net);
  write('aln027-run-log.json', log);
});

const LINE_A = 'Hi Sarah, welcome to Acme Dental. Schedule your appointment today.';
const LINE_LONG = 'Hi Sarah, welcome to Acme Dental. We have cared for local families for more than twenty years, and we would love to see you this week for a free whitening consultation, a gentle cleaning and a full checkup.';

test('ALN-026: a locked scene keeps its boundaries while the narration over it is regenerated with a longer line', async ({ browser }) => {
  const log = []; const note = (k, v) => { log.push({ t: new Date().toISOString(), k, v }); console.log('[aln26]', k, typeof v === 'string' ? v : JSON.stringify(v)?.slice(0, 600) ?? ''); };
  fs.mkdirSync(OUT, { recursive: true });
  const source = makeTwoSceneVideo(OUT);
  const res = {}; let net;
  await withBrowserLock('run2-aln26', async () => {
    const ctx = await newContext(browser); await warmDevServer(ctx, APP);
    net = watchNetwork(ctx);
    const page = await ctx.newPage(); watchPage(page, note);
    page.on('dialog', (d) => { d.accept().catch(() => {}); });
    try {
      await openEditor(page, 'ALN-026');
      await uploadViaCard(page, source);
      await dragAssetToTrack(page, 'two-scenes.mp4', 'V1');
      const rowOf = (label) => page.locator('.track-row').filter({ has: page.locator('.track-row__label-text', { hasText: new RegExp(`^${label}$`) }) }).first();
      const v1 = () => rowOf('V1').locator('.clip-card');
      const speech = () => page.locator('.clip-card[data-tts="true"]');
      const laneX = async () => (await page.locator('.track-row__clips').first().boundingBox()).x;
      const pps = async () => (await v1().evaluateAll((els) => els.map((e) => e.getBoundingClientRect().width))).reduce((a, b) => a + b, 0) / 8;
      const geom = (loc) => loc.evaluateAll((els) => els.map((e) => ({ id: e.getAttribute('data-clip-id'), start: Number(e.getAttribute('data-start')), end: Number(e.getAttribute('data-end')), locked: e.getAttribute('data-scene-locked') === 'true' })));
      await expect(v1().first()).toBeVisible({ timeout: 30000 });
      const all = async () => ({ scenes: await geom(v1()), speech: await geom(speech()) });
      const view = (g) => ({ scenes: g.scenes.map((c) => `${c.start.toFixed(2)}-${c.end.toFixed(2)}${c.locked ? ' LOCKED' : ''}`), speech: g.speech.map((c) => `${c.start.toFixed(2)}-${c.end.toFixed(2)}`) });
      // the picture is one 8 s clip with a hard cut at 4 s: split it there into two scenes with the blade
      await page.locator('button[title^="Blade Tool"]').click();
      const vb = await v1().first().boundingBox(); const lx = await laneX(); const k = await pps();
      await page.mouse.click(lx + 4.0 * k, vb.y + vb.height / 2); await page.waitForTimeout(800);
      await page.locator('button[title^="Selection Tool"]').click();
      expect((await geom(v1())).length, 'two scenes').toBe(2);
      const closeQa = async () => { const qa = page.locator('[data-testid="timeline-qa"]'); if (await qa.isVisible({ timeout: 4000 }).catch(() => false)) { note('quality check closed', (await qa.innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 200)); await page.locator('[data-testid="timeline-qa-close"]').click().catch(() => {}); await qa.waitFor({ state: 'hidden', timeout: 8000 }).catch(() => {}); } };
      await addSpeechViaLane(page, LINE_A); await closeQa();
      await expect(speech().first()).toBeVisible({ timeout: 30000 });
      // lock scene 1 (the one the narration starts in)
      await v1().first().click({ position: { x: 30, y: 10 } });
      await page.locator('[data-testid="tl-scene-lock"]').click();
      await expect(v1().first()).toHaveAttribute('data-scene-locked', 'true');
      const before = await all(); res.before = view(before); note('before', res.before);
      await page.screenshot({ path: path.join(OUT, 'aln026-1-locked-before.png') });
      // regenerate the narration (real button) with a line about three times as long
      await speech().first().click({ position: { x: 20, y: 10 } });
      await expect(page.locator('[data-testid="tl-regenerate"]')).toBeEnabled();
      await page.locator('[data-testid="tl-regenerate"]').click();
      const modal = page.locator('.speech-modal'); await modal.waitFor({ timeout: 30000 });
      await generateInModal(page, modal, LINE_LONG);
      res.windowAfterGenerate = (await modal.locator('[data-fit-panel]').innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 600);
      await addFromModal(page, modal); await closeQa();
      await page.waitForTimeout(2500);
      const after = await all(); res.afterLocked = view(after); note('after (locked)', res.afterLocked);
      await page.screenshot({ path: path.join(OUT, 'aln026-2-locked-after.png') });
      const s1b = before.scenes[0], s1a = after.scenes.find((c) => c.id === s1b.id);
      expect(s1a, 'scene 1 is still there').toBeTruthy();
      expect(Math.abs(s1a.start - s1b.start), 'locked scene start').toBeLessThan(0.03);
      expect(Math.abs(s1a.end - s1b.end), 'locked scene end').toBeLessThan(0.03);
      expect(s1a.locked).toBe(true);
      expect(after.scenes.length, 'still two scenes').toBe(2);
      res.regenerated = { speechIdSame: after.speech[0]?.id === before.speech[0]?.id, lengthBefore: round(before.speech[0].end - before.speech[0].start), lengthAfter: round(after.speech[0].end - after.speech[0].start), startBefore: before.speech[0].start, startAfter: after.speech[0].start };
      expect(after.speech.length, 'one narration clip').toBe(1);
      expect(res.regenerated.lengthAfter, 'the narration really changed (longer line)').toBeGreaterThan(res.regenerated.lengthBefore + 1);
      // control: unlock and regenerate the same long line again; what the editor does with the scene is recorded
      await v1().first().click({ position: { x: 30, y: 10 } });
      await page.locator('[data-testid="tl-scene-lock"]').click();
      await expect(v1().first()).not.toHaveAttribute('data-scene-locked', 'true');
      await speech().first().click({ position: { x: 20, y: 10 } });
      await page.locator('[data-testid="tl-regenerate"]').click();
      const m2 = page.locator('.speech-modal'); await m2.waitFor({ timeout: 30000 });
      await generateInModal(page, m2, LINE_LONG);
      res.windowAfterGenerateUnlocked = (await m2.locator('[data-fit-panel]').innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 600);
      await addFromModal(page, m2); await page.waitForTimeout(1500); await closeQa(); await page.waitForTimeout(1000);
      const after2 = await all(); res.afterUnlocked = view(after2); note('after (unlocked control)', res.afterUnlocked);
      await page.screenshot({ path: path.join(OUT, 'aln026-3-unlocked-control.png') });
      res.controlSceneChanged = after2.scenes.some((c, i) => Math.abs(c.end - after.scenes[i].end) > 0.03 || Math.abs(c.start - after.scenes[i].start) > 0.03);
    } finally {
      write('aln026-results.json', { ...res, hosts: net ? [...net.seen].sort() : [], paid: net?.paid ?? [] });
      await ctx.close().catch(() => {});
    }
  });
  expectNoPaid(net);
  write('aln026-run-log.json', log);
});
