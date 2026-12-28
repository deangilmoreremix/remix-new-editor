import { chromium } from 'playwright'
const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
const p = await b.newPage({ viewport: { width: 1000, height: 1800 } })
await p.goto(`http://localhost:${process.env.PORT}/`, { waitUntil: 'networkidle' }); await p.waitForFunction(() => window.__ready === true)
console.log(await p.evaluate(async () => { await document.fonts.load('800 115px "Personalization Sans"'); const c = document.createElement('canvas').getContext('2d'); c.font = '800 115px "Personalization Sans", Inter, sans-serif'; c.letterSpacing = '-2.3px'
  const m = (t) => c.measureText(t).width; return { r_comma: m('r,') - m('r') - m(','), year_comma: m('year,') - m('year') - m(',') , kernOff: (c.fontKerning = 'none', m('year,') - m('year') - m(','))} }))
await b.close()
