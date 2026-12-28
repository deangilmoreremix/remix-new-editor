// Slice final41: count lit pixels of a textPath with per-char tspans carrying one inline property each (plain browser, no renderer).
import { chromium } from 'playwright'
import { PNG } from 'pngjs'
const props = { none: '', anchor: 'text-anchor:start', dominant: 'dominant-baseline:auto', ls: 'letter-spacing:normal', ws: 'word-spacing:0px', stroke: 'stroke:none;stroke-width:1px', fs: 'font-size:46px', fam: 'font-family:Caveat,cursive', fill: 'fill:rgb(244,242,236)', opacity: 'opacity:1', dash: 'stroke-dasharray:none;stroke-dashoffset:0px', fw: 'font-weight:700', fst: 'font-style:normal' }
const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH }); const p = await b.newPage({ viewport: { width: 960, height: 540 } })
for (const [k, v] of Object.entries(props)) {
  const ts = [...'come on this wild journey'].map((c) => `<tspan style="${v}">${c}</tspan>`).join('')
  await p.setContent(`<body style="margin:0;background:#000"><svg width=960 height=540 viewBox="0 0 960 540"><path id=p fill=none d="M 110 350 C 260 240, 450 410, 615 280 S 850 190, 890 210"/><text font-size=46 fill="#fff" style="font-family:serif;font-weight:700"><textPath href="#p" startOffset="4%">${ts}</textPath></text></svg></body>`)
  const png = PNG.sync.read(await p.screenshot()); let n = 0; for (let i = 0; i < png.data.length; i += 4) if (png.data[i] > 200) n++
  console.log(k, n)
}
await b.close()
