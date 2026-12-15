// tests/e2e/smart-speech-helpers.js
// Shared by the real-app Smart Speech specs: the "free path" network check and the checks run on a downloaded MP4
// (ffprobe, ffmpeg loudness, Whisper transcript). Nothing here is mocked.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { expect } from '@playwright/test';

// A paid inference call: a provider API host, or one of the app's own /api/ inference routes. The app's source modules
// (/src/..., which happen to be named recast/image-editor) and static images on cdn.muapi.ai are not inference calls.
export const PAID = /api\.openai\.com|api\.minimax|minimax\.io|minimaxi|elevenlabs|api\.muapi\.ai|\/api\/agent-audio|\/api\/api\/v1\/|\/api\/v1\/upload_file|\/api\/personalization\/(image-edit|image-smart-edit|image-analyze|recast)|openai-enhance/i;
export const isInference = (url) => { try { const u = new URL(url); return !/^\/(src|node_modules)\//.test(u.pathname) && PAID.test(url); } catch { return false; } };

export const run = (cmd, args) => execFileSync(cmd, args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });

/** Switch the product tours off and hide the tour overlay, before any page script runs. */
export async function disableTours(context) {
  await context.addInitScript(() => {
    const v = JSON.stringify({ __disabled__: { version: 1, seenAt: new Date().toISOString() } });
    for (const u of ['guest', 'dev']) localStorage.setItem('smartvideo-tours-v1:' + u, v);
    document.addEventListener('DOMContentLoaded', () => { const s = document.createElement('style'); s.textContent = '.driver-overlay,.driver-popover{display:none!important}'; document.head.appendChild(s); });
  });
}

/** Records every host and every paid-inference request the context makes. */
export function watchNetwork(context) {
  const seen = new Set();
  const paid = [];
  context.on('request', (r) => { try { seen.add(new URL(r.url()).host); } catch { /* ignore */ } if (isInference(r.url())) paid.push(r.url()); });
  return { seen, paid };
}

/** A silent 12 s 1280x720 H.264 test video, so the upload path is real and the only sound in the export is the narration. */
export function makeTestVideo(dir, seconds = 12) {
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, 'source-video.mp4');
  run('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', `testsrc=size=1280x720:rate=24:duration=${seconds}`, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-an', file]);
  return file;
}

/**
 * Checks a downloaded MP4: container and codecs, audible and not clipped, Whisper hears the line.
 * `prefix` names the evidence files written to `outDir`.
 */
export function verifyMp4(file, outDir, line, prefix, note, expectWords = ['sarah', 'acme', 'dental', 'appointment']) {
  const probe = JSON.parse(run('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', file]));
  fs.writeFileSync(path.join(outDir, `${prefix}-ffprobe.json`), JSON.stringify(probe, null, 2));
  const v = probe.streams.find((s) => s.codec_type === 'video');
  const a = probe.streams.find((s) => s.codec_type === 'audio');
  note('probe', { video: v && `${v.codec_name} ${v.width}x${v.height}`, audio: a?.codec_name, duration: probe.format.duration });
  expect(v?.codec_name, 'a video stream').toBeTruthy();
  expect(a?.codec_name, 'an audio stream').toBeTruthy();
  expect(Number(probe.format.duration)).toBeGreaterThan(1);
  const wav = path.join(outDir, `${prefix}-en.wav`);
  run('ffmpeg', ['-y', '-v', 'error', '-i', file, '-vn', '-ac', '1', '-ar', '16000', wav]);
  const out = (() => { try { return execFileSync('sh', ['-c', `ffmpeg -i ${JSON.stringify(wav)} -af volumedetect -f null - 2>&1`], { encoding: 'utf8' }); } catch (e) { return String(e.stdout || ''); } })();
  const mean = Number((/mean_volume: (-?[\d.]+) dB/.exec(out) || [])[1]);
  const max = Number((/max_volume: (-?[\d.]+) dB/.exec(out) || [])[1]);
  note('audio level', { mean, max });
  expect(mean, 'the audio is not silent').toBeGreaterThan(-50);
  expect(max, 'the audio does not clip').toBeLessThan(-0.05);
  const samples = path.join(outDir, `${prefix}-samples.json`);
  fs.writeFileSync(samples, JSON.stringify({ en: line }));
  run('node', ['scripts/speech-live/whisper-verify.mjs', outDir, prefix, samples]);
  const w = JSON.parse(fs.readFileSync(path.join(outDir, `${prefix}-whisper.json`), 'utf8'));
  note('whisper', w);
  const said = JSON.stringify(w).toLowerCase();
  for (const word of expectWords) expect(said, `transcript contains "${word}"`).toContain(word);
  return { probe, mean, max, whisper: w };
}
