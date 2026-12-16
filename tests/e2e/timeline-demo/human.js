// tests/e2e/timeline-demo/human.js
//
// Helpers that make a Playwright run look like a person using the editor: a visible cursor that glides to
// each control, a click ripple, typing at a human pace, and an on-screen caption for each step.
// Also the screencast recorder (JPEG frames piped to ffmpeg -> one steady 30 fps H.264 master video)
// and the chapter log that scripts/timeline-demo/cut-clips.mjs uses to cut the per-feature clips.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

export const VIEW = { width: 1920, height: 1080 };
const rand = (a, b) => a + Math.random() * (b - a);
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---- on-screen cursor, ripple and caption ----------------------------------------------------

export async function installOverlay(page) {
  await page.evaluate(({ w, h }) => {
    document.getElementById('__demo')?.remove();
    const root = document.createElement('div');
    root.id = '__demo';
    root.innerHTML = `<style>
      #__demo{position:fixed;inset:0;pointer-events:none;z-index:2147483647;font-family:Inter,system-ui,-apple-system,Segoe UI,sans-serif}
      #__demo .cursor{position:absolute;left:0;top:0;width:30px;height:30px;filter:drop-shadow(0 2px 4px rgba(0,0,0,.65))}
      #__demo .ripple{position:absolute;width:22px;height:22px;margin:-11px 0 0 -11px;border-radius:50%;border:3px solid #d9ff00;opacity:0}
      #__demo .ripple.go{animation:__rip .65s ease-out}
      @keyframes __rip{0%{opacity:.95;transform:scale(.4)}100%{opacity:0;transform:scale(3.2)}}
      #__demo .cap{position:absolute;left:50%;bottom:30px;max-width:1100px;padding:14px 26px;border-radius:16px;background:rgba(10,10,12,.92);color:#fff;font-size:26px;font-weight:500;line-height:1.35;text-align:center;border:1px solid rgba(217,255,0,.45);box-shadow:0 10px 40px rgba(0,0,0,.5);opacity:0;transform:translate(-50%,10px);transition:opacity .4s,transform .4s}
      #__demo .cap.on{opacity:1;transform:translate(-50%,0)}
      #__demo .tag{position:absolute;right:28px;top:14px;padding:8px 18px;border-radius:999px;background:#d9ff00;color:#0a0a0c;font-size:18px;font-weight:700;letter-spacing:.02em;opacity:0;transition:opacity .4s}
      #__demo .tag.on{opacity:1}
    </style>
    <div class="ripple"></div>
    <svg class="cursor" viewBox="0 0 24 24"><path d="M4 2l15 9-6.5 1.5L9 19z" fill="#fff" stroke="#0a0a0c" stroke-width="1.5" stroke-linejoin="round"/></svg>
    <div class="tag"></div><div class="cap"></div>`;
    document.body.appendChild(root);
    const c = root.querySelector('.cursor');
    const move = (x, y) => { c.style.transform = `translate(${x}px,${y}px)`; };
    move(w * 0.5, h * 0.5);
    // The cursor follows the real mouse, so hover states and the picture agree.
    window.addEventListener('mousemove', (e) => move(e.clientX, e.clientY), true);
    window.addEventListener('mousedown', (e) => {
      const r = root.querySelector('.ripple');
      r.style.left = `${e.clientX}px`; r.style.top = `${e.clientY}px`;
      r.classList.remove('go'); void r.offsetWidth; r.classList.add('go');
    }, true);
  }, { w: VIEW.width, h: VIEW.height });
}

export async function caption(page, text) {
  await page.evaluate((t) => {
    const cap = document.querySelector('#__demo .cap');
    if (!cap) return;
    if (t) { cap.textContent = t; cap.classList.add('on'); } else cap.classList.remove('on');
  }, text || '').catch(() => {});
}

export async function tag(page, text) {
  await page.evaluate((t) => {
    const el = document.querySelector('#__demo .tag');
    if (!el) return;
    el.textContent = t || '';
    el.classList.toggle('on', !!t);
  }, text || '').catch(() => {});
}

// ---- human-paced actions ---------------------------------------------------------------------

let LAST = { x: VIEW.width / 2, y: VIEW.height / 2 };

export async function glideTo(page, x, y) {
  const dist = Math.hypot(x - LAST.x, y - LAST.y);
  await page.mouse.move(x, y, { steps: Math.max(12, Math.min(45, Math.round(dist / 18))) });
  LAST = { x, y };
}

/** Glide the cursor to the centre of `loc`, pause like a person aiming, then click. */
export async function click(page, loc, { pause = 350, timeout = 8000 } = {}) {
  const el = loc.first();
  await el.waitFor({ state: 'visible', timeout });
  await el.scrollIntoViewIfNeeded().catch(() => {});
  const box = await el.boundingBox();
  if (!box) throw new Error('no bounding box');
  const x = box.x + box.width / 2 + rand(-box.width / 8, box.width / 8);
  const y = box.y + box.height / 2 + rand(-box.height / 8, box.height / 8);
  await glideTo(page, x, y);
  await sleep(pause);
  await page.mouse.down();
  await sleep(rand(50, 110));
  await page.mouse.up();
  await sleep(rand(250, 450));
}

export async function hover(page, loc, { timeout = 8000 } = {}) {
  const el = loc.first();
  await el.waitFor({ state: 'visible', timeout });
  const box = await el.boundingBox();
  if (!box) return;
  await glideTo(page, box.x + box.width / 2, box.y + box.height / 2);
}

/** Press on a point, drag to another with the cursor gliding, release. Points are {x,y} in page pixels. */
export async function drag(page, from, to, { hold = 300, steps = 30 } = {}) {
  await glideTo(page, from.x, from.y);
  await sleep(hold);
  await page.mouse.down();
  await sleep(150);
  await page.mouse.move(to.x, to.y, { steps });
  LAST = { x: to.x, y: to.y };
  await sleep(hold);
  await page.mouse.up();
  await sleep(rand(400, 700));
}

/** Click into a field, clear it, and type `text` one key at a time with human timing. */
export async function type(page, loc, text, { clear = true, delay = [55, 120] } = {}) {
  await click(page, loc, { pause: 200 });
  // A click that lands on a tooltip or label does not focus the field; focus it, and refuse to type into
  // anything that is not editable (Ctrl+A on the page would select and highlight everything on screen).
  await loc.first().focus({ timeout: 3000 }).catch(() => {});
  const editable = await page.evaluate(() => {
    const a = document.activeElement;
    return !!a && (a.isContentEditable || a.tagName === 'TEXTAREA' || (a.tagName === 'INPUT' && !['checkbox', 'radio', 'range', 'button', 'submit', 'file', 'color'].includes(a.type)));
  });
  if (!editable) throw new Error('the field did not take focus');
  // Select-all and type over it. (Backspace first would leave a "0" in number fields, giving "01".)
  if (clear) await page.keyboard.press('Control+A');
  for (const ch of text) {
    await page.keyboard.type(ch);
    await sleep(rand(delay[0], delay[1]) + (/[ .,!?]/.test(ch) ? rand(30, 90) : 0));
  }
  await sleep(rand(350, 600));
}

/** Pick an option in a native <select> by label, after gliding to it. */
export async function choose(page, loc, option) {
  const el = loc.first();
  await hover(page, el);
  await sleep(250);
  await el.selectOption(option);
  await sleep(500);
}

// ---- recorder and chapters -------------------------------------------------------------------

/**
 * Records the page via screencast frames piped to ffmpeg. `chapter(name, title)` stamps the time at which
 * each chapter starts so the master can later be cut into one clip per feature.
 */
export class Recorder {
  constructor(page, outDir) {
    this.page = page;
    this.outDir = outDir;
    this.file = path.join(outDir, 'master.mp4');
    this.chapters = [];
    this.steps = []; // [{chapter, step, start}] in seconds from the first frame (same clock as chapters)
    this.t0 = null; // set by the first recorded frame (see start())
  }

  async start() {
    fs.mkdirSync(this.outDir, { recursive: true });
    const ff = spawn('ffmpeg', ['-loglevel', 'error', '-y', '-use_wallclock_as_timestamps', '1', '-f', 'image2pipe', '-c:v', 'mjpeg', '-i', 'pipe:0',
      '-vf', `fps=30,scale=${VIEW.width}:${VIEW.height},format=yuv420p`, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-movflags', '+faststart', this.file],
    { stdio: ['pipe', 'ignore', 'pipe'] });
    let err = '';
    ff.stderr.on('data', (d) => { err += d; });
    ff.stdin.on('error', () => {});
    this.done = new Promise((resolve) => ff.on('close', (code) => resolve({ code, err })));
    this.ff = ff;
    this.last = null;
    this.draining = false;
    // ffmpeg stamps each frame with the time it arrives (-use_wallclock_as_timestamps), so time zero for the chapters is the moment
    // the first frame arrives, not the moment screencast.start() was called (that returns earlier, which made every cut early).
    let firstFrame;
    const gotFirstFrame = new Promise((resolve) => { firstFrame = resolve; });
    await this.page.screencast.start({
      size: VIEW,
      quality: 92,
      onFrame: ({ data }) => {
        if (this.t0 == null) { this.t0 = Date.now(); firstFrame(); }
        this.last = data;
        if (this.draining || !ff.stdin.writable) return; // ffmpeg is behind: drop this frame (the next one re-times, nothing queues in memory)
        if (!ff.stdin.write(data)) { this.draining = true; ff.stdin.once('drain', () => { this.draining = false; }); }
      },
    });
    await Promise.race([gotFirstFrame, sleep(5000)]);
    if (this.t0 == null) this.t0 = Date.now(); // a page that never repainted: fall back to now
  }

  now() { return this.t0 == null ? 0 : (Date.now() - this.t0) / 1000; }

  chapter(id, title) {
    if (this.chapters.some((c) => c.id === id)) throw new Error(`duplicate chapter id: ${id}`);
    const t = this.now();
    const prev = this.chapters[this.chapters.length - 1];
    if (prev && prev.end == null) prev.end = t;
    this.chapters.push({ id, title, start: t, end: null });
    console.log(`\n== chapter: ${id} (${title}) @ ${t.toFixed(1)}s`);
  }

  /** Stamp the moment a narrated step starts (steps.json, used by scripts/timeline-demo/mix-narration.mjs). */
  mark(chapter, step) {
    this.steps.push({ chapter, step, start: this.now() });
  }

  async stop() {
    const prev = this.chapters[this.chapters.length - 1];
    if (prev && prev.end == null) prev.end = this.now();
    await this.page.screencast.stop();
    if (this.last && this.ff.stdin.writable && !this.draining) this.ff.stdin.write(this.last); // closes the final hold at the stop time
    this.ff.stdin.end();
    const r = await this.done;
    if (r.code !== 0) throw new Error(`ffmpeg failed: ${r.err.split('\n')[0]}`);
    fs.writeFileSync(path.join(this.outDir, 'chapters.json'), JSON.stringify({ file: 'master.mp4', chapters: this.chapters }, null, 2));
    fs.writeFileSync(path.join(this.outDir, 'steps.json'), JSON.stringify({ steps: this.steps }, null, 2));
  }
}
