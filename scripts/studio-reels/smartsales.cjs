// Loop screenshots for SmartSales AI: a Free Practice call (scripted customer, runs in the browser, no AI request).
//   NODE_PATH=$(npm root -g) node scripts/studio-reels/smartsales.cjs <out dir>
const { capture } = require('../../remotion-composer/studio-kit/capture.cjs');

const REPLIES = [
  'I understand, that makes sense. What are you doing today to win new patients, and what is your biggest challenge?',
  'I hear you. Help me understand, why is cost the worry right now?',
  'That makes sense. Who else is involved when you decide on something like this?',
  'That means you could book more patients without spending more on ads. Does that sound fair?',
  'We can start with a small pilot and no contract, so you see proof of more patients first.',
  "Can we book a 15 minute call on Thursday morning? I'll send a calendar invite and follow up.",
];

capture({ out: process.argv[2], title: 'SmartSales AI', tagline: 'Rehearse the sales call first', path: '/#/smartsales' }, async ({ page, step }) => {
  const start = page.getByRole('button', { name: 'Start call' });
  await start.waitFor({ timeout: 60000 });
  // The floating help button sits on top of the call buttons.
  await page.evaluate(() => [...document.querySelectorAll('button')].filter((n) => /Ask SmartVideo/.test(n.textContent)).forEach((n) => { n.style.display = 'none'; }));
  // Drop focus and hover so no help tooltip is in the picture.
  const settle = async () => { await page.evaluate(() => document.activeElement?.blur()); await page.mouse.move(1270, 10); await page.waitForTimeout(1200); };
  await step('Choose your buyer', page.locator('#fp-industry'));
  await start.evaluate((e) => e.scrollIntoView({ block: 'center' }));
  await settle();
  await step('Start the call', start);
  await start.click();
  const box = page.locator('#smartsales-reply');
  await box.waitFor({ timeout: 30000 });
  await page.waitForTimeout(2500);
  const send = async (text) => { await box.fill(text); await page.getByRole('button', { name: 'Send reply' }).click(); await page.waitForTimeout(4000); };
  await box.fill(REPLIES[0]);
  await box.evaluate((e) => e.scrollIntoView({ block: 'center' }));
  await settle();
  await step('Reply in your words', box);
  for (const line of REPLIES) await send(line);
  // A booked call closes itself and offers the report.
  await page.getByRole('button', { name: 'See my coaching report' }).click();
  await page.waitForTimeout(5000);
  await settle();
  await step('Get your coaching score');
}).catch((e) => { console.error(e); process.exit(1); });
