// Usage: PORT=.. SELENIUM_PATH=.. [FF_HEADED=1 xvfb-run -a] node browsers/final54-measure.mjs <firefox|chromium>
// final54: DOM span width vs canvas measureText width of the justified paragraph's lines (Inter 800, 54 px) in one engine, to explain a different line break between engines.
import { openBrowser, evalAsync } from './driver.mjs'
const B = await openBrowser(process.argv[2], { width: 900, height: 600 })
const d = B.driver
await d.get(`http://127.0.0.1:${process.env.PORT ?? 5532}/layoutcmp.html`)
for (let i = 0; i < 120; i++) { if (await d.executeScript('return window.__ready === true')) break; await new Promise((r) => setTimeout(r, 500)) }
const r = await evalAsync(d, `
  await document.fonts.ready
  const out = {}
  const fam = "Inter, 'IPAGothic', 'DejaVu Sans', sans-serif"
  for (const size of [54, 40.5]) for (const t of ['for every home and', 'Reliable comfort for every home', 'every season of the year,', 'of the year, installed', 'by certified local technicians', 'نحن ننظف منزلك', 'אנחנו מנקים את הבית']) {
    const s = document.createElement('span'); s.style.cssText = 'position:absolute;left:0;top:0;white-space:pre;font:800 ' + size + 'px ' + fam; s.textContent = t; document.body.appendChild(s)
    const dom = s.getBoundingClientRect().width; s.remove()
    const c = document.createElement('canvas').getContext('2d'); c.font = '800 ' + size + 'px ' + fam
    out[size + ' ' + t] = { dom: +dom.toFixed(3), canvas: +c.measureText(t).width.toFixed(3) }
  }
  for (const [name, f, t] of [['arStack', "'IBM Plex Sans Arabic', 'Noto Sans Arabic', 'Segoe UI', Tahoma, Inter, sans-serif", 'نحن ننظف منزلك'], ['arInterOnly', "Inter, sans-serif", 'نحن ننظف منزلك'], ['arDejaVu', "'DejaVu Sans'", 'نحن ننظف منزلك'], ['arTahoma', "Tahoma, sans-serif", 'نحن ننظف منزلك'], ['arSegoe', "'Segoe UI', sans-serif", 'نحن ننظف منزلك'], ['heStack', "'IBM Plex Sans Hebrew', 'Noto Sans Hebrew', 'Segoe UI', Inter, sans-serif", 'אנחנו מנקים את הבית']]) {
    const s = document.createElement('span'); s.style.cssText = 'position:absolute;left:0;top:0;white-space:pre;font:800 54px ' + f; s.textContent = t; document.body.appendChild(s); out['ZZ ' + name] = +s.getBoundingClientRect().width.toFixed(3); s.remove()
  }
  out.inter = document.fonts.check("800 54px Inter")
  return out`)
console.log(process.argv[2], B.driver.getCapabilities ? '' : '', JSON.stringify(r, null, 1))
await B.close()
