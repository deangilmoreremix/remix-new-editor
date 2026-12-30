import { chromium } from 'playwright'
import fs from 'node:fs'
const html = fs.readFileSync(process.argv[2], 'utf8')
const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
const p = await b.newPage({ viewport: { width: 400, height: 260 } })
await p.goto(`http://localhost:${process.env.PORT}/htmlprobe.html`, { waitUntil: 'networkidle' }); await p.waitForFunction(() => window.__ready === true)
const r = await p.evaluate(async (html) => {
  const host = document.createElement('div'); host.style.cssText='position:absolute;left:0;top:0;width:400px;height:260px;background:#335'; host.innerHTML = html; document.body.appendChild(host)
  await document.fonts.ready
  const el = host.querySelector('[data-t]')
  const m = (e) => { const t=[]; const tw=document.createTreeWalker(e,4); for(let n=tw.nextNode();n;n=tw.nextNode()){ const rg=document.createRange(); const o=[]; for(let i=0;i<n.data.length;i++){rg.setStart(n,i);rg.setEnd(n,i+1);const r=rg.getBoundingClientRect();o.push([n.data[i],+r.left.toFixed(2),+r.width.toFixed(2)])} t.push(o)} return t }
  const before = m(el)
  window.__compat(host)
  const after = m(el)
  return { before, after, html: el.outerHTML.slice(0,600) }
}, html)
console.log(JSON.stringify(r, null, 0))
await b.close()
