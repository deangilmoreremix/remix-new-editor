// Step-by-step reel for SmartWarmupAI (#/smartwarmupai), on its recorded sample workspace (?swai_demo=1: nothing is
// saved or sent). Usage: GUIDE_STORAGE_STATE=... NODE_PATH=$(npm root -g) node scripts/studio-reels/smartwarmupai.cjs <outdir>
const { capture } = require('../../remotion-composer/studio-kit/capture.cjs');

capture({ out: process.argv[2], title: 'SmartWarmupAI', tagline: 'Warm up mailboxes, send sequences, handle replies. Shown with sample data.', path: '/#/smartwarmupai' }, async ({ page, step }) => {
  const sel = 'iframe[src*="smartwarmupai-app"]';
  // The studio shows the sample screens first and then moves a signed-in buyer to live data. Answer that move with the
  // sample screens again, so no frame ever shows or changes the account.
  await page.addInitScript(() => {
    if (location.pathname.startsWith('/smartwarmupai-app/') && location.search.includes('swai_demo=0')) {
      location.replace(location.href.replace('swai_demo=0', 'swai_demo=1'));
    }
  });
  await page.reload({ waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForTimeout(20000);
  const app = page.frameLocator(sel).first();
  const settle = async (ms = 4000) => { await page.mouse.move(900, 715); await page.waitForTimeout(ms); };
  const nav = async (name) => {
    try { await app.getByRole('link', { name }).first().click({ timeout: 8000 }); } catch (e) {
      await page.screenshot({ path: process.argv[2] + '-fail.png' }); throw e;
    }
    await settle();
  };
  const add = app.getByRole('button', { name: 'Add account' }).first();
  await add.waitFor({ timeout: 30000 }).catch(async (e) => { await page.screenshot({ path: process.argv[2] + '-fail.png' }); console.log(page.frames().map((f) => f.url())); throw e; });
  await settle(6000);
  await page.addStyleTag({ content: '#studio-tip-card { display: none !important; }' }); // hover card over the dashboard
  const hideAsk = () => page.evaluate(() => [...document.querySelectorAll('button')].filter((b) => /Ask SmartVideo/.test(b.textContent)).forEach((b) => { b.style.display = 'none'; }));
  await hideAsk(); // the floating chat button covers buttons in the dashboard

  const later = app.getByRole('button', { name: 'Not now' });
  if (await later.isVisible().catch(() => false)) { await later.click(); await settle(1000); }
  await step('Open SmartWarmupAI', app.getByRole('link', { name: /^Accounts/ }));

  await add.click(); await settle(2500);
  await step('Add your mailbox', app.getByText('Other (SMTP / IMAP)').locator('xpath=ancestor::button[1]'));

  await page.keyboard.press('Escape'); await settle(1500);
  await app.getByText('elena.voss@sunrise.test').first().click(); await settle(2500);
  const tab = app.getByRole('button', { name: 'Warmup', exact: true }).last();
  await tab.click(); await settle(3000);
  await step('Set up warmup', tab);

  await page.mouse.click(200, 400); await settle(2000); // the backdrop closes the mailbox drawer
  await nav(/^Contacts/);
  const neu = app.getByRole('button', { name: 'New contact' }).first();
  await neu.click(); await settle(2500);
  await step('Add your contacts', app.getByPlaceholder(/@/).first());

  await app.getByRole('button', { name: 'Cancel' }).first().click(); await settle(1500);

  await nav(/^Campaigns/);
  await app.getByRole('button', { name: 'New campaign' }).first().click(); await settle(3000);
  await step('Build a campaign', app.getByText('Who should get it?').first());

  // Close the wizard before using the menu again.
  await page.keyboard.press('Escape'); await settle(2000);
  await nav(/^Inbox/);
  await app.getByText('Re: Quick question about Northwind').first().click(); await settle(3000);
  await step('Answer replies', app.getByText('Re: Quick question about Northwind').first());

  await nav(/^Deliverability/);
  await step('Check deliverability', app.getByText('Deliverability score').first().locator('xpath=ancestor::div[2]'));

  await nav(/^Analytics/);
  // The "Reply rate" tile. The page also keeps an off-screen copy for "Share image", so take the on-screen one.
  const tiles = app.locator('div').filter({ hasText: /^Reply rate\s*[\d.]+%[^%]*$/ });
  let replyRate;
  for (const t of await tiles.all()) {
    const box = await t.boundingBox();
    if (box && box.x > 0 && box.height > 50) { replyRate = t; break; }
  }
  await step('Track your results', replyRate);
});
