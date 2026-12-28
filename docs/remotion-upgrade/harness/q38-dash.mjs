// slice final38: Blink dashed / dotted border rule vs canvas drawing. usage: CHROMIUM_PATH= node q38-dash.mjs [json cases]
import { chromium } from 'playwright'
import { PNG } from 'pngjs'
import fs from 'node:fs'
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
const page = await browser.newPage({ viewport: { width: 900, height: 700 }, deviceScaleFactor: 1 })
const html = `<html><body style="margin:0;background:#fff"><div id=a style="position:absolute;left:0;top:0"></div><canvas id=c style="position:absolute;left:0;top:0"></canvas></body></html>`
await page.setContent(html)
// render DOM box alone, return RGBA array of region
export async function domBox(c) {
  await page.evaluate((c) => { const a = document.getElementById('a'); a.innerHTML = ''; document.getElementById('c').style.display = 'none'
    const d = document.createElement('div'); d.style.cssText = `position:absolute;left:10px;top:10px;box-sizing:border-box;width:${c.w}px;height:${c.h}px;border:${c.bw}px ${c.style} ${c.color};border-radius:${c.r}px;` + (c.scale ? `transform:scale(${c.scale});transform-origin:0 0;` : ''); a.appendChild(d) }, c)
  const buf = await page.screenshot({ clip: { x: 0, y: 0, width: Math.ceil(c.w * (c.scale || 1)) + 20, height: Math.ceil(c.h * (c.scale || 1)) + 20 } })
  return PNG.sync.read(buf)
}
export async function canvasBox(c, fnSrc) {
  await page.evaluate(({ c, fnSrc }) => { document.getElementById('a').innerHTML = ''; const cv = document.getElementById('c'); cv.style.display = 'block'; cv.width = Math.ceil(c.w * (c.scale || 1)) + 20; cv.height = Math.ceil(c.h * (c.scale || 1)) + 20
    const ctx = cv.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height); ctx.translate(10, 10); if (c.scale) ctx.scale(c.scale, c.scale); (new Function('return ' + fnSrc))()(ctx, c) }, { c, fnSrc })
  const buf = await page.screenshot({ clip: { x: 0, y: 0, width: Math.ceil(c.w * (c.scale || 1)) + 20, height: Math.ceil(c.h * (c.scale || 1)) + 20 } })
  return PNG.sync.read(buf)
}
export function diff(a, b) { let n = 0, s = 0; for (let k = 0; k < a.data.length; k += 4) { const d = Math.abs(a.data[k] - b.data[k]) + Math.abs(a.data[k + 1] - b.data[k + 1]) + Math.abs(a.data[k + 2] - b.data[k + 2]); s += d; if (d > 40) n++ } return { n, s } }
export async function addScript(src) { await page.addScriptTag({ content: src }) }
export async function close() { await browser.close() }
if (import.meta.url === `file://${process.argv[1]}`) {
  // dump an ascii view of one DOM case
  const c = JSON.parse(process.argv[2])
  const p = await domBox(c)
  for (let y = 0; y < p.height; y++) { let s = ''; for (let x = 0; x < p.width; x++) { const k = (y * p.width + x) * 4; s += p.data[k + 1] > 200 ? '.' : p.data[k + 1] > 100 ? '+' : '#' } console.log(s) }
  await close()
}
