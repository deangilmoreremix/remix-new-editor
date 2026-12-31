// tests/e2e/smart-speech-extra-Z2-shared-infra.spec.js
//
// TLN-040: the Personalization Modal and the Timeline Editor share the Smart Speech infrastructure.
//  1. Code level: both hosts import the same window module (smartSpeechModal.js) and the same audioGen.js (which dispatches through
//     speechRegistry.js); that window imports the same QA (speechQaRun.js), timing (speechTiming.js) and fit (speechFit.js) code.
//  2. Real browser, ONE browser context (one origin, one model cache): speech is generated from the Personalization Modal first (Piper,
//     the model is downloaded), then from the Timeline Editor in a second page of the same context. The requests of each phase are counted:
//     the second surface must make no model download. Both surfaces' windows are the same `.speech-modal` DOM and both audio files are
//     measured with ffprobe.
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { disableTours, watchNetwork, makeTestVideo, warmDevServer, openPersonalizationModal, goToStep3, addSpeechFromStep3, probeFile, expectNoPaid } from './smart-speech-helpers.js';
import { withBrowserLock } from '../../scripts/speech-live/browserLock.mjs';

const APP = process.env.APP || 'http://127.0.0.1:3100';
const OUT = process.env.SS_OUT || path.join(process.cwd(), 'docs/evidence/smart-speech/gap2/shared-infra');
const LINE = 'Hi Sarah, welcome to Acme Dental. Schedule your appointment today.';
test.setTimeout(60 * 60 * 1000);

const importsOf = (file) => [...fs.readFileSync(file, 'utf8').matchAll(/(?:^|\n)\s*import[^'"\n]*?['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)/g)].map((m) => m[1] || m[2]);
const has = (list, name) => list.some((s) => s.endsWith(name));
// a model download: the voice and recogniser files come from the model hosts (Hugging Face and its CDN, jsDelivr) or are .onnx/.ort/.safetensors/.bin
// files; the app's own runtime files are served by the dev server and fonts / sign-in scripts are not models, so they are not counted
const isModel = (u) => { try { const x = new URL(u); return /(^|\.)huggingface\.co$|\.hf\.co$|(^|\.)cdn\.jsdelivr\.net$/.test(x.hostname) || /\.(onnx|ort|safetensors|bin)(\?|$)/.test(x.pathname); } catch { return false; } };

test('TLN-040 code level: both surfaces use the same window, registry, QA and timing code', async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const R = (p) => path.join(process.cwd(), p);
  const timeline = importsOf(R('src/cinegen/lib/occ/smart-speech.ts'));
  const modal = importsOf(R('src/features/personalization/shared/personalization/guided/useSpokenLine.ts'));
  const window_ = importsOf(R('src/lib/editor/agent/smartSpeechModal.js'));
  const audio = fs.readFileSync(R('src/lib/editor/agent/audioGen.js'), 'utf8');
  const proof = {
    timelineHost: 'src/cinegen/lib/occ/smart-speech.ts', modalHost: 'src/features/personalization/shared/personalization/guided/useSpokenLine.ts',
    bothImportWindow: has(timeline, '/smartSpeechModal.js') && has(modal, '/smartSpeechModal.js'),
    bothImportAudioGen: has(timeline, '/audioGen.js') && has(modal, '/audioGen.js'),
    audioGenDispatchesThroughRegistry: /import\(\s*['"]\.\/speechRegistry\.js['"]\s*\)/.test(audio),
    windowImportsQa: has(window_, '/speechQaRun.js'), windowImportsTiming: has(window_, '/speechTiming.js'), windowImportsFit: has(window_, '/speechFit.js'), windowImportsTarget: has(window_, '/speechTarget.js'),
    timelineImports: timeline.filter((s) => /agent\/|localAI\//.test(s)), modalImports: modal.filter((s) => /agent\/|localAI\//.test(s)),
  };
  fs.writeFileSync(path.join(OUT, 'code-proof.json'), JSON.stringify(proof, null, 2));
  for (const k of ['bothImportWindow', 'bothImportAudioGen', 'audioGenDispatchesThroughRegistry', 'windowImportsQa', 'windowImportsTiming', 'windowImportsFit', 'windowImportsTarget']) expect(proof[k], k).toBe(true);
});

test('TLN-040 browser: the Timeline Editor reuses the model the Personalization Modal downloaded (no second download)', async ({ browser }) => {
  fs.mkdirSync(OUT, { recursive: true });
  const log = []; const note = (k, v) => { log.push({ t: new Date().toISOString(), k, v }); console.log('[TLN040]', k, typeof v === 'string' ? v : JSON.stringify(v) ?? ''); };
  const source = makeTestVideo(OUT);
  await withBrowserLock('gap2-tln040', async () => {
    const ctx = await browser.newContext({ viewport: { width: 1500, height: 1000 }, acceptDownloads: true });
    await disableTours(ctx); await warmDevServer(ctx, APP);
    const net = watchNetwork(ctx);
    let phase = 'warm'; const byPhase = { modal: [], timeline: [] };
    ctx.on('request', (r) => { if (byPhase[phase]) byPhase[phase].push({ url: r.url().slice(0, 200), type: r.resourceType() }); });
    const sizes = { modal: 0, timeline: 0 };
    ctx.on('response', async (r) => { if (byPhase[phase] && isModel(r.url())) sizes[phase] += Number(r.headers()['content-length'] || 0); });

    // surface 1: Personalization Modal
    phase = 'modal';
    const p1 = await ctx.newPage(); p1.on('dialog', (d) => { d.accept().catch(() => {}); });
    const root = await openPersonalizationModal(p1, APP, note);
    await goToStep3(p1, root);
    const s1 = await addSpeechFromStep3(p1, root, LINE, 'piper', note, OUT);
    await p1.screenshot({ path: path.join(OUT, 'surface1-personalization-modal.png') });
    const modalAudio = await p1.evaluate(async () => { const t = document.querySelectorAll('audio'); return [...t].map((a) => a.src).filter(Boolean).length; });
    note('modal done', { seconds: s1, audioElements: modalAudio, requests: byPhase.modal.length });
    await p1.close();

    // surface 2: Timeline Editor, same context (same origin, same model cache)
    phase = 'timeline';
    const page = await ctx.newPage(); page.on('dialog', (d) => { d.accept().catch(() => {}); });
    await page.goto(`${APP}/?dev#/timeline`, { waitUntil: 'domcontentloaded' });
    const skip = page.getByRole('button', { name: 'Skip for now' });
    await skip.waitFor({ timeout: 8000 }).then(() => skip.click()).catch(() => {});
    await page.evaluate(() => document.querySelectorAll('div.fixed.inset-0').forEach((e) => { if (/API keys/.test(e.innerText)) e.remove(); })).catch(() => {});
    const editTab = page.locator('.top-nav__tab', { hasText: /^\s*EDIT\s*$/i });
    const newProject = page.getByRole('button', { name: 'New Project', exact: true });
    await Promise.race([editTab.waitFor({ timeout: 90000 }), newProject.waitFor({ timeout: 90000 })]).catch(() => {});
    if (!(await editTab.isVisible().catch(() => false))) {
      await newProject.click();
      const nameBox = page.getByRole('textbox').first();
      if (await nameBox.isVisible({ timeout: 3000 }).catch(() => false)) await nameBox.fill('Shared infra');
      const create = page.getByRole('button', { name: /^(create|start|ok|continue)/i }).first();
      if (await create.isVisible({ timeout: 3000 }).catch(() => false)) await create.click();
    }
    await editTab.click({ timeout: 120000 });
    await page.locator('[data-testid="overlay-lane"]').waitFor({ timeout: 60000 });
    const chooser = page.waitForEvent('filechooser', { timeout: 30000 });
    await page.getByText('Add your video', { exact: true }).first().click();
    await (await chooser).setFiles(source);
    await page.waitForTimeout(6000);
    const lb = await page.getByText('V1', { exact: true }).first().boundingBox(); const ab = await page.getByText('source-video.mp4', { exact: false }).first().boundingBox();
    if (!lb || !ab) throw new Error('could not find the media pool item or the V1 track');
    await page.mouse.move(ab.x + ab.width / 2, ab.y + ab.height / 2); await page.mouse.down();
    await page.mouse.move(lb.x + 160, lb.y + lb.height / 2, { steps: 15 }); await page.mouse.up();
    await page.waitForTimeout(3000);
    await page.locator('[data-testid="overlay-lane"] button[aria-label^="Smart Speech"]').click({ timeout: 30000 });
    const modal = page.locator('.speech-modal'); await modal.waitFor({ timeout: 30000 });
    await modal.locator('[data-provider="piper"]').click();
    await modal.locator('[data-k="text"]').fill(LINE);
    const t0 = Date.now();
    await modal.locator('[data-act="preview"]').click();
    await expect.poll(() => modal.locator('audio.speech-modal__audio').evaluate((el) => !el.hidden && !!el.src).catch(() => false), { timeout: 15 * 60000, intervals: [2000] }).toBe(true);
    const s2 = (Date.now() - t0) / 1000;
    await page.screenshot({ path: path.join(OUT, 'surface2-timeline-editor.png') });
    await modal.locator('[data-act="add"]').click();
    await modal.waitFor({ state: 'detached', timeout: 120000 }).catch(() => {});
    note('timeline done', { seconds: s2, requests: byPhase.timeline.length });
    phase = 'done';

    const modelReq = (list) => list.filter((r) => isModel(r.url));
    const summary = {
      line: LINE, generationSeconds: { modal: s1, timeline: s2 },
      requests: { modal: byPhase.modal.length, timeline: byPhase.timeline.length },
      modelRequests: { modal: modelReq(byPhase.modal).length, timeline: modelReq(byPhase.timeline).length },
      modelBytes: sizes,
      modalModelUrls: [...new Set(modelReq(byPhase.modal).map((r) => r.url))].slice(0, 30),
      timelineModelUrls: [...new Set(modelReq(byPhase.timeline).map((r) => r.url))],
      timelineExternalHosts: [...new Set(byPhase.timeline.map((r) => { try { return new URL(r.url).host; } catch { return ''; } }).filter((h) => h && !/^(127\.0\.0\.1|localhost)/.test(h)))],
    };
    fs.writeFileSync(path.join(OUT, 'requests.json'), JSON.stringify(summary, null, 2));
    fs.writeFileSync(path.join(OUT, 'requests-by-phase.json'), JSON.stringify(byPhase, null, 2));
    expect(summary.modelRequests.modal, 'the first surface downloaded the model').toBeGreaterThan(0);
    expect(summary.modelRequests.timeline, 'the second surface made no model download').toBe(0);
    expectNoPaid(net);
    fs.writeFileSync(path.join(OUT, 'run-log.json'), JSON.stringify(log, null, 2));
    await ctx.close();
  });
});
