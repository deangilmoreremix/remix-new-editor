// Usage: node browsers/final54-seg.mjs <firefox|chromium>  : Intl.Segmenter word segmentation of the test strings in one engine (the layout engine's break opportunities).
import { openBrowser, evalAsync } from './driver.mjs'
const B = await openBrowser(process.argv[2], { width: 600, height: 400 })
const d = B.driver
await d.get(`http://127.0.0.1:${process.env.PORT ?? 5532}/layoutcmp.html`)
for (let i = 0; i < 120; i++) { if (await d.executeScript('return window.__ready === true')) break; await new Promise((r) => setTimeout(r, 500)) }
const r = await evalAsync(d, `
  const S = { ja1: 'プロのハウスクリーニングサービス', ja2: '私たちはお客様のお住まいを丁寧に、お手頃な価格で清掃いたします。', ar: 'نحن ننظف منزلك بعناية وبأسعار مناسبة لك ولعائلتك الكريمة.', he: 'אנחנו מנקים את הבית שלכם בקפידה ובמחירים הוגנים לכל המשפחה.' }
  const out = {}
  for (const [k, t] of Object.entries(S)) out[k] = [...new Intl.Segmenter(k.startsWith('ja') ? 'ja' : k, { granularity: 'word' }).segment(t)].map((s) => s.segment).join('|')
  return out`)
console.log(process.argv[2], JSON.stringify(r, null, 1))
await B.close()
