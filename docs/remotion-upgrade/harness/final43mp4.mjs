// Usage: PORT=<vite> CHROMIUM_PATH=... node final43mp4.mjs <outDir>  (final43: real MP4 exports of multilingual overlay text + caption at three ratios; frame 2.0 s decoded with ffmpeg next to the live preview at the same frame)
import { chromium } from 'playwright'
import fs from 'node:fs'
import { execFileSync } from 'node:child_process'
const [outDir] = process.argv.slice(2)
fs.mkdirSync(outDir, { recursive: true })
const T = {
  ja: { name: '清潔ホーム株式会社', headline: 'プロのハウスクリーニングサービス', offer: '初回ご注文は20%オフ', cta: '今すぐ予約', tagline: '1995年から信頼の清掃', cue: '私たちはお客様のお住まいを丁寧に、お手頃な価格で清掃いたします。' },
  ar: { name: 'شركة النور', headline: 'خدمات التنظيف المنزلي الاحترافية', offer: 'خصم 20% على الطلب الأول', cta: 'احجز الآن', tagline: 'نظافة تثق بها منذ 1995', cue: 'نحن ننظف منزلك بعناية فائقة وبأسعار مناسبة للجميع', language: 'ar' },
  emoji: { name: 'Clean Home 🧼', headline: 'Fresh & clean 🏠✨ family 👨‍👩‍👧‍👦 flag 🇮🇳 wave 👋🏽', offer: '20% off 🎉 first order', cta: 'Book now 🚀', tagline: 'Since 1995 ❤️', cue: 'We clean 🏠 with care ✨ for every family 👨‍👩‍👧‍👦' },
}
const cases = [['ja', '9:16'], ['ar', '16:9'], ['emoji', '1:1'], ['hi', '4:5']].filter(([k]) => !process.env.ONLY || process.env.ONLY === k)
T.hi = { name: 'स्वच्छ घर सेवा', headline: 'पेशेवर घर की सफाई सेवाएँ', offer: 'पहले ऑर्डर पर 20% छूट', cta: 'अभी बुक करें', tagline: '1995 से भरोसेमंद सफाई', cue: 'हम आपके घर की सफाई पूरी देखभाल और सही कीमत पर करते हैं', language: 'hi' }
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined })
const page = await browser.newPage({ viewport: { width: 1000, height: 1800 }, deviceScaleFactor: 1 })
page.on('pageerror', (e) => console.log('pageerror', e.message))
await page.goto(`http://localhost:${process.env.PORT ?? 5484}/`, { waitUntil: 'networkidle' })
await page.waitForFunction(() => window.__ready === true)
for (const [k, aspect] of cases) {
  const t = T[k]
  const id = `${k}-${aspect.replace(':', 'x')}`
  const c = { id, aspect, layout: 'business-introduction', brand: { businessName: t.name, headline: t.headline, offer: t.offer, cta: t.cta, tagline: t.tagline }, capCues: [{ id: 'c', start: 0, end: 4, text: t.cue }], capPreset: 'clean', language: t.language, frame: 60 }
  await page.evaluate((cc) => window.__mount(cc), c); await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(800)
  const m = await page.evaluate(() => { const p = [...document.querySelectorAll('#root div')].find((d) => d.getBoundingClientRect().width >= 900 && d.style.aspectRatio); const r = p.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height } })
  await page.screenshot({ path: `${outDir}/${id}-preview.png`, clip: { x: m.x, y: m.y, width: m.w, height: m.h } })
  const still = await page.evaluate((cc) => window.__capture(cc), c)
  if (still.ok) fs.writeFileSync(`${outDir}/${id}-still.png`, Buffer.from(still.png, 'base64'))
  const r = await page.evaluate((cc) => window.__exportVideo(cc), c)
  if (!r.ok) { console.log(id, 'FAILED', r.reason, r.error); continue }
  const f = `${outDir}/${id}.${r.ext}`
  fs.writeFileSync(f, Buffer.from(r.b64, 'base64'))
  execFileSync('ffmpeg', ['-y', '-v', 'error', '-ss', '2.0', '-i', f, '-frames:v', '1', `${outDir}/${id}-export.png`])
  fs.unlinkSync(f)
  console.log(id, r.ext, r.bytes, 'bytes', r.ms + 'ms', `${r.w}x${r.h}@${r.fps}`)
}
fs.writeFileSync(`${outDir}/report.json`, JSON.stringify(cases.map(([k, a]) => ({ id: `${k}-${a.replace(':', 'x')}`, frame: 60 }))))
await browser.close()
