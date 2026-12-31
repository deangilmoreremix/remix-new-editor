// tests/e2e/smart-speech-extra-run2-qa-service.spec.js
//
// QA-005 (service spoken): the same style as smart-speech-extra-Z2-qa-failing-cases.spec.js, in the REAL Timeline Editor, nothing mocked. One real Smart Speech
// line (Piper) is added to a real uploaded video; the contacts are saved in the app's own contact store and each is selected in turn:
//   good     service "Massage" (the line says it)                      -> the quality check does not report the service
//   missing  service "Facial" (the line never says it)                    -> a warning that names the service
//   none     no service on the contact                                         -> nothing about a service is reported
// Each case is read twice: the text check (project details against overlays / script / captions), then, after the real "Listen and check" (Whisper reads the
// audio of the narration), the heard check: the service the contact has is or is not said in the AUDIO.
//   APP=http://127.0.0.1:3631 SS_LOCK_POLL_MS=1000 npx playwright test --config=playwright.smart-speech.config.js tests/e2e/smart-speech-extra-run2-qa-service.spec.js
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { disableTours, watchNetwork, makeTestVideo, warmDevServer, expectNoPaid } from './smart-speech-helpers.js';
import { withBrowserLock } from '../../scripts/speech-live/browserLock.mjs';

const APP = process.env.APP || 'http://127.0.0.1:3100';
const OUT = process.env.SS_OUT || path.join(process.cwd(), 'docs/evidence/smart-speech/run2/qa-service');
const LINE = 'Hi Sarah, welcome to Green Spa. Our massage is gentle and quick. Schedule your appointment today.';
test.setTimeout(60 * 60 * 1000);

const rows = (loc) => loc.evaluateAll((els) => els.map((e) => ({ id: e.getAttribute('data-testid').replace(/^tqa-(pass-)?/, ''), status: e.getAttribute('data-status') || (/^tqa-pass-/.test(e.getAttribute('data-testid')) ? 'pass' : null), text: (e.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 300) })));

const CONTACTS = {
  good: { id: 'qa-svc-good', first: 'Sarah', business: 'Green Spa', service: 'Massage' },
  missing: { id: 'qa-svc-missing', first: 'Sarah', business: 'Green Spa', service: 'Facial' },
  none: { id: 'qa-svc-none', first: 'Sarah', business: 'Green Spa', service: '' },
};

test('QA-005: the service of the contact is checked against what the audio says; a missing service is a warning', async ({ browser }) => {
  fs.mkdirSync(OUT, { recursive: true });
  const log = []; const note = (k, v) => { log.push({ t: new Date().toISOString(), k, v }); console.log('[run2-qa]', k, typeof v === 'string' ? v : JSON.stringify(v) ?? ''); };
  const source = makeTestVideo(OUT);
  await withBrowserLock('run2-qa-service', async () => {
    const ctx = await browser.newContext({ viewport: { width: 1500, height: 1000 }, acceptDownloads: true });
    await disableTours(ctx); await warmDevServer(ctx, APP);
    const net = watchNetwork(ctx);
    const page = await ctx.newPage();
    page.on('dialog', (d) => { note('dialog', d.message().slice(0, 160)); d.accept().catch(() => {}); });
    page.on('pageerror', (e) => note('pageerror', String(e).slice(0, 200)));
    await page.goto(`${APP}/?dev#/timeline`, { waitUntil: 'domcontentloaded' });
    const skip = page.getByRole('button', { name: 'Skip for now' });
    await skip.waitFor({ timeout: 8000 }).then(() => skip.click()).catch(() => {});
    await page.evaluate(() => document.querySelectorAll('div.fixed.inset-0').forEach((e) => { if (/API keys/.test(e.innerText)) e.remove(); })).catch(() => {});
    const editTab = page.locator('.top-nav__tab', { hasText: /^\s*EDIT\s*$/i });
    const newProject = page.getByRole('button', { name: 'New Project', exact: true });
    await Promise.race([editTab.waitFor({ timeout: 90000 }), newProject.waitFor({ timeout: 90000 })]).catch(() => {});
    if (!(await editTab.isVisible().catch(() => false))) {
      await newProject.click();
      const nameBox = page.getByRole('textbox').first();
      if (await nameBox.isVisible({ timeout: 3000 }).catch(() => false)) await nameBox.fill('QA failing cases');
      const create = page.getByRole('button', { name: /^(create|start|ok|continue)/i }).first();
      if (await create.isVisible({ timeout: 3000 }).catch(() => false)) await create.click();
    }
    await editTab.click({ timeout: 120000 });
    await page.locator('[data-testid="overlay-lane"]').waitFor({ timeout: 60000 });
    const chooser = page.waitForEvent('filechooser', { timeout: 30000 });
    await page.getByText('Add your video', { exact: true }).first().click();
    await (await chooser).setFiles(source);
    await page.waitForTimeout(6000);
    const asset = page.getByText('source-video.mp4', { exact: false }).first();
    const lb = await page.getByText('V1', { exact: true }).first().boundingBox(); const ab = await asset.boundingBox();
    if (!lb || !ab) throw new Error('could not find the media pool item or the V1 track');
    await page.mouse.move(ab.x + ab.width / 2, ab.y + ab.height / 2); await page.mouse.down();
    await page.mouse.move(lb.x + 160, lb.y + lb.height / 2, { steps: 15 }); await page.mouse.up();
    await page.waitForTimeout(3000);

    // contacts, saved in the app's own store (what the Personalize window writes)
    await page.evaluate(async (list) => {
      const store = await import('/src/lib/contactStore.js');
      for (const c of list) {
        store.saveContact({ id: c.id, name: c.first, firstName: c.first, email: `${c.id}@example.test`, company: c.business });
        store.saveProfile({ id: c.id, contact: { name: c.first, firstName: c.first, company: c.business }, personalization: { business: { businessName: c.business, serviceName: c.service } } });
      }
      store.selectContact(list[0].id);
    }, Object.values(CONTACTS));

    // one real spoken line
    await page.locator('[data-testid="overlay-lane"] button[aria-label^="Smart Speech"]').click({ timeout: 30000 });
    const modal = page.locator('.speech-modal'); await modal.waitFor({ timeout: 30000 });
    await modal.locator('[data-provider="piper"]').click();
    await modal.locator('[data-k="text"]').fill(LINE);
    await modal.locator('[data-act="preview"]').click();
    await expect.poll(() => modal.locator('audio.speech-modal__audio').evaluate((el) => !el.hidden && !!el.src).catch(() => false), { timeout: 15 * 60000, intervals: [2000] }).toBe(true);
    await modal.locator('[data-act="add"]').click();
    await modal.waitFor({ state: 'detached', timeout: 120000 }).catch(() => {});
    await page.waitForTimeout(2500);
    if (!(await page.locator('[data-testid="timeline-qa"]').isVisible().catch(() => false))) await page.locator('[data-testid="timeline-qa-open"]').click({ timeout: 30000 });
    const dlg = page.locator('[data-testid="timeline-qa"]'); await dlg.waitFor({ timeout: 30000 });

    // the real "Listen and check": Whisper reads the audio of the narration once; its text is then compared with what each contact is expected to be told
    const listen = dlg.getByRole('button', { name: /Listen and check/ }).first();
    await listen.waitFor({ timeout: 30000 });
    await listen.click();
    await expect(dlg.locator('[data-testid="timeline-qa-note"]')).toContainText(/Listened:|heard no words|Nothing was checked/, { timeout: 15 * 60000 });
    const listenNote = (await dlg.locator('[data-testid="timeline-qa-note"]').innerText()).replace(/\s+/g, ' ');
    note('listen', listenNote);
    const results = { listenNote };
    for (const [name, c] of Object.entries(CONTACTS)) {
      await page.evaluate(async (id) => { const store = await import('/src/lib/contactStore.js'); store.selectContact(id); }, c.id);
      await page.waitForTimeout(1500);
      await dlg.locator('[data-testid="timeline-qa-recheck"]').click();
      await page.waitForTimeout(2500);
      const all = await rows(dlg.locator('li[data-testid^="tqa-"]'));
      const mine = all.filter((r) => /recipient|say-|personalizedContent|heard-agree/.test(r.id));
      results[name] = { contact: c, summary: await dlg.locator('[data-testid="timeline-qa-summary"]').innerText(), relevant: mine, all };
      note(name, mine);
      await page.screenshot({ path: path.join(OUT, `${name}.png`) });
    }
    fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify({ line: LINE, results }, null, 2));

    const pc = (n) => results[n].relevant.find((r) => r.id === 'personalizedContent');
    const say = (n) => results[n].relevant.find((r) => /^say-service/.test(r.id));
    expect(listenNote, 'the listener produced a transcript').toMatch(/Listened:/);
    // QA-005 text check
    expect(pc('good')?.status, 'service in the line: personalized content passes').toBe('pass');
    expect(pc('good')?.text, 'the service is one of the details checked').toMatch(/service/);
    expect(results.good.relevant.filter((r) => ['fail', 'warn'].includes(r.status)), 'service in the line: nothing failing or warning').toEqual([]);
    expect(pc('missing')?.status, 'service never said: warning').toBe('warn');
    expect(pc('missing')?.text).toContain('service "Facial"');
    expect(pc('none')?.status).toBe('pass');
    expect(pc('none')?.text, 'no service on the contact: nothing is said about one').not.toMatch(/service/);
    // QA-005 audio check
    expect(say('good')?.status, 'the service is heard in the audio').toBe('pass');
    expect(say('good')?.text).toMatch(/Massage/i);
    expect(say('missing'), 'a service the line never says is not claimed as heard').toBeUndefined();
    expect(say('none')).toBeUndefined();
    fs.writeFileSync(path.join(OUT, 'network-hosts.json'), JSON.stringify({ hosts: [...net.seen].sort(), paid: net.paid }, null, 2));
    expectNoPaid(net);
    fs.writeFileSync(path.join(OUT, 'run-log.json'), JSON.stringify(log, null, 2));
    await ctx.close();
  });
});
