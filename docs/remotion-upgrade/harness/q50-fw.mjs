// final50 item 5: replay Remotion's findWords (wrap each segment in a span, measure) on the live preview and compare with the Range rect of the same glyph. usage: PORT= CHROMIUM_PATH= node q50-fw.mjs 9:16 grad|plain
import { chromium } from 'playwright'
const ASPECT = process.argv[2] ?? '9:16', kind = process.argv[3] ?? 'grad'
const HIDE = { businessName: { visible: false }, headline: { visible: false }, offer: { visible: false }, cta: { visible: false }, tagline: { visible: false }, logo: { visible: false }, productImage: { visible: false }, serviceImage: { visible: false } }
const LONG = 'Reliable comfort for every home and every season of the year, installed by certified local technicians\nBook a visit this week and save'
const c = { id: 'jg', aspect: ASPECT, frame: 90, brand: { businessName: '', headline: LONG, offer: '', cta: '' }, layerPatch: { ...HIDE, headline: { visible: true, color: '#ffffff', x: 0.5, y: 0.3, scale: 0.06, textAlign: process.env.ALIGN ?? 'justify', typography: kind === 'grad' ? { gradient: { from: '#ff0000', to: '#0000ff', angle: 90 } } : {} } } }
const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
const p = await b.newPage({ viewport: { width: 1000, height: 1800 } })
await p.goto(`http://localhost:${process.env.PORT}/`, { waitUntil: 'networkidle' }); await p.waitForFunction(() => window.__ready === true)
await p.evaluate((cc) => window.__mount(cc), c); await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(800)
const variants = process.env.VARIANTS ? JSON.parse(process.env.VARIANTS) : [{}]
for (const v of variants) { await p.evaluate((vv) => { window.__css = vv }, v)
const out = await p.evaluate(() => { const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); let node; while ((node = w.nextNode())) if (node.data.includes('year,')) break; const span = node.parentElement; if (window.__css) Object.assign(span.style, window.__css); const orig = span.textContent
  const r = document.createRange(); const res = []
  const seg = new Intl.Segmenter('en', { granularity: 'word' })
  const before = []; for (let i = 0; i < orig.length; i++) { r.setStart(node, i); r.setEnd(node, i + 1); before.push(r.getBoundingClientRect().left) }
  for (const { index, segment } of seg.segment(orig)) { const t = document.createTextNode(orig.slice(0, index)), a = document.createTextNode(orig.slice(index + segment.length)); const s = document.createElement('span'); s.textContent = segment; span.textContent = ''; span.append(t, s, a); const q = s.getBoundingClientRect(); span.textContent = orig; res.push([segment, +q.left.toFixed(2), +before[index].toFixed(2), +(q.left - before[index]).toFixed(2)]) }
  span.textContent = orig; const cs = getComputedStyle(span); const cx = document.createElement('canvas').getContext('2d'); cx.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`; cx.letterSpacing = cs.letterSpacing; const m = (t) => cx.measureText(t).width; const k = 1080 / document.querySelector('[style*="aspect-ratio"]').getBoundingClientRect().width; window.__k = { kern: m('r,') - m('r') - m(','), m_comma: m(','), m_r: m('r'), scaleK: k, font: cx.font };
  const i = res.findIndex((x) => x[0] === ','); return [res.slice(i - 2, i + 1), window.__k] })
console.log(kind, ASPECT, JSON.stringify(v), JSON.stringify(out[0].find((x) => x[0] === ',')), JSON.stringify(out[1].kern)) }
await b.close()
