/* global document, localStorage, window */
// The presenter check in the REAL studio in a REAL browser, with the REAL face, hand and posture models (served from local copies of
// Google's files, so nothing is downloaded from the internet and nothing leaves localhost). A recording where a real face moves across
// the picture is checked, then: follow my face, best thumbnail, and an arrow where a hand pointed. Everything the studio calls is a stand-in.
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startSiteRenderer, openStudio, savedDraft, log } from './studio.js';

const D = process.env.OUTREACH_VISION_DIR; // folder with face_landmarker.task, gesture_recognizer.task, pose_landmarker_lite.task and moving.webm
// The three model files are asked for at Google's address and answered from local copies here; each is counted once in `requests` below.
const MODEL_URL = /^storage\.googleapis\.com\/mediapipe-models\/(face_landmarker|gesture_recognizer|pose_landmarker)\//;
const IGNORABLE = /fonts\.(googleapis|gstatic)\.com|clerk\.|challenges\.cloudflare\.com/;

test.describe('Video Outreach: presenter check in the studio', () => {
  test.skip(!D, 'set OUTREACH_VISION_DIR to the folder with the model files and moving.webm');
  let renderer; let tmp;
  test.beforeAll(async () => { tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'outreach-presenter-')); renderer = await startSiteRenderer(); });
  test.afterAll(async () => { await renderer?.browser.close(); fs.rmSync(tmp, { recursive: true, force: true }); });

  test('asks first, checks the recording, then follows the face, picks the thumbnail and keeps the choices', async ({ browser, baseURL }) => {
    const contacts = ['Ann', 'Bob', 'Cy'].map((firstName, i) => ({ id: `c${i}`, firstName, lastName: `T${i}`, email: `${firstName}@co.test`, company: 'Co', website: 'https://ok-0.test' }));
    const { context, page, errors, dialogs } = await openStudio(browser, baseURL, { contacts, recording: path.join(D, 'moving.webm'), sitePage: renderer.page });
    const requests = {}; const leaks = [];
    page.on('framenavigated', (f) => { if (f === page.mainFrame()) log('page (re)loaded'); });
    page.on('console', (m) => { if (m.type() === 'error' && !/TensorFlow Lite|INFO:|supabase|Supabase|Failed to load resource/i.test(m.text())) log('console.error:', m.text().slice(0, 160)); });
    context.on('request', (r) => { const u = new URL(r.url()); if (!['127.0.0.1', 'localhost'].includes(u.hostname) && !IGNORABLE.test(u.hostname) && !MODEL_URL.test(`${u.hostname}${u.pathname}`)) leaks.push(`${u.hostname}${u.pathname}`.slice(0, 80)); });
    for (const f of ['face_landmarker.task', 'gesture_recognizer.task', 'pose_landmarker_lite.task']) {
      await page.route(`**/${f}`, (route) => { requests[f] = (requests[f] || 0) + 1; route.fulfill({ status: 200, contentType: 'application/octet-stream', body: fs.readFileSync(path.join(D, f)), headers: { 'access-control-allow-origin': '*' } }); });
    }
    try {
      log('opening the Record step (the editor) and Browser check');
      await page.getByRole('button', { name: /Record/ }).first().click({ timeout: 60_000 });
      await page.locator('[data-editor-tool="checks"]').first().click({ timeout: 60_000 });
      const card = page.locator('[data-outreach-presenter-check]');
      await expect(card).toBeVisible();
      await expect(card).toContainText('The first time downloads');
      expect(Object.keys(requests)).toEqual([]); // nothing downloaded before anyone agreed

      // The first run asks inside the studio (not a browser dialog) and says what is downloaded.
      log('first run: expecting the studio question');
      await card.locator('[data-presenter-run]').click();
      const ask = page.locator('[data-outreach-ask]');
      await expect(ask).toBeVisible();
      await expect(ask).toContainText('Face Landmarker'); await expect(ask).toContainText('MB'); await expect(ask).toContainText('could not be verified');
      log('asked:', (await ask.innerText()).replace(/\s+/g, ' ').slice(0, 300));
      await ask.getByRole('button', { name: 'Not now' }).click();
      expect(Object.keys(requests)).toEqual([]); // "not now" downloads nothing
      expect(await page.evaluate(() => localStorage.getItem('outreach-vision-consent:face'))).toBeNull();

      log('second run: agreeing');
      await card.locator('[data-presenter-run]').click();
      await ask.getByRole('button', { name: 'Download' }).click();
      log('scanning…');
      await expect(card).toContainText('Best thumbnail moments', { timeout: 120_000 });
      const text = await card.innerText();
      log('card says:', text.replace(/\s+/g, ' ').slice(0, 700));
      expect(text).toMatch(/Your face was in view for \d+% of the recording/);
      expect(text).toMatch(/posture/i);
      expect(requests).toEqual({ 'face_landmarker.task': 1, 'gesture_recognizer.task': 1, 'pose_landmarker_lite.task': 1 });

      // Follow my face: the crop now glides with the face (9:16 chosen for a tall picture).
      await card.locator('[data-presenter-follow-go]').click();
      // The studio saves the draft a moment after the click, so wait for it.
      await expect.poll(async () => (await savedDraft(page))?.edit?.look?.follow, { timeout: 15_000 }).toBe(true);
      const look = (await savedDraft(page)).edit.look;
      log('look after follow:', JSON.stringify({ aspect: look?.aspect, follow: look?.follow, rows: look?.track?.length, first: look?.track?.[0], last: look?.track?.[look?.track?.length - 1] }));
      expect(look.follow).toBe(true); expect(look.aspect).toBe('9:16'); expect(look.track.length).toBeGreaterThan(5);
      expect(look.track[look.track.length - 1][1]).toBeGreaterThan(look.track[0][1] + 0.1); // the real face moved to the right across the clip

      // The Look tool shows it and can stop it.
      await page.locator('[data-editor-tool="trim"]').first().click();
      await page.locator('[data-tools-tab="look"]').click();
      await expect(page.locator('[data-look-follow-row]')).toContainText('Following you');

      // The best moment becomes the thumbnail picture, with the face kept in the crop.
      await page.locator('[data-editor-tool="checks"]').first().click();
      const useBtn = page.locator('[data-presenter-thumb]').first();
      const at = Number(await useBtn.getAttribute('data-presenter-thumb'));
      await useBtn.click();
      const d2 = await savedDraft(page);
      log('thumb settings:', JSON.stringify(d2.email.thumb));
      expect(d2.email.thumb.start).toBeCloseTo(Math.round(at * 10) / 10, 1);
      expect(d2.email.thumb.focal.x).toBeGreaterThan(0); expect(d2.email.thumb.focal.x).toBeLessThan(1);

      expect(leaks).toEqual([]); // nothing left localhost
      expect(dialogs).toEqual([]); // no browser dialog
      expect(errors).toEqual([]);
    } finally { await context.close(); }
  });
});
