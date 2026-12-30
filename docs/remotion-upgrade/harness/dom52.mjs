// Usage: PORT=.. node dom52.mjs  -> DOM stack of the ja 9:16 overlay + caption case at frame 60: elements under the first caption line
import { chromium } from 'playwright'
const t = { name: '清潔ホーム株式会社', headline: 'プロのハウスクリーニングサービス', offer: '初回ご注文は20%オフ', cta: '今すぐ予約', tagline: '1995年から信頼の清掃', cue: '私たちはお客様のお住まいを丁寧に、お手頃な価格で清掃いたします。' }
const c = { id: 'ja', aspect: '9:16', layout: 'business-introduction', brand: { businessName: t.name, headline: t.headline, offer: t.offer, cta: t.cta, tagline: t.tagline }, capCues: [{ id: 'c', start: 0, end: 4, text: t.cue }], capPreset: 'clean', frame: 60 }
const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
const p = await b.newPage({ viewport: { width: 1000, height: 1800 } })
await p.goto(`http://localhost:${process.env.PORT}/`, { waitUntil: 'networkidle' }); await p.waitForFunction(() => window.__ready === true)
await p.evaluate((cc) => window.__mount(cc), c); await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(900)
const r = await p.evaluate(() => {
  const out = []; let k = 0
  for (const e of document.querySelectorAll('.__remotion-player *')) { const rc = e.getBoundingClientRect(); if (rc.width < 5 || rc.bottom < 1440 || rc.top > 1480 || rc.right < 150 || rc.left > 800) continue
    const cs = getComputedStyle(e); k++
    const vis = cs.backgroundImage !== 'none' || cs.backgroundColor !== 'rgba(0, 0, 0, 0)' || cs.opacity !== '1' || cs.maskImage !== 'none' || cs.filter !== 'none' || cs.mixBlendMode !== 'normal' || cs.boxShadow !== 'none' || cs.backdropFilter !== 'none'
    if (vis || e.tagName === 'CANVAS' || e.tagName === 'IMG' || e.tagName === 'VIDEO' || e.tagName === 'SVG') out.push([k, e.tagName, 'op=' + cs.opacity, 'bg=' + cs.backgroundImage, 'bgc=' + cs.backgroundColor, 'mask=' + cs.maskImage.slice(0, 40), 'f=' + cs.filter.slice(0, 40), 'bd=' + cs.backdropFilter, 'blend=' + cs.mixBlendMode, Math.round(rc.left), Math.round(rc.top), Math.round(rc.width), Math.round(rc.height), (e.textContent || '').slice(0, 8)]) }
  return out })
for (const x of r) console.log(JSON.stringify(x))
await b.close()
