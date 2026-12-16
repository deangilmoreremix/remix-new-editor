/**
 * Compares the product's text layout engine (`layoutText`) with Remotion's official `fitTextOnNLines` / `fitText` on the same strings in a
 * real browser. Both read widths through the same `measureText`; what differs is the wrapping / fitting algorithm. For each engine the result
 * is also checked against the browser's own wrapping at that size (a plain div, normal wrapping) and against the box (does every reported
 * line fit, is the line limit held). Driven by layoutcmp.mjs.
 */
import { fitText, fitTextOnNLines } from '@remotion/layout-utils'
import { layoutText } from '../../../src/features/personalization/shared/personalization/preview/textLayout'

type C = { id: string; text: string; family: string; weight: number; em: number; size: number; width: number; maxLines: number; lh: number }
const INTER = "Inter, 'IPAGothic', 'DejaVu Sans', sans-serif"
const mk = (id: string, text: string, o: Partial<C> = {}): C => ({ id, text, family: INTER, weight: 800, em: -0.02, size: 96, width: 760, maxLines: 3, lh: 1.08, ...o })
export const CASES: C[] = [
  mk('en-short', 'Same-day AC repair'),
  mk('en-headline', 'We fix heating and cooling the same day you call us', { maxLines: 3 }),
  mk('en-long', 'Free estimates on every residential roof replacement in the greater Austin area this month only', { maxLines: 3, size: 80 }),
  mk('en-offer', '20% OFF your first service visit', { weight: 800, em: -0.01, size: 120, maxLines: 2, lh: 1.1 }),
  mk('en-tagline', 'Family owned and operated since 1998', { weight: 500, em: 0.03, size: 44, maxLines: 2, lh: 1.25, width: 520 }),
  mk('en-cta', 'Book your free quote today', { weight: 800, em: 0.01, size: 56, maxLines: 1, lh: 1.15, width: 600 }),
  mk('hyphen', 'Schedule-your-appointment-online-today', { maxLines: 2 }),
  mk('url', 'www.northwindheatingandcooling.com/schedule-service', { size: 64, maxLines: 2, weight: 800 }),
  mk('phone', 'Call (512) 555-0147 now', { maxLines: 1, size: 100, width: 700 }),
  mk('de-compound', 'Heizungsinstallationsunternehmen Donaudampfschifffahrtsgesellschaft', { maxLines: 2, size: 72 }),
  mk('zh', '我们提供当天上门的空调维修和暖气安装服务，欢迎致电预约', { maxLines: 3, size: 72 }),
  mk('ja', '当日対応のエアコン修理と暖房設置。今すぐお電話ください', { maxLines: 3, size: 72 }),
  mk('ko', '당일 에어컨 수리와 난방 설치 서비스를 제공합니다 지금 전화하세요', { maxLines: 3, size: 72 }),
  mk('th', 'บริการซ่อมแอร์และติดตั้งเครื่องทำความร้อนภายในวันเดียว', { maxLines: 3, size: 72 }),
  mk('ar', 'نقوم بإصلاح التكييف والتدفئة في نفس اليوم الذي تتصل بنا', { maxLines: 3, size: 72, family: "Inter, 'DejaVu Sans', sans-serif" }),
  mk('he', 'אנחנו מתקנים מזגנים ומערכות חימום באותו היום שבו אתם מתקשרים', { maxLines: 3, size: 72, family: "Inter, 'DejaVu Sans', sans-serif" }),
  mk('mixed-rtl', 'خدمة سريعة HVAC Austin اتصل الآن', { maxLines: 2, size: 80, family: "Inter, 'DejaVu Sans', sans-serif" }),
  mk('emoji', 'Summer sale is here 🔥🔥 save big on cooling 🧊 this week', { maxLines: 3 }),
  mk('newline', 'Heating & Cooling\nSame-day service\nCall now', { maxLines: 3, size: 80 }),
  mk('single-long', 'Supercalifragilisticexpialidocious', { maxLines: 2, size: 120, width: 600 }),
  mk('tight-1line', 'Northwind Heating and Cooling Services', { maxLines: 1, size: 120, width: 700 }),
]

const probe = document.createElement('div')
probe.style.cssText = 'position:absolute;left:0;top:-20000px;visibility:hidden;'
document.body.appendChild(probe)
function styleFor(c: C, size: number): string {
  return `font-family:${c.family};font-weight:${c.weight};font-size:${size}px;letter-spacing:${c.em}em;line-height:${c.lh};`
}
/** Real width of one line (no wrapping) in the browser. */
function lineW(c: C, size: number, t: string): number {
  probe.innerHTML = ''
  const s = document.createElement('span')
  s.style.cssText = styleFor(c, size) + 'white-space:pre;display:inline-block;'
  s.textContent = t
  probe.appendChild(s)
  return s.getBoundingClientRect().width
}
/** How the browser itself wraps this text in this width at this size (normal wrapping), as lines. */
function browserLines(c: C, size: number): { lines: string[]; overflowX: boolean } {
  probe.innerHTML = ''
  const d = document.createElement('div')
  d.style.cssText = styleFor(c, size) + `width:${c.width}px;white-space:pre-wrap;overflow-wrap:normal;`
  d.textContent = c.text
  probe.appendChild(d)
  const node = d.firstChild as Text
  const lines: string[] = []
  let top = -1e9
  let cur = ''
  const r = document.createRange()
  const Seg = (Intl as any).Segmenter ? new (Intl as any).Segmenter(undefined, { granularity: 'grapheme' }) : null
  const chars: { s: string; i: number }[] = []
  const str = node.data
  if (Seg) { for (const g of Seg.segment(str)) chars.push({ s: g.segment, i: g.index }) } else { Array.from(str).reduce((i, ch) => (chars.push({ s: ch, i }), i + ch.length), 0) }
  for (const ch of chars) {
    r.setStart(node, ch.i); r.setEnd(node, ch.i + ch.s.length)
    const rect = r.getClientRects()[0]
    if (!rect || (rect.width === 0 && ch.s !== '\n')) { cur += ch.s; continue }
    if (Math.abs(rect.top - top) > size * 0.4) { if (cur) lines.push(cur); cur = ''; top = rect.top }
    cur += ch.s
  }
  if (cur) lines.push(cur)
  return { lines: lines.map((l) => l.replace(/\s+$/, '')), overflowX: d.scrollWidth > d.clientWidth + 0.5 }
}
/** A reported line set, drawn one line per row with the engine's size: does it respect the box? */
function judge(c: C, size: number, lines: string[]) {
  const widths = lines.map((l) => lineW(c, size, l))
  const widest = Math.max(0, ...widths)
  const b = browserLines(c, size)
  return {
    size: Math.round(size * 100) / 100,
    lineCount: lines.length,
    lines,
    widestPx: Math.round(widest * 10) / 10,
    fitsWidth: widest <= c.width + 0.5,
    withinMaxLines: lines.length <= c.maxLines,
    browserLineCount: b.lines.length,
    browserWithinMaxLines: b.lines.length <= c.maxLines,
    browserOverflowX: b.overflowX,
    sameBreaksAsBrowser: JSON.stringify(b.lines) === JSON.stringify(lines.map((l) => l.replace(/\s+$/, ''))),
  }
}

async function run() {
  await document.fonts.load(`800 40px Inter`)
  await document.fonts.load(`500 40px Inter`)
  await document.fonts.ready
  const out: unknown[] = []
  for (const c of CASES) {
    const font = { family: c.family, weight: c.weight, letterSpacingEm: c.em }
    const t0 = performance.now()
    const ours = layoutText({ text: c.text, maxWidthPx: c.width, fontSizePx: c.size, font, lineHeight: c.lh, maxLines: c.maxLines })
    const tOurs = performance.now() - t0
    const o: any = { id: c.id, text: c.text, widthPx: c.width, requestedSize: c.size, maxLines: c.maxLines, font: `${c.weight} ${c.em}em` }
    o.ours = { ...judge(c, ours.fontSizePx, ours.lines), source: ours.source, overflowFlag: ours.overflow, shrunk: ours.shrunk, warnings: ours.warnings, ms: Math.round(tOurs * 10) / 10 }
    try {
      const t1 = performance.now()
      const off = fitTextOnNLines({ text: c.text, maxBoxWidth: c.width, maxLines: c.maxLines, fontFamily: c.family, fontWeight: c.weight, letterSpacing: `${c.em}em`, maxFontSize: c.size })
      const tOff = performance.now() - t1
      o.officialN = { ...judge(c, off.fontSize, off.lines.filter((l) => l !== '')), ms: Math.round(tOff * 10) / 10 }
    } catch (e) { o.officialN = { error: String((e as Error).message) } }
    try {
      const ft = fitText({ text: c.text.replace(/\n/g, ' '), withinWidth: c.width, fontFamily: c.family, fontWeight: c.weight, letterSpacing: `${c.em}em` })
      const size = Math.min(c.size, ft.fontSize)
      o.officialFit = { rawSize: Math.round(ft.fontSize * 100) / 100, cappedSize: Math.round(size * 100) / 100, oneLineFits: lineW(c, size, c.text.replace(/\n/g, ' ')) <= c.width + 0.5 }
    } catch (e) { o.officialFit = { error: String((e as Error).message) } }
    out.push(o)
  }
  ;(window as any).__cmp = out
  ;(window as any).__ready = true
}
run()
