// Website Builder reel/loop screenshots. Usage: node website-builder.cjs <outdir>  (a dir ending in "-loop" takes 4 steps).
const { capture } = require('../../remotion-composer/studio-kit/capture.cjs');

const out = process.argv[2];
const loop = /-loop\/?$/.test(out);

capture({ out, title: 'Website Builder', tagline: 'Describe a site. Build it with your own AI key.', path: '/#/website-builder' }, async ({ page, step }) => {
  let f;
  const nav = (name) => f.getByRole('button', { name, exact: true });
  // Hide the account email and the floating help button in every frame before it is shot.
  const tidy = async () => {
    await page.evaluate(() => {
      for (const b of document.querySelectorAll('button, a')) if (b.textContent.trim() === 'Ask SmartVideo') b.style.visibility = 'hidden';
    });
    await f.evaluate(() => {
      const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      for (let n; (n = w.nextNode());) if (/\S@\S/.test(n.nodeValue)) n.nodeValue = 'qa@example.com';
    });
  };
  // Headless Chromium paints the scaled template previews only two thirds of the way at 1.5x, so shoot those at 1x.
  const oneX = async () => {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
    await page.waitForTimeout(4000);
  };
  const shot = async (label, locator) => { await page.waitForTimeout(1500); await tidy(); await step(label, locator); };
  const open = async () => {
    await page.waitForTimeout(12000);
    f = page.frames().find((x) => x.url().includes('openthorn'));
    if (!f) throw new Error('builder frame did not load');
    await f.locator('textarea').or(f.getByRole('heading', { name: 'No providers configured' })).first().waitFor({ timeout: 60000 });
  };
  const home = async () => { await page.reload(); await open(); await nav('Home').click(); await f.locator('textarea').waitFor(); };

  await open();
  if (!loop) await shot('Open Website Builder', f.getByRole('heading', { name: /What do you want to build/ }));
  await nav('Providers').click();
  await f.getByRole('heading', { name: 'No providers configured' }).waitFor();
  if (!loop) await shot('Open Providers', nav('Providers'));
  await f.getByRole('button', { name: 'or choose another provider' }).click();
  await f.getByRole('heading', { name: 'Choose a provider' }).waitFor();
  await shot('Pick your AI provider', f.getByRole('button', { name: /Google Gemini/i }).last());

  await home();
  await f.locator('textarea').fill('A one-page site for Harbor Lane Bakery: menu, opening hours and a contact form. Warm, simple style.');
  await shot('Describe your website', f.locator('textarea'));
  if (!loop) {
    // The model button is the icon next to Upload files.
    await shot('Choose your model', f.locator('button[aria-label="Upload files"], button[title="Upload files"]').first().locator('xpath=following::button[1]'));
  }
  await f.locator('button:has-text("Medium")').first().click();
  await shot('Set the thinking level', f.locator('button:has-text("Extra High")').locator('xpath=..'));
  await page.keyboard.press('Escape');

  await home();
  await oneX();
  await nav('Templates').click();
  await f.getByRole('heading', { name: 'Start from a template' }).waitFor();
  await page.waitForTimeout(5000);
  if (!loop) await shot('Or start from a template', nav('Templates'));
  await oneX();
  await f.getByRole('button', { name: 'Preview' }).first().click();
  const use = f.getByRole('button', { name: /Use this template/i });
  await use.waitFor();
  await page.waitForTimeout(6000);
  await shot('Preview it, then use it', use);
});
