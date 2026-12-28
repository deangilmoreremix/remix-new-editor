// Records the SmartSales AI demo video for the guide page: a practice call, the coaching report, Academy, Library and Progress.
// Everything shown runs in the browser (no AI request, no hosted pod). The customer is the built-in scripted simulator.
// Needs the dev server (npx vite --port 5173). Signs in with a stand-in Clerk user that only exists in the recording browser.
//   node scripts/record-smartsales-demo.cjs   ->  /tmp/smartsales-demo/smartsales.webm + captions.json
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright'); const fs = require('fs'); const path = require('path');
const OUT = process.env.DEMO_OUT || '/tmp/smartsales-demo'; const URL_ = process.env.DEMO_URL || 'http://127.0.0.1:5173/smartsales';
const W = 1280, H = 720; const wait = (p, ms) => p.waitForTimeout(ms);
const init = (label) => {
  window.Clerk = { loaded: true, user: { id: 'user_demo', publicMetadata: { legacy_access: true }, primaryEmailAddress: { emailAddress: 'demo@example.test' } }, session: { id: 's', getToken: async () => 't' }, addListener: () => () => {} };
  setInterval(() => { document.body.classList.remove('driver-active', 'sv-tour-active', 'driver-fade'); document.querySelectorAll('.driver-overlay,.driver-popover,[data-api-keys-modal]').forEach((n) => n.remove());
    if (window.top !== window || !document.body) return;
    if (!document.getElementById('__demo_bar')) { const d = document.createElement('div'); d.id = '__demo_bar';
      d.style.cssText = 'position:fixed;left:0;right:0;bottom:0;z-index:2147483647;background:rgba(10,10,10,.88);color:#fff;font:600 14px/1.3 system-ui,sans-serif;padding:7px 14px;display:flex;gap:12px;align-items:center';
      d.innerHTML = '<span style="background:#d9ff00;color:#111;padding:2px 8px;border-radius:4px;font-weight:800;letter-spacing:.04em">' + label + '</span><span id="__demo_cap"></span>'; document.body.appendChild(d); }
    const e = document.getElementById('__demo_cap'); if (e && window.name && e.textContent !== window.name) e.textContent = window.name; }, 200);
};
(async () => {
  fs.mkdirSync(OUT, { recursive: true }); const tmp = fs.mkdtempSync(path.join(OUT, 'v-'));
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--no-proxy-server'] });
  const ctx = await b.newContext({ viewport: { width: W, height: H }, recordVideo: { dir: tmp, size: { width: W, height: H } } });
  await ctx.addInitScript(init, 'SMARTSALES AI: RUNS IN YOUR BROWSER');
  await ctx.route('**/.netlify/functions/**', (r) => r.fulfill({ status: 404, body: '{}' }));
  const page = await ctx.newPage(); const caps = []; let t0 = 0;
  const caption = async (t) => { caps.push({ at: (Date.now() - t0) / 1000, text: t }); await page.evaluate((x) => { window.name = x; }, t).catch(() => {}); };
  await page.goto(URL_, { waitUntil: 'domcontentloaded' }); await wait(page, 5000);
  await page.locator('#ssai-tab-free').evaluate((e) => e.click());
  await page.getByRole('button', { name: 'Start call' }).waitFor({ timeout: 60000 }); await wait(page, 1500); t0 = Date.now();
  await caption('1. The first tab opens with a five-step guide. Nothing here costs credits or leaves your device'); await wait(page, 4500);
  await caption('2. Pick an industry, the kind of customer (their objection) and a difficulty');
  await page.getByRole('button', { name: 'Start call' }).evaluate((e) => e.scrollIntoView({ block: 'center' })); await wait(page, 4500);
  await caption('3. Press Start call. The customer speaks first');
  await page.getByRole('button', { name: 'Start call' }).evaluate((e) => e.click()); await wait(page, 4000);
  await caption('4. Type what you would say, or press Speak your reply. The customer reacts to your words');
  const box = page.locator('#smartsales-reply'); await box.waitFor({ timeout: 20000 });
  await box.pressSequentially('Hi, thanks for taking my call. Before I pitch anything, how are you handling this today?', { delay: 45 }); await wait(page, 800);
  await page.getByRole('button', { name: 'Send reply' }).evaluate((e) => e.click()); await wait(page, 3500);
  await caption('Stuck? Show hint tells you what is behind the objection and a good question to ask');
  await page.getByRole('button', { name: 'Show hint' }).evaluate((e) => e.click()); await wait(page, 4500);
  await caption('The recommended rebuttal stays folded until you open it, so you can try your own answer first');
  await page.getByTestId('hint-rebuttal').locator('summary').evaluate((e) => e.click()); await wait(page, 4000);
  await page.getByRole('button', { name: 'Hide hint' }).evaluate((e) => e.click());
  await box.pressSequentially('That makes sense. What would a good result look like for you in the next 30 days?', { delay: 45 }); await wait(page, 600);
  await page.getByRole('button', { name: 'Send reply' }).evaluate((e) => e.click()); await wait(page, 3500);
  await caption('5. End the call and get a coaching report: score, skills and what to practise next');
  await page.getByRole('button', { name: 'End call and score' }).evaluate((e) => e.click()); await wait(page, 5000);
  await page.mouse.wheel(0, 500); await wait(page, 4000);
  await caption('Each skill comes with the evidence from your call, and every call is saved on this device');
  await page.mouse.wheel(0, 600); await wait(page, 4000);
  const tab = async (id, cap, ms) => { await caption(cap); await page.locator('#ssai-tab-' + id).evaluate((e) => e.click()); await wait(page, ms); };
  await tab('academy', '6. Academy: 22 short lessons with exercises and knowledge checks', 5000);
  await tab('library', '7. Library: drill one objection at a time, by industry', 4000);
  await caption('7b. Sales scenarios: 56 situations, including the SmartVideo Sales Playbook with 14 priced offers');
  await page.locator('[role="tab"]').filter({ hasText: /Sales scenarios \(56\)/ }).first().evaluate((e) => e.click()); await wait(page, 3000);
  const offer = page.locator('[data-scenario-id="sv-complete-package"]');
  await offer.evaluate((e) => e.scrollIntoView({ block: 'center' })); await wait(page, 4500);
  await caption('Choose an offer, an industry and a deal size, then press Practise');
  await offer.getByRole('button', { name: /Practi[sc]e/i }).evaluate((e) => e.click()); await wait(page, 4000);
  await page.getByRole('button', { name: 'Start call' }).evaluate((e) => e.click()); await wait(page, 3500);
  await caption('The briefing and the price follow the offer. Talk about expected results, never guaranteed ones');
  const box2 = page.locator('#smartsales-reply'); await box2.waitFor({ timeout: 20000 });
  await box2.pressSequentially('Thanks for taking my call. What is going on with new patients right now?', { delay: 45 }); await wait(page, 600);
  await page.getByRole('button', { name: 'Send reply' }).evaluate((e) => e.click()); await wait(page, 3500);
  await page.getByRole('button', { name: 'End call and score' }).evaluate((e) => e.click()); await wait(page, 4000);
  await caption('The debrief ends with a recommended closing strategy for that offer');
  const see = page.getByRole('button', { name: 'See my coaching report' }); if (await see.isVisible().catch(() => false)) await see.evaluate((e) => e.click());
  await page.getByTestId('recommended-close').evaluate((e) => e.scrollIntoView({ block: 'center' })).catch(() => {}); await wait(page, 5000);
  await tab('dashboard', '8. Progress: your history, trend, personal best and the exercises to do next', 5500);
  await tab('practice', 'Advanced AI: live AI customers and a graded call, using your own OpenAI key', 4500);
  const total = (Date.now() - t0) / 1000;
  const v = page.video(); await ctx.close(); await b.close();
  const dest = path.join(OUT, 'smartsales.webm'); await v.saveAs(dest).catch(() => fs.copyFileSync(path.join(tmp, fs.readdirSync(tmp)[0]), dest));
  fs.writeFileSync(path.join(OUT, 'captions.json'), JSON.stringify({ total, caps }, null, 1));
  fs.rmSync(tmp, { recursive: true, force: true }); console.log('saved', dest, Math.round(fs.statSync(dest).size / 1024) + ' KB', Math.round(total) + 's'); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
