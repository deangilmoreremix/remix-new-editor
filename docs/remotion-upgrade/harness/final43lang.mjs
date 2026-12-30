// Usage: PORT=<vite> CHROMIUM_PATH=... node final43lang.mjs <outDir> [langFilter] [aspectFilter]
// final43: product overlay text (business-introduction layout: name, headline, offer, cta, tagline) and a caption cue in Arabic, Hebrew, Hindi, Japanese, Chinese, Korean, Thai and an
// emoji string, in all six aspect ratios: live preview vs export still (hot px, gate 60), plus a tofu check of every grapheme with the product's own font stack.
import { chromium } from 'playwright'
import fs from 'node:fs'
const [outDir, langF, aspF] = process.argv.slice(2)
fs.mkdirSync(outDir, { recursive: true })
const ASPECTS = ['16:9', '9:16', '1:1', '4:5', '4:3', '21:9']
const L = {
  ar: { language: 'ar', name: 'شركة النور', headline: 'خدمات التنظيف المنزلي الاحترافية', offer: 'خصم 20% على الطلب الأول', cta: 'احجز الآن', tagline: 'نظافة تثق بها منذ 1995', cue: 'نحن ننظف منزلك بعناية فائقة وبأسعار مناسبة للجميع' },
  he: { language: 'he', name: 'חברת האור', headline: 'שירותי ניקיון מקצועיים לבית', offer: '20% הנחה על ההזמנה הראשונה', cta: 'הזמינו עכשיו', tagline: 'ניקיון שאפשר לסמוך עליו מאז 1995', cue: 'אנחנו מנקים את הבית שלכם בקפידה ובמחירים הוגנים לכולם' },
  hi: { language: 'hi', name: 'स्वच्छ घर सेवा', headline: 'पेशेवर घर की सफाई सेवाएँ', offer: 'पहले ऑर्डर पर 20% छूट', cta: 'अभी बुक करें', tagline: '1995 से भरोसेमंद सफाई', cue: 'हम आपके घर की सफाई पूरी देखभाल और सही कीमत पर करते हैं' },
  ja: { language: 'ja', name: '清潔ホーム株式会社', headline: 'プロのハウスクリーニングサービス', offer: '初回ご注文は20%オフ', cta: '今すぐ予約', tagline: '1995年から信頼の清掃', cue: '私たちはお客様のお住まいを丁寧に、お手頃な価格で清掃いたします。' },
  zh: { language: 'zh', name: '洁净之家有限公司', headline: '专业家庭清洁服务', offer: '首单立减20%', cta: '立即预订', tagline: '自1995年以来值得信赖', cue: '我们以合理的价格，精心为您的家做清洁，让您住得更舒心。' },
  ko: { language: 'ko', name: '깨끗한집 주식회사', headline: '전문 가정 청소 서비스', offer: '첫 주문 20% 할인', cta: '지금 예약하기', tagline: '1995년부터 믿을 수 있는 청소', cue: '저희는 합리적인 가격으로 고객님의 집을 정성껏 청소해 드립니다.' },
  th: { language: 'th', name: 'บริษัท บ้านสะอาด', headline: 'บริการทำความสะอาดบ้านมืออาชีพ', offer: 'ลด 20% สำหรับการสั่งซื้อครั้งแรก', cta: 'จองเลย', tagline: 'สะอาดไว้ใจได้ตั้งแต่ปี 1995', cue: 'เราทำความสะอาดบ้านของคุณอย่างพิถีพิถันในราคาที่เป็นมิตรกับทุกคน' },
  emoji: { language: undefined, name: 'Clean Home 🧼', headline: 'Fresh & clean 🏠✨ family 👨‍👩‍👧‍👦 flag 🇮🇳 wave 👋🏽 café e\u0301 n\u0303', offer: '20% off 🎉 first order', cta: 'Book now 🚀', tagline: 'Since 1995 ❤️', cue: 'We clean 🏠 with care ✨ for every family 👨‍👩‍👧‍👦 and every budget 💰' },
}
const brandOf = (t) => ({ businessName: t.name, headline: t.headline, offer: t.offer, cta: t.cta, tagline: t.tagline })
const cases = []
for (const [k, t] of Object.entries(L)) for (const a of ASPECTS) {
  if (langF && !k.startsWith(langF)) continue
  if (aspF && a !== aspF) continue
  const id = `${k}-${a.replace(':', 'x')}`
  cases.push({ id: `${id}-ov`, aspect: a, layout: 'business-introduction', brand: brandOf(t), frame: 90, lang: k })
  cases.push({ id: `${id}-cap`, aspect: a, brand: { businessName: '', headline: '', offer: '', cta: '' }, layerPatch: Object.fromEntries(['businessName', 'headline', 'offer', 'cta', 'tagline', 'logo', 'productImage', 'serviceImage'].map((x) => [x, { visible: false }])), frame: 90, capPreset: 'clean', capCues: [{ id: 'c', start: 0, end: 6, text: t.cue }], language: t.language, lang: k })
}
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined })
const page = await browser.newPage({ viewport: { width: 1000, height: 1800 }, deviceScaleFactor: 1 })
page.on('pageerror', (e) => console.log('pageerror', e.message))
await page.goto(`http://localhost:${process.env.PORT ?? 5484}/`, { waitUntil: 'networkidle' })
await page.waitForFunction(() => window.__ready === true)
// tofu check: a grapheme whose rendering (product font stack) equals the rendering of a codepoint no font has
const tofu = await page.evaluate((all) => {
  const c = document.createElement('canvas'); c.width = 160; c.height = 160
  const g = c.getContext('2d', { willReadFrequently: true })
  const draw = (s) => { g.clearRect(0, 0, 160, 160); g.font = '800 96px "Personalization Sans", Inter, ui-sans-serif, system-ui, sans-serif'; g.fillStyle = '#000'; g.textBaseline = 'alphabetic'; g.fillText(s, 10, 110); return Array.from(g.getImageData(0, 0, 160, 160).data.filter((_, i) => i % 4 === 3)).join(',') }
  const missing = draw('\u{10FFFE}')
  const seg = new Intl.Segmenter(undefined, { granularity: 'grapheme' })
  const out = {}
  for (const [k, strs] of Object.entries(all)) {
    const bad = new Set()
    for (const s of strs) for (const { segment } of seg.segment(s)) { if (/^\s+$/.test(segment)) continue; if (draw(segment) === missing) bad.add(segment) }
    out[k] = [...bad]
  }
  return out
}, Object.fromEntries(Object.entries(L).map(([k, t]) => [k, [t.name, t.headline, t.offer, t.cta, t.tagline, t.cue]])))
fs.writeFileSync(`${outDir}/tofu.json`, JSON.stringify(tofu, null, 1))
console.log('tofu', JSON.stringify(tofu))
const report = []
for (const c of cases) {
  await page.evaluate((cc) => window.__mount(cc), c)
  await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(700)
  const m = await page.evaluate(() => { const player = [...document.querySelectorAll('#root div')].find((d) => d.getBoundingClientRect().width >= 900 && d.style.aspectRatio); const fr = player.getBoundingClientRect(); return { x: fr.left, y: fr.top, w: fr.width, h: fr.height } })
  await page.screenshot({ path: `${outDir}/${c.id}-preview.png`, clip: { x: m.x, y: m.y, width: m.w, height: m.h } })
  const cp = await page.evaluate((cc) => window.__capture(cc), c)
  if (!cp.ok) { console.log(c.id, 'export FAILED', cp.error); report.push({ id: c.id, error: cp.error }); continue }
  fs.writeFileSync(`${outDir}/${c.id}-export.png`, Buffer.from(cp.png, 'base64'))
  report.push({ id: c.id, frame: c.frame, w: m.w, h: m.h })
  console.log(c.id, 'ok')
}
fs.writeFileSync(`${outDir}/report.json`, JSON.stringify(report, null, 1))
await browser.close()
