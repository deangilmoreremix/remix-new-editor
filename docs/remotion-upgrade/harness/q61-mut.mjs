import { chromium } from 'playwright'
import { PNG } from 'pngjs'
const [id, aspect, frame] = process.argv.slice(2)
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
const page = await browser.newPage({ viewport: { width: 2000, height: 1200 } })
await page.goto(`http://localhost:${process.env.PORT}/`, { waitUntil: 'networkidle' }); await page.waitForFunction(() => window.__ready === true)
const info = await page.evaluate((c) => window.__cmpInfo(c), { id, aspect })
await page.evaluate((c) => window.__cmpMount(c), { id, aspect, frame: +frame })
const shot = async () => PNG.sync.read(await page.screenshot({ clip: { x: 0, y: 0, width: info.width, height: info.height } }))
const px = (p, x, y) => [0, 1, 2].map((k) => p.data[(y * p.width + x) * 4 + k]).join(',')
const row = (p) => [80, 81, 82, 83, 84, 85].map((x) => px(p, x, 300)).join(' | ') + '   top: ' + [106, 107, 108, 109, 110].map((y) => px(p, 200, y)).join(' | ')
console.log('base ', row(await shot()))
const muts = { ancTransform: "let a=el.parentElement;while(a&&a.id!=='stage'){a.style.transform='none';a=a.parentElement}", ancOvh: "let a=el.parentElement;while(a&&a.id!=='stage'){a.style.overflow='visible';a=a.parentElement}", img480: "el.style.backgroundSize='auto 100%'", noBgRepeatCover: "el.style.backgroundSize='100% 100%'", noChildren: "[...el.children].forEach(c=>c.style.display='none')", ovhOnly: "el.style.borderRadius='0'" }
for (const [k, code] of Object.entries(muts)) {
  await page.evaluate((c) => window.__cmpMount(c), { id, aspect, frame: +frame })
  await page.evaluate((code) => { const el = [...document.getElementById('stage').querySelectorAll('*')].find((e) => getComputedStyle(e).backgroundImage.includes('url(')); new Function('el', code)(el) }, code)
  console.log(k.padEnd(10), row(await shot()))
}

await page.evaluate((c) => window.__cmpMount(c), { id, aspect, frame: +frame })
await page.evaluate(() => { const el = [...document.getElementById('stage').querySelectorAll('*')].find((e) => getComputedStyle(e).backgroundImage.includes('url(')); const cs = getComputedStyle(el); const d = document.createElement('div'); d.id = 'cl'; d.style.cssText = `position:fixed;z-index:99999;left:82.797px;top:108.203px;width:294.125px;height:388.609px;border-radius:14px;overflow:hidden;background-image:${cs.backgroundImage};background-size:cover;background-position:50% 50%;background-repeat:no-repeat;transform:scale(.999094);transform-origin:147.062px 194.305px;`; document.body.appendChild(d) })
console.log('clone', row(await shot()))
await page.evaluate(() => { document.getElementById('cl').style.opacity = '.99547' })
console.log('clone+op', row(await shot()))
await browser.close()
