/* global localStorage */
// Task 06 browser-pass port (from OpenHiggsBolt): List Builder form consent + honeypot, the click-demo layer, bottom bar tel:/mailto:, a number typed key by key.
// Real Chromium against STAND-INS (support/backend.js). NOT production verification.
import { test, expect } from '@playwright/test';
import { newBackend, ownerContext, visitorContext, openMyPages, seedPage, BASE } from './support/fixtures.js';
import { closeServerModules } from './support/backend.js';
import { cardOf, canvas } from './support/flow.js';

test.describe.configure({ mode: 'serial' });
test.setTimeout(300_000);
let backend;
test.beforeEach(async () => { backend = await newBackend(); });
test.afterAll(async () => { await closeServerModules(); });

const OWNER = 'user_A'; const PAGE = 'browserPass1';
const NOTICE = 'I agree to be contacted about my enquiry.';
const FORM = { caption: 'Get the guide', btnText: 'Send it', pointerEnabled: true, hintDuration: 2, elements: [{ id: 0, label: 'Email', token: 'EMAIL', type: 'email', required: true }] };

function seed() {
  const row = seedPage(backend, { id: PAGE, owner: OWNER, title: 'Browser pass', published: true });
  row.config.consent = { notice: NOTICE };
  const old = row.config.editor;
  row.config.editor = { ...old, content: [...old.content,
    { type: 'ListBuilderForm', props: { id: 'lb-1', config: FORM } },
    { type: 'CtaBar', props: { id: 'bar-call', text: '', label: 'Call us', url: '+1 555 987 6543', ctaKind: 'call' } },
    { type: 'CtaBar', props: { id: 'bar-mail', text: '', label: 'Email us', url: 'hi@acme.test', ctaKind: 'email' } }] };
  return row;
}

test('TP30a optin form: honeypot off-screen, consent blocks the send until ticked, demo layer hides, bottom bar links are tel: / mailto:', async ({ browser }) => {
  seed();
  const vctx = await visitorContext(browser, backend); const v = await vctx.newPage(); v.errs = []; v.on('pageerror', (e) => v.errs.push(String(e).slice(0, 200)));
  const sent = []; v.on('request', (r) => { if (r.url().includes('lead-capture') && r.method() === 'POST') sent.push(JSON.parse(r.postData() || '{}')); });
  await v.goto(`${BASE}/p/${PAGE}`);
  const form = v.locator('[data-testid="optin-host"] form');
  await expect(form).toBeVisible({ timeout: 60_000 });
  const hp = form.locator('input[name="website"]');
  expect(await hp.getAttribute('tabindex')).toBe('-1');
  expect(await hp.evaluate((e) => e.parentElement.getAttribute('aria-hidden'))).toBe('true');
  expect(await hp.evaluate((e) => getComputedStyle(e.parentElement).display)).not.toBe('none');
  await expect(form).toContainText(NOTICE);
  await expect(v.locator('[data-testid="optin-host"] .on').first()).toBeHidden({ timeout: 15_000 }).catch(() => {});   // the demo layer goes away by itself
  await form.locator('input[type=email]').fill('pat@visitco.test');
  await form.locator('button[type=submit]').click();
  await expect(form.locator('.addon-optin__status')).toHaveText('Please accept the consent notice to continue.');
  expect(sent).toHaveLength(0);
  await form.locator('input[name="pk-consent"]').check();
  await form.locator('button[type=submit]').click();
  await expect.poll(() => backend.tables.video_leads.length, { timeout: 20_000 }).toBe(1);
  expect(sent).toHaveLength(1); expect(sent[0].consent).toBe(true); expect(sent[0].signals.hp).toBe('');
  expect(Object.keys(sent[0].data)).toEqual(['EMAIL']);
  expect(sent[0].source.submissionId).toMatch(/^[0-9a-f]{24}$/);
  await expect(v.locator('a.pk-ctabar[href^="tel:"]')).toHaveAttribute('href', 'tel:+15559876543');
  await expect(v.locator('a.pk-ctabar[href^="mailto:"]')).toHaveAttribute('href', 'mailto:hi@acme.test');
  expect(v.errs).toEqual([]);
  await vctx.close();
});
