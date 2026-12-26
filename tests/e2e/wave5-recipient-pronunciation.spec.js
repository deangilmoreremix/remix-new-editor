// Task 07: a pronunciation kept for ONE recipient is heard in that recipient's video, and not in anyone else's.
// Real app: Smart Speech window > Pronunciation dictionary > "One recipient" > This business; the personalized line is voiced for that contact
// (recipient layer applied) and for the fallback (it is not); the video is rendered and the audio of the MP4 is transcribed by Whisper.
// APP=http://127.0.0.1:3223
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { newAppContext, watchNetwork, watchPage, openPersonalizationModal, goToStep3, renderFromStep3, verifyMp4, warmDevServer } from './smart-speech-helpers.js';

const APP = process.env.APP || 'http://127.0.0.1:3223';
const OUT = process.env.SS_OUT || path.join(process.cwd(), 'docs/evidence/smart-speech/wave5-recipient-pronunciation');
test.setTimeout(40 * 60 * 1000);

test('recipient pronunciation: the recipient hears "win", the fallback keeps "Nguyen"', async ({ browser }) => {
  fs.mkdirSync(OUT, { recursive: true });
  const log = []; const note = (k, v) => { log.push({ k, v }); console.log('[w5r]', k, typeof v === 'string' ? v : JSON.stringify(v)?.slice(0, 300) ?? ''); };
  const ctx = await newAppContext(browser);
  await warmDevServer(ctx, APP);
  const net = watchNetwork(ctx);
  const page = await ctx.newPage();
  watchPage(page, note);
  const root = await openPersonalizationModal(page, APP, note);
  await root.locator('#guided-business-name-step1').fill('Nguyen Dental');
  await goToStep3(page, root);
  await root.locator('[data-testid="free-content-toggle"]').click();
  await root.locator('[data-testid="fc-script"]').fill('Welcome to {{companyName}}. Book your visit today.');
  await root.locator('[data-testid="fc-speak-script"]').click();
  const modal = page.locator('.speech-modal');
  await modal.waitFor({ timeout: 30000 });
  await modal.locator('[data-provider="piper"]').click();
  await modal.locator('[data-k="voice"]').selectOption('en_US-ryan-medium');
  await modal.locator('[data-k="text"]').fill('Welcome to {{companyName}}. Book your visit today.');
  await modal.locator('[data-k="fallback"]').fill('Welcome to Nguyen Dental. Book your visit today.');

  // the entry, through the window's own dictionary: kept for one recipient (this business)
  await modal.locator('[data-act="dict-toggle"]').click();
  await modal.locator('[data-dict-scope]').selectOption('recipient');
  const contactOptions = await modal.locator('[data-dict-recipient] option').allTextContents();
  note('recipients offered', contactOptions);
  await modal.locator('[data-dict-recipient]').selectOption({ index: 1 });
  await modal.locator('[data-dict-draft]').fill('Nguyen = win');
  await modal.locator('[data-act="dict-save"]').click();
  const saved = await modal.locator('[data-dict] li').allInnerTexts();
  note('entries', saved);
  expect(saved.join(' ')).toMatch(/Nguyen\s*→\s*win/);
  expect(saved.join(' ')).toMatch(/this recipient/);
  await page.screenshot({ path: path.join(OUT, '1-recipient-entry.png') });

  // voice the line for the contact (the recipient layer applies) and add it
  await modal.locator('[data-act="add"]').click();
  await modal.locator('[data-act="voice-all"]').waitFor({ timeout: 60000 });
  await page.screenshot({ path: path.join(OUT, '2-contacts-step.png') });
  await modal.locator('[data-act="voice-all"]').click();
  for (let i = 0; i < 4500; i++) {
    if (!(await modal.count())) break;
    const errs = await modal.locator('.speech-modal__errors li:not(.is-busy)').allTextContents().catch(() => []);
    if (errs.length) throw new Error('window reported ' + errs.join(' | '));
    await page.waitForTimeout(400);
  }
  note('added to the audio mix');

  // the rendered video carries the recipient's version
  const file = path.join(OUT, 'recipient-nguyen.mp4');
  const r = await renderFromStep3(page, root, file, note, OUT);
  await r.approveAndRender();
  const v = verifyMp4(file, OUT, 'Welcome to win Dental. Book your visit today.', 'recipient', note, ['win', 'dental', 'book']);
  const said = JSON.stringify(v.whisper).toLowerCase();
  note('transcript', said.slice(0, 300));
  expect(said, 'the recipient hears the spelling written for them').toContain('win');
  expect(said, 'the recipient does not hear the unadjusted name').not.toContain('nguyen');
  expect(net.paid, 'no paid host was contacted').toEqual([]);
  fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify({ entries: saved, transcript: v.whisper, paid: net.paid, log }, null, 2));
});
