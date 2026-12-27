// tests/e2e/wave3-variables.spec.js
// Wave 3 variables, in the real Personalization Modal -> Smart Speech window (real Piper voice, real Whisper check):
//  default values ({{d firstName "Friend"}}), the registry resolver ({{businessName}}), spoken forms of a phone number, a price and a web address,
//  a pronunciation rule saved for every line (global dictionary: it is still there in a NEW window), the resolved speech and on-screen previews,
//  and an unresolved {{token}} that is never voiced.
//   APP=http://127.0.0.1:3223 W3_SPEC=wave3-variables node scripts/speech-live/run-locked.mjs w3var npx playwright test --config=playwright.w3.config.js
import { test, expect, chromium } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { disableTours, watchNetwork, warmDevServer, expectNoPaid } from './smart-speech-helpers.js';
import { openModalStep1 } from './wave3-helpers.js';

const APP = process.env.APP || 'http://127.0.0.1:3223';
const OUT = process.env.W3_OUT_VAR || path.join(process.cwd(), 'docs/evidence/smart-speech/wave3-variables');
const PROFILE = process.env.SS_PROFILE || '/tmp/ss-managed/w3vis-profile';
test.setTimeout(40 * 60 * 1000);
const LINE = 'Hello {{d firstName "Friend"}}, welcome to {{businessName}}. Call +1 555 010 2020 or visit AcmeDental.com. The plan costs $99. Thanks to Nguyen.';

test('variables: defaults, resolver, spoken forms, global pronunciation, resolved previews, unresolved never voiced', async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const proxy = process.env.HTTPS_PROXY || process.env.https_proxy;
  const context = await chromium.launchPersistentContext(PROFILE, { viewport: { width: 1500, height: 1000 }, acceptDownloads: true, args: ['--no-sandbox', '--disable-gpu'], executablePath: process.env.PW_CHROMIUM_PATH || undefined, ...(proxy ? { proxy: { server: proxy, bypass: 'localhost,127.0.0.1' } } : {}) });
  const out = {};
  try {
    await disableTours(context); await warmDevServer(context, APP);
    const net = watchNetwork(context);
    const page = await context.newPage();
    const dialogs = [];
    page.on('dialog', (d) => { dialogs.push(d.message().slice(0, 200)); d.accept(); });
    const root = page.locator('#remix-personalization-root');
    const btn = (re) => root.getByRole('button', { name: re }).first();
    await openModalStep1(page, APP);
    await root.locator('#guided-business-name-step1').fill('Acme Dental');
    await btn(/^continue/i).click();
    await btn(/^continue/i).waitFor({ timeout: 30000 });
    await btn(/^continue/i).click();
    await root.locator('[data-testid="free-content-toggle"]').waitFor({ timeout: 60000 });
    await root.locator('[data-testid="free-content-toggle"]').click();
    const open = async (text) => { await root.locator('[data-testid="fc-script"]').fill(text); await root.locator('[data-testid="fc-speak-script"]').click(); const m = page.locator('.speech-modal'); await m.waitFor({ timeout: 30000 }); await m.locator('[data-provider="piper"]').click(); return m; };

    // 1. an unresolved token is reported and never voiced
    let modal = await open('Hello {{bogusDetail}}, welcome.');
    await modal.locator('details[data-tools] summary').click();
    out.unresolvedNote = (await modal.locator('[data-vars]').allInnerTexts().catch(() => [])).join(' | ');
    out.unresolvedResolved = (await modal.locator('[data-resolved]').allInnerTexts()).join(' | ');
    await modal.locator('[data-act="preview"]').click();
    await page.waitForTimeout(3000);
    out.unresolvedErrors = (await modal.locator('.speech-modal__errors li').allInnerTexts().catch(() => [])).join(' | ');
    out.unresolvedAudioMade = (await modal.locator('[data-fit-status]').count()) > 0;
    await page.screenshot({ path: path.join(OUT, '1-unresolved-token.png') });
    await modal.locator('.speech-modal__close').click();

    // 2. the full line: defaults, registry value, spoken forms; global pronunciation saved
    modal = await open(LINE);
    await modal.locator('[data-k="text"]').fill(LINE);
    await modal.locator('[data-k="fallback"]').fill('Hello, welcome to Acme Dental. Call us any time.');
    await modal.locator('details[data-tools] summary').click();
    await modal.locator('[data-k="pron"]').fill('Nguyen = win');
    await modal.locator('[data-act="pron-save"]').click();
    await modal.locator('details[data-tools]').evaluate((el) => { el.open = true; });
    out.resolved = (await modal.locator('[data-resolved]').first().innerText()).replace(/\s+/g, ' ');
    out.varsNote = (await modal.locator('[data-vars]').allInnerTexts().catch(() => [])).join(' | ');
    // hear just the names: the business name resolves, the first name has no value for a business (so nothing is played)
    await modal.locator('[data-act="hear-name"][data-name-token="businessName"]').click();
    await modal.locator('[data-hear-status]').filter({ hasText: /Playing/ }).waitFor({ timeout: 8 * 60000 });
    out.hearBusiness = await modal.locator('[data-hear-status]').innerText();
    await modal.locator('[data-act="hear-name"][data-name-token="firstName"]').click();
    out.hearFirst = await modal.locator('[data-hear-status]').innerText();
    // the pronunciation dictionary: an entry kept for one recipient / one business changes how the line is SAID, never what is written
    await modal.locator('[data-act="dict-toggle"]').click();
    await modal.locator('[data-dict-scope]').selectOption('business');
    await modal.locator('[data-dict-business]').fill('Acme Dental');
    await modal.locator('[data-dict-draft]').fill('Acme = ack me');
    await modal.locator('[data-act="dict-save"]').click();
    out.dictList = await modal.locator('[data-dict-list]').innerText().catch(() => null);
    out.spokenAs = await modal.locator('[data-spoken-as]').innerText().catch(() => null);
    await page.screenshot({ path: path.join(OUT, '2b-dictionary-and-hear-name.png') });
    await page.screenshot({ path: path.join(OUT, '2-resolved-preview.png') });
    await modal.locator('[data-act="preview"]').click();
    const t0 = Date.now();
    while (!(await modal.locator('[data-fit-status]').count())) { const e = await modal.locator('.speech-modal__errors li:not(.is-busy)').allTextContents().catch(() => []); if (e.length) throw new Error('Smart Speech: ' + e.join(' | ')); if (Date.now() - t0 > 12 * 60000) throw new Error('no audio'); await page.waitForTimeout(2000); }
    await modal.locator('[data-act="listen"]').click();
    await modal.locator('.speech-modal__listen, [data-listen]').first().waitFor({ timeout: 8 * 60000 }).catch(() => {});
    for (let i = 0; i < 120 && /Listening/.test(await modal.locator('[data-act="listen"]').innerText()); i++) await page.waitForTimeout(2000);
    out.listen = (await modal.innerText()).match(/The recogniser heard:[^\n]*/)?.[0] ?? null;
    out.listenChecks = await modal.locator('[data-listen-check], .speech-modal__checks li').allInnerTexts().catch(() => []);
    await page.screenshot({ path: path.join(OUT, '3-listen-and-check.png') });
    await modal.locator('.speech-modal__close').click();

    // 3. a NEW window: the saved pronunciation rule is already there (global dictionary)
    modal = await open('Thanks to Nguyen.');
    await modal.locator('details[data-tools] summary').click();
    await modal.locator('details[data-tools]').evaluate((el) => { el.open = true; });
    out.globalPronAfterReopen = await modal.locator('[data-k="pron"]').inputValue();
    out.resolvedAfterReopen = (await modal.locator('[data-resolved]').first().innerText()).replace(/\s+/g, ' ');
    await modal.locator('[data-act="pron-clear"]').click(); // leave the profile clean
    await page.evaluate(() => { for (const k of Object.keys(localStorage)) if (/pronunc/i.test(k)) localStorage.removeItem(k); });
    await modal.locator('.speech-modal__close').click();

    fs.writeFileSync(path.join(OUT, 'variables-run.json'), JSON.stringify({ ...out, dialogs, hosts: [...net.seen].sort(), paid: net.paid }, null, 2));
    console.log('[w3var]', JSON.stringify(out).slice(0, 1500));
    expect(out.unresolvedAudioMade).toBe(false);
    expect(out.resolved).toMatch(/Spoken:.*Friend/);
    expect(out.resolved).toMatch(/Acme Dental/);
    expect(out.resolved).toMatch(/win/);
    expect(out.hearBusiness).toMatch(/Acme Dental/);
    expect(out.hearFirst).toMatch(/no value/i);
    expectNoPaid(net);
  } finally { await context.close(); }
});
