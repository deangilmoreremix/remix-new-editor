// Real-browser run of the dubbing pipeline (real Whisper, OPUS-MT, Piper, mediabunny). Usage: APP=http://127.0.0.1:5537 SRC=source-en.mp4 OUT=out TARGETS=es,fr node scripts/dub-live/run-dub.cjs
const { chromium } = require('playwright');
const fs = require('fs');
const APP = process.env.APP || 'http://127.0.0.1:5537';
const OUT = process.env.OUT || 'out'; fs.mkdirSync(OUT, { recursive: true });
const TARGETS = (process.env.TARGETS || 'es').split(',');
const SRC = process.env.SRC || 'source-en.mp4';
const HTML = `<html><body><script type="module">
import { analyzeVideo, dubInto, mixSummary } from '/src/features/personalization/shared/personalization/localAI/dubbing/pipeline.ts';
import { makeBrowserDeps } from '/src/features/personalization/shared/personalization/localAI/dubbing/browserDeps.ts';
import { exportDubbedVideo } from '/src/features/personalization/shared/personalization/localAI/dubbing/exportDub.ts';
import { defaultDubVoice, dubVoicesFor } from '/src/features/personalization/shared/personalization/localAI/dubbing/voices.ts';
import { channelsToWav } from '/src/features/personalization/shared/personalization/localAI/dubbing/plan.ts';
import { probeExport } from '/src/features/personalization/shared/personalization/localAI/qa/probeExport.ts';
const b64 = async (blob) => { const a = new Uint8Array(await blob.arrayBuffer()); let s=''; for (let i=0;i<a.length;i+=0x8000) s+=String.fromCharCode(...a.subarray(i,i+0x8000)); return btoa(s); };
window.log = [];
const stage = (s) => window.log.push({ t: Math.round(performance.now()), ...s });
window.go = async ({ targets, model, voiceEngine }) => {
  const blob = await (await fetch('/__src.mp4')).blob();
  const deps = makeBrowserDeps(blob);
  const a = await analyzeVideo(deps, { whisperModel: model, onStage: stage });
  window.__a = a;
  const out = { analysis: { durationSec: a.durationSec, sampleRate: a.sampleRate, channels: a.channels.length, vad: a.vadWindows, sourceLanguage: a.sourceLanguage, notes: a.notes, segments: a.segments.map((s) => ({ id: s.id, start: s.start, end: s.end, text: s.text, origin: s.origin })) }, dubs: {} };
  for (const t of targets) {
    const voices = dubVoicesFor(t); const voice = (voiceEngine && voices.find((v) => v.engine === voiceEngine)) || defaultDubVoice(t);
    const r = await dubInto(deps, a, a.segments, { target: t, voice, from: a.sourceLanguage.lang, mode: 'mute', maxSpeed: 1.25, confirmDownload: { translation: async () => true, voice: async () => true }, onStage: stage });
    const exp = await exportDubbedVideo(blob, r.channels, r.sampleRate, {});
    let probe = null; if (exp.ok) probe = await probeExport(exp.blob);
    out.dubs[t] = { voice: r.voice, translator: r.translator, pairNote: r.pairNote, warnings: r.warnings, mix: r.mix, timing: r.timing, summary: mixSummary(r), segments: r.segments, srt: r.captions.srt, vtt: r.captions.vtt,
      export: exp.ok ? { ok: true, ext: exp.extension, mime: exp.mime, audioCodec: exp.audioCodec, videoCodec: exp.videoCodec, ms: exp.ms, probe, b64: await b64(exp.blob) } : exp,
      wavB64: await b64(channelsToWav(r.channels, r.sampleRate)) };
  }
  return out;
};
window.ready = true;
</script></body></html>`;
(async () => {
  const proxy = process.env.HTTPS_PROXY || process.env.https_proxy;
  const ctx = await chromium.launchPersistentContext(process.env.PROFILE || '/tmp/dub-live-profile', { executablePath: process.env.PW_CHROMIUM_PATH, args: ['--no-sandbox', '--disable-gpu'], proxy: proxy ? { server: proxy, bypass: 'localhost,127.0.0.1' } : undefined });
  const hosts = new Set();
  ctx.on('request', (r) => { try { const u = new URL(r.url()); if (!['127.0.0.1', 'localhost'].includes(u.hostname) && u.protocol.startsWith('http')) hosts.add(u.host); } catch {} });
  await ctx.addInitScript(() => { try { localStorage.setItem('remix-whisper-consent:onnx-community/whisper-base_timestamped', '1'); } catch {} });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') console.log('[console]', m.text().slice(0, 200)); });
  page.on('pageerror', (e) => console.log('[pageerror]', String(e).slice(0, 300)));
  await page.route('**/__h.html', (r) => r.fulfill({ contentType: 'text/html', body: HTML }));
  await page.route('**/__src.mp4', (r) => r.fulfill({ contentType: 'video/mp4', body: fs.readFileSync(SRC) }));
  await page.goto(APP + '/__h.html');
  await page.waitForFunction(() => window.ready, null, { timeout: 240000 });
  const poll = setInterval(async () => { try { const l = await page.evaluate(() => window.log.slice(-1)[0]); if (l) process.stdout.write(`\r${JSON.stringify(l).slice(0,100)}      `); } catch {} }, 4000);
  const t0 = Date.now();
  const res = await page.evaluate((o) => window.go(o), { targets: TARGETS, model: 'onnx-community/whisper-base_timestamped', voiceEngine: process.env.VOICE_ENGINE || null });
  clearInterval(poll);
  console.log('\nTOTAL s', (Date.now() - t0) / 1000);
  for (const [t, d] of Object.entries(res.dubs)) {
    if (d.export.ok) { fs.writeFileSync(`${OUT}/dub-${t}.${d.export.ext}`, Buffer.from(d.export.b64, 'base64')); delete d.export.b64; }
    fs.writeFileSync(`${OUT}/dub-${t}.wav`, Buffer.from(d.wavB64, 'base64')); delete d.wavB64;
    fs.writeFileSync(`${OUT}/dub-${t}.srt`, d.srt); fs.writeFileSync(`${OUT}/dub-${t}.vtt`, d.vtt);
  }
  res.stageLog = await page.evaluate(() => window.log); res.externalHosts = [...hosts].sort();
  fs.writeFileSync(`${OUT}/run.json`, JSON.stringify(res, null, 1));
  console.log(JSON.stringify({ analysis: res.analysis, hosts: res.externalHosts, dubs: Object.fromEntries(Object.entries(res.dubs).map(([k, d]) => [k, { timing: d.timing, mix: d.mix, export: d.export, warnings: d.warnings, pairNote: d.pairNote, voice: d.voice.voice }])) }, null, 1));
  await ctx.close();
})().catch((e) => { console.error('FAILED', e); process.exit(1); });
