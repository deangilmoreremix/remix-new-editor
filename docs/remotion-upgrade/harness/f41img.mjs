// Slice final41: draw a standalone <svg> (as the web renderer does: XMLSerializer -> blob image -> canvas) and count lit pixels, for variants of the markup.
import { chromium } from 'playwright'
import fs from 'node:fs'
const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH }); const p = await b.newPage({ viewport: { width: 960, height: 540 } })
await p.setContent('<body></body>'); await p.evaluate(() => { window.__keep = true })
const font = fs.readFileSync(new URL('../../../public/hyperframes/blocks/assets/fonts/Caveat-700-latin.woff2', import.meta.url)).toString('base64')
const draw = (svg, twice) => p.evaluate(async ([svg, twice]) => {
  const go = () => new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' })) })
  let im = await go(); if (twice) { await new Promise((r) => setTimeout(r, 500)); im = await go() }
  const c = document.createElement('canvas'); c.width = 960; c.height = 540; const x = c.getContext('2d'); x.fillStyle = '#000'; x.fillRect(0, 0, 960, 540); x.drawImage(im, 0, 0)
  const d = x.getImageData(0, 0, 960, 540).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] > 200) n++; window.__png = c.toDataURL(); return n
}, [svg, twice])
const mk = (o = {}) => `<svg xmlns="http://www.w3.org/2000/svg" width="960" height="540" viewBox="0 0 960 540"><style>@font-face{font-family:Caveat;font-weight:700;${o.display ? 'font-display:' + o.display + ';' : ''}src:url(data:font/woff2;base64,${font}) format("woff2")}</style><path id="p" fill="none" d="M 110 350 C 260 240, 450 410, 615 280 S 850 190, 890 210"/><text font-size="46" style="font-family:Caveat,cursive;font-weight:700;fill:#fff"><textPath href="#p" startOffset="4%">${[...'come on this wild journey'].map((c) => `<tspan${o.ts ? ' style="' + o.ts + '"' : ''}>${c}</tspan>`).join('')}</textPath></text></svg>`
console.log('plain', await draw(mk())); fs.writeFileSync(process.env.OUT ?? '/dev/null', Buffer.from((await p.evaluate(() => window.__png ?? '')).replace(/^data:image\/png;base64,/, ''), 'base64'))
console.log('plain twice', await draw(mk(), true))
console.log('swap', await draw(mk({ display: 'swap' })))
console.log('no tspan style (flat text)', await draw(mk().replace(/<\/?tspan>/g, '')))
await b.close()
