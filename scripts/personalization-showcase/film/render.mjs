// REMOTION_APP=<go|smartvid> node render.mjs <out folder> [film…]  → <out>/<film>.mp4 (music) and <out>/<film>-no-music.mp4
// The picture is rendered once, in short pieces that survive a restart; both sound versions come from the same timeline.
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
const [out, ...ids] = process.argv.slice(2);
const list = ids.length ? ids : ['hero', 'find', 'video', 'brand', 'voice', 'captions', 'design', 'editor', 'finish'];
const PIECE = 300;
fs.mkdirSync(`${out}/parts`, { recursive: true });
const run = (cmd, a) => execFileSync(cmd, a, { stdio: ['ignore', 'pipe', 'inherit'], maxBuffer: 1e9 }).toString();
const bundle = `${out}/bundle`;
if (!fs.existsSync(`${bundle}/index.html`)) run('npx', ['remotion', 'bundle', 'src/index.ts', '--out-dir', bundle]);
const base = ['--browser-executable', process.env.PW_CHROMIUM_PATH || '/usr/bin/google-chrome', '--log', 'error', '--gl', 'swangle', '--timeout', '120000'];
const lengths = Object.fromEntries([...run('npx', ['remotion', 'compositions', bundle, ...base.slice(0, 2), '--log', 'info']).matchAll(/^film-(\w+)\s+\d+\s+\S+\s+(\d+)/gm)].map((m) => [m[1], Number(m[2])]));
const again = (f) => { for (let i = 0; ; i++) try { return f(); } catch (e) { if (i > 2) throw e; } };
for (const id of list) {
  const t = Date.now(); const p = `${out}/parts/${id}`; const n = lengths[id]; if (!n) throw new Error(`no length for ${id}`);
  if (!fs.existsSync(`${p}.mp4`)) {
    const pieces = [];
    for (let a = 0; a < n; a += PIECE) {
      const f = `${p}-${String(a).padStart(5, '0')}.mp4`; pieces.push(f); if (fs.existsSync(f)) continue; const t0 = Date.now();
      again(() => run('npx', ['remotion', 'render', bundle, `film-${id}`, `${f}.tmp.mp4`, '--muted', '--crf', '18', '--concurrency', '2', '--frames', `${a}-${Math.min(n, a + PIECE) - 1}`, '--offthreadvideo-cache-size-in-bytes', '200000000', '--offthreadvideo-video-threads', '1', ...base]));
      fs.renameSync(`${f}.tmp.mp4`, f); console.log(`${id} ${a}/${n} (${Math.round((Date.now() - t0) / 1000)} s)`);
    }
    fs.writeFileSync(`${p}.txt`, pieces.map((f) => `file '${f.split('/').pop()}'`).join('\n'));
    run('ffmpeg', ['-v', 'error', '-y', '-f', 'concat', '-i', `${p}.txt`, '-c', 'copy', `${p}.mp4`]);
  }
  for (const [name, bgm] of [['', true], ['-no-music', false]]) {
    if (fs.existsSync(`${out}/${id}${name}.mp4`)) continue;
    again(() => run('npx', ['remotion', 'render', bundle, `film-${id}`, `${p}${name}.wav`, '--codec', 'wav', `--props={"bgm":${bgm},"picture":false}`, '--concurrency', '1', ...base]));
    run('ffmpeg', ['-v', 'error', '-y', '-i', `${p}.mp4`, '-i', `${p}${name}.wav`, '-c:v', 'copy', '-af', 'loudnorm=I=-16:TP=-1.5:LRA=11', '-ar', '48000', '-c:a', 'aac', '-b:a', '192k', '-shortest', '-movflags', '+faststart', `${out}/${id}${name}.mp4`]);
  }
  console.log(`done ${id} (${Math.round((Date.now() - t) / 1000)} s)`);
}
