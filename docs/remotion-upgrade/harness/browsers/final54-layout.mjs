// Usage: node browsers/final54-layout.mjs <firefox|chromium> <out.json>: the layoutcmp page's own results (product layoutText vs the browser's wrapping) for every case, in one engine.
import fs from 'node:fs'
import { openBrowser } from './driver.mjs'
const B = await openBrowser(process.argv[2], { width: 900, height: 600 })
const d = B.driver
await d.get(`http://127.0.0.1:${process.env.PORT ?? 5532}/layoutcmp.html`)
for (let i = 0; i < 120; i++) { if (await d.executeScript('return window.__ready === true')) break; await new Promise((r) => setTimeout(r, 500)) }
fs.writeFileSync(process.argv[3], JSON.stringify(await d.executeScript('return window.__cmp'), null, 1))
await B.close()
