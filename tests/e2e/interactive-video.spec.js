/* global document, window */
import { test, expect } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/**
 * Published page /p/<slug> with interactive-video cues, in a real browser. A 12 second clip is generated with ffmpeg.
 * The edge is faked (Supabase REST + lead-capture + the video file); everything else is the app.
 */
const STUB = 'https://stub.supabase.test';
const VIDEO_URL = 'https://cdn.example/clip.mp4';
const dir = mkdtempSync(join(tmpdir(), 'iv-e2e-'));
const clip = join(dir, 'clip.mp4');
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc=duration=12:size=320x180:rate=15', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=12',
  '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-g', '15', '-c:a', 'aac', '-shortest', '-movflags', '+faststart', clip]);
const bytes = readFileSync(clip);

const interactive = {
  ctas: [{ id: 'c1', label: 'Book a call', url: 'https://example.com/book', start: 3, end: 6 }],
  hotspots: [{ id: 'h1', label: 'See the product', url: 'https://example.com/product', start: 1, end: 0, x: 30, y: 30, w: 30, h: 30 }],
  chapters: [{ id: 'k1', t: 0, title: 'Intro' }, { id: 'k2', t: 8, title: 'The offer' }],
  captions: [{ start: 0, end: 4, text: 'Welcome to the demo' }, { start: 8, end: 11, text: 'Here is the offer' }],
  endScreen: { title: 'Thanks for watching', ctaLabel: 'Get started', ctaUrl: 'https://example.com/start' },
};
const msfDef = {
  id: 'msf', title: 'Tell us what you need', submitLabel: 'Send', thanks: 'Thanks, {{firstname|there}}! We will call you.',
  steps: [
    { id: 's1', title: 'About you', questions: [{ id: 'q1', label: 'First name', type: 'text', required: true }, { id: 'q2', label: 'Email', type: 'email', required: true }] },
    { id: 's2', title: 'Your project', questions: [{ id: 'q3', label: 'Budget', type: 'select', options: ['Under 1,000', 'Over 5,000'], required: true }, { id: 'q4', label: 'Deadline', type: 'text', showIf: { q: 'q3', equals: 'Over 5,000' } }] },
    { id: 's3', title: 'Last thing', questions: [{ id: 'q5', label: 'Notes', type: 'textarea' }] },
  ],
};
const editorPage = {
  id: 'ivtestpage1', title: 'Interactive demo', video_url: VIDEO_URL, poster_url: null, duration: 12, source: {}, updated_at: new Date().toISOString(),
  config: {
    template: 'clean',
    editor: {
      content: [
        { type: 'Hero', props: { id: 'Hero-1', variant: 'copy-video-form', headline: 'Watch this', subhead: '', bullets: [], buttons: [], chip: '', photo: '', bakedPlay: 'no', viewerType: 'auto', viewerControls: 'yes', showForm: 'no', formFields: [] } },
        { type: 'MultiStepForm', props: { id: 'MultiStepForm-1', title: 'Tell us what you need', anchor: 'apply', def: msfDef } },
      ],
      root: { props: { design: 'clean', accent: '#2563eb', background: '#ffffff', text: '#0f172a', interactive } },
      zones: {},
    },
  },
};
const classicPage = { ...editorPage, id: 'ivclassic01', config: { template: 'clean', interactive } };

async function wire(page, row) {
  const interactions = []; const leads = []; const events = [];
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
  await page.route(`${STUB}/**`, async (route) => {
    const req = route.request(); const url = req.url();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    const json = (body, status = 200) => route.fulfill({ status, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify(body) });
    if (url.includes('/rest/v1/landing_pages')) return json([row]);
    if (url.includes('record_page_interaction')) { interactions.push(...JSON.parse(req.postData()).p_events); return json([]); }
    if (url.includes('record_page_event')) { events.push(JSON.parse(req.postData()).kind); return json(null, 204); }
    if (url.includes('/functions/v1/lead-capture')) { leads.push(JSON.parse(req.postData())); return json({ ok: true, stored: true }); }
    return json(null, 204);
  });
  await page.route('https://cdn.example/**', async (route) => {
    const range = route.request().headers().range;
    const total = bytes.length;
    if (range) {
      const m = /bytes=(\d+)-(\d*)/.exec(range); const start = Number(m[1]); const end = m[2] ? Number(m[2]) : total - 1;
      return route.fulfill({ status: 206, headers: { 'content-type': 'video/mp4', 'accept-ranges': 'bytes', 'content-range': `bytes ${start}-${end}/${total}`, 'content-length': String(end - start + 1) }, body: bytes.subarray(start, end + 1) });
    }
    return route.fulfill({ status: 200, headers: { 'content-type': 'video/mp4', 'accept-ranges': 'bytes', 'content-length': String(total) }, body: bytes });
  });
  await page.route('https://example.com/**', (route) => route.fulfill({ status: 200, contentType: 'text/html', body: '<title>ok</title>ok' }));
  return { interactions, leads, events };
}
const playMuted = (page) => page.evaluate(() => { const v = document.querySelector('video'); v.muted = true; return v.play(); });
const time = (page) => page.evaluate(() => document.querySelector('video').currentTime);

for (const [name, row] of [['editable page', editorPage], ['classic page', classicPage]]) {
  test.describe(name, () => {
    test('timed button appears at its time and hides after; hotspot click is recorded; chapter click seeks', async ({ page }) => {
      const seen = await wire(page, row);
      await page.goto(`/p/${row.id}`);
      await page.waitForSelector('video');
      await page.waitForFunction(() => document.querySelector('video')?.readyState >= 1);
      const cta = page.locator('[data-cta="c1"]');
      await expect(cta).toHaveCount(0);
      await playMuted(page);
      await expect(cta).toBeVisible();                       // 3 s in
      expect(await time(page)).toBeGreaterThanOrEqual(2.9);
      expect(await cta.getAttribute('href')).toBe('https://example.com/book');
      await expect(cta).toHaveCount(0, { timeout: 8000 });   // gone after 6 s
      expect(await time(page)).toBeGreaterThanOrEqual(5.9);

      const hot = page.locator('[data-hotspot="h1"]');
      await expect(hot).toBeVisible();
      const [popup] = await Promise.all([page.context().waitForEvent('page'), hot.click()]);
      await popup.close();
      await expect.poll(() => seen.interactions.some((e) => e.kind === 'cue_click' && e.componentId === 'hot-h1')).toBe(true);
      expect(seen.interactions.some((e) => e.kind === 'cue_shown' && e.componentId === 'cta-c1')).toBe(true);
      expect(seen.interactions.every((e) => /^[A-Za-z0-9_-]{6,40}$/.test(e.eventId))).toBe(true);

      await page.evaluate(() => document.querySelector('video').pause());
      await page.getByRole('button', { name: /The offer/ }).click();
      expect(Math.abs((await time(page)) - 8)).toBeLessThan(1);
      await expect(page.getByRole('button', { name: /The offer/ })).toHaveAttribute('aria-current', 'true');
      await expect.poll(() => seen.interactions.some((e) => e.kind === 'seek' && Math.abs(e.to - 8) < 0.5)).toBe(true);
      // transcript line is clickable too
      await page.getByRole('button', { name: /Welcome to the demo/ }).click();
      expect(await time(page)).toBeLessThan(1);
      // end screen after the video ends
      await page.evaluate(() => { const v = document.querySelector('video'); v.currentTime = 11.5; return v.play(); });
      await expect(page.getByRole('region', { name: 'End of video' })).toBeVisible({ timeout: 10000 });
    });
  });
}

test('a 3-step form (editable page) validates, shows a conditional question, and submits once through lead-capture', async ({ page }) => {
  const seen = await wire(page, editorPage);
  await page.goto(`/p/${editorPage.id}`);
  const form = page.getByTestId('msf');
  await expect(form).toBeVisible();
  await expect(form.getByText('Step 1 of 3')).toBeVisible();
  await form.getByRole('button', { name: 'Next' }).click();                 // empty: blocked
  await expect(form.getByText('Step 1 of 3')).toBeVisible();
  await expect(form.getByRole('alert').first()).toBeVisible();
  await form.getByLabel('First name').fill('Ann');
  await form.getByLabel('Email').fill('not-an-email');
  await form.getByRole('button', { name: 'Next' }).click();
  await expect(form.getByText('Enter a valid email address.')).toBeVisible();
  await form.getByLabel('Email').fill('ann@bigco.com');
  await form.getByRole('button', { name: 'Next' }).click();
  await expect(form.getByText('Step 2 of 3')).toBeVisible();
  await expect(form.getByLabel('Deadline')).toHaveCount(0);
  await form.getByLabel('Budget').selectOption('Over 5,000');
  await expect(form.getByLabel('Deadline')).toBeVisible();                   // conditional question
  await form.getByRole('button', { name: 'Back' }).click();
  await expect(form.getByLabel('First name')).toHaveValue('Ann');            // answers kept
  await form.getByRole('button', { name: 'Next' }).click();
  await form.getByLabel('Deadline').fill('June');
  await form.getByRole('button', { name: 'Next' }).click();
  await expect(form.getByText('Step 3 of 3')).toBeVisible();
  await expect(form.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '100');
  await form.getByLabel('Notes').fill('Call me');
  await form.getByRole('button', { name: 'Send' }).click();
  await expect(page.getByText('Thanks, Ann! We will call you.')).toBeVisible();
  expect(seen.leads).toHaveLength(1);
  expect(seen.leads[0]).toMatchObject({ pageId: editorPage.id, kind: 'lead-form', data: { 'FIRST NAME': 'Ann', EMAIL: 'ann@bigco.com', BUDGET: 'Over 5,000', DEADLINE: 'June', NOTES: 'Call me' } });
  await expect.poll(() => seen.events.includes('form_start') && seen.events.includes('form_submit') && seen.events.includes('lead')).toBe(true);
  // step events are batched (2 s) before they are sent
  await expect.poll(() => seen.interactions.filter((e) => e.kind === 'cue_shown' && /^form-msf-s\d$/.test(e.componentId || '')).map((e) => e.componentId), { timeout: 10000 }).toEqual(expect.arrayContaining(['form-msf-s1', 'form-msf-s2', 'form-msf-s3']));
  expect(JSON.stringify(seen.interactions)).not.toMatch(/ann@|Call me/);    // no typed value ever goes in an event
});

test('narrow phone: no horizontal scroll, cues usable, reduced motion respected', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 640 }, reducedMotion: 'reduce', isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  await wire(page, editorPage);
  await page.goto(`/p/${editorPage.id}`);
  await page.waitForSelector('video');
  await page.waitForFunction(() => document.querySelector('video')?.readyState >= 1);
  await playMuted(page);
  await expect(page.locator('[data-cta="c1"]')).toBeVisible();
  await expect(page.locator('.pk-iv-layer')).toHaveClass(/pk-iv--calm/);
  const box = await page.locator('[data-cta="c1"]').boundingBox();
  expect(box.height).toBeGreaterThanOrEqual(40);
  expect(box.x).toBeGreaterThanOrEqual(0); expect(box.x + box.width).toBeLessThanOrEqual(360);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  await ctx.close();
});
