/* global document */
// VP-069 conditional boxes and steps, VP-071 progressive profiling, VP-072 qualification questions (rules stay private),
// VP-074 lead magnet delivery, on a published page. Stand-in services only (e2e/video-pages/support/backend.js): NOT production verification.
import { test, expect } from '@playwright/test';
import { newBackend, visitorContext, seedPage, BASE } from './support/fixtures.js';
import { closeServerModules } from './support/backend.js';

test.describe.configure({ mode: 'serial' });
let backend;
test.beforeEach(async () => { backend = await newBackend(); });
test.afterAll(async () => { await closeServerModules(); });

function seed(id, mutate) {
  const row = seedPage(backend, { id, owner: 'user_A', title: 'Forms', published: true });
  const hero = row.config.editor.content.find((c) => c.type === 'Hero');
  hero.props.showForm = 'yes';
  hero.props.formFields = [
    { key: 'firstname', label: 'First name', type: 'text', required: true, step: 1 },
    { key: 'email', label: 'Email', type: 'email', required: true, step: 1 },
    { key: 'budget', label: 'Budget', type: 'select', options: 'Under 1k\nOver 1k', required: true, step: 1 },
    { key: 'phone', label: 'Phone', type: 'tel', required: true, step: 2, showIf: { key: 'budget', op: 'equals', value: 'Over 1k' } },
  ];
  mutate?.(row, hero);
  return row;
}

test('TP19 steps, an only-show-when box, Back/Next, required checks, and the lead is stored', async ({ browser }) => {
  seed('formPage001');
  const visitor = await visitorContext(browser, backend);
  const v = await visitor.newPage();
  await v.goto(`${BASE}/p/formPage001`);
  const form = v.locator('form.pk-form').first();
  await expect(form).toBeVisible({ timeout: 30_000 });
  await form.getByPlaceholder('First name').fill('Ann');
  await form.getByPlaceholder('Email').fill('ann@example.com');
  await form.locator('select[name="budget"]').selectOption({ label: 'Under 1k' });
  await expect(form.getByPlaceholder('Phone')).toHaveCount(0);   // hidden, one step only
  await form.locator('select[name="budget"]').selectOption({ label: 'Over 1k' });
  await expect(form.getByText('Step 1 of 2')).toBeVisible();
  await form.getByRole('button', { name: 'Next' }).click();
  await expect(form.getByText('Step 2 of 2')).toBeVisible();
  await form.locator('button[type="submit"]').click();
  await expect(form.getByRole('alert')).toContainText(/required/i);
  expect(backend.tables.video_leads).toHaveLength(0);
  await v.screenshot({ path: 'docs/video-pages/browser-results/tp19-steps.png' });
  await form.getByRole('button', { name: 'Back' }).click();
  await expect(form.getByPlaceholder('First name')).toHaveValue('Ann');
  await form.getByRole('button', { name: 'Next' }).click();
  await form.getByPlaceholder('Phone').fill('+1 555 123 4567');
  await form.locator('button[type="submit"]').click();
  await expect.poll(() => backend.tables.video_leads.length, { timeout: 15_000 }).toBe(1);
  expect(JSON.stringify(backend.tables.video_leads[0])).toContain('555 123 4567');
  await visitor.close();
});

test('TP19 qualification questions are asked, the scoring rules are never drawn on the public page, and progressive profiling hides a known box', async ({ browser }) => {
  seed('formPage002', (row, hero) => {
    hero.props.formFields = hero.props.formFields.slice(0, 2);
    hero.props.formOptions = { progressive: true };
    row.config.qualification = { presets: ['timeframe'], fields: [], rules: [{ id: 'r1', key: 'timeframe', op: 'equals', value: 'asap', points: 40, reason: 'SECRETRULE' }] };
  });
  const visitor = await visitorContext(browser, backend);
  const v = await visitor.newPage();
  const seen = [];
  v.on('response', async (r) => { try { if (/landing_pages|landing-pages/.test(r.url())) seen.push(await r.text()); } catch { /* not text */ } });
  await v.goto(`${BASE}/p/formPage002?c=${encodeURIComponent('abcdef123456')}&firstname=Ann`);
  const form = v.locator('form.pk-form').first();
  await expect(form).toBeVisible({ timeout: 30_000 });
  await expect(form.locator('select[name="timeframe"]')).toBeAttached();   // the preset question is on the form
  await expect(form.getByPlaceholder('First name')).toHaveCount(0);   // progressive profiling: the personal link already answers it
  await expect(form.getByPlaceholder('Email')).toHaveCount(1);
  expect(await v.content()).not.toContain('SECRETRULE');
  // Honest limit: the page row (config) is publicly readable, so the rule text travels with it; it is just never drawn on the page.
  expect(seen.join('\n')).toContain('SECRETRULE');
  await visitor.close();
});

test('TP19 lead magnet: after sending, a download button (a real https link) appears', async ({ browser }) => {
  seed('formPage003', (row, hero) => {
    hero.props.formFields = hero.props.formFields.slice(1, 2);
    row.config.editor.root.props.afterSubmitAction = 'download';
    row.config.editor.root.props.afterSubmitUrl = 'https://files.example.com/guide.pdf';
    row.config.editor.root.props.afterSubmitButtonText = 'Get the guide';
  });
  const visitor = await visitorContext(browser, backend);
  const v = await visitor.newPage();
  await v.goto(`${BASE}/p/formPage003`);
  const form = v.locator('form.pk-form').first();
  await expect(form).toBeVisible({ timeout: 30_000 });
  await form.getByPlaceholder('Email').fill('ann@example.com');
  await form.locator('button[type="submit"]').click();
  const link = v.getByRole('link', { name: 'Get the guide' });
  await expect(link).toBeVisible({ timeout: 15_000 });
  await expect(link).toHaveAttribute('href', 'https://files.example.com/guide.pdf');
  await expect(link).toHaveAttribute('download', '');
  await v.screenshot({ path: 'docs/video-pages/browser-results/tp19-download.png' });
  expect(backend.tables.video_leads).toHaveLength(1);
  await visitor.close();
});
