// tests/e2e/smart-speech-extra-C-qa.spec.js
//
// The quality check (guided/ProjectQaPanel.tsx and ExportQaPanel) through the REAL Personalization Modal, nothing mocked:
//  C1 a deliberately bad project (a raw {{token}} in the business name, a silent uploaded voiceover): the panel flags both, the render
//     is blocked while the token is unresolved, and once it is fixed the silent track is still flagged and the EXPORTED MP4's own
//     check says the audio is silent; ffmpeg agrees.
//  C2 the good case (real Smart Speech narration, clean text): no failure in the panel, no failure on the exported MP4, ffmpeg hears it.
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { newAppContext, watchNetwork, watchPage, openPersonalizationModal, goToStep3, addSpeechFromStep3, renderFromStep3, probeFile, volume, run, verifyMp4 } from './smart-speech-helpers.js';

const APP = process.env.APP || 'http://127.0.0.1:3100';
const OUT = process.env.SS_OUT || path.join(process.cwd(), 'docs/evidence/smart-speech/real-app-extra/C-qa');
const LINE = 'Hi Sarah, welcome to Acme Dental. Schedule your appointment today.';
test.setTimeout(60 * 60 * 1000);
test.describe.configure({ mode: 'serial' });

const statuses = (loc) => loc.evaluateAll((els) => els.map((e) => ({ id: e.getAttribute('data-testid'), status: e.getAttribute('data-status'), hard: e.getAttribute('data-hard') === 'true', text: e.innerText.replace(/\s+/g, ' ').slice(0, 220) })));

async function qaSnapshot(root, testid) {
  const q = root.locator(`[data-testid="${testid}"]`);
  await q.waitFor({ timeout: 60000 });
  // wait until the panel finished (re)computing
  // the audio files are read in the background: wait until none of them is still "not read yet"
  for (let i = 0; i < 150; i++) {
    const open = await statuses(q.locator('li[data-status]'));
    if (!open.some((c) => /^qa-file-/.test(c.id) && c.status === 'not-checked') && (await q.getAttribute('data-computing')) === 'false') break;
    if (i === 30 || i === 60 || i === 90) { console.log('[qa] file still not read after', i, 's; pressing the panel\'s own Check again button'); await root.locator(`[data-testid="${testid}-recheck"]`).click().catch(() => {}); }
    await q.page().waitForTimeout(1000);
  }
  return { summary: await root.locator(`[data-testid="${testid}-summary"]`).innerText().catch(() => ''), open: await statuses(q.locator('li[data-status]')) };
}

test('C1: bad project is flagged by the panel and by the exported MP4', async ({ browser }) => {
  const dir = path.join(OUT, 'C1-bad'); fs.mkdirSync(dir, { recursive: true });
  const log = []; const note = (k, v) => { log.push({ t: new Date().toISOString(), k, v }); console.log('[C1]', k, typeof v === 'string' ? v : JSON.stringify(v) ?? ''); };
  const silent = path.join(dir, 'silent.wav');
  run('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=mono', '-t', '4', silent]);
  const ctx = await newAppContext(browser); const net = watchNetwork(ctx);
  const page = await ctx.newPage(); watchPage(page, note);
  const root = await openPersonalizationModal(page, APP, note);
  const name = root.locator('#guided-business-name-step1');
  await name.fill('Acme {{firstName}} Dental');
  await goToStep3(page, root);
  const r = await renderFromStep3(page, root, path.join(dir, 'c1.mp4'), note, OUT); // step 4: the audio mix and the quality check live here
  // a silent voiceover through the audio mix's own file chooser
  const tog = root.locator('[data-testid="audio-toggle-panel"]');
  await tog.scrollIntoViewIfNeeded();
  if (!(await root.locator('[data-testid="audio-add-voiceover"]').isVisible().catch(() => false))) await tog.click();
  const chooser = page.waitForEvent('filechooser', { timeout: 30000 });
  await root.locator('[data-testid="audio-add-voiceover"]').click();
  await (await chooser).setFiles(silent);
  await root.locator('[data-testid="audio-track"]').first().waitFor({ timeout: 60000 });
  note('silent voiceover added');
  const bad = await qaSnapshot(root, 'project-qa');
  note('panel (bad)', bad);
  await page.screenshot({ path: path.join(dir, 'c1-panel-bad.png') });
  const tok = bad.open.find((c) => c.id === 'qa-tokens');
  expect(tok, 'the unresolved {{token}} is listed').toBeTruthy();
  expect(tok.status).toBe('fail'); expect(tok.hard, 'a raw token is a hard error').toBe(true);
  const sil = bad.open.find((c) => /^qa-silent-/.test(c.id));
  expect(sil, 'the silent voiceover is listed').toBeTruthy();
  expect(sil.status).toBe('fail');
  // the render is blocked while the token is unresolved
  await root.getByRole('button', { name: /approve this personalization/i }).first().click().catch(() => {});
  const blocked = await root.locator('[data-testid="guided-token-blocked"], [data-testid="guided-export-blocked"]').first().innerText().catch(() => '');
  const renderBtn = root.getByRole('button', { name: /render branded video/i }).first();
  const disabled = await renderBtn.isDisabled().catch(() => true);
  note('render blocked', { blocked, disabled });
  expect(disabled || !!blocked, 'render is blocked while a raw token is in the text').toBe(true);
  await page.screenshot({ path: path.join(dir, 'c1-render-blocked.png') });
  // fix the token (back to step 1), keep the silent track
  await root.getByText('Find your business', { exact: true }).first().click({ timeout: 15000 }).catch(async () => { for (let i = 0; i < 3; i++) await root.getByRole('button', { name: /^back/i }).first().click({ timeout: 5000 }).catch(() => {}); });
  await page.screenshot({ path: path.join(dir, 'c1-back-at-step1.png') });
  await name.fill('Acme Dental');
  await goToStep3(page, root).catch(async () => { const c = root.getByRole('button', { name: /^continue/i }).first(); await c.click(); });
  const r2 = await renderFromStep3(page, root, path.join(dir, 'c1-silent-export.mp4'), note, OUT);
  const fixed = await qaSnapshot(root, 'project-qa');
  note('panel (token fixed)', fixed);
  await page.screenshot({ path: path.join(dir, 'c1-panel-token-fixed.png') });
  expect(fixed.open.find((c) => c.id === 'qa-tokens'), 'the token problem is gone').toBeFalsy();
  expect(fixed.open.find((c) => /^qa-silent-/.test(c.id))?.status, 'the silent voiceover is still flagged').toBe('fail');
  const done = await r2.approveAndRender();
  note('pre-render dialog said', done.warning);
  expect(done.warning, 'the pre-render dialog lists the silent track').toMatch(/silent/i);
  const exp = root.locator('[data-testid="export-qa"]');
  await exp.waitFor({ timeout: 120000 });
  const eq = await statuses(exp.locator('li[data-status]'));
  note('export qa', eq);
  await page.screenshot({ path: path.join(dir, 'c1-export-qa.png') });
  const file = path.join(dir, 'c1-silent-export.mp4');
  const vol = volume(file); const p = probeFile(file);
  note('ffmpeg on the exported MP4', { duration: p.duration, codecs: `${p.v?.codec_name}/${p.a?.codec_name}`, ...vol });
  expect(Number.isFinite(vol.max) ? vol.max : -120, 'ffmpeg: the exported audio really is silent').toBeLessThan(-60);
  expect(eq.find((c) => c.id === 'export-qa-exportSilent')?.status, 'the exported-file check says the audio is silent').toBe('fail');
  fs.writeFileSync(path.join(dir, 'results.json'), JSON.stringify({ bad, fixed, exportQa: eq, ffmpeg: vol, preRenderDialog: done.warning }, null, 2));
  fs.writeFileSync(path.join(dir, 'run-log.json'), JSON.stringify(log, null, 2));
  expect(net.paid).toEqual([]);
  await ctx.close();
});

test('C2: good project passes the panel and the exported MP4 check', async ({ browser }) => {
  const dir = path.join(OUT, 'C2-good'); fs.mkdirSync(dir, { recursive: true });
  const log = []; const note = (k, v) => { log.push({ t: new Date().toISOString(), k, v }); console.log('[C2]', k, typeof v === 'string' ? v : JSON.stringify(v) ?? ''); };
  const ctx = await newAppContext(browser); const net = watchNetwork(ctx);
  const page = await ctx.newPage(); watchPage(page, note);
  const root = await openPersonalizationModal(page, APP, note);
  await root.locator('#guided-business-name-step1').fill('Acme Dental');
  await goToStep3(page, root);
  await addSpeechFromStep3(page, root, LINE, 'piper', note, dir);
  const file = path.join(dir, 'c2-good.mp4');
  const r = await renderFromStep3(page, root, file, note, dir);
  // The studio's sample project has picture layers with no picture (logo, service image): the panel says so and offers "Hide these layers".
  // A customer presses it; do the same so the good case is a clean project.
  const first = await qaSnapshot(root, 'project-qa');
  note('panel (first look)', first);
  if (first.open.some((c) => c.id === 'qa-images')) {
    await root.locator('[data-testid="qa-action-images"]').click();
    await page.waitForTimeout(2500);
  }
  const good = await qaSnapshot(root, 'project-qa');
  note('panel (good)', good);
  await page.screenshot({ path: path.join(dir, 'c2-panel-good.png') });
  expect(good.open.filter((c) => c.status === 'fail'), 'no failing check').toEqual([]);
  expect(good.summary).toMatch(/passed/i);
  await r.approveAndRender();
  const exp = root.locator('[data-testid="export-qa"]');
  await exp.waitFor({ timeout: 120000 });
  const eq = await statuses(exp.locator('li[data-status]'));
  note('export qa', eq);
  await page.screenshot({ path: path.join(dir, 'c2-export-qa.png') });
  expect(await exp.getAttribute('data-ok'), 'exported MP4 check has no failure').toBe('true');
  expect(eq.filter((c) => c.status === 'fail')).toEqual([]);
  const passedText = await exp.innerText();
  expect(passedText).toMatch(/passed/i);
  verifyMp4(file, dir, LINE, 'c2', note);
  fs.writeFileSync(path.join(dir, 'results.json'), JSON.stringify({ good, exportQa: eq, exportSummary: passedText.slice(0, 400) }, null, 2));
  fs.writeFileSync(path.join(dir, 'run-log.json'), JSON.stringify(log, null, 2));
  expect(net.paid).toEqual([]);
  await ctx.close();
});
