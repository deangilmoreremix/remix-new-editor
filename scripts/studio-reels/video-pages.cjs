// Video Pages reel and loop from the live app. Usage: node video-pages.cjs <outdir> [loop]
// Stops before "Save as my page": nothing is saved, published or generated.
const { capture } = require('../../remotion-composer/studio-kit/capture.cjs');

const VIDEO = 'https://smartvid.app/landing/library-clips/lower-third-bild.mp4';
const out = process.argv[2];
const loop = process.argv[3] === 'loop';

capture({ out, title: 'Video Pages', tagline: 'Turn a video into a landing page with a lead form', path: '/#/library' }, async ({ page, step }) => {
  const wait = (ms) => page.waitForTimeout(ms);
  const keys = page.locator('[data-api-keys-modal]');
  if (await keys.count()) await keys.getByRole('button', { name: '×' }).click();
  // Keep the signed-in account's email address out of every frame.
  await page.evaluate(() => {
    const mask = () => {
      const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      for (let n = walk.nextNode(); n; n = walk.nextNode()) if (/[\w.+-]+@[\w-]+(\.|…)/.test(n.nodeValue)) n.nodeValue = 'Demo account';
    };
    mask();
    new MutationObserver(mask).observe(document.body, { childList: true, subtree: true, characterData: true });
  });
  await wait(1000);

  const myPages = page.getByTestId('library-video-pages');
  if (!loop) await step('Open My Video Pages', myPages);
  await myPages.click(); await wait(5000);
  const newPage = page.getByRole('button', { name: '+ New page' });
  if (!loop) await step('Press + New page', newPage);
  await newPage.click(); await wait(8000);

  const picker = page.locator('[data-landing-picker]');
  await picker.getByRole('button', { name: 'Choose a video' }).click(); await wait(4000);
  const link = picker.getByLabel('Video link');
  await link.fill(VIDEO); await wait(500);
  await step('Add your video', link);
  await picker.getByRole('button', { name: 'Use link' }).click(); await wait(3000);
  await picker.getByRole('button', { name: 'Local business', exact: true }).click(); await wait(7000);
  const card = picker.locator('[data-template="editable-local"]');
  await step('Pick a page design', card);
  await card.click(); await wait(14000);

  const editor = picker.locator('[data-editor-host]');
  const preview = page.frameLocator('[data-editor-host] iframe');
  await preview.getByText('Send friendly, personalized').click({ force: true }); await wait(3000);
  const fields = editor.locator('input:visible, textarea:visible');
  const byValue = async (start) => {
    const i = await fields.evaluateAll((all, s) => all.findIndex((x) => String(x.value).startsWith(s)), start);
    if (i < 0) throw new Error(`no field starting "${start}"`);
    return fields.nth(i);
  };
  const kicker = await byValue('Personalized Videos that');
  const headline = await byValue('Get More Leads');
  const body = await byValue('Send friendly, personalized');
  await kicker.fill('Seoul street food that');
  await body.fill('Fresh Korean street food, cooked to order. Watch our short video, then ask about catering your next event.');
  await headline.fill('Brings Your Team\nto the [[Lunch Table]]');
  await wait(3000);
  // Typing shifts the editor frame and the preview. Scroll only the settings panel to the field and put the rest back to the top.
  const settle = async (field) => {
    await field.evaluate((f) => {
      let panel = f.parentElement;
      while (panel && !(panel.scrollHeight > panel.clientHeight + 20 && /auto|scroll/.test(getComputedStyle(panel).overflowY))) panel = panel.parentElement;
      for (const n of document.querySelectorAll('[data-landing-picker] *')) if (n.scrollTop && n !== panel) n.scrollTop = 0;
      if (panel) panel.scrollTop += f.getBoundingClientRect().top - 440;
    });
    await preview.locator('body').evaluate(() => {
      window.scrollTo(0, 0);
      for (const n of document.querySelectorAll('*')) if (n.scrollTop) n.scrollTop = 0;
    });
    await wait(1500);
  };
  await settle(headline);
  await step('Write your headline', headline);

  const formTitle = await byValue('Get a Personalized Demo');
  const formText = await byValue('See how personalized video');
  const button = await byValue('Get My Demo');
  await formTitle.fill('Ask About Catering');
  await formText.fill('Tell us the date and how many people.');
  await button.fill('Send My Request');
  await wait(3000);
  await settle(formTitle);
  if (!loop) await step('Set up the lead form', formTitle);
  await step('Save it as your page', picker.getByRole('button', { name: 'Save as my page' }));
});
