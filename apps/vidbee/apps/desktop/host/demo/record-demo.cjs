// Walkthrough recorder (host tool): records a real screen walkthrough of the running app, for the demo video.
// usage: PLAYWRIGHT_MODULE=<path> node record-demo.cjs <app url ending in /> <media url> <out dir> [--providers]
// Nothing is seeded. The video is a real run: the app downloads <media url>, the real speech model transcribes it and
// labels the speakers, and every screen shown is the live app. <media url> must be a short clip with English speech
// (the walkthrough in docs/MEDIA_HUB.md uses a 24 s clip of two short English readings).
// --providers ends on Settings -> Providers (for editions where the AI provider is the user's own).
// Output: <out dir>/walkthrough.webm (1280x720) and its caption timeline in <out dir>/steps.json.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const fs = require('fs');
const [APP, MEDIA, OUT] = process.argv.slice(2);
const PROVIDERS = process.argv.includes('--providers');
const SEARCH_WORD = process.env.SEARCH_WORD || 'lamps';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// A caption pill and a visible cursor, drawn by the page itself so they land in the recording.
const OVERLAY = `(() => {
  if (window.__demoOverlay) return; window.__demoOverlay = true;
  const add = () => {
    if (!document.body) return requestAnimationFrame(add);
    const cap = document.createElement('div'); cap.id = '__cap';
    cap.style.cssText = 'position:fixed;left:50%;bottom:28px;transform:translateX(-50%);z-index:2147483647;max-width:820px;padding:12px 22px;border-radius:999px;background:rgba(8,8,12,.88);border:1px solid rgba(255,255,255,.18);color:#fff;font:600 18px/1.3 Inter,system-ui,sans-serif;text-align:center;pointer-events:none;opacity:0;transition:opacity .25s';
    const cur = document.createElement('div'); cur.id = '__cur';
    cur.style.cssText = 'position:fixed;left:0;top:0;width:18px;height:18px;margin:-3px 0 0 -3px;z-index:2147483647;pointer-events:none;border-radius:50%;background:rgba(255,255,255,.92);border:2px solid rgba(0,0,0,.6);box-shadow:0 0 0 3px rgba(255,255,255,.25)';
    document.body.append(cap, cur);
    // The server's own folder path is not something to show: draw it as /downloads (display only, nothing is changed in the app).
    const PATH = /\\/root\\/Downloads\\/[A-Za-z ]+/g;
    setInterval(() => {
      document.querySelectorAll('input,textarea').forEach((i) => { if (PATH.test(i.value)) { i.value = i.value.replace(PATH, '/downloads'); } PATH.lastIndex = 0; });
      const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      for (let n = w.nextNode(); n; n = w.nextNode()) { if (PATH.test(n.nodeValue)) n.nodeValue = n.nodeValue.replace(PATH, '/downloads'); PATH.lastIndex = 0; }
    }, 120);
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
  let current = '';
  const say = async (text) => {
    current = text;
    steps.push({ at: Math.round((Date.now() - t0) / 100) / 10, text });
    await page.evaluate((t) => { const c = document.getElementById('__cap'); if (c) { c.textContent = t; c.style.opacity = '1'; } }, text);
  };
  const again = () => say(current); // the caption lives in the page, so repeat it after a page change
  const move = async (locator) => {
    const box = await locator.boundingBox();
    if (box) await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 28 });
  };
  const click = async (locator) => { await move(locator); await sleep(350); await locator.click(); };

  await page.goto(`${APP}?theme=dark#/`, { waitUntil: 'networkidle' });
  await page.reload({ waitUntil: 'networkidle' });
  await page.mouse.move(640, 300);
  await sleep(1200);

  // 1) Add a link
  await say('Paste a link to a video, audio or playlist');
  await click(page.getByRole('button', { name: /Add URL/i }).first());
  await sleep(900);
  await page.getByRole('textbox').first().fill(MEDIA);
  await sleep(900);
  await click(page.getByRole('button', { name: /^Fetch$/ }));

  // 2) The download appears on Home
  await say('The download starts right away and shows up in your history');
  const item = page.getByText('reading-practice').first();
  await item.waitFor({ timeout: 60000 });
  await sleep(4500);

  // 3) Open it: the app transcribes on its own
  await say('Open it. The speech is turned into a transcript, with the speakers told apart');
  await click(item);
  await again();
  await page.getByText(new RegExp(SEARCH_WORD, 'i')).first().waitFor({ timeout: 240000 });
  await again();
  await sleep(4000);

  // 4) Search the transcript
  await say('Search what was said');
  const search = page.getByPlaceholder(/Search transcript/i).first();
  await click(search);
  await page.keyboard.type(SEARCH_WORD, { delay: 140 });
  await sleep(3200);
  await page.keyboard.press('Control+A');
  await page.keyboard.press('Backspace');
  await sleep(500);

  // 5) Rename speakers
  await say('Give each speaker a name');
  const adjust = page.getByRole('button', { name: /Adjust speakers/i }).first();
  await click(adjust);
  await sleep(3500);
  await page.keyboard.press('Escape');
  await sleep(700);

  // 6) AI tabs
  await say(PROVIDERS ? 'Summaries, mind maps and FAQs run on your own AI provider' : 'Overview, mind map and FAQ tools sit right beside the transcript');
  for (const name of ['Overview', 'Create a mindmap', 'Generate FAQ']) {
    const tab = page.getByText(name, { exact: true }).first();
    await move(tab).catch(() => {});
    await sleep(1100);
  }

  // 7) Subscribe
  await say('Follow channels and feeds so new videos arrive on their own');
  await page.goto(`${APP}#/subscriptions`, { waitUntil: 'networkidle' });
  await again();
  await sleep(1800);
  const addSub = page.getByText(/Add sub/i).first();
  await click(addSub).catch(() => {});
  await sleep(1200);
  await page.keyboard.type('https://example.com/feed.xml', { delay: 55 }).catch(() => {});
  await sleep(2200);
  await page.keyboard.press('Escape');
  await sleep(600);

  // 8) Settings
  await say(PROVIDERS ? 'Add your AI provider in Settings' : 'Choose formats, quality and the theme in Settings');
  await page.goto(`${APP}#/settings`, { waitUntil: 'networkidle' });
  await again();
  await sleep(1200);
  if (PROVIDERS) {
    await click(page.getByText('Providers', { exact: true }).first()).catch(() => {});
    await again();
  }
  await sleep(4200);
  await say('Download. Transcribe. Search.');
  await sleep(2500);

  const video = page.video();
  await ctx.close();
  await b.close();
  fs.renameSync(await video.path(), `${OUT}/walkthrough.webm`);
  fs.writeFileSync(`${OUT}/steps.json`, JSON.stringify(steps, null, 1));
  console.log(`recorded ${Math.round((Date.now() - t0) / 1000)} s; errors: ${errors.length ? errors.join(' | ') : 'none'}`);
})().catch((e) => { console.error(e); process.exit(1); });
