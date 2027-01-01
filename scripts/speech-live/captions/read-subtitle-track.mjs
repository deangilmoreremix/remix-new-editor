#!/usr/bin/env node
/**
 * Reads the WebVTT subtitle track back out of an MP4 the Caption Studio exported and checks it against the SRT it was written from.
 * mediabunny (the library that writes the track) cannot demux subtitle tracks yet and ffmpeg cannot decode the `wvtt` sample entry, so the MP4 boxes
 * are read directly: ffprobe gives the track tag and the sample times, the `payl` box of every `vttc` sample gives the cue text.
 *   node scripts/speech-live/captions/read-subtitle-track.mjs <mp4> <captions.srt> <out.json>
 */
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';

const [mp4, srtFile, out] = process.argv.slice(2);
const buf = fs.readFileSync(mp4);
const texts = [];
for (let i = 4; i + 8 < buf.length; i++) {
  if (buf.toString('latin1', i, i + 4) === 'payl') {
    const size = buf.readUInt32BE(i - 4);
    if (size > 8 && size < 4096 && buf.toString('latin1', Math.max(0, i - 40), i).includes('vttc')) texts.push(buf.subarray(i + 4, i - 4 + size).toString('utf8'));
  }
}
const probe = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-show_packets', '-of', 'json', mp4], { encoding: 'utf8', maxBuffer: 1 << 28 }));
const streams = probe.streams.map((s) => ({ index: s.index, type: s.codec_type, codec: s.codec_name, tag: s.codec_tag_string, language: s.tags?.language }));
const data = streams.find((s) => s.tag === 'wvtt');
const packets = probe.packets.filter((p) => data && p.stream_index === data.index).map((p) => ({ pts: Number(p.pts_time), duration: Number(p.duration_time), size: Number(p.size) }));
const srt = fs.readFileSync(srtFile, 'utf8').trim().split(/\n\n+/).map((b) => { const l = b.split('\n'); return { time: l[1], text: l.slice(2).join('\n').trim() }; });
const norm = (s) => s.replace(/\s+/g, '');
const found = srt.filter((s) => texts.some((t) => norm(t) === norm(s.text))).length;
const res = { mp4, subtitleStream: data ?? null, streams, subtitleSamples: packets.length, cueTextsRead: texts.length, srtCues: srt.length, srtCuesFoundInTrackExactly: found, samples: packets.slice(0, 10), firstTexts: texts.slice(0, 5) };
fs.writeFileSync(out, JSON.stringify(res, null, 2));
console.log(JSON.stringify(res, null, 2).slice(0, 1500));
