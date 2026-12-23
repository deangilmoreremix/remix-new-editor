/* global process, URL */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect } from '@playwright/test';
import { createBackend, fakeClerkScript, SUPABASE_URL } from './backend.js';

export const BASE = process.env.VIDEO_PAGES_E2E_BASE_URL || 'http://127.0.0.1:3199';
export const CLIP = `${SUPABASE_URL}/storage/v1/object/public/uploads/smartvideo/seed/clip.mp4`;
export const img = (name) => `https://img.test/${name}.png`;

// Real media made once with ffmpeg: a 2 s clip and a few coloured pictures (served by the stand-in for media.test / img.test).
const dir = mkdtempSync(join(tmpdir(), 'vp-media-'));
const media = {};
export function mediaBytes(kind, name = '') {
  const key = `${kind}:${name}`;
  if (media[key]) return media[key];
  if (kind === 'clip') {
    const f = join(dir, 'clip.mp4');
    execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=duration=2:size=320x240:rate=15', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', f]);
    return (media[key] = readFileSync(f));
  }
  const colour = { logo: '0x1d4ed8', product: '0xe11d48', hero: '0x0f766e', gallery: '0xb45309' }[name] || '0x64748b';
  const f = join(dir, `${name || 'img'}.png`);
  execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'lavfi', '-i', `color=c=${colour}:s=240x160`, '-frames:v', '1', f]);
  return (media[key] = readFileSync(f));
}

/** Every external host is answered locally: media, pictures, fonts. Anything else outside the app is refused so a test can never reach a real service. */
async function stubExternal(ctx) {
  await ctx.route((u) => !['127.0.0.1', 'localhost'].includes(u.hostname) && u.origin !== SUPABASE_URL, (route) => {
    const u = new URL(route.request().url());
    if (u.hostname === 'media.test') {
      // honour Range so <video> seeks like it does against real storage
      const body = mediaBytes('clip'); const range = route.request().headers().range;
      if (range) { const m = /bytes=(\d+)-(\d*)/.exec(range); const s = Number(m[1]); const e = m[2] ? Number(m[2]) : body.length - 1; return route.fulfill({ status: 206, headers: { 'content-type': 'video/mp4', 'accept-ranges': 'bytes', 'content-range': `bytes ${s}-${e}/${body.length}`, 'access-control-allow-origin': '*' }, body: body.subarray(s, e + 1) }); }
      return route.fulfill({ status: 200, headers: { 'content-type': 'video/mp4', 'accept-ranges': 'bytes', 'access-control-allow-origin': '*' }, body });
    }
    if (u.hostname === 'img.test') return route.fulfill({ status: 200, headers: { 'content-type': 'image/png', 'access-control-allow-origin': '*' }, body: mediaBytes('img', u.pathname.replace(/^\/|\.png$/g, '')) });
    if (u.hostname === 'shop.test' || u.hostname === 'book.test') return route.fulfill({ status: 200, contentType: 'text/html', body: `<title>${u.hostname}</title><h1>${u.hostname}${u.pathname}</h1>` });
    return route.abort('blockedbyclient');
  });
}

/** A fresh in-memory backend with the sample clip already in the stand-in storage bucket (a permanent https address, like an uploaded video). */
export async function newBackend() {
  const b = await createBackend();
  b.files.set('smartvideo/seed/clip.mp4', { type: 'video/mp4', body: mediaBytes('clip') });
  return b;
}

/** A signed-in browser context (Clerk stand-in for `userId`) wired to the stand-in backend. */
export async function ownerContext(browser, backend, userId, { mobile = false } = {}) {
  const ctx = await browser.newContext(mobile ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 } : { viewport: { width: 1440, height: 900 } });
  await stubExternal(ctx);
  await backend.install(ctx);
  const finished = new Date().toISOString();
  await ctx.addInitScript(fakeClerkScript(userId));
  // first-visit welcomes and tours would cover the page; report them finished (same approach as tests/e2e/video-pages.spec.js)
  await ctx.addInitScript((done) => {
    const get = globalThis.Storage.prototype.getItem;
    globalThis.Storage.prototype.getItem = function (key) { const k = String(key); for (const [prefix, value] of done) if (k.startsWith(prefix)) return value; return get.call(this, key); };
  }, [
    ['smartvideo-app-onboarding-v1:', JSON.stringify({ step: 6, completedAt: finished, updatedAt: finished })],
    ['smartvideo-outreach-onboarding-v1:', JSON.stringify({ step: 6, completedAt: finished, firstVideo: 'later' })],
    ['smartvideo-tours-v1:', JSON.stringify({ __disabled__: { version: 1, seenAt: finished } })],
  ]);
  return ctx;
}

/** A visitor: no Clerk, no sign-in, same backend. */
export async function visitorContext(browser, backend, { mobile = false } = {}) {
  const ctx = await browser.newContext(mobile ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 } : { viewport: { width: 1440, height: 900 } });
  await stubExternal(ctx);
  await backend.install(ctx);
  return ctx;
}

export async function closeKeysModal(page) {
  const k = page.locator('[data-api-keys-modal] [aria-label="Close"]');
  if (await k.count()) await k.first().click().catch(() => {});
}

/** App shell -> a studio -> the studio's own Video Pages button -> the picker. */
export async function openPickerFromStudio(page, route = 'explore') {
  await page.goto(`${BASE}/#/${route}`, { waitUntil: 'domcontentloaded' });
  const btn = page.locator('[data-studio-video-pages]').filter({ visible: true }).first();
  await btn.waitFor({ state: 'visible', timeout: 30_000 });
  await expect(async () => { await closeKeysModal(page); await btn.click({ timeout: 2_000 }); }).toPass({ timeout: 20_000 });
  const picker = page.locator('[data-landing-picker]');
  await expect(picker).toBeVisible({ timeout: 20_000 });
  return picker;
}

/** Studio -> Video Pages -> "My pages" (the real modal). */
export async function openMyPages(page, route = 'explore') {
  const picker = await openPickerFromStudio(page, route);
  await picker.getByRole('button', { name: 'My pages' }).first().click();
  const modal = page.locator('[data-my-video-pages]');
  await expect(modal).toBeVisible({ timeout: 20_000 });
  return modal;
}

export function seedPage(backend, o = {}) {
  const id = o.id || `pg${Math.random().toString(36).slice(2, 10)}`.padEnd(8, 'x');
  const row = {
    id, clerk_user_id: o.owner || 'user_A', title: o.title || 'Seeded page', video_url: o.videoUrl || CLIP, poster_url: o.posterUrl || null, duration: 2,
    source: {}, config: o.config || backend.templates.defaultConfig(o.design || 'editable-leadiq', { title: o.title || 'Seeded page' }), published: !!o.published, view_count: 0, created_at: new Date().toISOString(), updated_at: new Date().toISOString(),
    go_live_at: o.goLiveAt || null, expires_at: o.expiresAt || null, expired_message: o.expiredMessage || null, expired_redirect_url: null,
  };
  backend.tables.landing_pages.push(row);
  return row;
}
