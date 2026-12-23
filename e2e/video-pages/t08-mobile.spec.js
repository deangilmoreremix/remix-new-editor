/* global document, getComputedStyle */
// Mobile (390 px): no horizontal overflow and tap targets of at least 44 px, on the public page and in the owner's Video Pages screens.
import { test, expect } from '@playwright/test';
import { newBackend, ownerContext, visitorContext, openMyPages, seedPage, BASE } from './support/fixtures.js';
import { discoveryAnswer } from './support/site.js';
import { closeServerModules } from './support/backend.js';

test.describe.configure({ mode: 'serial' });
let backend;
test.beforeEach(async () => { backend = await newBackend(); backend.discovery.next = { body: discoveryAnswer() }; });
test.afterAll(async () => { await closeServerModules(); });

/** Interactive things a thumb must hit, with their rendered size; `root` limits the search. */
async function audit(page, root) {
  return page.evaluate((rootSel) => {
    const scope = document.querySelector(rootSel) || document;
    const vw = document.documentElement.clientWidth;
    const bad = [];
    const label = (e) => `${e.tagName.toLowerCase()}${e.className && typeof e.className === 'string' ? `.${e.className.trim().split(/\s+/)[0]}` : ''} "${(e.getAttribute('aria-label') || e.innerText || e.value || e.placeholder || e.getAttribute('href') || '').trim().slice(0, 30)}"`;
    scope.querySelectorAll('button, a[href], input:not([type=hidden]):not([type=radio]):not([type=checkbox]), select, textarea, [role=button]').forEach((e) => {
      const cs = getComputedStyle(e);
      const r = e.getBoundingClientRect();
      if (cs.visibility === 'hidden' || cs.display === 'none' || !r.width || !r.height || e.closest('[hidden], [aria-hidden=true], .pk-sr')) return;
      if (e.matches('input[type=file]') || e.classList.contains('sr-only')) return;
      if (r.bottom < 0 || r.right < 0) return;
      // an inline text link inside a paragraph is exempt (WCAG 2.5.8 inline exception)
      const inline = e.tagName === 'A' && cs.display === 'inline' && e.parentElement && /^(P|LI|SPAN|SMALL|LABEL)$/.test(e.parentElement.tagName);
      if (inline) return;
      if (r.height < 43.5 || r.width < 43.5) bad.push(`${label(e)} ${Math.round(r.width)}x${Math.round(r.height)}`);
    });
    const overflow = Math.max(0, document.documentElement.scrollWidth - vw);
    return { overflow, bad };
  }, root);
}

test('T08 the public page of every editable design: no horizontal overflow, tap targets of 44 px', async ({ browser }) => {
  test.setTimeout(900_000);
  const designs = backend.templates.TEMPLATES.filter((t) => t.editable).map((t) => t.id);
  expect(designs.length).toBeGreaterThan(10);
  designs.forEach((id, i) => seedPage(backend, { id: `design${String(i).padStart(3, '0')}`, owner: 'user_A', title: id, design: id, published: true }));
  const visitor = await visitorContext(browser, backend, { mobile: true });
  const v = await visitor.newPage();
  const report = {};
  for (const [i, id] of designs.entries()) {
    await v.goto(`${BASE}/p/design${String(i).padStart(3, '0')}`);
    await expect(v.locator('.pk-page').first()).toBeVisible({ timeout: 30_000 });
    await v.waitForTimeout(250);
    const r = await audit(v, '.pk-page');
    if (r.overflow || r.bad.length) report[id] = r;
    if (id === 'editable-leadiq') await v.screenshot({ path: 'docs/video-pages/browser-results/t08-mobile-public.png' });
  }
  expect(report, `mobile problems by design:\n${JSON.stringify(report, null, 1)}`).toEqual({});
  await visitor.close();
});

test('T08 the owner screens (picker, My pages, full-profile dialog) fit a 390 px phone and their controls are 44 px', async ({ browser }) => {
  seedPage(backend, { id: 'acmePage01', owner: 'user_A', title: 'Acme page', published: true });
  const ctx = await ownerContext(browser, backend, 'user_A', { mobile: true });
  const page = await ctx.newPage();
  const modal = await openMyPages(page);
  await expect(modal).toContainText('Acme page', { timeout: 15_000 });
  const list = await audit(page, '[data-my-video-pages]');
  await page.screenshot({ path: 'docs/video-pages/browser-results/t08-mobile-my-pages.png' });
  await modal.getByRole('button', { name: /From a website \(full profile\)/ }).click();
  const dlg = page.getByRole('dialog', { name: /full profile/i });
  await expect(dlg).toBeVisible();
  const dialog = await audit(page, '[role=dialog]');
  expect({ list, dialog }, 'owner screens at 390 px').toEqual({ list: { overflow: 0, bad: [] }, dialog: { overflow: 0, bad: [] } });
  await ctx.close();
});
