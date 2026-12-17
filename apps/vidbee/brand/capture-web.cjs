// Screenshots of the web edition (host tool): the pages that need no downloaded media, as SmartVid embeds it (?brand=remix).
// usage: PLAYWRIGHT_MODULE=<path> node brand/capture-web.cjs <web url ending in /vidbee/> <out dir>
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const APP = process.argv[2];
const OUT = process.argv[3];
const PAGES = [['home', ''], ['transcripts', 'transcripts'], ['subscribe', 'subscriptions'], ['tools', 'tools'], ['guide', 'guide'], ['settings', 'settings'], ['about', 'about']];
(async () => {
  const b = await chromium.launch();
  const errors = [];
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 120)));
  for (const [name, route] of PAGES) {
    await page.goto(`${APP}${route}?brand=remix`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(1500);
    await page.evaluate(() => document.querySelectorAll('input').forEach((i) => { if (/VidBee/.test(i.value)) i.value = '/downloads'; }));
    await page.evaluate(() => document.querySelectorAll('p').forEach((p) => { if (/^(Download|Data) directory|^SQLite database/.test(p.textContent)) p.parentElement.style.display = 'none'; }));
    await page.screenshot({ path: `${OUT}/web-${name}.png` });
    console.log('captured', name);
  }
  console.log('errors:', errors.length ? errors.join(' | ') : 'none');
  await b.close();
})().catch((e) => { console.error('FAIL', e.message.slice(0, 300)); process.exit(1); });
