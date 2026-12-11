import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import { collectErrors, openHarness, waitPlayable, SUBTITLES_SRT } from './helpers.js';

// The viewer as a modal (Media Preview / Video Player), driven in real Chromium with the app's real stylesheets and
// real footage. Each test gets a fresh page, so storage and state never leak between them.

const TRANSCRIPT = { lang: 'en', lines: [{ startMs: 0, endMs: 4000, text: 'Welcome to the demo' }, { startMs: 6000, endMs: 9000, text: 'Pricing is simple' }], translations: {} };
const CHAPTERS = [{ startMs: 0, title: 'Intro' }, { startMs: 10000, title: 'Pricing' }];

async function open(page, { advanced = true, ...opts } = {}) {
  await openHarness(page);
  await page.evaluate((o) => window.h.openModal(o), { userId: 'e2e', ...opts });
  await page.waitForSelector('.media-el');
  await waitPlayable(page);
  if (advanced) await page.click('[data-action="ui-mode"]'); // the extra tools live in Advanced view
}
const time = (page) => page.evaluate(() => document.querySelector('.media-el').currentTime);
const setTime = (page, t) => page.evaluate((x) => { document.querySelector('.media-el').currentTime = x; }, t);

let errors;
test.beforeEach(async ({ page }) => { errors = collectErrors(page); });
test.afterEach(() => { expect(errors, errors.join('\n')).toEqual([]); });

test.describe('playback core', () => {
  test('shows real metadata, never hardcoded values', async ({ page }) => {
    await open(page);
    await expect(page.locator('[data-info="resolution"]')).toHaveText('1280 × 720');
    await expect(page.locator('[data-info="duration"]')).toHaveText('0:20');
  });

  test('the video element is not recreated by control changes, and keeps playing', async ({ page }) => {
    await open(page);
    await page.evaluate(() => { document.querySelector('.media-el').__id = 'orig'; });
    await page.click('[data-action="play-pause"]');
    await page.waitForFunction(() => document.querySelector('.media-el').currentTime > 0.6);
    await page.click('[data-menu="speed"]'); await page.click('[data-speed="1.5"]');
    await page.click('[data-action="toggle-mute"]'); await page.click('[data-action="loop"]');
    const v = await page.evaluate(() => { const e = document.querySelector('.media-el'); return { id: e.__id, rate: e.playbackRate, paused: e.paused, loop: e.loop }; });
    expect(v).toEqual({ id: 'orig', rate: 1.5, paused: false, loop: true });
  });

  test('the scrubber drags with the mouse and works from the keyboard', async ({ page }) => {
    await open(page);
    const box = await page.locator('.scrubber-track').boundingBox();
    await page.mouse.move(box.x + box.width * 0.25, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.75, box.y + box.height / 2, { steps: 8 });
    await page.mouse.up();
    expect(Math.abs((await time(page)) - 15)).toBeLessThan(1.5);
    await page.focus('.scrubber-track');
    await page.keyboard.press('Home');
    expect(await time(page)).toBeLessThan(0.3);
  });

  test('Loop Section keeps playback inside the range', async ({ page }) => {
    await open(page);
    await setTime(page, 5); await page.click('[data-action="section-start"]');
    await setTime(page, 8); await page.click('[data-action="section-end"]');
    await page.evaluate(() => { const v = document.querySelector('.media-el'); v.playbackRate = 1; v.play(); });
    const samples = [];
    for (let i = 0; i < 18; i += 1) { await page.waitForTimeout(500); samples.push(await time(page)); }
    expect(Math.min(...samples)).toBeGreaterThanOrEqual(4.7);
    expect(Math.max(...samples)).toBeLessThanOrEqual(8.6);
  });

  test('per-frame callbacks drive the sync where the browser supports them', async ({ page }) => {
    await open(page);
    await page.click('[data-action="play-pause"]');
    await page.waitForTimeout(500);
    const vfc = await page.evaluate(() => ({ supported: typeof document.querySelector('.media-el').requestVideoFrameCallback === 'function', active: !!window.modal._vfc }));
    expect(vfc).toEqual({ supported: true, active: true });
  });

  test('Media Session shows the title while playing', async ({ page }) => {
    await open(page);
    await page.click('[data-action="play-pause"]');
    await page.waitForFunction(() => navigator.mediaSession?.metadata?.title === 'fixture.webm');
  });

  test('Add to Timeline and Use Media report the clip, and Close closes', async ({ page }) => {
    await openHarness(page);
    await page.evaluate(() => window.h.openModal({ userId: 'e2e', onConfirm: (r) => { (window.__confirms = window.__confirms || []).push(r); } }));
    await waitPlayable(page);
    await page.getByRole('button', { name: 'Add to Timeline' }).click();
    await page.getByRole('button', { name: 'Use Media' }).click();
    const calls = await page.evaluate(() => window.__confirms);
    expect(calls).toEqual([
      { action: 'addToTimeline', mediaUrl: '/fixture.webm', mediaType: 'video' },
      { action: 'useMedia', mediaUrl: '/fixture.webm', mediaType: 'video' },
    ]);
    await page.getByRole('button', { name: 'Close', exact: true }).click();
    await expect(page.locator('.modal-overlay')).toHaveCount(0);
  });

  test('fullscreen enters, or says why it cannot', async ({ page }) => {
    await open(page);
    await page.click('[data-action="fullscreen"]');
    await page.waitForTimeout(500);
    const entered = await page.evaluate(() => !!document.fullscreenElement);
    if (entered) await page.evaluate(() => document.exitFullscreen());
    else await expect(page.locator('.pm-status')).toBeVisible();
  });
});

test.describe('picture and view', () => {
  test('a picture preset filters the video only, never the controls', async ({ page }) => {
    await open(page);
    await page.click('[data-panel="picture"]'); await page.click('[data-picture-preset="blackWhite"]');
    expect(await page.evaluate(() => getComputedStyle(document.querySelector('.media-video')).filter)).toMatch(/grayscale/);
    expect(await page.evaluate(() => getComputedStyle(document.querySelector('.previewmedia-controls')).filter)).toBe('none');
    await page.click('[data-picture-reset-all]');
    expect(await page.evaluate(() => getComputedStyle(document.querySelector('.media-video')).filter)).toBe('none');
  });

  test('zoom, drag-pan and rotate change only the video', async ({ page }) => {
    await open(page);
    await page.click('[data-panel="view"]'); await page.click('[data-zoom="2"]');
    const wbox = await page.locator('.viewport-wrapper').boundingBox();
    await page.mouse.move(wbox.x + 200, wbox.y + 100); await page.mouse.down();
    await page.mouse.move(wbox.x + 120, wbox.y + 100, { steps: 5 }); await page.mouse.up();
    const tr = await page.evaluate(() => document.querySelector('.media-video').style.transform);
    expect(tr).toMatch(/scale\(2\)/);
    expect(tr).toMatch(/translate\((?!0px, 0px)/);
    await page.click('[data-view="rotate-cw"]');
    expect(await page.evaluate(() => document.querySelector('.media-video').getBoundingClientRect().width)).toBeGreaterThan(0);
    await page.click('[data-view="reset"]');
    expect(await page.evaluate(() => document.querySelector('.media-video').style.transform)).toBe('none');
  });

  test('the ambient background paints the frame behind the video and switches off', async ({ page }) => {
    await open(page);
    await page.click('[data-panel="view"]'); await page.click('[data-ambient]');
    await page.waitForTimeout(1200);
    const amb = await page.evaluate(() => { const c = document.querySelector('.pm-ambient'); const d = c.getContext('2d').getImageData(0, 0, 64, 36).data; let sum = 0; for (let i = 0; i < d.length; i += 4) sum += d[i] + d[i + 1] + d[i + 2]; return { hidden: c.hidden, sum, filter: getComputedStyle(c).filter }; });
    expect(amb.hidden).toBe(false);
    expect(amb.sum).toBeGreaterThan(1000);
    expect(amb.filter).toMatch(/blur/);
    await page.click('[data-ambient]');
    expect(await page.evaluate(() => document.querySelector('.pm-ambient').hidden)).toBe(true);
  });
});

test.describe('captions', () => {
  test('an imported subtitle shows at the right time, outside the picture filter', async ({ page }) => {
    await open(page);
    await page.click('[data-panel="captions"]');
    await page.setInputFiles('[data-cap-file]', SUBTITLES_SRT);
    await page.waitForSelector('[data-action="toggle-captions"]:not([hidden])');
    await page.click('[data-panel="picture"]'); await page.click('[data-picture-preset="blackWhite"]');
    await setTime(page, 2);
    await expect(page.locator('.pm-caption')).toHaveText('This smells so good. And it is still super hot.');
    const cs = await page.evaluate(() => { const c = getComputedStyle(document.querySelector('.pm-caption')); return { pos: c.position, filter: c.filter }; });
    expect(cs).toEqual({ pos: 'absolute', filter: 'none' });
  });
});

test.describe('navigation', () => {
  test('bookmarks put a marker on the timeline; hover shows time, a thumbnail and the frame rate', async ({ page }) => {
    await open(page);
    await page.click('[data-panel="navigate"]');
    await setTime(page, 10);
    await page.click('[data-nav="add-bookmark"]');
    await expect(page.locator('.pm-marker')).toHaveCount(1);
    const tb = await page.locator('.scrubber-track').boundingBox();
    await page.mouse.move(tb.x + tb.width * 0.6, tb.y + tb.height / 2);
    await page.mouse.move(tb.x + tb.width * 0.61, tb.y + tb.height / 2);
    await expect(page.locator('.pm-hover-time')).toHaveText(/^\d+:\d\d$/);
    await expect(page.locator('.pm-hover-thumb')).toBeVisible({ timeout: 15_000 }); // Mediabunny range reads
    await expect(page.locator('[data-info="frameRate"]')).toContainText('fps', { timeout: 15_000 });
    await expect(page.locator('[data-nav="next-frame"]')).toBeEnabled();
  });

  test('Download PNG produces a real image of the current frame', async ({ page }) => {
    await open(page);
    await page.click('[data-panel="capture"]');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-capture="png"]')]);
    expect(dl.suggestedFilename()).toMatch(/\.png$/);
    expect(fs.statSync(await dl.path()).size).toBeGreaterThan(1000);
  });

  test('chapter ticks sit on the timeline and the hover label names the chapter', async ({ page }) => {
    await open(page, { chapters: CHAPTERS });
    const tick = await page.locator('[data-chapter-tick]').first().boundingBox();
    const tr = await page.locator('.scrubber-track').boundingBox();
    expect(Math.abs((tick.x - tr.x) / tr.width - 0.5)).toBeLessThan(0.03);
    await page.mouse.move(tr.x + tr.width * 0.75, tr.y + 5);
    await page.mouse.move(tr.x + tr.width * 0.76, tr.y + 5);
    await expect(page.locator('.pm-hover-time')).toContainText('Pricing');
  });

  test('typed start/end times, handle drag and Replay section', async ({ page }) => {
    await open(page);
    await page.fill('[data-section-input="start"]', '0:04'); await page.press('[data-section-input="start"]', 'Tab');
    await page.fill('[data-section-input="end"]', '0:08'); await page.press('[data-section-input="end"]', 'Tab');
    expect(await page.evaluate(() => ({ ...window.modal.section }))).toEqual({ start: 4, end: 8, enabled: true });
    await page.fill('[data-section-input="end"]', 'banana'); await page.press('[data-section-input="end"]', 'Tab');
    expect(await page.evaluate(() => window.modal.section.end)).toBe(8);
    await expect(page.locator('.pm-status')).toBeVisible();
    const tr = await page.locator('.scrubber-track').boundingBox();
    const hb = await page.locator('[data-handle="end"]').boundingBox();
    const before = await time(page);
    await page.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2); await page.mouse.down();
    await page.mouse.move(tr.x + tr.width * 0.65, hb.y + hb.height / 2, { steps: 8 }); await page.mouse.up();
    const after = await page.evaluate(() => ({ end: window.modal.section.end, t: document.querySelector('.media-el').currentTime }));
    expect(Math.abs(after.end - 13)).toBeLessThan(1.2);
    expect(Math.abs(after.t - before)).toBeLessThan(0.6); // dragging a handle must not seek
    await page.evaluate(() => { document.querySelector('.media-el').pause(); document.querySelector('.media-el').currentTime = 15; });
    await page.click('[data-action="section-replay"]');
    await page.waitForTimeout(700);
    const rp = await page.evaluate(() => ({ t: document.querySelector('.media-el').currentTime, paused: document.querySelector('.media-el').paused }));
    expect(rp.t).toBeGreaterThanOrEqual(3.9);
    expect(rp.t).toBeLessThan(6);
    expect(rp.paused).toBe(false);
  });

  test('Continue watching is offered after reopening, only for the same user', async ({ page }) => {
    await open(page, { userId: 'resume-user', mediaKey: 'resume-key' });
    await setTime(page, 8); // resume is only offered while 10+ seconds remain, so not near the end of a 20 s clip
    await page.waitForTimeout(300);
    await page.evaluate(() => { window.modal.destroy(); });
    await page.evaluate(() => window.h.openModal({ userId: 'resume-user', mediaKey: 'resume-key' }));
    await waitPlayable(page);
    await expect(page.locator('.pm-resume')).toBeVisible();
    await expect(page.locator('.pm-resume-text')).toContainText('0:08');
    await page.click('[data-resume="continue"]');
    expect(Math.abs((await time(page)) - 8)).toBeLessThan(0.5);
    // a different user does not get the prompt
    await page.evaluate(() => window.modal.destroy());
    await page.evaluate(() => window.h.openModal({ userId: 'someone-else', mediaKey: 'resume-key' }));
    await waitPlayable(page);
    await page.waitForTimeout(500);
    await expect(page.locator('.pm-resume')).toBeHidden();
  });
});

test.describe('chapters, transcript, info', () => {
  test('chapters jump; transcript searches, highlights and seeks', async ({ page }) => {
    await open(page, { chapters: CHAPTERS, transcript: TRANSCRIPT });
    await page.click('[data-panel="contents"]');
    await page.click('[data-chapter-jump="10000"]');
    expect(Math.abs((await time(page)) - 10)).toBeLessThan(0.5);
    await page.fill('[data-transcript-q]', 'pricing');
    await expect(page.locator('.pm-transcript mark')).toHaveCount(1);
    await page.click('[data-transcript-jump]');
    expect(Math.abs((await time(page)) - 6)).toBeLessThan(0.5);
  });

  test('the shortcut reference is searchable', async ({ page }) => {
    await open(page);
    await page.click('[data-panel="info"]');
    await page.fill('[data-shortcut-q]', 'bookmark');
    await expect(page.locator('.pm-shortcuts li')).toHaveCount(1);
  });
});

test.describe('sound', () => {
  test('presets run a real audio graph and the meter shows speech', async ({ page }) => {
    await open(page);
    await page.click('[data-panel="audio"]');
    await page.click('[data-action="play-pause"]');
    await page.click('[data-audio-preset="voice"]');
    await page.check('[data-audio-meter]');
    let peak = 0;
    for (let i = 0; i < 12; i += 1) { await page.waitForTimeout(300); peak = Math.max(peak, await page.evaluate(() => parseFloat(document.querySelector('.pm-meter-fill').style.width) || 0)); }
    const audio = await page.evaluate(() => ({ state: window.modal._audio?.ctx.state, preset: window.modal.audioPreset }));
    expect(audio).toEqual({ state: 'running', preset: 'voice' });
    expect(peak).toBeGreaterThan(2);
    const before = await page.evaluate(() => window.modal._audio.low.gain.value);
    await page.click('[data-audio-preset="bass"]');
    expect(await page.evaluate(() => window.modal._audio.low.gain.value)).toBeGreaterThan(before + 5);
  });
});

test.describe('mini player', () => {
  test('keeps the same video playing, drags and snaps, resizes, restores, remembers its corner', async ({ page }) => {
    await open(page);
    await page.evaluate(() => { const v = document.querySelector('.media-el'); v.__id = 'orig'; v.currentTime = 3; v.play(); });
    await page.waitForFunction(() => document.querySelector('.media-el').currentTime > 3.4);
    await page.click('[data-action="mini"]');
    await page.waitForSelector('.pm-mini');
    await page.waitForTimeout(800);
    const m1 = await page.evaluate(() => { const v = document.querySelector('.media-el'); return { id: v.__id, paused: v.paused, t: v.currentTime, inMini: !!v.closest('.pm-mini'), overlay: getComputedStyle(document.querySelector('.modal-overlay')).display }; });
    expect(m1).toMatchObject({ id: 'orig', paused: false, inMini: true, overlay: 'none' });
    expect(m1.t).toBeGreaterThan(3.9);
    const start = await page.locator('.pm-mini').boundingBox();
    expect(start.x).toBeGreaterThan(640); expect(start.y).toBeGreaterThan(450); // bottom-right by default
    const bar = await page.locator('.pm-mini-bar').boundingBox();
    await page.mouse.move(bar.x + 20, bar.y + 8); await page.mouse.down(); await page.mouse.move(120, 120, { steps: 8 }); await page.mouse.up();
    await page.waitForTimeout(400);
    const snapped = await page.locator('.pm-mini').boundingBox();
    expect(snapped.x).toBeLessThan(40); expect(snapped.y).toBeLessThan(40);
    await page.click('[data-mini="larger"]'); await page.waitForTimeout(400);
    expect((await page.locator('.pm-mini').boundingBox()).width).toBeGreaterThan(start.width + 40);
    await page.keyboard.press('Escape'); // returns to the viewer; must not also close it
    await expect(page.locator('.pm-mini')).toHaveCount(0);
    await page.waitForTimeout(600);
    const m2 = await page.evaluate(() => { const v = document.querySelector('.media-el'); return { id: v.__id, paused: v.paused, t: v.currentTime, inViewer: !!v.closest('.previewmedia-viewport') }; });
    expect(m2).toMatchObject({ id: 'orig', paused: false, inViewer: true });
    expect(m2.t).toBeGreaterThan(m1.t);
    // the corner is remembered
    await page.evaluate(() => window.modal.close());
    await page.waitForTimeout(500);
    await page.evaluate(() => window.h.openModal({ userId: 'e2e' }));
    await waitPlayable(page);
    await page.click('[data-action="mini"]');
    const again = await page.locator('.pm-mini').boundingBox();
    expect(again.x).toBeLessThan(40); expect(again.y).toBeLessThan(40);
    await page.click('[data-mini="close"]');
    await page.waitForTimeout(500);
    await expect(page.locator('.pm-mini')).toHaveCount(0);
    await expect(page.locator('.modal-overlay')).toHaveCount(0);
  });
});

test.describe('simple and advanced view', () => {
  test('Simple is the default; Advanced reveals the extra tools and is remembered per user', async ({ page, context }) => {
    await open(page, { advanced: false });
    const visible = (sel) => page.locator(sel).first().isVisible();
    for (const sel of ['[data-panel="navigate"]', '[data-panel="capture"]', '[data-panel="audio"]', '.pm-section-bar']) expect(await visible(sel), sel).toBe(false);
    for (const sel of ['[data-panel="picture"]', '[data-panel="view"]', '[data-panel="captions"]', '[data-panel="info"]']) expect(await visible(sel), sel).toBe(true);
    await page.click('[data-action="ui-mode"]');
    expect(await visible('[data-panel="navigate"]')).toBe(true);
    const page2 = await context.newPage();
    await openHarness(page2);
    await page2.evaluate(() => window.h.openModal({ userId: 'e2e' }));
    await waitPlayable(page2);
    expect(await page2.locator('[data-panel="navigate"]').first().isVisible()).toBe(true);
    await page2.evaluate(() => window.h.openModal({ userId: 'someone-else' }));
    expect(await page2.evaluate(() => window.modal.uiMode)).toBe('simple');
    await page2.close();
  });
});

test.describe('touch and phone layout', () => {
  test.use({ hasTouch: true });

  test('double-tap on the right third advances, on the left third rewinds', async ({ page }) => {
    await open(page);
    await page.evaluate(() => { const v = document.querySelector('.media-el'); v.pause(); v.currentTime = 8; });
    const wb = await page.locator('.viewport-wrapper').boundingBox();
    const y = wb.y + wb.height / 2;
    await page.touchscreen.tap(wb.x + wb.width * 0.9, y); await page.touchscreen.tap(wb.x + wb.width * 0.9, y);
    expect(Math.abs((await time(page)) - 18)).toBeLessThan(1);
    await page.touchscreen.tap(wb.x + wb.width * 0.1, y); await page.touchscreen.tap(wb.x + wb.width * 0.1, y);
    expect(Math.abs((await time(page)) - 8)).toBeLessThan(1);
  });

  test('at phone width there is no horizontal scroll and touch targets are at least 44px', async ({ page }) => {
    await open(page);
    await page.setViewportSize({ width: 390, height: 800 });
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
    const btn = await page.locator('[data-action="play-pause"]').boundingBox();
    expect(btn.width).toBeGreaterThanOrEqual(44); expect(btn.height).toBeGreaterThanOrEqual(44);
  });
});

test.describe('button design', () => {
  test('no viewer button has a fill or dark text (studio outline-only rule)', async ({ page }) => {
    await open(page, { chapters: CHAPTERS, transcript: TRANSCRIPT, shareUrl: 'https://x.example/w/abc' });
    const bad = [];
    for (const name of ['picture', 'view', 'captions', 'audio', 'info', 'contents', 'navigate', 'capture']) {
      await page.click(`[data-panel="${name}"]`);
      bad.push(...await page.evaluate(() => [...document.querySelectorAll('.pm-root button, .pm-root a.modal-btn')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 2 && r.height > 2; }).filter((e) => {
        const cs = getComputedStyle(e); const swatch = /background:/.test(e.getAttribute('style') || '') && !e.innerText.trim();
        const rgb = cs.color.match(/\d+/g).map(Number); const dark = (rgb[0] + rgb[1] + rgb[2]) / 3 < 110;
        return !swatch && (cs.backgroundColor !== 'rgba(0, 0, 0, 0)' || cs.backgroundImage !== 'none' || dark);
      }).map((e) => `${e.className} "${(e.innerText || '').trim().slice(0, 16)}"`)));
    }
    expect(bad).toEqual([]);
  });
});
