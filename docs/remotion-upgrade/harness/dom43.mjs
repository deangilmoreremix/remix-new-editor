import { chromium } from 'playwright'
import fs from 'node:fs'
const text = process.argv[2].replace(/\\u([0-9a-fA-F]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16)))
const mode = process.argv[3] ?? 'char'
const HIDE = { businessName: { visible: false }, headline: { visible: false }, offer: { visible: false }, cta: { visible: false }, tagline: { visible: false }, logo: { visible: false }, productImage: { visible: false }, serviceImage: { visible: false } }
const c = { id: 'x', aspect: '16:9', frame: 90, brand: { businessName: '', headline: text, offer: '', cta: '' }, layerPatch: { ...HIDE, headline: { visible: true, color: '#ffffff', x: 0.5, y: 0.45, scale: 0.09, animation: 'none', typography: process.env.NOOUT ? {} : { outline: { color: '#ff0000', width: 0.05 } }, ...(mode === 'plain' ? {} : (mode === 'wordanim' ? { animation: 'slide-up' } : { motion: { stagger: mode } })) } } }
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' })
const p = await b.newPage({ viewport: { width: 1000, height: 1200 } })
await p.goto(`http://localhost:${process.env.PORT ?? 5484}/`, { waitUntil: 'networkidle' }); await p.waitForFunction(() => window.__ready === true)
p.on('console', (m) => { if (m.text().startsWith('MERGE')) console.log(m.text()) }); await p.evaluate(() => { window.__dbgMerge = true }); await p.evaluate((cc) => window.__mount(cc), c); await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(900)
const r = await p.evaluate((process_lines) => {
  const out = []
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  let n; while ((n = w.nextNode())) { if (!n.textContent.trim() || n.parentElement.closest('svg')) continue; const rg = document.createRange(); rg.selectNodeContents(n); const q = rg.getBoundingClientRect(); if (process_lines) { const rs = [...rg.getClientRects()].map((z) => [+z.left.toFixed(1), +z.top.toFixed(1), +z.width.toFixed(1)]); out.push([n.textContent.slice(0, 60), JSON.stringify(rs)]); continue } const pe = n.parentElement; const pr = pe.getBoundingClientRect(); out.push([n.textContent, +q.left.toFixed(2), +q.top.toFixed(2), +q.width.toFixed(2), +q.height.toFixed(2), +pr.top.toFixed(2), +pr.height.toFixed(2), getComputedStyle(pe).display, +pr.left.toFixed(1), +pr.width.toFixed(1), getComputedStyle(pe).whiteSpace, getComputedStyle(pe).wordSpacing]) }
  out.push(['--svgs', document.querySelectorAll('svg').length]); for (const sv of document.querySelectorAll('svg')) { const q = sv.getBoundingClientRect(); const pr = sv.parentElement.getBoundingClientRect(); out.push([sv.outerHTML.slice(0,900), sv.textContent, +q.left.toFixed(2), +q.top.toFixed(2), +q.width.toFixed(2), +q.height.toFixed(2), 'parent', +pr.left.toFixed(2), +pr.top.toFixed(2), +pr.width.toFixed(2), sv.parentElement.tagName, getComputedStyle(sv.parentElement).display]) } return out }, process.env.LINES === '1')
for (const x of r) console.log(JSON.stringify(x))
await b.close()
