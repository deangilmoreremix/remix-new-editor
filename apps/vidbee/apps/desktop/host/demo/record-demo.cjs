// Walkthrough recorder (host tool): records a real screen walkthrough of the running demo app for the studio guide page (the step-by-step reel).
// usage: PLAYWRIGHT_MODULE=<path> node record-demo.cjs <app url ending in /> <out dir> [--ai]
// Needs the demo data (demo.sh). Output: <out dir>/walkthrough.webm (1280x720) and its caption timeline in <out dir>/steps.json.
// Titles, people and text on screen are invented demo data. --ai adds the AI summary step (needs the demo's stand-in AI provider).
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const fs = require('fs');
const APP = process.argv[2];
const OUT = process.argv[3];
const WITH_AI = process.argv.includes('--ai');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// A caption pill and a visible cursor, drawn by the page itself so they land in the recording.
const OVERLAY = `(() => {
  if (window.__demoOverlay) return; window.__demoOverlay = true;
  const add = () => {
    if (!document.body) return requestAnimationFrame(add);
    const cap = document.createElement('div'); cap.id = '__cap';
    cap.style.cssText = 'position:fixed;left:50%;bottom:28px;transform:translateX(-50%);z-index:2147483647;max-width:760px;padding:12px 22px;border-radius:999px;background:rgba(8,8,12,.88);border:1px solid rgba(255,255,255,.22);color:#fff;font:600 18px/1.3 system-ui,sans-serif;letter-spacing:.1px;box-shadow:0 8px 30px rgba(0,0,0,.45);opacity:0;transition:opacity .25s;pointer-events:none;white-space:nowrap';
    const cur = document.createElement('div'); cur.id = '__cur';
    cur.style.cssText = 'position:fixed;left:0;top:0;width:18px;height:18px;margin:-3px 0 0 -3px;z-index:2147483647;pointer-events:none;border-radius:50%;background:rgba(255,255,255,.92);border:2px solid #111;box-shadow:0 0 0 4px rgba(255,255,255,.25);transition:transform .02s';
    document.body.append(cap, cur);
    addEventListener('mousemove', (e) => { cur.style.transform = 'translate(' + e.clientX + 'px,' + e.clientY + 'px)'; }, true);
  };
  add();
})()`;

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1280, height: 720 }, recordVideo: { dir: OUT, size: { width: 1280, height: 720 } } });
  await ctx.addInitScript(OVERLAY);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 120)));
  const t0 = Date.now();
  const steps = [];
  const say = async (text) => {
    steps.push({ at: Math.round((Date.now() - t0) / 100) / 10, text });
    await page.evaluate((t) => { const c = document.getElementById('__cap'); if (c) { c.textContent = t; c.style.opacity = '1'; } }, text);
  };
  const move = async (locator) => {
    const box = await locator.boundingBox();
    if (box) await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 28 });
  };
  const click = async (locator) => { await move(locator); await sleep(350); await locator.click(); };

  await page.goto(`${APP}?theme=dark#/`, { waitUntil: 'networkidle' });
  await page.reload({ waitUntil: 'networkidle' });
  await page.mouse.move(640, 300);
  await sleep(800);

  // 1) Home: the queue and a live download
  await say('Your downloads and history, with live progress');
  await sleep(5500);

  // 2) Add a link
  const add = page.getByRole('button', { name: /Add URL/i }).first();
  await say('Paste a link to a video, audio or playlist');
  await click(add);
  await sleep(900);
  const input = page.getByRole('textbox').first();
  await input.pressSequentially('https://example.com/videos/product-interview', { delay: 55 }).catch(() => {});
  await sleep(1800);
  await page.keyboard.press('Escape');
  await sleep(700);

  // 3) A finished download, opened as a transcript with speakers
  await say('Open a finished download to read its transcript');
  const sidebarHome = page.getByText('Product Interview: Finding the Right Moment').first();
  await move(sidebarHome).catch(() => {});
  await sleep(500);
  await page.goto(`${APP}#/downloads/download_demo_interview/transcript`, { waitUntil: 'networkidle' });
  await page.getByText('Maya Chen').first().waitFor({ timeout: 20000 });
  await say('Open a finished download to read its transcript'); // the caption is part of the page, so say it again after the page changed
  await sleep(3500);
  await say('Every speaker is labelled, and the text is searchable');
  const search = page.getByPlaceholder(/Search transcript/i).first();
  await click(search).catch(() => {});
  await page.keyboard.type('review', { delay: 120 }).catch(() => {});
  await sleep(3000);
  await page.keyboard.press('Control+A').catch(() => {});
  await page.keyboard.press('Backspace').catch(() => {});

  // 4) AI summary
  if (WITH_AI) {
    await say('Summarize it, translate it, or ask questions with AI');
    const bp = page.getByText('Bullet Points', { exact: true }).first();
    await click(bp);
    await page.getByText('Research review bottlenecks').waitFor({ timeout: 30000 }).catch(() => {});
    await sleep(4500);
  }

  // 5) Subscribe
  await say('Follow channels and feeds so new videos arrive on their own');
  await page.goto(`${APP}#/subscriptions`, { waitUntil: 'networkidle' });
  await say('Follow channels and feeds so new videos arrive on their own');
  await page.getByText('How We Cut Onboarding Time by 40%').first().waitFor({ timeout: 30000 }).catch(() => {});
  await sleep(5500);

  // 6) Settings
  await say('Choose formats, quality and the theme in Settings');
  await page.goto(`${APP}#/settings`, { waitUntil: 'networkidle' });
  await say('Choose formats, quality and the theme in Settings');
  await sleep(1000);
  await page.mouse.move(900, 300, { steps: 20 });
  await sleep(4000);
  await say('Download. Transcribe. Ask AI.');
  await sleep(2500);

  const video = page.video();
  await ctx.close();
  fs.renameSync(await video.path(), `${OUT}/walkthrough.webm`);
  fs.writeFileSync(`${OUT}/steps.json`, JSON.stringify(steps, null, 1));
  await b.close();
  console.log('recorded', Math.round((Date.now() - t0) / 1000), 's; errors:', errors.length ? errors.join(' | ') : 'none');
})().catch((e) => { console.error('FAIL', e.message.slice(0, 400)); process.exit(1); });
