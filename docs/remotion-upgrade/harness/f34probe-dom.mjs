// Slice final34 probe: run the compat chain step by step on a block's markup in a plain page and print what happens to <sel> (DOM only).
// Usage: PORT=5451 CHROMIUM_PATH=... node f34probe-dom.mjs <blockFile> <selector>
import { chromium } from 'playwright'
import fs from 'node:fs'
import path from 'node:path'
const [file, sel] = process.argv.slice(2)
const repo = path.resolve(import.meta.dirname, '../../..')
const html = fs.readFileSync(path.join(repo, 'public/hyperframes/blocks', file), 'utf8')
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
const pg = await browser.newPage({ viewport: { width: 1920, height: 1080 } })
await pg.goto(`http://localhost:${process.env.PORT}/ml.html`, { waitUntil: 'networkidle' }); await pg.waitForFunction(() => window.__ready === true)
const r = await pg.evaluate(async ([html, sel, repo]) => {
  const d = new DOMParser().parseFromString(html, 'text/html')
  document.body.innerHTML = ''
  const host = document.createElement('div'); host.style.cssText = 'position:absolute;left:0;top:0;width:1920px;height:1080px'; document.body.appendChild(host)
  for (const s of d.querySelectorAll('style')) host.appendChild(s.cloneNode(true))
  const wrap = d.body.firstElementChild.cloneNode(true); wrap.querySelectorAll('script').forEach((s) => s.remove()); host.appendChild(wrap)
  const base = `/@fs${repo}/src/lib/editor/remotion/hyperframes/`
  const m = await import(/* @vite-ignore */ base + 'renderCompat.js')
  const f13 = await import(/* @vite-ignore */ base + 'renderCompatFinal13.js')
  const sp = () => [...host.querySelectorAll(sel + ' > span')].map((c) => ({ attrs: [...c.attributes].filter((a) => a.name !== 'style').map((a) => a.name + '=' + a.value), inline: ['box-shadow','text-shadow','color','background-color','background','top','left','width','height','border','-webkit-text-stroke','filter','opacity'].map((p) => p + ':' + c.style.getPropertyValue(p)).join(' | ') }))
  const dump = (tag) => { const el = host.querySelector(sel); return { tag, html: el ? el.outerHTML.slice(0, 120) : null, spans: sp(), kids: el ? [...el.children].map((c) => { const b = c.getBoundingClientRect(); const cs = getComputedStyle(c); return [c.tagName, c.getAttribute('data-hf-pseudo'), Math.round(b.width * 10) / 10, Math.round(b.height * 10) / 10, cs.backgroundColor, cs.position, cs.display] }) : null } }
  const out = [dump('start'), { n: host.querySelectorAll(sel).length, hud: host.querySelectorAll('#ch-hud').length }]
  m.applyPseudoCompat(host); out.push(dump('pseudo'))
  m.applyRenderCompat(host); out.push(dump('renderCompat'))
  f13.applyRenderCompatFinal13(host); out.push(dump('final13'))
  const strip = (h) => h.replace(/ style="[^"]*"/g, (m) => ' style="' + (m.match(/(border|background-color|color|position|top|left|right|width|height|text-shadow|box-shadow)[a-z-]*: [^;]*;/g) || []).filter((x) => /^(border|background-color|color|position|top|left|right|width|height|text-shadow|box-shadow):/.test(x)).join(' ') + '"')
  out.push({ tag: 'hud', hud: strip(host.querySelector('#ch-hud').innerHTML).slice(0, 4000) })
  return out
}, [html, sel, repo])
for (const x of r) console.log(JSON.stringify(x))
await browser.close()
