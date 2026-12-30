// Usage: PORT=<vite> SELENIUM_PATH=<dir>/node_modules/selenium-webdriver [FF_HEADED=1 xvfb-run -a] node browsers/final54-export.mjs <firefox|chromium> <outDir> [filter]
// final54: the SAME production export (exportPersonalizedVideo) of the features added since the Firefox 162 check, run in Firefox and in Chromium; one frame of each MP4 is decoded with ffmpeg
// (its own tags honoured) into <outDir>/<id>.png. compare54.py compares the two engines' frames.
import fs from 'node:fs'
import { execFileSync } from 'node:child_process'
import { openBrowser, evalAsync } from './driver.mjs'
import { shapeCases } from '../final54-shapecases.mjs'
const [kind, outDir, filter] = process.argv.slice(2)
fs.mkdirSync(outDir, { recursive: true })
const base = `http://127.0.0.1:${process.env.PORT ?? 5532}`
const HIDE = { businessName: { visible: false }, headline: { visible: false }, offer: { visible: false }, cta: { visible: false }, tagline: { visible: false }, logo: { visible: false }, productImage: { visible: false }, serviceImage: { visible: false } }
const head = (id, aspect, text, patch = {}, extra = {}) => ({ page: 'index', id, aspect, t: 2.0, brand: { businessName: '', headline: text, offer: '', cta: '' }, layerPatch: { ...HIDE, headline: { visible: true, color: '#ffffff', x: 0.5, y: 0.45, scale: 0.065, ...patch } }, ...extra })
const LONGH = 'Reliable comfort for every home and every season of the year, installed by certified local technicians'
const LONGP = 'Reliable comfort for every home and every season of the year, installed by certified local technicians\nBook a visit this week and save'
const HE = 'שלום עולם\nשירות מהיר ואמין\nהתקשרו היום'
const NAMELONG = 'The International Association of Certified Heating, Ventilation and Air Conditioning Contractors of Greater Metropolitan Springfield'
const bg = (color, padding = 0.35, radius = 0.4, opacity = 0.85) => ({ typography: { background: { color, opacity, padding, radius } } })
const T = {
  ja: { name: '清潔ホーム株式会社', headline: 'プロのハウスクリーニングサービス', offer: '初回ご注文は20%オフ', cta: '今すぐ予約', tagline: '1995年から信頼の清掃', cue: '私たちはお客様のお住まいを丁寧に、お手頃な価格で清掃いたします。', language: 'ja' },
  ar: { name: 'شركة النور', headline: 'خدمات التنظيف المنزلي الاحترافية', offer: 'خصم 20% على الطلب الأول', cta: 'احجز الآن', tagline: 'نظافة تثق بها منذ 1995', cue: 'نحن ننظف منزلك بعناية وبأسعار مناسبة لك ولعائلتك الكريمة.', language: 'ar' },
  he: { name: 'ניקיון הבית', headline: 'שירותי ניקיון מקצועיים לבית', offer: '20% הנחה על ההזמנה הראשונה', cta: 'הזמינו עכשיו', tagline: 'סומכים עלינו מאז 1995', cue: 'אנחנו מנקים את הבית שלכם בקפידה ובמחירים הוגנים לכל המשפחה.', language: 'he' },
}
const capCase = (k, aspect) => ({ page: 'index', id: `cap-${k}-${aspect.replace(':', 'x')}`, aspect, t: 2.0, layout: 'business-introduction', brand: { businessName: T[k].name, headline: T[k].headline, offer: T[k].offer, cta: T[k].cta, tagline: T[k].tagline }, capCues: [{ id: 'c', start: 0, end: 4, text: T[k].cue }], capPreset: 'clean', language: T[k].language })
const cases = [
  { page: 'index', id: 'longname-9x16', aspect: '9:16', t: 2.5, layout: 'business-introduction', reflow: true, brand: { businessName: NAMELONG, headline: 'Reliable comfort for every home and every season of the year', offer: 'Save $250 on any new system installed before the end of the month', cta: 'Request your free in-home estimate today' } },
  { page: 'index', id: 'longname-16x9', aspect: '16:9', t: 2.5, layout: 'business-introduction', reflow: true, brand: { businessName: NAMELONG, headline: 'Reliable comfort for every home and every season of the year', offer: 'Save $250 on any new system installed before the end of the month', cta: 'Request your free in-home estimate today' } },
  head('textbg-1-16x9-magenta', '16:9', LONGH, bg('#ff00ff')),
  head('textbg-2-9x16-magenta', '9:16', LONGH, { scale: 0.05, ...bg('#ff00ff') }),
  head('textbg-3-1x1-magenta', '1:1', LONGH, bg('#ff00ff')),
  head('textbg-4-left-blue-pad', '16:9', LONGP, { textAlign: 'left', x: 0.1, scale: 0.05, ...bg('#0000ff', 0.4, 0.35, 1) }),
  head('textbg-5-hebrew', '16:9', HE, { scale: 0.07, ...bg('#0000ff', 0.4, 0.35, 1) }),
  head('justify-ps-16x9', '16:9', LONGP, { textAlign: 'justify', y: 0.3, scale: 0.05, typography: { paragraphSpacing: 0.6 } }),
  head('justify-ps-9x16', '9:16', LONGP, { textAlign: 'justify', y: 0.3, scale: 0.05, typography: { paragraphSpacing: 0.6 } }),
  capCase('ja', '9:16'), capCase('ja', '16:9'), capCase('ar', '16:9'), capCase('he', '16:9'),
  ...['16:9', '9:16'].flatMap((a) => shapeCases(a).map((c) => ({ page: 'fx', t: c.frame / 30, ...c, id: `shape-${c.id}` }))),
  { page: 'fx', id: 'transparent-webm', aspect: '16:9', t: 1.5, brand: { businessName: 'Smith & Sons Plumbing', headline: 'Same-day repairs you can trust', offer: '20% off this week', cta: 'Book online today' }, exportOpts: { transparent: true, videoCodec: 'vp9' } },
]
// Short clips (the export time of Firefox on software GL is several times Chromium's): every case only needs the frame at `t`.
for (const c of cases) { if (c.page === 'index') c.patch = { durationInFrames: 90 }; else if (c.id === 'transparent-webm') c.settings = { durationInFrames: 60 } }
const todo = filter ? cases.filter((c) => c.id.includes(filter)) : cases
const B = await openBrowser(kind, { width: 1100, height: 1400 })
const d = B.driver
await d.manage().setTimeouts({ script: 900000, pageLoad: 180000 })
const ver = (await d.getCapabilities()).get('browserVersion')
const waitReady = async () => { for (let i = 0; i < 240; i++) { if (await d.executeScript('return window.__ready === true')) return; await new Promise((r) => setTimeout(r, 500)) } throw new Error('page never became ready') }
const probe = (f) => { try { const s = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=codec_name,pix_fmt,color_range,color_space,color_transfer,color_primaries,width,height,nb_frames', '-of', 'json', f]).toString()).streams[0]; return s } catch (e) { return { error: String(e.message).slice(0, 120) } } }
const report = { browser: kind, version: ver, cases: {} }
let page = null
for (const c of todo) {
  const t0 = Date.now()
  try {
    if (page !== c.page) { await d.get(`${base}/${c.page === 'fx' ? 'fx.html' : 'index.html'}`); await waitReady(); page = c.page }
    const spec = { ...c }
    const r = await evalAsync(d, `return await window.${c.page === 'fx' ? '__fxExportVideo' : '__exportVideo'}(args[0])`, spec)
    if (!r.ok) { report.cases[c.id] = { ok: false, reason: r.reason, error: String(r.error).slice(0, 300), ms: r.ms }; console.log(c.id, 'FAILED', r.reason, String(r.error).slice(0, 200)); continue }
    const f = `${outDir}/${c.id}.${r.ext}`
    fs.writeFileSync(f, Buffer.from(r.b64, 'base64'))
    const info = probe(f)
    execFileSync('ffmpeg', ['-y', '-v', 'error', '-ss', String(c.t), '-i', f, '-frames:v', '1', ...(r.ext === 'webm' ? ['-c:v', 'libvpx-vp9'] : []), `${outDir}/${c.id}.png`].filter((x, i, a) => !(x === '-c:v' || (a[i - 1] === '-c:v'))))
    report.cases[c.id] = { ok: true, ext: r.ext, bytes: r.b64.length * 0.75 | 0, ms: r.ms, wall: Date.now() - t0, w: r.w, h: r.h, frames: r.frames, video: info }
    if (r.ext === 'webm') fs.copyFileSync(f, `${outDir}/${c.id}.webm`)
    else fs.unlinkSync(f)
    console.log(c.id, r.ext, `${r.w}x${r.h}`, `${r.ms}ms`, info.color_range ?? '', info.pix_fmt ?? '')
  } catch (e) { report.cases[c.id] = { ok: false, error: String(e.message ?? e).slice(0, 300) }; console.log(c.id, 'ERROR', String(e.message ?? e).slice(0, 200)); page = null }
}
fs.writeFileSync(`${outDir}/report.json`, JSON.stringify(report, null, 1))
await B.close()
