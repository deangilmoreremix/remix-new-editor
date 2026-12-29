/* global document, window, process */
// Task 06 item 7: every Video Page design/template audited at 390px and 1280px in real Chromium, with a seeded page each (video, 2 hero buttons,
// lead form, product + service cards, booking button). Checks: (a) sideways scrolling, (b) clipped content, (c) an element covering another button/input, (f) button text the same colour as what is behind it
// (elementFromPoint at the centre), (d) tap targets under 36px (phone width), (e) the video player not fitting its column.
// Stand-in services only (support/backend.js): NOT production verification. Results are written to docs/video-pages/browser-results/designs-layout.json.
// One test per batch of designs so each stays under the timeout. Run alone.
import { test, expect } from '@playwright/test';
import { mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { newBackend, visitorContext, seedPage, BASE } from './support/fixtures.js';
import { closeServerModules } from './support/backend.js';

test.setTimeout(540_000);
let backend;
test.beforeEach(async () => { backend = await newBackend(); });
test.afterAll(async () => { await closeServerModules(); });

const PAGE = 'designLay01';
const VIEWPORTS = [{ name: '390', width: 390, height: 844 }, { name: '1280', width: 1280, height: 800 }];
const BATCH = 10;
const OUT = process.env.TP31_OUT || 'docs/video-pages/browser-results/designs-layout.json';
let results = {};   // merged with the file so a batch that restarts the worker keeps the others' results

function seed(designId) {
  const row = backend.tables.landing_pages.find((r) => r.id === PAGE) || seedPage(backend, { id: PAGE, owner: 'user_A', title: 'Layout audit', published: true, design: designId });
  row.config = backend.templates.defaultConfig(designId, { title: 'Layout audit' });
  const content = row.config.editor.content;
  const hero = content.find((c) => /Hero$/.test(c.type));   // Hero, or a design's own PersonaHero / SparkHero / ...
  if ('showForm' in hero.props || hero.type === 'Hero') hero.props.showForm = 'yes';
  if ('buttons' in hero.props || hero.type === 'Hero') hero.props.buttons = [{ label: 'Book a call', url: 'https://book.test/call', style: 'primary' }, { label: 'See pricing', url: 'https://shop.test/pricing', style: 'secondary' }];
  if (hero.type === 'Hero' && !hero.props.formFields?.length) hero.props.formFields = [{ key: 'name', label: 'Your Name', type: 'text', required: true }, { key: 'email', label: 'Your Email', type: 'email', required: true }];
  const at = Math.max(1, content.findIndex((c) => c.type === 'Footer'));
  const extra = [
    { type: 'ProfileCards', props: { id: 'aud-prod', role: 'products', title: 'Products', text: '', items: [{ image: '', imageAlt: '', title: 'Starter kit', text: 'Everything to begin.', meta: '$49', url: 'https://shop.test/kit', linkLabel: 'Buy now' }, { image: '', imageAlt: '', title: 'Pro kit', text: 'For busy teams.', meta: '$99', url: 'https://shop.test/pro', linkLabel: 'Buy now' }] } },
    { type: 'ProfileCards', props: { id: 'aud-serv', role: 'services', title: 'Services', text: '', items: [{ image: '', imageAlt: '', title: 'Free quote', text: 'On site visit.', meta: 'Free', url: 'https://book.test/quote', linkLabel: 'Book' }, { image: '', imageAlt: '', title: 'Full service', text: 'Done for you.', meta: 'From $199', url: 'https://book.test/full', linkLabel: 'Book' }] } },
    { type: 'CtaBar', props: { id: 'aud-cta', text: 'Ready when you are', label: 'Book a call', url: 'https://book.test/call', label2: '', url2: '', icon: 'calendar', icons: [] } },
  ];
  content.splice(at, 0, ...extra);
  return row;
}

/** Runs in the page: returns a list of problems for the current viewport. */
function auditInPage({ phone }) {
  const vw = document.documentElement.clientWidth;
  const out = { overflow: [], clipped: [], covered: [], tap: [], video: [], contrast: [], checked: [] };
  const root = document.querySelector('.pk-page') || document.body;
  const vis = (el) => { const r = el.getBoundingClientRect(); const s = window.getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && Number(s.opacity) > 0 && !el.closest('[hidden],[aria-hidden="true"],[inert]'); };
  const name = (el) => `${el.tagName.toLowerCase()}${el.className && typeof el.className === 'string' ? `.${el.className.trim().split(/\s+/).slice(0, 2).join('.')}` : ''}${(el.textContent || el.getAttribute('aria-label') || el.placeholder || '').trim().slice(0, 24) ? ` "${(el.textContent || el.getAttribute('aria-label') || el.placeholder || '').trim().slice(0, 24)}"` : ''}`;
  if (document.documentElement.scrollWidth > vw + 1 || document.body.scrollWidth > vw + 1) out.overflow.push(`scrollWidth ${document.documentElement.scrollWidth}/${document.body.scrollWidth} > ${vw}`);
  // clipped: visible content cut off by an overflow:hidden ancestor, or sticking out of the viewport sideways, outside intended scrollers
  const clipAnc = (el) => { const list = []; for (let a = el.parentElement; a && a !== document.documentElement; a = a.parentElement) { const s = window.getComputedStyle(a); if (s.overflowX !== 'visible' || s.overflowY !== 'visible') list.push({ a, s }); } return list; };
  const scroller = (el) => clipAnc(el).some(({ s }) => /auto|scroll/.test(s.overflowX));
  const interactive = [...root.querySelectorAll('button, a[href], input:not([type=hidden]), select, textarea, [role=button]')].filter(vis);
  const texty = [...root.querySelectorAll('h1,h2,h3,h4,p,li,label,button,a[href],input,select,textarea,video,img,[data-embed],iframe')].filter((el) => vis(el) && !el.closest('[data-pk-decor],.pk-bg,[class*="-bg"],[class*="orb"],[class*="glow"]'));
  for (const el of texty) {
    const r = el.getBoundingClientRect();
    if (el.tagName !== 'IMG' && (r.right > vw + 2 || r.left < -2) && !scroller(el)) { out.clipped.push(`${name(el)} sticks out sideways (${Math.round(r.left)}..${Math.round(r.right)} of ${vw})`); continue; }
    if (scroller(el)) continue;
    for (const { a, s } of clipAnc(el)) {
      if (s.overflowX !== 'hidden' && s.overflowX !== 'clip' && s.overflowY !== 'hidden' && s.overflowY !== 'clip') continue;
      const ar = a.getBoundingClientRect();
      const cutX = Math.max(ar.left - r.left, r.right - ar.right); const cutY = (s.overflowY === 'hidden' || s.overflowY === 'clip') ? Math.max(ar.top - r.top, r.bottom - ar.bottom) : 0;
      if ((s.overflowX === 'hidden' || s.overflowX === 'clip') && cutX > 3 && el.tagName !== 'IMG') { out.clipped.push(`${name(el)} cut ${Math.round(cutX)}px by ${name(a)}`); break; }
      if (cutY > 3 && !/^(IMG|VIDEO)$/.test(el.tagName) && r.height < 400) { out.clipped.push(`${name(el)} cut ${Math.round(cutY)}px (height) by ${name(a)}`); break; }
    }
  }
  out.checked.push(`${interactive.length} interactive, ${texty.length} content elements, ${root.querySelectorAll('video, iframe, [data-embed]').length} players`);
  // contrast: a button or link whose text is (nearly) the same colour as what is behind it cannot be read, so it is effectively missing
  const rgba = (c) => { const m = /rgba?\(([^)]+)\)/.exec(c); if (!m) return null; const [r, g, b, a = 1] = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return { r, g, b, a }; };
  const lum = ({ r, g, b }) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const behind = (el) => { for (let a = el; a; a = a.parentElement) { const s = window.getComputedStyle(a); if (s.backgroundImage !== 'none') return null; const c = rgba(s.backgroundColor); if (c && c.a > 0.5) return c; } return { r: 255, g: 255, b: 255, a: 1 }; };
  for (const el of interactive.filter((e) => /^(BUTTON|A)$/.test(e.tagName) && (e.textContent || '').trim())) {
    const fg = rgba(window.getComputedStyle(el).color); const bg = behind(el);
    if (!fg || !bg) continue;
    const l1 = lum(fg); const l2 = lum(bg); const ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    if (ratio < 2) out.contrast.push(`${name(el)} text/background contrast ${ratio.toFixed(1)}:1`);
  }
  // covered / tap targets: scroll each into the middle of the screen and ask what is at its centre
  const labelOf = (el) => (el.labels && el.labels[0]) || el.closest('label');
  for (const el of interactive) {
    if (scroller(el) && el.closest('[data-player-controls]')) continue;
    el.scrollIntoView({ block: 'center', inline: 'nearest' });
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) continue;
    const sr = /checkbox|radio/.test(el.type || '') ? (labelOf(el)?.getBoundingClientRect() || r) : r;
    const inline = el.tagName === 'A' && window.getComputedStyle(el).display === 'inline' && el.closest('p,li,span,small');
    if (phone && !inline && Math.min(sr.width, sr.height) < 36 && !el.closest('.sr-only')) out.tap.push(`${name(el)} ${Math.round(sr.width)}x${Math.round(sr.height)}`);
    const cx = r.left + r.width / 2; const cy = r.top + r.height / 2;
    if (cx < 0 || cx > vw || cy < 0 || cy > window.innerHeight) continue;
    const hit = document.elementFromPoint(cx, cy);
    if (!hit) continue;
    if (hit === el || el.contains(hit) || hit.contains(el) || (labelOf(el) && labelOf(el).contains(hit))) continue;
    out.covered.push(`${name(el)} is covered by ${name(hit)}`);
  }
  // video fits
  for (const v of root.querySelectorAll('video, iframe, [data-embed]')) {
    if (!vis(v)) continue;
    const r = v.getBoundingClientRect();
    if (r.right > vw + 1 || r.left < -1) out.video.push(`${name(v)} ${Math.round(r.left)}..${Math.round(r.right)} outside ${vw}`);
    else if (r.width < 200 && phone) out.video.push(`${name(v)} only ${Math.round(r.width)}px wide`);
    else if (r.height < 100) out.video.push(`${name(v)} only ${Math.round(r.height)}px high`);
    else { const p = v.closest('[class*="player"],[class*="video"],figure') || v.parentElement; const pr = p.getBoundingClientRect(); if (r.width > pr.width + 2) out.video.push(`${name(v)} wider (${Math.round(r.width)}) than its frame (${Math.round(pr.width)})`); }
  }
  return out;
}

async function auditDesign(browser, id) {
  seed(id);
  const per = {};
  for (const vp of VIEWPORTS) {
    const ctx = await visitorContext(browser, backend, vp.name === '390' ? { mobile: true } : {});
    const p = await ctx.newPage();
    await p.setViewportSize({ width: vp.width, height: vp.height });
    await p.goto(`${BASE}/p/${PAGE}`);
    await p.locator('.pk-page video, .pk-page .pk-embed').first().waitFor({ state: 'attached', timeout: 90_000 });
    await p.locator('.pk-page').first().waitFor();
    await p.waitForTimeout(700);
    per[vp.name] = await p.evaluate(auditInPage, { phone: vp.name === '390' });
    if (process.env.TP31_SHOTS) await p.screenshot({ path: `/tmp/tp31/${id}-${vp.name}.png`, fullPage: true });
    await ctx.close();
  }
  return per;
}

let ids;
async function designIds() {
  if (!ids) { const b = backend.templates.TEMPLATES; ids = b.filter((t) => t.editable && t.layout === 'editable' && t.designClass).map((t) => t.id); }
  return ids;
}

const total = 80;   // 76 designs today; empty batches skip
for (let i = 0; i < Math.ceil(total / BATCH); i += 1) {
  test(`TP31 designs batch ${i + 1}: layout at 390px and 1280px`, async ({ browser }) => {
    const all = await designIds();
    const only = process.env.TP31_ONLY ? process.env.TP31_ONLY.split(',') : null;   // debugging: audit just these designs
    const mine = (only ? all.filter((x) => only.includes(x)) : all).slice(i * BATCH, (i + 1) * BATCH);
    test.skip(mine.length === 0, 'no designs in this batch');
    if (existsSync(OUT)) results = JSON.parse(readFileSync(OUT, 'utf8')).results || {};
    for (const id of mine) results[id] = await auditDesign(browser, id);
    const bad = Object.entries(results).filter(([k]) => mine.includes(k)).flatMap(([k, per]) => Object.entries(per).flatMap(([vp, o]) => Object.entries(o).filter(([k, l]) => k !== 'checked' && l.length).map(([kind, l]) => `${k}@${vp} ${kind}: ${l.slice(0, 4).join(' | ')}`)));
    mkdirSync('docs/video-pages/browser-results', { recursive: true });
    const failing = Object.values(results).reduce((n, per) => n + Object.values(per).reduce((m, o) => m + (Object.entries(o).some(([k, l]) => k !== 'checked' && l.length) ? 1 : 0), 0), 0);
    writeFileSync(OUT, `${JSON.stringify({ note: 'Stand-in services (not production). Per design and viewport: lists of problems found (overflow, clipped, covered, tap<36 at 390 only, video).', designsAudited: Object.keys(results).length, failingDesignViewports: failing, results }, null, 1)}\n`);
    if (process.env.TP31_BASELINE) return;   // only records (used for the before count)
    expect(bad, bad.join('\n')).toEqual([]);
  });
}
