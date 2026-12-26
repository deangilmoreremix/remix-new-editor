// Screenshots of a studio on the live app, signed in as the QA account. Usage from a per-studio script:
//   const { capture } = require('<repo>/remotion-composer/studio-kit/capture.cjs');
//   await capture({ out, title, tagline, path: '/#/route' }, async ({ page, step }) => { await step('Open the studio'); await step('Pick X', page.locator(..)); });
// Writes <out>/sN.png and <out>/spec.json. Run with NODE_PATH=$(npm root -g). Needs GUIDE_STORAGE_STATE.
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

async function dismiss(page) {
  for (const name of [/don't show tours again/i, /skip for now|maybe later|not now|got it|dismiss/i]) {
    const b = page.getByRole('button', { name }).first();
    if (await b.isVisible().catch(() => false)) await b.click().catch(() => {});
  }
}

async function capture({ out, title, tagline, path: route }, run) {
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH || '/opt/pw-browsers/chromium' });
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1.5, storageState: process.env.GUIDE_STORAGE_STATE });
  const page = await context.newPage();
  await page.goto(new URL(route, 'https://smartvid.app/').href, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForTimeout(8000);
  await dismiss(page);
  const steps = [];
  const step = async (label, locator) => {
    await dismiss(page);
    let box = null;
    if (locator) {
      const el = locator.first();
      await el.scrollIntoViewIfNeeded({ timeout: 15000 });
      await page.waitForTimeout(600);
      const b = await el.boundingBox();
      if (!b) throw new Error(`no box for step "${label}"`);
      const x = Math.max(0, b.x), y = Math.max(0, b.y);
      box = { x, y, w: Math.min(1280 - x, b.width), h: Math.min(720 - y, b.height) };
    }
    const image = `s${steps.length + 1}.png`;
    await page.screenshot({ path: path.join(out, image) });
    steps.push({ label, image, box });
    console.log('step', steps.length, label, box ? JSON.stringify(box) : '');
  };
  try {
    await run({ page, step });
  } finally {
    fs.writeFileSync(path.join(out, 'spec.json'), JSON.stringify({ title, tagline, steps }, null, 2));
    await browser.close();
  }
}

module.exports = { capture };
