// Screenshots for the Personalizer reel. node scripts/studio-reels/personalizer.cjs <outDir> (NODE_PATH, GUIDE_STORAGE_STATE).
const { capture } = require('../../remotion-composer/studio-kit/capture.cjs');

capture(
  { out: process.argv[2], title: 'Personalizer', tagline: 'One video, made for each business', path: '/#/video' },
  async ({ page, step }) => {
    const wait = (ms) => page.waitForTimeout(ms);
    // The API-key pop-up can open late; close it before every screenshot.
    const clear = () => page.evaluate(() => document.querySelector('[data-api-keys-modal]')?.remove());
    const shot = async (label, loc) => { await page.addStyleTag({ content: '.studio-tip,[role="tooltip"]{display:none!important}' }); await clear(); await step(label, loc); };
    const m = page.locator('[data-pz-modal]').first();
    const tab = (name) => m.locator(`[data-help="${name}"]`);
    // Put a control near the middle of the window so the highlight has context around it.
    const center = async (loc) => { await loc.first().evaluate((e) => e.scrollIntoView({ block: 'center' })); await wait(1200); };

    await wait(4000);
    await clear();
    await page.locator('#v-contact-btn').click();
    await m.waitFor({ timeout: 60000 });
    await wait(8000);
    const name = m.getByPlaceholder('Your business name');
    await name.fill('Harbor Street Bakery');
    await center(name);
    await shot('Find your business', name);

    await tab('your video').click();
    await wait(3000);
    await m.locator('button', { hasText: 'AI Demos' }).first().click();
    const use = m.locator('[data-testid^="recommended-use-"]').first();
    await use.waitFor({ timeout: 60000 });
    await center(use);
    await wait(5000);
    await shot('Choose your video', use);
    await use.click();
    await wait(8000);
    await m.locator('button', { hasText: 'Your video' }).nth(1).click();
    const check = m.locator('button', { hasText: /analyze video/i }).first();
    await check.waitFor({ timeout: 60000 });
    await center(check);
    await check.click();
    await wait(30000);
    const card = m.getByRole('heading', { name: /check my video/i }).locator('..');
    await card.evaluate((e) => e.scrollIntoView({ block: 'start' }));
    await wait(1500);
    console.log(await card.innerText());
    await shot('Check the video', card.getByRole('button', { name: /check again/i }));

    await tab('personalize').click();
    await wait(5000);
    const details = m.getByRole('heading', { name: /your details/i });
    await details.evaluate((e) => e.scrollIntoView({ block: 'start' }));
    await wait(1500);
    await m.getByPlaceholder(/book a free quote/i).fill('Order your loaf today');
    await m.getByPlaceholder(/short line about/i).fill('Fresh bread, baked every morning');
    await wait(2000);
    await shot('Personalize the details', m.getByPlaceholder(/book a free quote/i));
    const captions = m.locator('[data-testid="step3-captions"]');
    await center(captions);
    await shot('Add free captions', captions.locator('[data-testid="captions-open-studio"]'));

    await tab('preview and approve').click();
    await wait(10000);
    const shape = m.locator('select').filter({ has: page.locator('option', { hasText: '9:16' }) }).first();
    await shape.selectOption({ label: '16:9' });
    await wait(5000);
    await center(shape);
    await shot('Pick the video shape', shape);
    const player = m.locator('[data-testid="editor-live-player"]');
    await center(player);
    await m.locator('[data-testid="editor-play"]').click();
    await wait(2500);
    await shot('Watch the preview', player);
    const approve = m.locator('button', { hasText: /approve this personalization/i });
    await center(approve);
    await shot('Approve when happy', approve);
  },
).catch((e) => { console.error(e.message); process.exit(1); });
