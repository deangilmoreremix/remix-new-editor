// Records the showcase: node record.mjs <shots|video> [scene ...]   Env: REPO_ROOT, SHOWCASE_APP=go|smartvid, OUT, PW_CHROMIUM_PATH
import fs from 'node:fs';
import path from 'node:path';
import { APP, launch, openModal, prepare, startRecording, sleep } from './lib.mjs';
import { SCENES } from './scenes.mjs';

const [mode = 'shots', ...only] = process.argv.slice(2);
const app = process.env.SHOWCASE_APP || 'smartvid'; const out = path.resolve(process.env.OUT || `showcase-${app}`);
if (mode === 'shots') process.env.FAST = '1';
for (const d of ['shots', 'video']) fs.mkdirSync(path.join(out, d), { recursive: true });
const list = SCENES.filter((x) => (!x.app || x.app === app) && (!only.length || only.includes(x.key)));
let browser = await launch(); let failed = 0;
for (const scene of list) {
  const began = Date.now(); let s;
  try {
    s = await openModal(browser, { scale: mode === 'shots' ? 2 : 4 / 3, slowMs: mode === 'shots' ? 200 : 1300 });
    await prepare(s, scene.from);
    let n = 0;
    s.shot = async (label) => { if (mode !== 'shots') return; await sleep(700); await s.page.screenshot({ path: path.join(out, 'shots', `${scene.key}-${String(++n).padStart(2, '0')}-${label}.png`) }); };
    if (mode === 'shots') { s.say = async () => {}; await s.page.addStyleTag({ content: '#__cur,#__cap,.__rip{display:none!important}' }); await scene.run(s); }
    else {
      await s.page.mouse.move(1200, 700); const stop = await startRecording(s.page, path.join(out, 'video', `${scene.key}.mp4`));
      let err; try { await scene.run(s); await sleep(1200); } catch (e) { err = e; }
      const secs = await stop(); if (err) { fs.rmSync(path.join(out, 'video', `${scene.key}.mp4`), { force: true }); throw err; }
      console.log(`   ${secs.toFixed(1)} s of video`);
    }
    console.log(`ok   ${scene.key} (${Math.round((Date.now() - began) / 1000)} s)`);
  } catch (e) {
    failed++; console.log(`FAIL ${scene.key}: ${String(e).split('\n').slice(0, 3).join(' ').slice(0, 330)}`);
    await s?.page.screenshot({ path: path.join(out, `error-${scene.key}.png`) }).catch(() => {});
    if (!browser.isConnected()) browser = await launch();
  }
  await s?.context.close().catch(() => {});
}
await browser.close(); console.log(`${APP.name}: ${list.length - failed} of ${list.length} scenes`); process.exitCode = failed ? 1 : 0;
