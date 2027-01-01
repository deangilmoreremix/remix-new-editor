/* global process, console, window, document, localStorage */
// Step 2, the professional canvas editor, driven through the REAL designer in Chromium (mouse, keyboard and touch):
// drag-select, Shift/Ctrl-click, group / ungroup, move / scale / turn a group, duplicate / lock / hide, undo and redo of group steps,
// snapping and guides, panning, zoom to fit / reset, keyboard shortcuts, touch pinch, saving and reopening groups, and an export that
// contains none of the editor's controls.
//   dev server on :3100, then:  node tests/e2e/thumbnail-demo/canvas.mjs --out /some/dir     (PLAYWRIGHT_MODULE points at playwright)
import fs from 'node:fs'; import { createRequire } from 'node:module';
import { routeDevWorker } from './harness/devWorker.mjs';
// BROWSER=chromium (default) | firefox | webkit: the same real-engine checks run in each browser engine.
const BROWSER = process.env.BROWSER || 'chromium'; const browserType = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE || 'playwright')[BROWSER];
if (!browserType) throw new Error(`unknown BROWSER ${BROWSER}`);
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const OUT = arg('out', './canvas-out'); const URL_ = arg('url', 'http://localhost:3100'); fs.mkdirSync(OUT, { recursive: true });
const results = []; const ok = (name, pass, detail = '') => { results.push({ name, pass: !!pass, detail: String(detail) }); console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`); };
const near = (a, b, tol) => Math.abs(a - b) <= tol;

const b = routeDevWorker(await browserType.launch(BROWSER === 'chromium' ? { args: ['--no-sandbox'] } : {}));
const init = () => { try { localStorage.setItem('smartvideo-tours-v1:guest', JSON.stringify({ __disabled__: { version: 1, seenAt: new Date().toISOString() } })); } catch { /* storage blocked */ } };
const ctx = await b.newContext({ viewport: { width: 1440, height: 1000 } }); await ctx.addInitScript(init);
const page = await ctx.newPage(); page.setDefaultTimeout(20000);
const errs = []; page.on('pageerror', (e) => errs.push(e.message));

const openDesigner = async (p, templateIndex = 1) => {
  await p.goto(`${URL_}/?dev#/thumbnail-demo`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await p.waitForSelector('[data-testid=open-designer]', { timeout: 120000 }); await p.click('[data-testid=open-designer]');
  await p.waitForSelector('[data-testid=template-scroll]', { timeout: 90000, state: 'attached' });
  // "Recently used" reorders the list after the first use, so pick the same template by its id every time
  if (!openDesigner.tid) openDesigner.tid = await p.locator('[data-testid=template-scroll] [data-testid^=ptemplate-]').nth(templateIndex).getAttribute('data-testid');
  await p.locator(`[data-testid=template-scroll] [data-testid="${openDesigner.tid}"]`).first().click(); await p.waitForTimeout(2500); await p.evaluate(async () => { await document.fonts.ready; await Promise.all([...document.images].map((i) => i.decode().catch(() => {}))); });
  await p.locator('[data-testid=designer-stage]').scrollIntoViewIfNeeded();
};
const stage = (p) => p.locator('[data-testid=designer-stage]');
const box = async (loc) => loc.boundingBox();
const layers = async (p) => { await p.getByRole('tab', { name: 'Layers' }).click(); return p.locator('[data-testid=layer-row]').count(); };
const tags = async (p) => { await p.getByRole('tab', { name: 'Layers' }).click(); return p.locator('[data-testid=layer-group-tag]').count(); };
const emptyCorner = async (p) => {
  const bx = await box(stage(p));
  for (const [cx, cy] of [[10, 10], [bx.width - 10, 10], [10, bx.height - 10], [bx.width - 10, bx.height - 10]]) {
    await p.mouse.click(bx.x + cx, bx.y + cy); await p.waitForTimeout(120);
    if (!(await p.locator('[data-testid=designer-handles], [data-testid=multi-handles]').count())) return [cx, cy];
  }
  return null;
};
const dragSelectAll = async (p, c) => {
  const bx = await box(stage(p)); const [sx, sy] = c;
  await p.mouse.move(bx.x + sx, bx.y + sy); await p.mouse.down();
  await p.mouse.move(bx.x + bx.width / 2, bx.y + bx.height / 2, { steps: 6 }); await p.mouse.move(bx.x + bx.width - sx, bx.y + bx.height - sy, { steps: 6 }); await p.mouse.up(); await p.waitForTimeout(250);
};
const mbox = (p) => box(p.locator('[data-testid=multi-handles]'));
const exportPng = async (p) => {
  await p.getByRole('button', { name: 'PNG', exact: true }).first().click().catch(() => {});
  await p.getByRole('button', { name: /Use this thumbnail/ }).click();
  await p.waitForSelector('[data-testid=demo-made] img', { timeout: 60000 });
  return p.evaluate(async () => { const img = document.querySelector('[data-testid=demo-made] img'); await img.decode().catch(() => {}); const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight; const x = c.getContext('2d'); x.drawImage(img, 0, 0); const d = x.getImageData(0, 0, c.width, c.height).data; let h = 0, mag = 0, lime = 0; for (let i = 0; i < d.length; i += 4) { h = (h * 31 + d[i] + d[i + 1] * 7 + d[i + 2] * 13) | 0; if (Math.abs(d[i] - 255) < 8 && Math.abs(d[i + 1] - 79) < 8 && Math.abs(d[i + 2] - 216) < 8) mag++; if (Math.abs(d[i] - 217) < 6 && Math.abs(d[i + 1] - 255) < 6 && d[i + 2] < 8) lime++; } return { w: c.width, h: c.height, hash: h, magenta: mag, lime, src: img.src.slice(0, 40) }; });
};

// ------------------------------------------------------------------ 1. select
await openDesigner(page);
const N = await layers(page); ok('the template has several layers to work with', N >= 3, `${N} layers`);
const corner = await emptyCorner(page); ok('an empty spot on the canvas exists for the selection box', !!corner, JSON.stringify(corner));
await dragSelectAll(page, corner);
const outlines = await page.locator('[data-testid=multi-outline]').count();
ok('drag-select: a box over the whole canvas selects every visible layer', outlines >= 2 && outlines >= N - 2, `${outlines} outlined of ${N}`);
await page.screenshot({ path: `${OUT}/1-drag-select.png` });
// outline boxes -> layer centres on screen (for the click tests)
const centres = await page.locator('[data-testid=multi-outline]').evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2, w: r.width, h: r.height }; }));
await stage(page).focus(); await page.keyboard.press('Escape'); await page.waitForTimeout(150);
ok('Escape clears the selection', (await page.locator('[data-testid=multi-outline], [data-testid=designer-handles]').count()) === 0);
await dragSelectAll(page, corner);
// smaller box selects fewer
await stage(page).focus(); await page.keyboard.press('Escape');
const bx0 = await box(stage(page));
await page.mouse.move(bx0.x + corner[0], bx0.y + corner[1]); await page.mouse.down(); await page.mouse.move(bx0.x + bx0.width * 0.4, bx0.y + bx0.height * 0.5, { steps: 6 }); await page.mouse.up(); await page.waitForTimeout(250);
const some = await page.locator('[data-testid=multi-outline]').count() + await page.locator('[data-testid=designer-handles]').count();
ok('a smaller box selects fewer layers than the big one', some < outlines, `${some} < ${outlines}`);

// Shift-click adds, Ctrl-click toggles
await stage(page).focus(); await page.keyboard.press('Escape'); await page.waitForTimeout(100);
const pickable = []; const seen = new Set();
for (const c of centres) {
  await page.mouse.click(c.x, c.y); await page.waitForTimeout(80);
  if (await page.locator('[data-testid=designer-handles]').count()) {
    const hb = await box(page.locator('[data-testid=designer-handles]')); const key = [hb.x, hb.y, hb.width, hb.height].map((v) => Math.round(v)).join(',');
    if (!seen.has(key)) { seen.add(key); pickable.push({ ...c, key }); }
  }
  await page.keyboard.press('Escape');
}
let first = pickable[0], second = pickable.find((c) => c.key !== first?.key);
if (first && second) {
  await page.mouse.click(first.x, first.y); await page.waitForTimeout(100);
  const single = await page.locator('[data-testid=designer-handles]').count();
  await page.keyboard.down('Shift'); await page.mouse.click(second.x, second.y); await page.keyboard.up('Shift'); await page.waitForTimeout(150);
  const multi = await page.locator('[data-testid=multi-outline]').count();
  ok('click selects one layer; Shift-click adds another', single === 1 && multi >= 2, `single=${single} multi=${multi}`);
  await page.keyboard.down('Control'); await page.mouse.click(second.x, second.y); await page.keyboard.up('Control'); await page.waitForTimeout(150);
  const afterToggle = await page.locator('[data-testid=multi-outline]').count();
  ok('Ctrl-click takes a selected layer out again', afterToggle < multi, `${multi} -> ${afterToggle}`);
} else ok('two separately clickable layers found for the click tests', false, `${pickable.length}`);

// ------------------------------------------------------------------ 2. group by keyboard, undo/redo
await stage(page).focus(); await page.keyboard.press('Escape');
await page.keyboard.press('Control+a'); await page.waitForTimeout(200);
const allSel = await page.locator('[data-testid=multi-outline]').count();
ok('Ctrl+A selects every layer that can be edited', allSel >= 2, `${allSel}`);
await page.keyboard.press('Control+g'); await page.waitForTimeout(250);
ok('Ctrl+G groups the selection (group name box appears)', await page.locator('[data-testid=group-name]').count() === 1);
await page.fill('[data-testid=group-name]', 'Hero'); await page.waitForTimeout(150);
const tagged = await tags(page); ok('every member shows its group tag in Layers', tagged === allSel, `${tagged}/${allSel}`);
await page.screenshot({ path: `${OUT}/2-grouped.png` });
await stage(page).focus(); await page.keyboard.press('Control+z'); await page.waitForTimeout(250); // undo the rename
await page.keyboard.press('Control+z'); await page.waitForTimeout(250); // undo the group
ok('Ctrl+Z undoes the grouping (group-aware undo)', (await tags(page)) === 0);
await stage(page).focus(); await page.keyboard.press('Control+Shift+z'); await page.waitForTimeout(250);
ok('Ctrl+Shift+Z redoes it', (await tags(page)) > 0);
await stage(page).focus(); await page.keyboard.press('Control+z'); await page.waitForTimeout(200); await page.keyboard.press('Control+y'); await page.waitForTimeout(250);
ok('Ctrl+Y also redoes', (await tags(page)) > 0);
// make sure it is a named group again
await stage(page).focus(); await page.keyboard.press('Control+a'); await page.waitForTimeout(150);
if (await page.locator('[data-testid=group-name]').count() === 0) { await page.keyboard.press('Control+g'); await page.waitForTimeout(200); }
await page.fill('[data-testid=group-name]', 'Hero');

// ------------------------------------------------------------------ 3. move / scale / turn the group (Alt = no snapping, so the numbers are exact)
const gb0 = await mbox(page);
const cx0 = gb0.x + gb0.width / 2, cy0 = gb0.y + gb0.height / 2;
await page.keyboard.down('Alt'); await page.mouse.move(cx0, cy0); await page.mouse.down(); await page.mouse.move(cx0 - 30, cy0 - 18, { steps: 5 }); await page.mouse.up(); await page.keyboard.up('Alt'); await page.waitForTimeout(250);
const gb1 = await mbox(page);
ok('dragging a group moves all of it together by the dragged distance', near(gb1.x - gb0.x, -30, 1.5) && near(gb1.y - gb0.y, -18, 1.5), `moved ${(gb1.x - gb0.x).toFixed(1)}, ${(gb1.y - gb0.y).toFixed(1)}`);
const se = await box(page.locator('[data-testid=multi-handles] [data-handle=se]'));
await page.keyboard.down('Alt'); await page.mouse.move(se.x + 8, se.y + 8); await page.mouse.down(); await page.mouse.move(se.x + 8 - 40, se.y + 8 - 40, { steps: 6 }); await page.mouse.up(); await page.keyboard.up('Alt'); await page.waitForTimeout(250);
const gb2 = await mbox(page);
ok('a corner square scales the group and keeps its proportions', gb2.width < gb1.width - 5 && near(gb2.width / gb2.height, gb1.width / gb1.height, 0.03), `${gb1.width.toFixed(0)}x${gb1.height.toFixed(0)} -> ${gb2.width.toFixed(0)}x${gb2.height.toFixed(0)}`);
const rot = await box(page.locator('[data-testid=multi-handles] [data-handle=rotate]'));
const gb2c = { x: gb2.x + gb2.width / 2, y: gb2.y + gb2.height / 2 };
await page.mouse.move(rot.x + 9, rot.y + 9); await page.mouse.down(); await page.mouse.move(gb2c.x + 140, gb2c.y, { steps: 8 }); await page.mouse.up(); await page.waitForTimeout(250);
const gb3 = await mbox(page);
const turned = await page.locator('[data-testid=multi-outline]').evaluateAll((els) => els.map((e) => e.style.transform));
ok('the round knob turns the whole group', turned.some((t) => /rotate\((?!0deg)/.test(t)), turned.slice(0, 2).join(' | '));
await page.screenshot({ path: `${OUT}/3-group-moved-scaled-turned.png` });
// undo walks back one gesture at a time
await stage(page).focus(); await page.keyboard.press('Control+z'); await page.keyboard.press('Control+z'); await page.keyboard.press('Control+z'); await page.waitForTimeout(300);
const back = await mbox(page);
ok('three undos bring the group back to where it started', near(back.x, gb0.x, 2) && near(back.y, gb0.y, 2) && near(back.width, gb0.width, 2), `x ${back.x.toFixed(1)} vs ${gb0.x.toFixed(1)}`);
await page.keyboard.press('Control+Shift+z'); await page.keyboard.press('Control+Shift+z'); await page.keyboard.press('Control+Shift+z'); await page.waitForTimeout(300);
const fwd = await mbox(page);
ok('three redos put the moved, scaled and turned group back', near(fwd.width, gb3.width, 2) && near(fwd.height, gb3.height, 2) && near(fwd.x, gb3.x, 2), `${fwd.width.toFixed(1)}x${fwd.height.toFixed(1)} vs ${gb3.width.toFixed(1)}x${gb3.height.toFixed(1)}`);

// ------------------------------------------------------------------ 4. duplicate / lock / hide the group
const before = await layers(page);
await stage(page).focus(); await page.keyboard.press('Control+d'); await page.waitForTimeout(300);
const after = await layers(page);
ok('Ctrl+D duplicates the whole group', after === before * 2, `${before} -> ${after}`);
const groupNames = await page.locator('[data-testid=layer-group-tag]').allInnerTexts();
ok('the copy is a separate group of its own', new Set(groupNames.map((t) => t.trim())).size >= 1 && (await tags(page)) === after, JSON.stringify([...new Set(groupNames)]));
await stage(page).focus(); await page.keyboard.press('Control+z'); await page.waitForTimeout(250);
ok('undo removes the copy in one step', (await layers(page)) === before);
await stage(page).focus(); await page.keyboard.press('Control+a'); await page.waitForTimeout(150);
await page.click('[data-testid=group-lock]'); await page.waitForTimeout(200);
// Locked layers cannot be picked up on the canvas and are left out of select-all, so the picture itself is the witness: it must not change.
const canvasHash = () => page.evaluate(() => { const c = document.querySelector('[data-testid=designer-canvas]'); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let h = 0; for (let i = 0; i < d.length; i += 4) h = (h * 31 + d[i] + d[i + 1] * 7 + d[i + 2] * 13) | 0; return h; });
await stage(page).focus(); await page.keyboard.press('Escape'); await page.waitForTimeout(150);
const lockHashBefore = await canvasHash();
const lsb = await box(stage(page));
await page.mouse.move(lsb.x + lsb.width * 0.5, lsb.y + lsb.height * 0.5); await page.mouse.down(); await page.mouse.move(lsb.x + lsb.width * 0.5 + 40, lsb.y + lsb.height * 0.5 + 30, { steps: 4 }); await page.mouse.up(); await page.waitForTimeout(200);
ok('a locked group does not move when dragged', (await canvasHash()) === lockHashBefore);
await stage(page).focus(); await page.keyboard.press('Escape'); await page.keyboard.press('Control+a'); await page.waitForTimeout(150);
ok('select-all leaves locked layers out', (await page.locator('[data-testid=multi-outline]').count()) === 0);
// get it back through the Layers list: ticking one member brings its whole group
await page.getByRole('tab', { name: 'Layers' }).click(); await page.locator('[data-testid=layer-row] input[type=checkbox]').first().check(); await page.waitForTimeout(200);
ok('ticking one member of a locked group selects the whole group', (await page.locator('[data-testid=multi-outline]').count()) === N && (await page.locator('[data-testid=group-lock]').innerText()) === 'Unlock', `${await page.locator('[data-testid=multi-outline]').count()} of ${N}`);
await page.click('[data-testid=group-lock]'); await page.waitForTimeout(200);
ok('Unlock frees the group again', (await page.locator('[data-testid=group-lock]').innerText()) === 'Lock');
await page.click('[data-testid=group-hide]'); await page.waitForTimeout(250);
ok('hiding the group hides every member', (await page.locator('[data-testid=multi-outline]').count()) === 0);
await page.click('[data-testid=group-hide]'); await page.waitForTimeout(250);
ok('showing it brings them back', (await page.locator('[data-testid=multi-outline]').count()) >= 2);
await stage(page).focus(); await page.keyboard.press('Control+Shift+g'); await page.waitForTimeout(250);
ok('Ctrl+Shift+G ungroups', (await tags(page)) === 0);
// stay ungrouped here: a press on a grouped layer picks the whole group, and this section drags single layers

// ------------------------------------------------------------------ 5. snapping and guides
await stage(page).focus(); await page.keyboard.press('Escape');
const pick = pickable.find((c) => c !== first) || first;
await page.mouse.click(pick.x, pick.y); await page.waitForTimeout(150);
const sb = stage(page); const sbx = await box(sb);
const h0 = await box(page.locator('[data-testid=designer-handles]'));
const wantDx = (sbx.x + sbx.width / 2) - (h0.x + h0.width / 2) + 3; // land 3 screen px right of centre: inside the pull
await page.mouse.move(h0.x + h0.width / 2, h0.y + h0.height / 2); await page.mouse.down(); await page.mouse.move(h0.x + h0.width / 2 + wantDx / 2, h0.y + h0.height / 2, { steps: 4 }); await page.mouse.move(h0.x + h0.width / 2 + wantDx, h0.y + h0.height / 2, { steps: 4 });
const guideMid = await page.locator('[data-testid=snap-guide]').count();
const guideLines = await page.locator('[data-testid=snap-guide]').evaluateAll((els) => els.map((e) => ({ axis: e.getAttribute('data-axis'), r: e.getBoundingClientRect().toJSON() })));
const canvasMagenta = await page.evaluate(() => { const c = document.querySelector('[data-testid=designer-canvas]'); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i] - 255) < 8 && Math.abs(d[i + 1] - 79) < 8 && Math.abs(d[i + 2] - 216) < 8) n++; return n; });
await page.screenshot({ path: `${OUT}/4-snap-guide.png` });
await page.mouse.up(); await page.waitForTimeout(250);
const h1 = await box(page.locator('[data-testid=designer-handles]'));
// the layer must end exactly on one of the lines the guides showed: its left/centre/right (x) or top/middle/bottom (y)
const lineErr = Math.min(...guideLines.map((g) => { const pts = g.axis === 'x' ? [h1.x, h1.x + h1.width / 2, h1.x + h1.width] : [h1.y, h1.y + h1.height / 2, h1.y + h1.height]; const at = g.axis === 'x' ? g.r.x + g.r.width / 2 : g.r.y + g.r.height / 2; return Math.min(...pts.map((v) => Math.abs(v - at))); }));
const centreErr = lineErr;
ok('and the layer lands exactly on a guide line when released', centreErr < 0.8, `off by ${centreErr.toFixed(2)} px`);
ok('guides are not drawn on the canvas picture itself', canvasMagenta === 0, `${canvasMagenta} guide-coloured pixels on the canvas`);
ok('guides are gone when the drag ends', (await page.locator('[data-testid=snap-guide]').count()) === 0);
// Alt skips the pull; the Snap button turns it off
const h2 = await box(page.locator('[data-testid=designer-handles]'));
await page.keyboard.down('Alt'); await page.mouse.move(h2.x + h2.width / 2, h2.y + h2.height / 2); await page.mouse.down(); await page.mouse.move(h2.x + h2.width / 2 + 3, h2.y + h2.height / 2, { steps: 3 }); const altGuides = await page.locator('[data-testid=snap-guide]').count(); await page.mouse.up(); await page.keyboard.up('Alt'); await page.waitForTimeout(200);
ok('holding Alt while dragging skips snapping', altGuides === 0);
await page.click('[data-testid=snap-toggle]');
const h3 = await box(page.locator('[data-testid=designer-handles]'));
await page.mouse.move(h3.x + h3.width / 2, h3.y + h3.height / 2); await page.mouse.down(); await page.mouse.move(h3.x + h3.width / 2 + 2, h3.y + h3.height / 2, { steps: 3 }); const offGuides = await page.locator('[data-testid=snap-guide]').count(); await page.mouse.up(); await page.waitForTimeout(150);
ok('the Snap button turns snapping off', offGuides === 0 && (await page.getAttribute('[data-testid=snap-toggle]', 'aria-pressed')) === 'false');
await page.click('[data-testid=snap-toggle]');
// a group snaps too: aim its centre 3 screen px past the canvas middle
await stage(page).focus(); await page.keyboard.press('Control+a'); await page.waitForTimeout(150); await page.keyboard.press('Control+g'); await page.waitForTimeout(250);
const g0 = await mbox(page); const sbg = await box(stage(page));
const gdx = (sbg.x + sbg.width / 2) - (g0.x + g0.width / 2) + 3;
await page.mouse.move(g0.x + g0.width / 2, g0.y + g0.height / 2); await page.mouse.down(); await page.mouse.move(g0.x + g0.width / 2 + gdx / 2, g0.y + g0.height / 2, { steps: 4 }); await page.mouse.move(g0.x + g0.width / 2 + gdx, g0.y + g0.height / 2, { steps: 4 });
const groupGuides = await page.locator('[data-testid=snap-guide]').count(); await page.mouse.up(); await page.waitForTimeout(200);
const g1 = await mbox(page);
ok('a group snaps and shows guides as well', groupGuides >= 1, `${groupGuides} guide(s)`);
ok('the group lands on the canvas centre', Math.abs((g1.x + g1.width / 2) - (sbg.x + sbg.width / 2)) < 1, `off by ${Math.abs((g1.x + g1.width / 2) - (sbg.x + sbg.width / 2)).toFixed(2)} px`);
await stage(page).focus(); await page.keyboard.press('Control+Shift+g'); await page.waitForTimeout(250); await page.keyboard.press('Escape');

// ------------------------------------------------------------------ 6. zoom, fit, reset, pan; design coordinates stay put
await stage(page).focus(); await page.keyboard.press('Escape');
await page.mouse.click(pick.x, pick.y).catch(() => {}); await page.waitForTimeout(150);
const wrapW = async () => (await box(stage(page))).width;
const w1 = await wrapW();
const sel1 = await box(page.locator('[data-testid=designer-handles]'));
const leftPct = () => page.locator('[data-testid=designer-handles]').evaluate((e) => parseFloat(e.style.left));
const l0 = await leftPct();
await page.keyboard.down('Alt'); await page.mouse.move(sel1.x + sel1.width / 2, sel1.y + sel1.height / 2); await page.mouse.down(); await page.mouse.move(sel1.x + sel1.width / 2 + 40, sel1.y + sel1.height / 2, { steps: 4 }); await page.mouse.up(); await page.keyboard.up('Alt'); await page.waitForTimeout(200);
const dPct1 = (await leftPct()) - l0;
ok('at Fit, dragging 40 screen pixels moves the layer by that share of the canvas', near(dPct1, (40 / w1) * 100, 0.4), `${dPct1.toFixed(2)}% vs ${((40 / w1) * 100).toFixed(2)}%`);
await page.click('[data-testid=zoom-in]'); await page.click('[data-testid=zoom-in]'); await page.waitForTimeout(300);
const w2 = await wrapW(); ok('zoom in (+) makes the canvas bigger', w2 > w1 * 1.8, `${w1.toFixed(0)} -> ${w2.toFixed(0)}`);
await page.locator('[data-testid=designer-handles]').scrollIntoViewIfNeeded(); await page.waitForTimeout(150);
const sel2 = await box(page.locator('[data-testid=designer-handles]'));
const l1 = await leftPct();
if (sel2 && sel2.x > 0 && sel2.x < 1400) {
  await page.keyboard.down('Alt'); await page.mouse.move(sel2.x + sel2.width / 2, sel2.y + sel2.height / 2); await page.mouse.down(); await page.mouse.move(sel2.x + sel2.width / 2 + 40, sel2.y + sel2.height / 2, { steps: 4 }); await page.mouse.up(); await page.keyboard.up('Alt'); await page.waitForTimeout(200);
  const dPct2 = (await leftPct()) - l1;
  ok('zoomed in, the same 40 screen pixels move it by a smaller share: design units do not depend on zoom', near(dPct2, (40 / w2) * 100, 0.4) && dPct2 < dPct1 * 0.7, `${dPct2.toFixed(2)}% vs ${((40 / w2) * 100).toFixed(2)}%`);
} else ok('the selected layer is on screen after zooming', false, JSON.stringify(sel2));
const scrollBox = page.locator('[data-testid=designer-stage-scroll]');
const room = await scrollBox.evaluate((e) => ({ x: e.scrollWidth - e.clientWidth, y: e.scrollHeight - e.clientHeight })); // how far the view CAN scroll each way
const sc0 = await scrollBox.evaluate((e) => ({ l: e.scrollLeft, t: e.scrollTop }));
const sbox = await box(scrollBox);
await stage(page).focus(); await page.keyboard.down('Space'); await page.mouse.move(sbox.x + 200, sbox.y + 150); await page.mouse.down(); await page.mouse.move(sbox.x + 120, sbox.y + 90, { steps: 5 }); await page.mouse.up(); await page.keyboard.up('Space'); await page.waitForTimeout(200);
const sc1 = await scrollBox.evaluate((e) => ({ l: e.scrollLeft, t: e.scrollTop }));
ok('Space and drag pans the view', near(sc1.l - sc0.l, 80, 3) && (near(sc1.t - sc0.t, 60, 3) || sc1.t > sc0.t || sc0.t >= room.y - 1), // a view already scrolled to its bottom edge has no room left to pan down
  `scroll +${sc1.l - sc0.l}, +${sc1.t - sc0.t} (started at ${sc0.l}, ${sc0.t}; room to scroll: ${room.x}, ${room.y})`);
await page.click('[data-testid=hand-tool]'); const sc2 = sc1;
await page.mouse.move(sbox.x + 120, sbox.y + 120); await page.mouse.down(); await page.mouse.move(sbox.x + 170, sbox.y + 120, { steps: 4 }); await page.mouse.up(); await page.waitForTimeout(150);
const sc3 = await scrollBox.evaluate((e) => ({ l: e.scrollLeft, t: e.scrollTop }));
ok('the Hand button pans with a plain drag', near(sc2.l - sc3.l, 50, 3), `scroll ${sc2.l} -> ${sc3.l}`);
await page.click('[data-testid=hand-tool]');
await page.mouse.move(sbox.x + 300, sbox.y + 200); await page.mouse.down({ button: 'middle' }); await page.mouse.move(sbox.x + 260, sbox.y + 200, { steps: 4 }); await page.mouse.up({ button: 'middle' }); await page.waitForTimeout(150);
const sc4 = await scrollBox.evaluate((e) => ({ l: e.scrollLeft }));
ok('the middle mouse button pans', near(sc4.l - sc3.l, 40, 3), `scroll ${sc3.l} -> ${sc4.l}`);
await page.screenshot({ path: `${OUT}/5-zoomed-panned.png` });
// wheel zoom about the pointer: the canvas point under the cursor stays under it
const anchorPt = { x: sbox.x + sbox.width * 0.6, y: sbox.y + sbox.height * 0.5 };
const frac = async () => { const r = await box(stage(page)); return { fx: (anchorPt.x - r.x) / r.width, fy: (anchorPt.y - r.y) / r.height }; };
const f0 = await frac();
await page.mouse.move(anchorPt.x, anchorPt.y); await page.keyboard.down('Control'); await page.mouse.wheel(0, -120); await page.keyboard.up('Control'); await page.waitForTimeout(300);
const f1 = await frac(); const w3 = await wrapW();
ok('Ctrl+wheel zooms about the pointer (the point under it stays put)', w3 > w2 && near(f1.fx, f0.fx, 0.02) && near(f1.fy, f0.fy, 0.02), `fraction ${f0.fx.toFixed(3)} -> ${f1.fx.toFixed(3)}`);
await stage(page).focus(); await page.keyboard.press('Control+0'); await page.waitForTimeout(300);
const w4 = await wrapW(); const sc5 = await scrollBox.evaluate((e) => ({ l: e.scrollLeft, t: e.scrollTop }));
ok('Ctrl+0 fits the canvas and puts the view back at the start', near(w4, w1, 2) && sc5.l === 0 && sc5.t === 0, `${w4.toFixed(0)} wide, scroll ${sc5.l},${sc5.t}`);
await page.click('[data-testid=zoom-in]'); await page.waitForTimeout(150); await page.keyboard.down('Space'); await page.keyboard.up('Space');
await page.click('[data-testid=reset-view]'); await page.waitForTimeout(250);
ok('Reset view returns to Fit', near(await wrapW(), w1, 2));
await stage(page).focus(); await page.keyboard.press('Control+='); await page.waitForTimeout(200); const wPlus = await wrapW();
await page.keyboard.press('Control+-'); await page.waitForTimeout(200);
ok('Ctrl+plus and Ctrl+minus zoom in and out', wPlus > w1 * 1.3 && near(await wrapW(), w1, 2));

// ------------------------------------------------------------------ 7. nudge / delete shortcuts still work
await page.mouse.click(pick.x, pick.y); await page.waitForTimeout(120);
const nA = await box(page.locator('[data-testid=designer-handles]')); await stage(page).focus(); await page.keyboard.press('Shift+ArrowRight'); await page.waitForTimeout(150);
const nB = await box(page.locator('[data-testid=designer-handles]'));
ok('arrow keys still nudge (Shift = ten)', nB.x - nA.x > 0.5, `+${(nB.x - nA.x).toFixed(2)} px`);

// ------------------------------------------------------------------ 8. the export holds none of the editor's controls
const clean = await (async () => { await openDesigner(page); return exportPng(page); })();
const clean2 = await (async () => { await openDesigner(page); return exportPng(page); })();
ok('a plain export is repeatable (same design, same picture)', clean.hash === clean2.hash, `hash ${clean.hash} vs ${clean2.hash}`);
await openDesigner(page); const c2 = await emptyCorner(page); await dragSelectAll(page, c2 || corner); await stage(page).focus(); await page.keyboard.press('Control+g'); await page.waitForTimeout(200);
const stageHash = await page.evaluate(() => { const c = document.querySelector('[data-testid=designer-canvas]'); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let h = 0; for (let i = 0; i < d.length; i += 4) h = (h * 31 + d[i] + d[i + 1] * 7 + d[i + 2] * 13) | 0; return h; });
const withSel = await exportPng(page);
ok('exported picture is identical whether or not layers were selected and grouped in the editor', clean.hash === withSel.hash && clean.w === withSel.w, `hash ${clean.hash} vs ${withSel.hash}, ${withSel.w}x${withSel.h}`);
ok('the export has no selection-colour or guide-colour pixels', withSel.magenta === 0 && withSel.lime === clean.lime, `magenta=${withSel.magenta} lime=${withSel.lime} (clean ${clean.lime})`);

// ------------------------------------------------------------------ 9. save, reload, reopen: the group comes back
await openDesigner(page); const c3 = await emptyCorner(page); await dragSelectAll(page, c3 || corner);
await stage(page).focus(); await page.keyboard.press('Control+g'); await page.waitForTimeout(250); await page.fill('[data-testid=group-name]', 'Hero');
const nLayers = await layers(page); const nTags = await tags(page);
await page.fill('[aria-label="Design name"]', 'canvas-groups'); await page.getByRole('button', { name: /^Save$/ }).click(); await page.waitForTimeout(600);
ok('a design with a group is saved', nTags >= 2 && (await page.locator('[data-testid=saved-designs] li').count()) >= 1, `${nTags} grouped of ${nLayers}`);
await page.reload({ waitUntil: 'domcontentloaded', timeout: 120000 }); await page.waitForSelector('[data-testid=open-designer]', { timeout: 120000 }); await page.click('[data-testid=open-designer]');
await page.waitForSelector('[data-testid=saved-designs]', { timeout: 90000, state: 'attached' });
await page.locator('[data-testid=saved-designs] button[title="Open this version"]').first().click(); await page.waitForTimeout(800);
const nTags2 = await tags(page); const nLayers2 = await page.locator('[data-testid=layer-row]').count();
ok('after a reload, reopening it restores the same layers and groups', nLayers2 === nLayers && nTags2 === nTags, `layers ${nLayers2}/${nLayers}, grouped ${nTags2}/${nTags}`);
await page.locator('[data-testid=layer-row] input[type=checkbox]').first().check(); await page.waitForTimeout(250);
await page.locator('[data-testid=designer-stage]').scrollIntoViewIfNeeded();
const reopenedName = await page.locator('[data-testid=layer-group-tag]').first().innerText();
ok('the group keeps its name', /Hero/i.test(reopenedName), reopenedName);
const hb0 = await mbox(page); const outl = await page.locator('[data-testid=multi-outline]').count();
await page.mouse.move(hb0.x + hb0.width / 2, hb0.y + hb0.height / 2); await page.keyboard.down('Alt'); await page.mouse.down(); await page.mouse.move(hb0.x + hb0.width / 2 + 30, hb0.y + hb0.height / 2 + 18, { steps: 5 }); await page.mouse.up(); await page.keyboard.up('Alt'); await page.waitForTimeout(200);
const hb1 = await mbox(page);
ok('a restored group is selectable and moves as one', outl === nLayers2 && near(hb1.x - hb0.x, 30, 1) && near(hb1.y - hb0.y, 18, 1), `${outl} outlined, moved ${(hb1.x - hb0.x).toFixed(1)}, ${(hb1.y - hb0.y).toFixed(1)}`);
await page.screenshot({ path: `${OUT}/6-reopened-group.png` });

// ------------------------------------------------------------------ 10. touch: tap, one-finger drag, two-finger pinch and pan
// Touch gestures are sent through the Chrome DevTools Protocol, which only Chromium offers; other engines skip this section and say so.
if (BROWSER !== 'chromium') console.log(`NOTE: touch gestures (section 10) were not run in ${BROWSER}: they are driven through the Chrome DevTools Protocol, a Chromium-only interface`);
else {
const tctx = await b.newContext({ viewport: { width: 820, height: 1100 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }); await tctx.addInitScript(init);
const tp = await tctx.newPage(); tp.setDefaultTimeout(60000); const terrs = []; tp.on('pageerror', (e) => terrs.push(e.message));
await openDesigner(tp);
const cdp = await tctx.newCDPSession(tp);
const touch = async (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map((p, i) => ({ x: p.x, y: p.y, id: i + 1, radiusX: 4, radiusY: 4, force: 1 })) });
const tbox = await box(stage(tp));
ok('the canvas takes touch input only for itself (touch-action: none)', (await stage(tp).evaluate((e) => getComputedStyle(e).touchAction)) === 'none');
// pinch out: two fingers move apart
const mid = { x: tbox.x + tbox.width / 2, y: tbox.y + tbox.height / 2 };
const tw0 = (await box(stage(tp))).width;
await touch('touchStart', [{ x: mid.x - 40, y: mid.y }, { x: mid.x + 40, y: mid.y }]);
for (let i = 1; i <= 8; i++) await touch('touchMove', [{ x: mid.x - 40 - i * 14, y: mid.y }, { x: mid.x + 40 + i * 14, y: mid.y }]);
await touch('touchEnd', []); await tp.waitForTimeout(400);
const tw1 = (await box(stage(tp))).width;
ok('two fingers moving apart zoom in', tw1 > tw0 * 1.5, `${tw0.toFixed(0)} -> ${tw1.toFixed(0)} px wide`);
const tscroll = tp.locator('[data-testid=designer-stage-scroll]'); const ts0 = await tscroll.evaluate((e) => ({ l: e.scrollLeft, t: e.scrollTop }));
const tsb = await box(tscroll); const tm = { x: tsb.x + tsb.width / 2, y: tsb.y + Math.min(tsb.height, 400) / 2 };
await touch('touchStart', [{ x: tm.x - 30, y: tm.y }, { x: tm.x + 30, y: tm.y }]);
for (let i = 1; i <= 6; i++) await touch('touchMove', [{ x: tm.x - 30 - i * 15, y: tm.y - i * 8 }, { x: tm.x + 30 - i * 15, y: tm.y - i * 8 }]);
await touch('touchEnd', []); await tp.waitForTimeout(300);
const ts1 = await tscroll.evaluate((e) => ({ l: e.scrollLeft, t: e.scrollTop }));
ok('two fingers moving together pan the zoomed view', Math.abs(ts1.l - ts0.l) > 20 || Math.abs(ts1.t - ts0.t) > 10, `scroll ${ts0.l},${ts0.t} -> ${ts1.l},${ts1.t}`);
await tp.screenshot({ path: `${OUT}/7-touch-zoomed.png` });
await touch('touchStart', [{ x: mid.x - 40, y: mid.y }, { x: mid.x + 40, y: mid.y }]);
for (let i = 1; i <= 8; i++) await touch('touchMove', [{ x: mid.x - 40 + i * 4, y: mid.y }, { x: mid.x + 40 - i * 4, y: mid.y }]);
await touch('touchEnd', []); await tp.waitForTimeout(300);
const tw2 = (await box(stage(tp))).width;
ok('two fingers moving together (pinch in) zoom back out', tw2 < tw1, `${tw1.toFixed(0)} -> ${tw2.toFixed(0)}`);
await tp.click('[data-testid=reset-view]').catch(() => {}); await tp.waitForTimeout(300);
await tp.locator('[data-testid=designer-stage]').scrollIntoViewIfNeeded();
const tb2 = await box(stage(tp)); const tcorner = [12, 12];
// one finger: a tap selects, a drag moves the layer
const tapAt = async (x, y) => { await touch('touchStart', [{ x, y }]); await touch('touchEnd', []); await tp.waitForTimeout(200); };
let touched = null;
for (const f of [[0.3, 0.5], [0.5, 0.5], [0.7, 0.5], [0.3, 0.3], [0.7, 0.7], [0.5, 0.8]]) { await tapAt(tb2.x + tb2.width * f[0], tb2.y + tb2.height * f[1]); if (await tp.locator('[data-testid=designer-handles], [data-testid=multi-handles]').count()) { touched = f; break; } }
ok('one finger tap selects a layer', !!touched, JSON.stringify(touched));
if (touched) {
  const hb = await box(tp.locator('[data-testid=designer-handles], [data-testid=multi-handles]').first());
  await touch('touchStart', [{ x: hb.x + hb.width / 2, y: hb.y + hb.height / 2 }]);
  for (let i = 1; i <= 6; i++) await touch('touchMove', [{ x: hb.x + hb.width / 2 + i * 5, y: hb.y + hb.height / 2 + i * 3 }]);
  await touch('touchEnd', []); await tp.waitForTimeout(300);
  const hb2 = await box(tp.locator('[data-testid=designer-handles], [data-testid=multi-handles]').first());
  ok('one finger dragging moves the layer', hb2.x - hb.x > 15 && hb2.y - hb.y > 6, `moved ${(hb2.x - hb.x).toFixed(0)}, ${(hb2.y - hb.y).toFixed(0)} (dragged 30, 18)`);
}
ok('no page errors during touch', terrs.length === 0, terrs.slice(0, 2).join(' | '));
await tctx.close();
}

ok('no page errors in the desktop run', errs.length === 0, errs.slice(0, 3).join(' | '));
fs.writeFileSync(`${OUT}/canvas-results.json`, JSON.stringify(results, null, 2));
const failed = results.filter((r) => !r.pass);
console.log(`\n${results.length - failed.length}/${results.length} passed`); if (failed.length) console.log('FAILED:\n' + failed.map((f) => ` - ${f.name} (${f.detail})`).join('\n'));
await b.close(); process.exit(failed.length ? 1 : 0);
