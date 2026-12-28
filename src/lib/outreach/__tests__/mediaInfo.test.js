// @vitest-environment node
// MediaInfo (the real WebAssembly build) read through the studio's own summarizer, compared with ffprobe on generated clips.
import { describe, it, expect, beforeAll } from 'vitest';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { summarizeMediaInfo } from '../../editor/metadataExtractor.js';
import { detailRows } from '../mediaDetails.js';

const have = (c) => spawnSync(c, ['-version']).status === 0;
const HAVE = have('ffmpeg') && have('ffprobe');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vo-mi-'));
const req = createRequire(path.resolve(process.cwd(), 'package.json'));
let mi;
const mk = (name, args) => { const f = path.join(dir, name); const r = spawnSync('ffmpeg', ['-loglevel', 'error', '-y', ...args, f]); if (r.status) throw new Error(String(r.stderr)); return f; };
const probe = (f) => JSON.parse(spawnSync('ffprobe', ['-v', 'error', '-show_format', '-show_streams', '-of', 'json', f]).stdout);
async function analyze(f) {
  const buf = fs.readFileSync(f);
  const meta = await mi.analyzeData(() => buf.length, (size, offset) => new Uint8Array(buf.subarray(offset, offset + size))); // (size, offset): mediainfo.js's own order
  return summarizeMediaInfo(meta, { size: buf.length });
}

beforeAll(async () => {
  if (!HAVE) return;
  const mod = await import(req.resolve('mediainfo.js'));
  mi = await mod.mediaInfoFactory({ format: 'object', locateFile: () => req.resolve('mediainfo.js/MediaInfoModule.wasm') });
}, 60000);

describe.skipIf(!HAVE)('MediaInfo values vs ffprobe (real wasm, generated clips)', () => {
  it('mp4 (h264 + aac)', async () => {
    const f = mk('a.mp4', ['-f', 'lavfi', '-i', 'testsrc=duration=3:size=320x240:rate=25', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=3:sample_rate=44100', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '96k']);
    const p = probe(f); const m = await analyze(f);
    const v = p.streams.find((s) => s.codec_type === 'video'); const a = p.streams.find((s) => s.codec_type === 'audio');
    expect(m.duration).toBeCloseTo(Number(p.format.duration), 1);
    expect([m.width, m.height]).toEqual([v.width, v.height]);
    expect(m.fps).toBeCloseTo(25, 2);
    expect(m.videoCodec).toBe('AVC'); expect(v.codec_name).toBe('h264');
    expect(m.audioCodec).toBe('AAC'); expect(a.codec_name).toBe('aac');
    expect(m.sampleRate).toBe(Number(a.sample_rate)); expect(m.channels).toBe(a.channels);
    expect(m.fileSize).toBe(Number(p.format.size));
    expect(Math.abs(m.bitrate - Number(p.format.bit_rate)) / Number(p.format.bit_rate)).toBeLessThan(0.02); // overall, not the audio track's
    expect(m.audioBitrate).toBeLessThan(m.bitrate);
    expect(m.container).toBe('MPEG-4'); expect(m.hasAudio && m.hasVideo).toBe(true);
    expect(m.codec).toBe('AVC'); // the video codec, not the audio one
    const rows = Object.fromEntries(detailRows(m));
    expect(rows['Resolution']).toBe('320 x 240'); expect(rows['Audio sample rate']).toContain('44100 Hz'); expect(rows['File size']).toMatch(/KB/);
  });
  it('webm (vp8 + opus), like a MediaRecorder recording', async () => {
    const f = mk('b.webm', ['-f', 'lavfi', '-i', 'testsrc=duration=2:size=160x120:rate=15', '-f', 'lavfi', '-i', 'sine=frequency=330:duration=2', '-c:v', 'libvpx', '-c:a', 'libopus']);
    const p = probe(f); const m = await analyze(f);
    expect(m.container).toBe('WebM'); expect(m.videoCodec).toBe('VP8'); expect(m.audioCodec).toBe('Opus');
    expect(m.fps).toBeCloseTo(15, 1); expect(m.sampleRate).toBe(48000);
    expect(m.duration).toBeCloseTo(Number(p.format.duration), 1);
  });
  it('a sound-only file has no picture and says so', async () => {
    const f = mk('c.wav', ['-f', 'lavfi', '-i', 'sine=frequency=220:duration=1:sample_rate=48000']);
    const m = await analyze(f);
    expect(m.hasVideo).toBe(false); expect(m.hasAudio).toBe(true); expect(m.codec).toBe(m.audioCodec);
    expect(Object.fromEntries(detailRows(m))['Video codec']).toBe('no picture');
  });
});

describe('summarizeMediaInfo', () => {
  it('copes with empty input', () => { expect(summarizeMediaInfo(null).duration).toBe(0); expect(detailRows({}).every(([, v]) => v === 'not available' || /no (picture|sound)/.test(v))).toBe(true); });
});
