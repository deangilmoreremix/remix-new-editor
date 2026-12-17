// Screenshot set (host tool): every main screen of the running app in dark and light, for docs/media-hub-screenshots.
// usage: PLAYWRIGHT_MODULE=<path> node capture-set.cjs <app url ending in /vidbee/> <out dir> [prefix]
// Needs the demo data (demo.sh). Titles, people and text in the captures are invented demo data.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const APP = process.argv[2];
const OUT = process.argv[3];
const PAGES = [
  ['home', '#/', null],
  ['transcript', '#/downloads/download_demo_interview/transcript', 'Maya Chen'],
  ['subscribe', '#/subscriptions', 'Northwind'],
  ['chat', '#/chat', null],
  ['settings', '#/settings', null],
  ['about', '#/about', null]
];
(async () => {
  const b = await chromium.launch();
  const errors = [];
  for (const theme of ['dark', 'light']) {
    const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(e.message.slice(0, 120)));
    for (const [name, hash, wait] of PAGES) {
      await page.goto(`${APP}?theme=${theme}${hash}`, { waitUntil: 'networkidle' });
      await page.reload({ waitUntil: 'networkidle' });
      if (wait) await page.getByText(wait).first().waitFor({ timeout: 20000 }).catch(() => {});
      await page.waitForTimeout(2500);
      // The demo machine's default download folder is named after the upstream product; show a neutral path instead (screenshot only).
      await page.evaluate(() => document.querySelectorAll('input').forEach((i) => { if (/VidBee/.test(i.value)) i.value = '/downloads'; }));
      await page.screenshot({ path: `${OUT}/${theme}-${name}.png` });
      console.log('captured', theme, name);
    }
    await ctx.close();
  }
  console.log('errors:', errors.length ? errors.join(' | ') : 'none');
  await b.close();
})().catch((e) => { console.error('FAIL', e.message.slice(0, 300)); process.exit(1); });
