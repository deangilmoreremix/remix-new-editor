// tests/e2e/smart-speech-extra-L-fallback-failure.spec.js
//
//  Test O (hardware fallback), real Chromium:
//   O1 no WebGPU: the browser has no graphics adapter (navigator.gpu hidden and requestAdapter() empty, as on a machine without one). In the
//      Smart Speech window the free "Local voice" (Kokoro, which prefers WebGPU) shows an actionable note, still finishes on WASM, and
//      Whisper hears the line.
//   O2 a blocked codec: the browser reports that it cannot encode H.264 or AAC (its own VideoEncoder/AudioEncoder.isConfigSupported say
//      no; the app is untouched). Rendering from step 4 must end in an actionable message or a file in a codec the browser can make.
//  Test P (provider failure), real Chromium:
//   P1 a paid worker voice (Chatterbox on the person's own Beam workspace) is configured with a bad token and a real host (api.beam.cloud,
//      which answers 401 to a bad token and charges nothing): the window shows an actionable message, the provider is NOT silently changed,
//      no audio was made by another engine; then the free Piper flow is used and the log proves it called no paid host.
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { disableTours, watchNetwork, warmDevServer, openPersonalizationModal, goToStep3, renderFromStep3, addSpeechFromStep3, probeFile, volume, whisperFiles } from './smart-speech-helpers.js';
import { withBrowserLock } from '../../scripts/speech-live/browserLock.mjs';

const APP = process.env.APP || 'http://127.0.0.1:3100';
const OUT = process.env.SS_OUT || path.join(process.cwd(), 'docs/evidence/smart-speech/qa-everywhere');
const LINE = 'Hi Sarah, welcome to Acme Dental.';
test.setTimeout(60 * 60 * 1000);
test.describe.configure({ mode: 'serial' });

async function openWindow(page, root, line) {
  await root.locator('[data-testid="free-content-toggle"]').click();
  await root.locator('[data-testid="fc-script"]').fill(line);
  await root.locator('[data-testid="fc-speak-script"]').click();
  const modal = page.locator('.speech-modal'); await modal.waitFor({ timeout: 30000 });
  return modal;
}
async function waitAudioOrError(page, modal, minutes) {
  const t0 = Date.now();
  for (;;) {
    if (await modal.locator('audio.speech-modal__audio').evaluate((el) => !el.hidden && !!el.src).catch(() => false)) return { ok: true, seconds: (Date.now() - t0) / 1000 };
    const errs = await modal.locator('.speech-modal__errors li:not(.is-busy)').allTextContents().catch(() => []);
    if (errs.length) return { ok: false, errors: errs, seconds: (Date.now() - t0) / 1000 };
    if (Date.now() - t0 > minutes * 60000) throw new Error('neither audio nor an error after ' + minutes + ' min');
    await page.waitForTimeout(1500);
  }
}
const saveAudio = (modal, file) => modal.locator('audio.speech-modal__audio').evaluate(async (el) => { const b = await (await fetch(el.src)).blob(); return await new Promise((res) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(',')[1]); fr.readAsDataURL(b); }); }).then((b64) => fs.writeFileSync(file, Buffer.from(b64, 'base64')));

test('O1: no WebGPU -> actionable note, the free local voice still finishes on WASM', async ({ browser }) => {
  const dir = path.join(OUT, 'O1-no-webgpu'); fs.mkdirSync(dir, { recursive: true });
  const log = []; const note = (k, v) => { log.push({ t: new Date().toISOString(), k, v }); console.log('[O1]', k, typeof v === 'string' ? v : JSON.stringify(v) ?? ''); };
  await withBrowserLock('agent-C-O1', async () => {
    const ctx = await browser.newContext({ viewport: { width: 1500, height: 1000 }, acceptDownloads: true });
    await disableTours(ctx);
    // a machine with no graphics adapter: the browser's own answer, in the page and in every worker
    await ctx.addInitScript(() => { try { Object.defineProperty(Navigator.prototype, 'gpu', { get() { return undefined; }, configurable: true }); } catch { /* already gone */ } });
    await warmDevServer(ctx, APP);
    const net = watchNetwork(ctx);
    const page = await ctx.newPage();
    const dialogs = []; page.on('dialog', (d) => { dialogs.push(d.message().slice(0, 200)); d.accept().catch(() => {}); });
    const workers = []; page.on('worker', (w) => workers.push(w.url().slice(0, 120)));
    const root = await openPersonalizationModal(page, APP, note);
    await goToStep3(page, root);
    const gpu = await page.evaluate(async () => ({ hasGpuObject: !!navigator.gpu, adapter: navigator.gpu ? !!(await navigator.gpu.requestAdapter()) : false }));
    note('this browser', gpu);
    expect(gpu.adapter, 'no graphics adapter in this run').toBe(false);
    const modal = await openWindow(page, root, LINE);
    await modal.locator('[data-provider="local"]').click();
    await modal.locator('[data-k="text"]').fill(LINE);
    const hw = modal.locator('[data-hw-note]');
    await hw.waitFor({ timeout: 15000 });
    const hwText = await hw.innerText();
    note('window note', hwText);
    await page.screenshot({ path: path.join(dir, 'a-note.png') });
    expect(hwText).toMatch(/no WebGPU/i); expect(hwText).toMatch(/still finishes/i); expect(hwText).toMatch(/Chrome|Piper/);
    await modal.locator('[data-act="preview"]').click();
    const r = await waitAudioOrError(page, modal, 25);
    note('local voice result', { ...r, dialogs, workers });
    await page.screenshot({ path: path.join(dir, 'b-finished.png') });
    expect(r.ok, `the local voice finished on WASM: ${JSON.stringify(r.errors)}`).toBe(true);
    const file = path.join(dir, 'local-wasm.wav'); await saveAudio(modal, file);
    const p = probeFile(file); const vol = volume(file);
    expect(p.duration).toBeGreaterThan(1); expect(vol.mean).toBeGreaterThan(-50);
    const heard = whisperFiles(dir, 'o1', [{ id: 'local', file, text: LINE }]);
    note('whisper', heard); expect(heard[0].similarity).toBeGreaterThan(0.7);
    fs.writeFileSync(path.join(dir, 'result.json'), JSON.stringify({ gpu, hwText, seconds: r.seconds, duration: p.duration, ...vol, heard: heard[0], workers, dialogs, paid: net.paid }, null, 2));
    expect(net.paid).toEqual([]);
    fs.writeFileSync(path.join(dir, 'run-log.json'), JSON.stringify(log, null, 2));
    await ctx.close();
  });
});

test('O2: the browser cannot encode H.264 / AAC -> an actionable message or a file in a codec it can make', async ({ browser }) => {
  const dir = path.join(OUT, 'O2-blocked-codec'); fs.mkdirSync(dir, { recursive: true });
  const log = []; const note = (k, v) => { log.push({ t: new Date().toISOString(), k, v }); console.log('[O2]', k, typeof v === 'string' ? v : JSON.stringify(v) ?? ''); };
  await withBrowserLock('agent-C-O2', async () => {
    const ctx = await browser.newContext({ viewport: { width: 1500, height: 1000 }, acceptDownloads: true });
    await disableTours(ctx);
    // the browser itself answers "unsupported" for H.264 video and AAC audio (a Chromium build or OS without those encoders)
    await ctx.addInitScript(() => {
      const wrap = (Cls, bad) => { if (!Cls || !Cls.isConfigSupported) return; const orig = Cls.isConfigSupported.bind(Cls); Cls.isConfigSupported = async (cfg) => (bad.test(String(cfg?.codec)) ? { supported: false, config: cfg } : orig(cfg)); };
      wrap(window.VideoEncoder, /^(avc1|avc3|hvc1|hev1)/i); wrap(window.AudioEncoder, /^mp4a/i);
    });
    await warmDevServer(ctx, APP);
    const net = watchNetwork(ctx);
    const page = await ctx.newPage();
    const dialogs = []; page.on('dialog', (d) => { dialogs.push(d.message().slice(0, 200)); d.accept().catch(() => {}); });
    const root = await openPersonalizationModal(page, APP, note);
    const probe = await page.evaluate(async () => ({ h264: (await VideoEncoder.isConfigSupported({ codec: 'avc1.42001f', width: 640, height: 360, bitrate: 1e6 })).supported, aac: (await AudioEncoder.isConfigSupported({ codec: 'mp4a.40.2', sampleRate: 48000, numberOfChannels: 2, bitrate: 128000 })).supported, vp9: (await VideoEncoder.isConfigSupported({ codec: 'vp09.00.10.08', width: 640, height: 360, bitrate: 1e6 })).supported }));
    note('browser encoders', probe);
    expect(probe.h264).toBe(false); expect(probe.aac).toBe(false);
    await goToStep3(page, root);
    const r = await renderFromStep3(page, root, path.join(dir, 'o2.out'), note, OUT, { renderMin: 12 });
    let outcome;
    try { outcome = await r.approveAndRender(); } catch (e) { outcome = { error: String(e).slice(0, 300) }; }
    // what the customer sees
    const visible = await root.innerText().then((t) => t.replace(/\s+/g, ' ')).catch(() => '');
    const msg = (visible.match(/(This browser cannot encode[^.]*\.[^.]*\.[^.]*\.|cannot encode[^.]*\.|no audio codec[^.]*\.|Supported alternative[^.]*\.)/i) || [])[0] || '';
    await page.screenshot({ path: path.join(dir, 'a-after-render-attempt.png') });
    note('outcome', { outcome, message: msg, dialogs });
    const file = path.join(dir, 'o2.out');
    const made = fs.existsSync(file) ? probeFile(file) : null;
    fs.writeFileSync(path.join(dir, 'result.json'), JSON.stringify({ probe, outcome, message: msg, visibleTail: visible.slice(-700), file: made && { video: made.v?.codec_name, audio: made.a?.codec_name, duration: made.duration } }, null, 2));
    expect(Boolean(msg) || Boolean(made), 'either an actionable message is shown or a file in another codec was made').toBe(true);
    if (made) expect(made.v?.codec_name, 'the file is not H.264 when H.264 is unavailable').not.toBe('h264');
    expect(net.paid).toEqual([]);
    fs.writeFileSync(path.join(dir, 'run-log.json'), JSON.stringify(log, null, 2));
    await ctx.close();
  });
});

test('P1: a paid worker voice with a bad token fails with an actionable message, no silent switch, local flow stays free', async ({ browser }) => {
  const dir = path.join(OUT, 'P1-provider-failure'); fs.mkdirSync(dir, { recursive: true });
  const log = []; const note = (k, v) => { log.push({ t: new Date().toISOString(), k, v }); console.log('[P1]', k, typeof v === 'string' ? v : JSON.stringify(v) ?? ''); };
  await withBrowserLock('agent-C-P1', async () => {
    const ctx = await browser.newContext({ viewport: { width: 1500, height: 1000 }, acceptDownloads: true });
    await disableTours(ctx);
    // Chatterbox on the person's own Beam workspace, with a token that is wrong
    await ctx.addInitScript(() => { try { localStorage.setItem('remix.smartSpeech.worker', JSON.stringify({ enabled: true, token: 'bad-token-for-test', urls: { chatterbox: 'https://api.beam.cloud/v1/does-not-exist', qwen3: '' } })); } catch { /* ignore */ } });
    await warmDevServer(ctx, APP);
    const requests = []; // [{ t, host, url }]
    ctx.on('request', (r) => { try { requests.push({ t: Date.now(), host: new URL(r.url()).host, path: new URL(r.url()).pathname.slice(0, 60) }); } catch { /* ignore */ } });
    const page = await ctx.newPage();
    const dialogs = []; page.on('dialog', (d) => { dialogs.push(d.message().slice(0, 240)); d.accept().catch(() => {}); });
    const workers = []; page.on('worker', (w) => workers.push({ t: Date.now(), url: w.url().slice(0, 120) }));
    const root = await openPersonalizationModal(page, APP, note);
    await goToStep3(page, root);
    const modal = await openWindow(page, root, LINE);
    const btn = modal.locator('[data-provider="chatterbox"]');
    expect(await btn.count(), 'the configured worker voice is offered').toBe(1);
    await btn.click();
    await modal.locator('[data-k="text"]').fill(LINE);
    const tStart = Date.now();
    await modal.locator('[data-act="preview"]').click();
    const r = await waitAudioOrError(page, modal, 3);
    await page.screenshot({ path: path.join(dir, 'a-bad-token.png') });
    const selected = await modal.locator('[data-provider][aria-checked="true"]').getAttribute('data-provider');
    const hasAudio = await modal.locator('audio.speech-modal__audio').evaluate((el) => !el.hidden && !!el.src).catch(() => false);
    const during = requests.filter((q) => q.t >= tStart);
    note('after the failed paid attempt', { r, selected, hasAudio, dialogs, hostsDuring: [...new Set(during.map((q) => q.host))], workersStarted: workers.filter((w) => w.t >= tStart).map((w) => w.url) });
    expect(r.ok, 'a bad token must not produce audio').toBe(false);
    expect(r.errors.join(' '), 'the message says what to do').toMatch(/token|Worker voices|worker|Could not reach/i);
    expect(selected, 'the provider was not silently changed').toBe('chatterbox');
    expect(hasAudio).toBe(false);
    expect(workers.filter((w) => w.t >= tStart && /piper|kokoro|supertonic|head/i.test(w.url)), 'no free engine was started behind the person\'s back').toEqual([]);
    const paidAfterFailure = during.filter((q) => /openai|elevenlabs|minimax|muapi/.test(q.host) || /agent-audio/.test(q.path));
    expect(paidAfterFailure, 'no other paid provider was called as a fallback').toEqual([]);
    // the person now chooses the free Piper voice themselves: it works, and no paid host is touched in that flow
    const tFree = Date.now();
    await modal.locator('[data-provider="piper"]').click();
    await modal.locator('[data-k="text"]').fill(LINE);
    await modal.locator('[data-act="preview"]').click();
    const f = await waitAudioOrError(page, modal, 20);
    expect(f.ok, JSON.stringify(f.errors)).toBe(true);
    const freeReqs = requests.filter((q) => q.t >= tFree);
    const freeHosts = [...new Set(freeReqs.map((q) => q.host))].sort();
    note('free flow hosts', freeHosts);
    fs.writeFileSync(path.join(dir, 'result.json'), JSON.stringify({ errors: r.errors, selected, hasAudio, dialogs, hostsDuringFailure: [...new Set(during.map((q) => q.host))], hostsDuringFreeFlow: freeHosts }, null, 2));
    expect(freeHosts.filter((h) => /beam\.cloud|openai|elevenlabs|minimax|muapi/.test(h)), 'the free flow called no paid or worker host').toEqual([]);
    fs.writeFileSync(path.join(dir, 'run-log.json'), JSON.stringify(log, null, 2));
    await ctx.close();
  });
});
