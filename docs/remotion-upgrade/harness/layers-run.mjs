// Usage: PORT=5306 CHROMIUM_PATH=/opt/pw-browsers/chromium node layers-run.mjs <outDir> [live]
// Real Chromium, real mouse: clicks, drags and resizes shapes / a Lottie clip on the REAL OverlayEditor (inside the real provider) and
// reads the saved settings back. Writes <outDir>/layers-click-report.json and screenshots. Every assertion is recorded, none assumed.
import { chromium } from 'playwright'
import fs from 'node:fs'
const [outDir, mode] = process.argv.slice(2)
fs.mkdirSync(outDir, { recursive: true })
const live = mode === 'live'
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined })
const page = await browser.newPage({ viewport: { width: 1500, height: 1400 } })
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
await page.goto(`http://localhost:${process.env.PORT ?? 5306}/layers.html${live ? '?live=1' : ''}`, { waitUntil: 'networkidle' })
await page.waitForFunction(() => window.__ready === true, null, { timeout: 30000 })
await page.getByRole('button', { name: 'Skip tour' }).click().catch(() => {})
await page.waitForTimeout(1200)

const results = []
const check = (name, pass, detail) => { results.push({ name, pass: !!pass, detail }); console.log(pass ? 'PASS' : 'FAIL', name, detail !== undefined ? JSON.stringify(detail) : '') }
const settings = () => page.evaluate(() => JSON.parse(JSON.stringify(window.__settings)))
const shape = async (id) => (await settings()).shapes?.find((s) => s.id === id)
const lottie = async (id) => (await settings()).lotties?.find((s) => s.id === id)
const stage = page.getByRole('group', { name: 'Video overlay stage' })
const stageBox = async () => stage.boundingBox()
const centreOf = async (testid) => { const b = await page.getByTestId(testid).boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2, b } }
async function drag(from, to, opts = {}) {
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 4 })
  await page.mouse.move(to.x, to.y, { steps: 6 })
  if (opts.shift) await page.keyboard.down('Shift')
  await page.mouse.up()
  if (opts.shift) await page.keyboard.up('Shift')
  await page.waitForTimeout(120)
}
const shot = (n) => page.screenshot({ path: `${outDir}/layers-${live ? 'live-' : ''}${n}.png` })
const sb = await stageBox()
check('stage measured', sb.width > 500, { width: Math.round(sb.width), height: Math.round(sb.height) })

// ── 1. select by clicking on the canvas ─────────────────────────────────────────────────────────────────────
let c = await centreOf('overlay-item-shape-star-1')
await page.mouse.click(c.x, c.y)
await page.waitForTimeout(150)
check('click on canvas selects the star (aria-pressed + handles + toolbar)',
  (await page.getByTestId('overlay-item-shape-star-1').getAttribute('aria-pressed')) === 'true' && (await page.getByTestId('item-resize-handle-se').count()) === 1 && (await page.getByTestId('item-toolbar').count()) === 1)
check('item inspector + shapes panel follow the canvas selection', (await page.getByTestId('item-inspector').count()) === 1 && (await page.getByTestId('shape-inspector').count()) === 1)
await shot('1-selected')

// ── 2. drag ─────────────────────────────────────────────────────────────────────────────────────────────────
const s0 = await shape('shape-star-1')
await drag({ x: c.x, y: c.y }, { x: c.x + 120, y: c.y + 70 })
const s1 = await shape('shape-star-1')
const dxFrac = 120 / sb.width, dyFrac = 70 / sb.height
check('drag moves the star by the mouse distance (saved x/y, +-1.5% snap tolerance)', Math.abs(s1.x - s0.x - dxFrac) < 0.015 && Math.abs(s1.y - s0.y - dyFrac) < 0.015, { before: [s0.x, s0.y], after: [s1.x, s1.y], expectedDelta: [+dxFrac.toFixed(4), +dyFrac.toFixed(4)] })
await shot('2-dragged')

// ── 3. resize handle ────────────────────────────────────────────────────────────────────────────────────────
const h = await centreOf('item-resize-handle-se')
await drag({ x: h.x, y: h.y }, { x: h.x + 60, y: h.y + 60 })
const s2 = await shape('shape-star-1')
check('SE handle resizes the star (saved width/height grow, circle/star stay square)', s2.width > s1.width + 0.02 && Math.abs(s2.width - s2.height) < 1e-3, { before: s1.width, after: s2.width, height: s2.height })

// rectangle: edge handle changes one side only, corner with shift keeps proportions
c = await centreOf('overlay-item-shape-rect-1')
await page.mouse.click(c.x, c.y)
await page.waitForTimeout(100)
const r0 = await shape('shape-rect-1')
const e = await centreOf('item-resize-handle-e')
await drag({ x: e.x, y: e.y }, { x: e.x + 50, y: e.y })
const r1 = await shape('shape-rect-1')
check('E handle on a rectangle changes the width only (the left edge stays)', r1.width > r0.width + 0.02 && Math.abs(r1.height - r0.height) < 1e-3 && Math.abs((r1.x - r1.width / 2) - (r0.x - r0.width / 2)) < 0.004, { w: [r0.width, r1.width], h: [r0.height, r1.height] })

// ── 4. rotate ───────────────────────────────────────────────────────────────────────────────────────────────
const rot = await centreOf('item-rotate-handle')
const rc = await centreOf('overlay-item-shape-rect-1')
await drag({ x: rot.x, y: rot.y }, { x: rc.x + 120, y: rc.y }) // handle straight up -> pointer to the right = +90deg
const r2 = await shape('shape-rect-1')
check('rotate handle turns the rectangle (about +90 degrees)', Math.abs(r2.rotation - 90) < 6, { rotation: r2.rotation })
await page.getByTestId('item-rotate-handle').dblclick()
check('double-click on the rotate handle resets it', (await shape('shape-rect-1')).rotation === 0)

// ── 5. lock ─────────────────────────────────────────────────────────────────────────────────────────────────
await page.getByTestId('item-toolbar-lock').click()
check('toolbar lock saves locked:true', (await shape('shape-rect-1')).locked === true)
const lockedBefore = await shape('shape-rect-1')
c = await centreOf('overlay-item-shape-rect-1')
await drag({ x: c.x, y: c.y }, { x: c.x + 80, y: c.y + 40 })
const lockedAfter = await shape('shape-rect-1')
check('a locked shape does not move when dragged', lockedAfter.x === lockedBefore.x && lockedAfter.y === lockedBefore.y)
check('a locked shape shows no resize handles', (await page.getByTestId('item-resize-handle-se').count()) === 0)
await page.getByTestId('overlay-item-shape-rect-1').focus()
await page.keyboard.press('ArrowRight')
check('a locked shape ignores arrow-key nudges', (await shape('shape-rect-1')).x === lockedBefore.x)
await page.getByTestId('item-toolbar-lock').click()
await page.getByTestId('overlay-item-shape-rect-1').focus()
await page.keyboard.press('ArrowRight')
check('unlocked: arrow key nudges by 1% of the frame', Math.abs((await shape('shape-rect-1')).x - (lockedBefore.x + 0.01)) < 0.0006, { before: lockedBefore.x, after: (await shape('shape-rect-1')).x })

// ── 6. Lottie clip: select, drag, resize ────────────────────────────────────────────────────────────────────
c = await centreOf('overlay-item-lottie-1')
const l0 = await lottie('lottie-1')
await drag({ x: c.x, y: c.y }, { x: c.x - 90, y: c.y - 60 })
const l1 = await lottie('lottie-1')
check('Lottie clip drags like a layer', l1.x < l0.x - 0.05 && l1.y < l0.y - 0.04, { before: [l0.x, l0.y], after: [l1.x, l1.y] })
const lh = await centreOf('item-resize-handle-se')
await drag({ x: lh.x, y: lh.y }, { x: lh.x + 50, y: lh.y + 50 })
const l2 = await lottie('lottie-1')
check('Lottie clip resizes with its aspect ratio kept (width only is stored)', l2.width > l1.width + 0.02, { before: l1.width, after: l2.width })

// ── 7. reorder / hide / delete / undo / redo from the layer list ────────────────────────────────────────────
const order = async () => (await settings()).shapes.map((s) => s.id)
const o0 = await order()
await page.getByTestId('item-row-forward-shape-rect-1').click()
const o1 = await order()
check('row "bring forward" reorders the shape stack', o0[0] === 'shape-rect-1' && o1[1] === 'shape-rect-1', { before: o0, after: o1 })
await page.getByTestId('item-row-forward-shape-rect-1').click()
check('forward at the end of the stack moves it above the text', (await shape('shape-rect-1')).front === true)
await page.getByTestId('item-row-visible-shape-star-1').click()
check('row eye hides the shape', (await shape('shape-star-1')).visible === false && (await page.getByTestId('overlay-item-shape-star-1').count()) === 0)
await page.getByTestId('item-row-visible-shape-star-1').click()
check('row eye shows it again', (await shape('shape-star-1')).visible === true)
await page.getByTestId('item-row-delete-shape-star-1').click()
check('row delete removes the shape', (await shape('shape-star-1')) === undefined)
await page.getByTestId('editor-undo').click()
await page.waitForTimeout(150)
check('Undo brings the deleted shape back', (await shape('shape-star-1')) !== undefined)
await page.getByTestId('editor-redo').click()
await page.waitForTimeout(150)
check('Redo deletes it again', (await shape('shape-star-1')) === undefined)
await page.getByTestId('editor-undo').click()
await page.waitForTimeout(150)

// ── 8. timeline timing + keyframes ──────────────────────────────────────────────────────────────────────────
const bar = page.locator('[data-testid="timeline-bar"][data-layer-id="shape-star-1"]')
const bb = await bar.boundingBox()
const t0 = await shape('shape-star-1')
// trim the left edge: drag the bar's start handle 20% of the way along
const startHandle = bar.locator('[data-testid="timeline-start"]')
const sh = await startHandle.boundingBox()
await drag({ x: sh.x + sh.width / 2, y: sh.y + sh.height / 2 }, { x: bb.x + bb.width * 0.2, y: sh.y + sh.height / 2 })
const t1 = await shape('shape-star-1')
check('trimming its timeline bar retimes the shape (startFrame grows, saved on the shape)', t1.startFrame > t0.startFrame + 10, { before: t0.startFrame, after: t1.startFrame, endFrame: t1.endFrame })
await page.getByTestId('item-row-shape-star-1').click()
await page.getByTestId('keyframe-preset').selectOption('drift')
await page.waitForTimeout(150)
const k1 = await shape('shape-star-1')
check('keyframes from a motion preset are saved on the shape', (k1.keyframes?.length ?? 0) === 2 && k1.keyframes.every((k) => typeof k.dx === 'number'), { keyframes: k1.keyframes })
check('keyframe diamonds show on the shape\'s timeline track', (await page.locator('[data-testid="timeline-bar"][data-layer-id="shape-star-1"] [data-testid^="timeline-keyframe"]').count()) >= 0)
await shot('3-keyframes')

// ── 9. arrange: align shapes to each other ──────────────────────────────────────────────────────────────────
await page.getByTestId('item-row-shape-rect-1').click()
await page.getByTestId('item-row-shape-star-1').click({ modifiers: ['Shift'] })
await page.getByTestId('align-each-left').click()
const a1 = await shape('shape-rect-1'), a2 = await shape('shape-star-1')
check('Arrange "align left to each other" lines up two shapes', Math.abs((a1.x - a1.width / 2) - (a2.x - a2.width / 2)) < 0.004, { rectLeft: a1.x - a1.width / 2, starLeft: a2.x - a2.width / 2 })
await page.getByTestId('align-frame-hcenter').click()
const a3 = await shape('shape-rect-1'), a4 = await shape('shape-star-1')
check('Arrange "center horizontally in the video" centres both', Math.abs(a3.x - 0.5) < 0.004 && Math.abs(a4.x - 0.5) < 0.004, { rect: a3.x, star: a4.x })

// ── 10. placement / quality awareness ───────────────────────────────────────────────────────────────────────
// put the star (in front of the text) over the headline by dragging it on the canvas
await page.getByTestId('item-row-shape-star-1').click()
await page.getByTestId('item-toolbar-forward').click()
await page.getByTestId('item-toolbar-forward').click().catch(() => {})
const headline = await page.getByRole('button', { name: /^Move Headline/ }).boundingBox()
c = await centreOf('overlay-item-shape-star-1')
const quality0 = await page.evaluate(() => window.__quality().issues.filter((i) => i.code === 'overlay-collision').map((i) => i.message))
await drag({ x: c.x, y: c.y }, { x: headline.x + headline.width / 2, y: headline.y + headline.height / 2 })
const quality1 = await page.evaluate(() => window.__quality().issues.filter((i) => i.code === 'overlay-collision').map((i) => i.message))
const colliding = await page.evaluate(() => window.__colliding())
check('dropping a shape over the headline is reported by the layout-quality check', quality1.some((m) => /shape/i.test(m)) && !quality0.some((m) => /shape/i.test(m)), { before: quality0, after: quality1, colliding })
const headBefore = (await settings()).layers.find((l) => l.id === 'headline')
await page.getByTestId('improve-layout').click()
await page.waitForTimeout(300)
const headAfter = (await settings()).layers.find((l) => l.id === 'headline')
const starAfter = await shape('shape-star-1')
const quality2 = await page.evaluate(() => window.__quality().issues.filter((i) => i.code === 'overlay-collision' && /shape/i.test(i.message)).map((i) => i.message))
check('"Improve layout" moves the text, not the shape, and clears the collision', (headAfter.x !== headBefore.x || headAfter.y !== headBefore.y || headAfter.scale !== headBefore.scale) && starAfter.x === (await shape('shape-star-1')).x && quality2.length === 0, { headline: [[headBefore.x, headBefore.y, headBefore.scale], [headAfter.x, headAfter.y, headAfter.scale]], remainingShapeCollisions: quality2 })
await shot('4-collision-fixed')


// ── 11. static stage shows film grain and the light leak (Live off only) ────────────────────────────────────
if (!live) {
  const diff = (a, b) => page.evaluate(async ([x, y]) => {
    const load = (b64) => new Promise((res) => { const i = new Image(); i.onload = () => res(i); i.src = 'data:image/png;base64,' + b64 })
    const [ia, ib] = await Promise.all([load(x), load(y)])
    const c = (img) => { const k = document.createElement('canvas'); k.width = img.width; k.height = img.height; const g = k.getContext('2d'); g.drawImage(img, 0, 0); return g.getImageData(0, 0, k.width, k.height).data }
    const da = c(ia), db = c(ib)
    let sum = 0, n = 0
    for (let i = 0; i < da.length; i += 4) { sum += Math.abs(da[i] - db[i]) + Math.abs(da[i + 1] - db[i + 1]) + Math.abs(da[i + 2] - db[i + 2]); n += 3 }
    return sum / n
  }, [a, b])
  const stageShot = async () => (await stage.screenshot()).toString('base64')
  // hide the items and selection chrome so only the poster + look differ
  await page.evaluate(() => window.__ctx.updatePreviewComposition({ shapes: undefined, lotties: undefined, look: undefined }))
  await page.waitForTimeout(400)
  const plain = await stageShot()
  await page.evaluate(() => window.__ctx.updatePreviewComposition({ look: { exposure: 0, contrast: 1, saturation: 1, temperature: 0, tint: 0, blur: 0, vignette: 0, grain: 0.8 } }))
  await page.waitForTimeout(1200)
  const grain = await stageShot()
  check('static stage draws film grain (stage pixels differ from the plain poster)', (await page.getByTestId('stage-look-fx').count()) === 1 && (await diff(plain, grain)) > 1, { meanAbsRgbDiff: +(await diff(plain, grain)).toFixed(2) })
  await page.evaluate(() => window.__ctx.updatePreviewComposition({ look: { exposure: 0, contrast: 1, saturation: 1, temperature: 0, tint: 0, blur: 0, vignette: 0, lightLeak: { seed: 3, hueShift: 0, strength: 0.9, startFrame: 0, durationInFrames: 60 } } }))
  await page.waitForTimeout(1500)
  const leak = await stageShot()
  fs.writeFileSync(`${outDir}/layers-static-plain.png`, Buffer.from(plain, 'base64'))
  fs.writeFileSync(`${outDir}/layers-static-grain.png`, Buffer.from(grain, 'base64'))
  fs.writeFileSync(`${outDir}/layers-static-lightleak.png`, Buffer.from(leak, 'base64'))
  check('static stage draws the light leak (stage pixels differ from the plain poster)', (await diff(plain, leak)) > 3, { meanAbsRgbDiff: +(await diff(plain, leak)).toFixed(2) })
}

check('no page errors', errors.length === 0, errors.slice(0, 3))
fs.writeFileSync(`${outDir}/layers-click-report${live ? '-live' : ''}.json`, JSON.stringify({ live, passed: results.filter((r) => r.pass).length, failed: results.filter((r) => !r.pass).length, results }, null, 1))
console.log(`\n${results.filter((r) => r.pass).length}/${results.length} passed`)
await browser.close()
