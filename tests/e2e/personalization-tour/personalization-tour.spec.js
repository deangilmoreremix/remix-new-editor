// tests/e2e/personalization-tour/personalization-tour.spec.js
//
// Records ONE continuous video of the whole Personalization modal on production (smartvid.app), from a real
// business website to a finished, personalized video, and writes chapter timestamps so slice.mjs can cut one
// clip per feature.
//
//   TOUR_STATE=<qa-state.json outside the repo> TOUR_URL=https://www.stumptowncoffee.com \
//   PW_CHROMIUM_PATH=... npx playwright test --config=playwright.personalization-tour.config.js
//
// What is real: the signed-in QA session, the website scrape (POST /api/demo/discover) and the in-browser
// render ("Render branded video" runs entirely in the page, no server and no credit).
// What is never clicked: "Generate with AI", "Remove branding (AI)" and "Replace the person" (they spend MuAPI
// credit). They are only shown. A network guard also aborts any MuAPI / OpenAI / upload call as a backstop,
// and the run fails if one was attempted.
//
// Why the modal is opened twice: its code loads lazily the first time Lead Finder's "Find businesses" is
// clicked. The signed-in wizard scans a site with a background worker that is down on production (503), so the
// tour reopens the modal in anonymous mode, whose free scrape works. See the plan notes in the PR description.

import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { installOverlay, say, spotlight, clearRing, startRecording } from './overlay.js';

const OUT = process.env.TOUR_OUT || path.join(process.cwd(), 'tests/e2e/personalization-tour/out');
const SITE = process.env.TOUR_URL || 'https://www.stumptowncoffee.com';
// TOUR_SITE points the tour at another deployment (for example a Netlify Deploy Preview) instead of production.
const APP = (process.env.TOUR_SITE || 'https://smartvid.app').replace(/\/$/, '');
const SAMPLE_VIDEO = process.env.TOUR_SAMPLE_VIDEO || `${APP}/media/outreach-sample/presenter.mp4`;
// The scan's default logo no longer stalls the render, so the tour can leave it alone (TOUR_PICK_LOGO=0). It is
// still on by default because the production build may not have the fix yet.
const PICK_LOGO = process.env.TOUR_PICK_LOGO !== '0';
const BUSINESS_NAME = process.env.TOUR_BUSINESS || 'Stumptown Coffee Roasters';

// Calls that would spend MuAPI / OpenAI credit or upload user media. Never allowed during the tour.
const PAID = /\/api\/api\/v1\/|openai-enhance|\/api\/v1\/upload_file|thumbnail-generate|personalization\/(image-edit|image-smart-edit|image-analyze|recast)/i;

test.setTimeout(30 * 60 * 1000);

test('personalization modal: full tour from a real business URL to a finished video', async ({ browser }) => {
  fs.mkdirSync(OUT, { recursive: true });
  const context = await browser.newContext({
    storageState: process.env.TOUR_STATE,
    viewport: { width: 1920, height: 1080 },
    acceptDownloads: true,
  });
  const blocked = [];
  await context.route(PAID, (route) => { blocked.push(route.request().url()); return route.abort(); });

  const page = await context.newPage();
  const recorder = await startRecording(page, path.join(OUT, 'tour-raw.mp4'));
  const T0 = Date.now();
  const marks = [];
  const skipped = [];
  const root = page.locator('#remix-personalization-root');
  const btn = (re) => root.getByRole('button', { name: re }).first();
  const sec = () => (Date.now() - T0) / 1000;

  // A chapter is a named stretch of the tour. Steps inside it never abort the run: a control that is
  // missing is logged and skipped, so one UI change doesn't lose the whole recording.
  async function chapter(key, title, fn) {
    const m = { key, title, start: sec() };
    await say(page, '', title);
    try { await fn(); } catch (e) { skipped.push(`${key}: ${String(e.message).split('\n')[0]}`); }
    m.end = sec();
    marks.push(m);
    fs.writeFileSync(path.join(OUT, 'marks.json'), JSON.stringify({ site: SITE, marks, skipped }, null, 2));
  }
  async function step(label, fn) {
    try { await fn(); } catch (e) { skipped.push(`${label}: ${String(e.message).split('\n')[0]}`); }
  }
  // Caption + ring on a control, optionally click it, then hold so the caption can be read.
  async function show(locator, caption, { click = false, hold = 2200, optional = true } = {}) {
    try {
      await locator.first().scrollIntoViewIfNeeded({ timeout: 4000 }).catch(() => {});
      await say(page, caption);
      await spotlight(page, locator, { ripple: click });
      await page.waitForTimeout(700);
      if (click) await locator.first().click({ timeout: 6000 });
      await page.waitForTimeout(hold);
    } catch (e) {
      skipped.push(`${caption.slice(0, 40)}: ${String(e.message).split('\n')[0]}`);
      if (!optional) throw e;
    }
    await clearRing(page);
  }
  const dismissWelcome = async () => {
    const skip = page.getByRole('button', { name: /skip for now/i }).first();
    if (await skip.isVisible().catch(() => false)) { await skip.click().catch(() => {}); await page.waitForTimeout(600); }
  };

  // Real typing: ring the field, click it, clear it and type the value so the viewer sees it being edited.
  async function typeInto(locator, caption, value, { hold = 900 } = {}) {
    await show(locator, caption, { click: true, hold: 400 });
    try {
      const f = locator.first();
      await f.fill('');
      await f.pressSequentially(value, { delay: 35 });
      await page.waitForTimeout(hold);
    } catch (e) { skipped.push(`type ${caption.slice(0, 30)}: ${String(e.message).split('\n')[0]}`); }
  }
  // A real slider/select change (not only a highlight).
  async function setRange(locator, caption, value) {
    await show(locator, caption, { hold: 600 });
    await step(`range ${caption.slice(0, 24)}`, async () => {
      await locator.first().evaluate((el, v) => {
        const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
        set.call(el, String(v)); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true }));
      }, value);
      await page.waitForTimeout(1500);
    });
  }
  async function choose(locator, caption, option) {
    await show(locator, caption, { hold: 600 });
    await step(`select ${caption.slice(0, 24)}`, async () => { await locator.first().selectOption(option); await page.waitForTimeout(1800); });
  }

  let downloaded = null;
  let setupEnd = 0;
  try {
    // ---- setup (cut from the tour): load the app and the lazily loaded modal code ----
    await page.goto(`${APP}/#/leadfinder`, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(6000);
    await dismissWelcome();
    await installOverlay(page);
    setupEnd = sec();

    // ---- 1. Entry point ----
    await chapter('entry', 'Open the personalization modal', async () => {
      await say(page, 'Lead Finder is one place the personalization modal opens from.');
      await page.waitForTimeout(2500);
      await show(page.getByRole('button', { name: 'Find businesses' }), 'Click "Find businesses" to open the modal.', { click: true, hold: 3000 });
      await root.getByRole('button', { name: /search by name and location/i }).waitFor({ timeout: 45000 });
    });

    // ---- 2. Find a business by name and location (free, OpenStreetMap) ----
    await chapter('find-by-location', 'Step 1: search by name and location', async () => {
      await show(btn(/search by name and location/i), 'Search any local business by type and place.', { click: true, hold: 2500 });
      await step('niche', async () => { await root.locator('#guided-business-niche').selectOption({ index: 1 }); });
      await step('location', async () => { await root.locator('#guided-business-location').fill('Portland, OR'); });
      await show(btn(/^15 mi/i), 'Pick how far to look.', { click: true, hold: 1500 });
      await show(btn(/^search$/i), 'Search looks up local businesses of that type.', { click: true, hold: 800 });
      // Only claim results when they really appeared.
      const useThis = root.getByRole('button', { name: /use this/i }).first();
      const gotResults = await useThis.waitFor({ timeout: 30000 }).then(() => true).catch(() => false);
      if (gotResults) { await say(page, 'Results come back with each business. One click uses it.'); await page.waitForTimeout(3500); }
      else { skipped.push('find-by-location: search returned no result cards in time'); await say(page, 'Search runs against live local business data.'); await page.waitForTimeout(2500); }
    });

    // Reopen in anonymous mode (see header note). Not part of the tour footage story: kept short.
    await root.getByRole('button', { name: 'Close personalization modal' }).click().catch(() => page.keyboard.press('Escape'));
    await page.waitForTimeout(1200);
    await page.evaluate(({ mediaUrl }) => window.remixPersonalize.open({ studioId: 'video', mediaUrl, prompt: 'Coffee roaster promo', access: 'anonymous' }), { mediaUrl: SAMPLE_VIDEO });
    await root.locator('#guided-business-website').waitFor({ timeout: 30000 });
    await installOverlay(page);

    // ---- 3. Real website scrape ----
    await chapter('scrape-website', 'Step 1: find assets from a real website', async () => {
      await say(page, `Paste any business website. We'll read its real logo, photos and details.`);
      await page.waitForTimeout(2500);
      await root.locator('#guided-business-website').click();
      await root.locator('#guided-business-website').fill('');
      await root.locator('#guided-business-website').pressSequentially(SITE, { delay: 45 });
      await show(btn(/find business assets/i), 'One click scans the site. Nothing is generated and nothing is charged.', { click: true, hold: 1500 });
      await say(page, 'Scanning the live website for logos, photos and contact details…');
      await btn(/^use \d+ assets/i).waitFor({ timeout: 120000 });
      await say(page, 'Here is everything it found: business details, logos and photos.');
      await page.waitForTimeout(3500);
    });

    await chapter('review-assets', 'Step 1: review what was found', async () => {
      await show(root.getByText(/what we found/i), 'The "What we found" panel lists the business, phone, logo and asset count.', { hold: 3500 });
      await step('scroll-assets', async () => { await btn(/^use \d+ assets/i).scrollIntoViewIfNeeded(); await page.waitForTimeout(1500); });
      await show(btn(/auto-remove backgrounds/i), 'Backgrounds can be removed automatically for clean cut-outs.', { hold: 2500 });
      await show(btn(/^use \d+ assets/i), 'Choose the assets to bring into your video.', { click: true, hold: 2500 });
      await show(btn(/save this business/i), 'You can save the business so you can come back to it.', { hold: 2500 });
      await show(btn(/review assets in advanced editing/i), 'Or review every asset in Advanced Editing.', { hold: 2500 });
    });

    // ---- Advanced Editing (right after the asset review: that is where the "Review in Advanced Editing" link leads) ----
    await chapter('advanced', 'Advanced Editing', async () => {
      await show(root.getByRole('button', { name: /advanced editing/i }).first(), 'Advanced Editing gives full control over every part.', { click: true, hold: 3000 });
      await root.locator('[data-testid="pz-tab-client"]').waitFor({ timeout: 15000 });
      for (const [id, line] of [
        ['pz-tab-client', 'Client: who the video is for, with a Find My Brand scan and a local business search.'],
        ['pz-tab-assets', 'Assets: your six slots, plus everything found on the website.'],
        ['pz-tab-recast', 'Recast: put a person in the video (paid, shown only).'],
        ['pz-tab-create', 'Overlays and Create: overlays, prompt, output type and engine.'],
      ]) await show(root.locator(`[data-testid="${id}"]`), line, { click: true, hold: 4000 });
      await show(btn(/^simple mode/i), 'Switch back to Simple Mode any time.', { click: true, hold: 2000 });
      await btn(/^continue/i).waitFor({ timeout: 15000 });
    });

    // ---- 4. Step 2: video ----
    await chapter('choose-video', 'Step 2: choose a video', async () => {
      await show(btn(/^continue/i), 'Continue to choose the video.', { click: true, hold: 2000 });
      await show(root.getByRole('tab', { name: /ai demos/i }).or(btn(/^ai demos/i)), 'Browse AI demo videos.', { click: true, hold: 2500 });
      await step('pick-ai-demo', async () => {
        // Only pick a demo that suits a coffee business. If none matches, leave the selection alone rather than
        // putting an unrelated clip behind the business's text.
        const card = root.locator('[data-testid^="demo-card-"]').filter({ hasText: /coffee|cafe|caf[eé]|drink|food|product|bottle|restaurant|brand/i }).first();
        if (!(await card.count())) throw new Error('no demo card suits a coffee business; selection left unchanged');
        await show(card, 'Click a demo to use it.', { click: true, hold: 2500 });
      });
      await show(root.getByRole('tab', { name: /motion studio/i }).or(btn(/^motion studio/i)), 'Or browse Motion Studio templates.', { click: true, hold: 2500 });
      await step('pick-motion-template', async () => {
        const card = root.locator('[data-testid="motion-template-card"]').first();
        await show(card, 'Click a template to use it.', { click: true, hold: 2500 });
      });
      await show(root.getByRole('tab', { name: /^upload/i }).or(btn(/^upload/i)), 'Or upload your own video.', { click: true, hold: 3000 });
      await show(root.getByRole('tab', { name: /your video/i }).or(btn(/^your video/i)), 'Back to the selected video.', { click: true, hold: 2000 });
    });

    // ---- 5. Step 3: personalize ----
    await chapter('personalize', 'Step 3: personalize', async () => {
      await show(btn(/^continue/i), 'Continue to personalize.', { click: true, hold: 2500 });
      await say(page, 'Your real logo and photos are placed for you, and you choose which ones appear.');
      await page.waitForTimeout(3500);
      // The in-browser render reads each image through the page, so a logo hosted on another origin without CORS
      // headers (the scan's default pick here) cannot be drawn and the render stalls. Choosing the logo that is
      // served from the business's own site is also a real feature to show.
      if (PICK_LOGO) await show(root.getByRole('button', { name: /apple-touch-icon.* as the main logo/i }), 'Choose which logo the video uses.', { click: true, hold: 2500 });
      await typeInto(root.locator('#guided-headline'), 'Edit the headline…', `${BUSINESS_NAME}: fresh roasted, fresh made`);
      await typeInto(root.locator('#guided-tagline'), '…the tagline…', 'Small-batch coffee, roasted this week');
      await typeInto(root.locator('#guided-offer'), '…an offer you really have…', 'Free shipping on your first bag');
      await typeInto(root.locator('#guided-cta'), '…and the call to action.', 'Order your first bag today');
      await show(btn(/^call \d/i), 'One tap fills in a call to action from the real contact details.', { click: true, hold: 2000 });
      await show(btn(/suggest wording/i), 'Suggest wording rewrites the text for you.', { click: true, hold: 3500 });
      await typeInto(root.locator('#guided-phone'), 'Phone number for the branded ending card.', '503-555-0142');
      await setRange(root.locator('#guided-dim'), 'Shade the video behind your text.', 55);
      await show(btn(/branded ending/i), 'Choose a layout.', { click: true, hold: 2000 });
    });

    // ---- 6. Step 4: preview and approve ----
    await chapter('preview-edit', 'Step 4: preview and edit', async () => {
      await show(btn(/^preview my video/i), 'Preview the personalized video.', { click: true, hold: 4000 });
      await show(btn(/^compare/i), 'Compare before and after.', { click: true, hold: 3000 });
      await show(btn(/^switch/i), 'Switch back to your personalized version.', { click: true, hold: 2500 });
      await show(btn(/product showcase/i), 'Try a different video layout.', { click: true, hold: 3500 });
      await show(btn(/browse all \d+ designs/i), 'Add animated designs on top, or replace the whole layout.', { hold: 3000 });
      const scenes = root.locator('[data-testid="scene-designs"]');
      const sceneCard = scenes.locator('button[aria-label]:not([aria-label="None"])');
      await show(root.getByRole('tab', { name: /opening scene/i }), 'Add an opening scene…', { click: true, hold: 1500 });
      await step('opening-card', async () => { await show(sceneCard.first(), 'Click a design to add it before your video.', { click: true, hold: 3500 }); });
      await show(root.getByRole('tab', { name: /closing scene/i }), '…and a closing scene.', { click: true, hold: 1500 });
      await step('closing-card', async () => { await show(sceneCard.first(), 'Click a design to add it after your video.', { click: true, hold: 3500 }); });
    });

    await chapter('editor', 'Step 4: the layer editor', async () => {
      // A real layer interaction: select a layer, then drag it one row down to reorder it. Skipped (and logged) if
      // the preview has fewer than two layers.
      await step('layer-drag', async () => {
        const rows = root.locator('[data-testid="layer-row"]');
        if ((await rows.count()) < 2) throw new Error('fewer than two layers to reorder');
        await show(rows.first(), 'Select a layer to edit it.', { click: true, hold: 1500 });
        const handle = rows.first().locator('[data-testid="layer-drag-handle"]');
        const a = await handle.boundingBox(); const b = await rows.nth(1).boundingBox();
        if (!a || !b) throw new Error('no drag geometry');
        await say(page, 'Drag a layer by its handle to change the order.');
        await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
        await page.mouse.down();
        await page.mouse.move(a.x + a.width / 2, b.y + b.height / 2 + 6, { steps: 12 });
        await page.mouse.up();
        await page.waitForTimeout(2000);
      });
      await show(btn(/^undo$/i), 'Undo puts the order back.', { click: true, hold: 2000 });
      await show(btn(/^snap/i), 'Snap keeps layers aligned.', { click: true, hold: 1500 });
      await show(btn(/^1\.25×/i), 'Preview at any speed.', { click: true, hold: 2000 });
      await show(btn(/^1×/i), 'Back to normal speed.', { click: true, hold: 1500 });
      await show(btn(/apply brand kit/i), 'Apply your brand kit in one click.', { hold: 2500 });
      await show(btn(/save this look/i), 'Save a look to reuse on any video.', { hold: 2500 });
      await show(btn(/color and look/i), 'Color and look…', { click: true, hold: 2500 });
      await show(btn(/audio mix/i), '…audio mix…', { click: true, hold: 2500 });
      await show(btn(/open caption studio/i), '…and captions.', { hold: 2500 });
    });

    await chapter('format', 'Step 4: video format', async () => {
      await choose(root.locator('#guided-aspect'), 'Pick the shape: vertical, square or wide.', { index: 1 });
      await choose(root.locator('#guided-fps'), 'Choose the frame rate…', { index: 1 });
      await typeInto(root.locator('#guided-duration'), '…and the length in seconds.', '8');
    });

    // ---- 7. Approve and render: free, in the browser ----
    await chapter('approve-render', 'Approve and render the finished video', async () => {
      await show(btn(/approve this personalization/i), 'Approve it when you like what you see.', { click: true, hold: 2500 });
      // The render stays disabled until the clip's licence is confirmed. The clip is the app's own sample video
      // and the render is a local demo that is never published, so the tour makes that confirmation.
      await show(root.locator('[data-testid="guided-rights-confirm"] input'), 'Confirm you have the rights to use the clip. A render is blocked until you do.', { click: true, hold: 2500 });
      const dlPromise = page.waitForEvent('download', { timeout: 8 * 60 * 1000 });
      await show(btn(/render branded video/i), 'Render the branded video. This runs in your browser and costs no credits.', { click: true, hold: 1500 });
      await say(page, 'Rendering your branded video…');
      const dl = await dlPromise;
      // Marked as rendered only once the file is on disk: a download event only means it started.
      const savedTo = path.join(OUT, dl.suggestedFilename() || 'personalized.mp4');
      await dl.saveAs(savedTo);
      downloaded = savedTo;
      await say(page, 'Done. The finished video downloads automatically.');
      await page.waitForTimeout(3500);
    });

    // ---- 8. Paid options: shown, never clicked ----
    await chapter('paid-options', 'Optional AI upgrades (not used here)', async () => {
      await show(btn(/generate with ai/i), 'Generate with AI uses credits, so it is optional and always asks first.', { hold: 3500 });
      await show(btn(/remove branding/i), 'Remove branding with AI also shows its cost first.', { hold: 3500 });
    });

    // ---- 10. The finished video ----
    await chapter('result', 'The finished personalized video', async () => {
      if (!downloaded) throw new Error('no file was rendered');
      const ext = path.extname(downloaded).toLowerCase();
      const type = ext === '.webm' ? 'video/webm' : 'video/mp4';
      await page.route(`${APP}/__tour_result`, (route) => route.fulfill({ path: downloaded, contentType: type }));
      await page.goto('about:blank');
      await page.setContent(`<!doctype html><body style="margin:0;background:#0a0a0c;display:flex;align-items:center;justify-content:center;height:100vh"><video id="v" src="${APP}/__tour_result" controls muted autoplay style="max-height:96vh;max-width:96vw"></video></body>`);
      await page.waitForFunction(() => document.getElementById('v')?.readyState >= 2, null, { timeout: 30000 });
      const dur = await page.evaluate(() => document.getElementById('v').duration);
      await page.waitForTimeout(Math.min(Math.max(dur * 1000, 4000), 30000));
    });

  } finally {
    // Finalize the recording and keep the chapter times even when a step above threw (for example the modal
    // never opened), so the footage recorded so far is a playable file. The context closes in its own finally so
    // a recorder error cannot skip it.
    try {
      try {
        const total = sec();
        fs.writeFileSync(path.join(OUT, 'marks.json'), JSON.stringify({ site: SITE, setupEnd, total, marks, skipped, blocked }, null, 2));
      } finally {
        // Its own block: a failed metadata write must not stop ffmpeg from finalizing the MP4.
        await recorder.stop();
      }
    } finally {
      await context.close();
    }
  }

  // The tour must never have spent credit.
  expect(blocked, `paid/upload calls were attempted and aborted: ${blocked.join(', ')}`).toEqual([]);
  expect(downloaded, 'the branded render did not produce a download').toBeTruthy();
});
