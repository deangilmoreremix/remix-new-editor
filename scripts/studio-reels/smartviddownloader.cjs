// SmartVid Downloader reel and loop from the live app. Usage: node smartviddownloader.cjs <outdir> [loop]
// Fetch only reads the video's details. Nothing is downloaded or transcribed.
const { capture } = require('../../remotion-composer/studio-kit/capture.cjs');

const VIDEO = 'https://www.youtube.com/watch?v=aqz-KE-bpKQ'; // Big Buck Bunny, Blender's open film
const out = process.argv[2];
const loop = process.argv[3] === 'loop';

capture({ out, title: 'SmartVid Downloader', tagline: 'Paste a link, pick a format, save the video or audio', path: '/#/media-hub' }, async ({ page, step }) => {
  const wait = (ms) => page.waitForTimeout(ms);
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.addStyleTag({ content: '[class*="studio-tip"]{display:none!important}' });
  const open = page.getByRole('button', { name: 'Open downloader' });
  await open.click();

  let app;
  for (let i = 0; i < 90 && !app; i++) { await wait(2000); app = page.frames().find((f) => f.url().includes('/vidbee/')); }
  const addUrl = app.getByRole('button', { name: 'Add URL' });
  await addUrl.waitFor({ timeout: 120000 });
  await wait(4000);
  // The downloader is shared by every account: never record someone else's history.
  if (!(await app.getByText('No items found').isVisible())) throw new Error('the download list is not empty');
  await step('Click Add URL', addUrl);
  await addUrl.click(); await wait(2000);

  const link = app.locator('textarea:visible').first();
  await link.fill(VIDEO); await wait(1500);
  await step('Paste your video link', link);
  const fetch = app.getByRole('button', { name: 'Fetch', exact: true });
  if (!loop) await step('Press Fetch', fetch);
  await fetch.click();

  const download = app.getByRole('button', { name: 'Download Video' });
  await download.waitFor({ timeout: 90000 });
  await wait(5000);
  if (!loop) await step('Pick Video or Audio', app.getByRole('tab', { name: 'Audio' }).locator('xpath=..'));
  const hd = app.getByText('1080p', { exact: true }).first();
  await hd.click(); await wait(1500);
  await step('Choose the quality', hd.locator('xpath=ancestor::*[contains(., "MB")][1]'));
  await step('Press Download Video', download);
});
