// Video Analytics & Retarget reel and loop from the live app. Usage: node video-analytics-retarget.cjs <outdir> [loop]
// Fills the publish form but never presses "Publish with Retarget": nothing is uploaded, saved or published.
const { capture } = require('../../remotion-composer/studio-kit/capture.cjs');

const out = process.argv[2];
const loop = process.argv[3] === 'loop';

capture({ out, title: 'Video Analytics & Retarget', tagline: 'See what viewers watched and what to follow up on', path: '/#/timeline' }, async ({ page, step }) => {
  const wait = (ms) => page.waitForTimeout(ms);
  await wait(4000);
  const keys = page.locator('[data-api-keys-modal]');
  if (await keys.count()) await keys.getByRole('button', { name: '×' }).click().catch(() => {});
  await wait(1500);

  if (!loop) await step('Open the Timeline Editor');
  const tab = page.getByRole('tab', { name: 'Published & analytics' });
  await step('Published & analytics', tab);
  await tab.click(); await wait(6000);
  const add = page.getByRole('button', { name: 'Add a video from elsewhere' });
  await step('Add your video', add);
  await add.click(); await wait(3000);

  const title = page.getByPlaceholder('Spring promo');
  await title.fill('Rivertown Roofing spring offer');
  if (!loop) await step('Name your video', title);
  const link = page.getByPlaceholder('https://example.com/video.mp4');
  await link.fill('https://example.com/rivertown-spring.mp4');
  if (!loop) await step('Paste a video link', link);
  const sections = page.locator('textarea:visible').first();
  await sections.fill('0:00 Intro\n0:20 Roof repair\n0:45 Pricing\n1:10 Book a visit');
  await step('List sections by time', sections);
  await step('Publish with Retarget', page.getByRole('button', { name: 'Publish with Retarget' }));
});
