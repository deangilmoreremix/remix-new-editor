import { expect } from '@playwright/test';
import { CLIP, openMyPages } from './fixtures.js';
import { SITE } from './site.js';

export const canvas = (page) => page.frames().find((f) => f.url() === 'about:srcdoc');
export const cardOf = (modal, text) => modal.locator('div.rounded-2xl').filter({ hasText: text }).filter({ hasText: /Edit/ }).last();

/** My pages -> "+ From a website (full profile)" -> read the (stand-in) website -> the review screen. Returns the dialog. */
export async function readWebsite(page, { site = SITE, mode = 'Quick' } = {}) {
  const modal = await openMyPages(page);
  await modal.getByRole('button', { name: '+ From a website (full profile)' }).click();
  const dlg = page.getByRole('dialog', { name: /full profile/ });
  await dlg.getByLabel('Business website').fill(site);
  await dlg.getByLabel('Video link').fill(CLIP);
  if (mode !== 'Quick') await dlg.getByText(mode, { exact: true }).first().click();
  await dlg.getByRole('button', { name: 'Read the website' }).click();
  await expect(dlg).toContainText('Review what was found', { timeout: 20_000 });
  return { modal, dlg };
}

export const assetCard = (dlg, name) => dlg.locator(`[data-asset]:has(img[src$="/${name}.png"])`);
export async function approveAsset(dlg, name, rights = 'owned') {
  const c = assetCard(dlg, name);
  await c.getByLabel('Rights').selectOption(rights);
  await c.getByRole('button', { name: /^Approve/ }).click();
}
/** Open the draft the modal created (the studio editor opens on it). */
export async function waitForEditor(page, modal) {
  await expect(modal.getByLabel('Page title')).toBeVisible({ timeout: 30_000 });
  await expect.poll(() => !!canvas(page), { timeout: 30_000 }).toBe(true);
}

/** The visible text field (inside `root`) whose value is `current` (string or RegExp); the editor keeps hidden copies of side-panel fields. */
export async function fieldWith(page, current, root = '[data-landing-picker]') {
  const all = page.locator(`${root} textarea, ${root} input:not([type=radio]):not([type=checkbox])`);
  for (let i = 0; i < await all.count(); i++) {
    const f = all.nth(i);
    if (await f.isVisible() && (typeof current === 'string' ? (await f.inputValue()) === current : current.test(await f.inputValue()))) return f;
  }
  return null;
}
