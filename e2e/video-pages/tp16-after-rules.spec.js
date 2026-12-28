// Conversion action rules (VP-090): the answer a visitor types decides where the thank-you leads.
// Stand-in services only (e2e/video-pages/support/backend.js): NOT production verification.
import { test, expect } from '@playwright/test';
import { newBackend, visitorContext, seedPage, BASE } from './support/fixtures.js';
import { closeServerModules } from './support/backend.js';

test.describe.configure({ mode: 'serial' });
let backend;
test.beforeEach(async () => { backend = await newBackend(); });
test.afterAll(async () => { await closeServerModules(); });

const PAGE = 'rulesPage01';
const options = { afterAction: 'button', afterUrl: 'https://example.com/thanks', afterButtonText: 'Normal thanks',
  afterRules: [{ key: 'company', op: 'is', value: 'Bigco', action: 'button', url: 'https://example.com/enterprise', buttonText: 'Book the enterprise call' }] };
function seed() {
  const row = seedPage(backend, { id: PAGE, owner: 'user_A', title: 'Rules page', published: true });
  const hero = row.config.editor.content.find((c) => c.type === 'Hero');
  hero.props.showForm = 'yes';
  hero.props.formFields = [{ key: 'email', label: 'Email', type: 'email', required: true }, { key: 'company', label: 'Company', type: 'text', required: false }];
  hero.props.formOptions = options;
}
async function sendAs(browser, company, email) {
  const visitor = await visitorContext(browser, backend);
  const v = await visitor.newPage();
  await v.goto(`${BASE}/p/${PAGE}`);
  const form = v.locator('.pk-page form').first();
  await expect(form).toBeAttached({ timeout: 30_000 });
  await form.scrollIntoViewIfNeeded();
  await form.locator('input[type=email]').fill(email);
  await form.locator('input[name="company"]').fill(company);
  await form.locator('button[type=submit], button:not([type])').last().click();
  return { v, visitor };
}

test('TP16 an answer that matches a rule gets that rule\'s button; every other answer gets the form\'s own', async ({ browser }) => {
  seed();
  const hit = await sendAs(browser, 'Bigco', 'big@visitco.test');
  const a = hit.v.locator('a.pk-after');
  await expect(a).toHaveText('Book the enterprise call', { timeout: 15_000 });
  await expect(a).toHaveAttribute('href', 'https://example.com/enterprise');
  await hit.v.screenshot({ path: 'docs/video-pages/browser-results/tp16-rule-hit.png' });
  await hit.visitor.close();
  const miss = await sendAs(browser, 'Smallco', 'small@visitco.test');
  const b = miss.v.locator('a.pk-after');
  await expect(b).toHaveText('Normal thanks', { timeout: 15_000 });
  await expect(b).toHaveAttribute('href', 'https://example.com/thanks');
  expect(backend.tables.video_leads).toHaveLength(2);   // the rule changes where the visitor goes, not whether the lead is stored
  await miss.visitor.close();
});
