// Turns the recorder's output into web files and the one data file the landing page reads.
//   node web-assets.mjs <recorder OUT folder> <films folder> <public folder> <data file>
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { GROUPS, SCENES } from './scenes.mjs';

const [out, films, dest, dataFile] = process.argv.slice(2);
const app = process.env.SHOWCASE_APP;
const ff = (...a) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...a]);
const secs = (f) => Math.round(Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f])));
const x264 = ['-c:v', 'libx264', '-preset', 'slow', '-pix_fmt', 'yuv420p', '-movflags', '+faststart'];
for (const d of ['films', 'clips', 'shots']) fs.mkdirSync(path.join(dest, d), { recursive: true });

const SUMMARY = {
  find: 'Search a map or paste a website, and the logo, photos, colors, offers and contact details come back sorted.',
  video: 'Start from the demo library, a motion template or your own upload, with suggestions picked for the business.',
  brand: 'Brand colors, wording and layout are filled in from the website, and you approve every suggestion.',
  voice: 'Spoken lines, a new name in the script, other languages, a talking photo and whole contact lists.',
  captions: 'Animated captions you can restyle, and wording ideas written from real business facts.',
  design: 'Hundreds of animated designs, opening and closing scenes, shapes and graphics in the brand colors.',
  editor: 'Click text on the video, retype it, drag it, time it, grade it and balance the sound.',
  finish: 'Checks for readability, placement and crops, then a render in every shape from your own browser.',
};

// The poster is the last clean screenshot, or the middle of a film.
const film = (id) => {
  const src = path.join(films, `${id}.mp4`); const to = path.join(dest, 'films', id);
  ff('-i', src, ...x264, '-crf', '27', '-vf', 'scale=1280:-2', '-c:a', 'aac', '-b:a', '128k', `${to}.mp4`);
  ff('-ss', String(POSTER[id] ?? secs(src) / 2), '-i', src, '-frames:v', '1', '-vf', 'scale=1280:-2', '-quality', '80', `${to}.webp`);
  return secs(src);
};
const POSTER = process.env.POSTERS ? JSON.parse(process.env.POSTERS) : {};

const groups = Object.entries(GROUPS).map(([key, title]) => ({
  key, title, summary: SUMMARY[key], seconds: film(key),
  features: SCENES.filter((s) => s.group === key && (!s.app || s.app === app)).flatMap((s) => {
    const clip = path.join(out, 'video', `${s.key}.mp4`);
    if (!fs.existsSync(clip)) { console.warn(`no clip: ${s.key}`); return []; }
    const shots = fs.readdirSync(path.join(out, 'shots')).filter((f) => f.startsWith(`${s.key}-0`)).sort();
    shots.forEach((f, i) => ff('-i', path.join(out, 'shots', f), '-vf', 'scale=1600:-2', '-quality', '82', path.join(dest, 'shots', `${s.key}-${i + 1}.webp`)));
    ff('-i', clip, ...x264, '-crf', '28', '-an', '-vf', 'scale=1280:-2', path.join(dest, 'clips', `${s.key}.mp4`));
    ff('-i', path.join(out, 'shots', shots.at(-1)), '-vf', 'scale=640:-2', '-quality', '78', path.join(dest, 'clips', `${s.key}.webp`));
    return [{ key: s.key, title: s.title, summary: s.summary, seconds: secs(clip), shots: shots.length }];
  }),
}));
fs.writeFileSync(dataFile, `${JSON.stringify({ hero: { title: 'Personalize a video, start to finish', seconds: film('hero') }, groups }, null, 2)}\n`);
console.log(`${groups.reduce((n, g) => n + g.features.length, 0)} features, ${groups.length + 1} films`);
