/* global document, getComputedStyle */
// VP-041 picture fit and focal point, VP-126 lazy pictures, VP-133 reduced motion, on a published page.
// Stand-in services only (e2e/video-pages/support/backend.js): NOT production verification.
import { test, expect } from '@playwright/test';
import { newBackend, visitorContext, seedPage, BASE, img } from './support/fixtures.js';
import { closeServerModules } from './support/backend.js';

test.describe.configure({ mode: 'serial' });
let backend;
test.beforeEach(async () => { backend = await newBackend(); });
test.afterAll(async () => { await closeServerModules(); });

const PAGE = 'imgPage0001';
function seed() {
  const row = seedPage(backend, { id: PAGE, owner: 'user_A', title: 'Pictures', published: true });
  const content = row.config.editor.content;
  content.splice(2, 0,
    { type: 'PageImage', props: { id: 'pi-1', src: img('wide'), alt: 'A wide picture', rounded: 'no', fit: 'cover', ratio: '1/1', focusX: 20, focusY: 80 } },
    { type: 'PageImage', props: { id: 'pi-2', src: img('whole'), alt: 'Whole picture', rounded: 'no', fit: 'contain', ratio: '16/9', focusX: 50, focusY: 50 } });
}

test('TP17 a picture keeps its chosen focal point, fit and box shape; every picture below the top is lazy', async ({ browser }) => {
  seed();
  const visitor = await visitorContext(browser, backend);
  const v = await visitor.newPage();
  await v.goto(`${BASE}/p/${PAGE}`);
  const one = v.locator('img[alt="A wide picture"]');
  await expect(one).toBeAttached({ timeout: 30_000 });
  const a = await one.evaluate((el) => { const s = getComputedStyle(el); return { pos: s.objectPosition, fit: s.objectFit, ar: s.aspectRatio, loading: el.getAttribute('loading') }; });
  expect(a.pos).toBe('20% 80%');
  expect(a.fit).toBe('cover');
  expect(a.ar.replace(/\s/g, '')).toBe('1/1');
  expect(a.loading).toBe('lazy');
  const b = await v.locator('img[alt="Whole picture"]').evaluate((el) => { const s = getComputedStyle(el); return { fit: s.objectFit, ar: s.aspectRatio }; });
  expect(b.fit).toBe('contain');
  expect(b.ar.replace(/\s/g, '')).toBe('16/9');
  // every <img> on the page, other than the page logo (in the top bar) and the video cover, carries loading=lazy
  const notLazy = await v.evaluate(() => [...document.querySelectorAll('.pk-page img')].filter((i) => !i.classList.contains('pk-logo-img') && !i.classList.contains('pk-video-cover') && !i.closest('nav, header, [class*="nav"]') && i.getAttribute('loading') !== 'lazy').map((i) => i.outerHTML.slice(0, 120)));
  expect(notLazy).toEqual([]);
  await one.scrollIntoViewIfNeeded();
  await v.screenshot({ path: 'docs/video-pages/browser-results/tp17-image-look.png' });
  await visitor.close();
});

test('TP17 with reduced motion on, an animated element does not animate; with it off, it does', async ({ browser }) => {
  seed();
  const probe = async (reduce) => {
    const visitor = await visitorContext(browser, backend);
    const v = await visitor.newPage();
    await v.emulateMedia({ reducedMotion: reduce ? 'reduce' : 'no-preference' });
    await v.goto(`${BASE}/p/${PAGE}`);
    await expect(v.locator('.pk-page')).toBeAttached({ timeout: 30_000 });
    const r = await v.evaluate(() => {
      const el = document.createElement('div');
      el.className = 'probe';
      el.style.animation = 'probe-spin 3s linear infinite';
      el.style.transition = 'opacity 2s';
      const style = document.createElement('style'); style.textContent = '@keyframes probe-spin { to { opacity: .5 } }';
      document.head.append(style);
      document.querySelector('.pk-page').append(el);
      const s = getComputedStyle(el);
      return { dur: s.animationDuration, count: s.animationIterationCount, tr: s.transitionDuration, real: [...document.querySelectorAll('.pk-page *')].filter((n) => { const c = getComputedStyle(n); return c.animationName !== 'none' && c.animationDuration !== '0s'; }).length };
    });
    await visitor.close();
    return r;
  };
  const off = await probe(true);
  expect(off.dur).toBe('1e-05s');
  expect(off.count).toBe('1');
  expect(off.tr).toBe('1e-05s');
  const on = await probe(false);
  expect(on.dur).toBe('3s');
  expect(on.tr).toBe('2s');
});
