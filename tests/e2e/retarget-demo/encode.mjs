/* global process, console */
// Encodes the raw Playwright recordings (<workdir>/out/raw/<scene>/*.webm) into one 1080p H.264 clip per scene
// (<workdir>/out/clips/<scene>.mp4) and joins them into <workdir>/out/retarget-demo-full.mp4.
// record.mjs calls this at the end. You can also re-run it on its own, without touching production:
//   node tests/e2e/retarget-demo/encode.mjs [workdir]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync, spawnSync } from 'node:child_process';
import { workDir } from './config.mjs';

/**
 * Seconds to skip at the start of a raw recording. Every recording opens with a blank frame and then a dark page-load,
 * so the clip should start at the first lit frame: the end of the first dark stretch that begins in the first 2 seconds.
 */
export function leadTrim(src) {
  const r = spawnSync('ffmpeg', ['-hide_banner', '-t', '20', '-i', src, '-vf', 'blackdetect=d=0.3:pix_th=0.12', '-an', '-f', 'null', '-'], { encoding: 'utf8' });
  const m = /black_start:(\d+(?:\.\d+)?) black_end:(\d+(?:\.\d+)?)/.exec(r.stderr || '');
  const end = m && Number(m[1]) < 2 ? Number(m[2]) : 0;
  return Math.min(12, Math.max(0.6, end));
}

export function encodeAll(out, fullName = 'retarget-demo-full.mp4') {
  const rawDir = `${out}/raw`;
  const names = fs.readdirSync(rawDir).sort();
  fs.mkdirSync(`${out}/clips`, { recursive: true });
  const clips = [];
  for (const name of names) {
    const webm = fs.readdirSync(`${rawDir}/${name}`).find((f) => f.endsWith('.webm'));
    if (!webm) throw new Error(`no recording in ${rawDir}/${name} (did Playwright's video capture fail?)`);
    const src = `${rawDir}/${name}/${webm}`;
    const dst = `${out}/clips/${name}.mp4`;
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-ss', String(leadTrim(src)), '-i', src,
      '-vf', 'fps=30,scale=1920:1080,setsar=1', '-c:v', 'libx264', '-crf', '20', '-preset', 'medium', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', dst]);
    clips.push(dst);
  }
  fs.writeFileSync(`${out}/clips.txt`, clips.map((c) => `file '${c}'`).join('\n') + '\n');
  const full = `${out}/${fullName}`;
  // Same codec settings for every clip, so the join needs no re-encode.
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', `${out}/clips.txt`, '-c', 'copy', '-movflags', '+faststart', full]);
  return { clips, full };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const result = encodeAll(`${workDir(process.argv[2])}/out`);
  console.log(JSON.stringify(result, null, 1));
}
