/**
 * Real-browser check of the free photo fixes (colour, outline, background, logo mark, format): the REAL canvas adapter (`photoFixesCanvas.ts`) runs in headless
 * Chromium on real image bytes (PNGs drawn on a canvas in the page), and the result files are decoded again and measured.
 *
 *   npx vite build --config scripts/photo-fixes-check/vite.config.mjs && npx tsx scripts/check-photo-fixes.mts [--shots <dir>]
 *
 * Component-level evidence (generated pictures, no network), not the live modal. Pictures are synthetic, so this proves the code paths and the encoded
 * formats, not how pleasing the result is on a customer's real photo.
 */
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { createRequire } from 'node:module'
const require = createRequire(import.meta.url); const { chromium } = require('playwright')
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..'); const DIST = `${ROOT}/scripts/photo-fixes-check/dist`
const arg = (n: string, d: string) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : d }
const SHOTS = arg('--shots', `${ROOT}/docs/personalization/evidence/photo-fixes`); fs.mkdirSync(SHOTS, { recursive: true })
const ok = (m: string) => console.log('ok  ', m); const bad: string[] = []; const fail = (m: string) => { bad.push(m); console.log('FAIL', m) }
const check = (c: unknown, m: string) => (c ? ok(m) : fail(m))
const mime: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }
const server = http.createServer((req, res) => { const p = path.join(DIST, (req.url ?? '/').split('?')[0].replace(/^\/$/, '/index.html')); fs.readFile(p, (e, b) => { if (e) { res.statusCode = 404; res.end(); return } res.setHeader('content-type', mime[path.extname(p)] ?? 'application/octet-stream'); res.end(b) }) })
await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()))
const port = (server.address() as { port: number }).port
const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM || undefined, args: ['--no-sandbox'] })
const page = await browser.newPage({ viewport: { width: 1200, height: 420 } })
await page.addInitScript('window.__name = (f) => f') // tsx wraps named functions with __name; the page has no such helper
page.on('pageerror', (e: Error) => fail(`page error: ${e.message}`))
await page.goto(`http://127.0.0.1:${port}/`); await page.waitForFunction(() => (window as unknown as { pf?: unknown }).pf !== undefined)

const result = await page.evaluate(async () => {
  const pf = (window as unknown as { pf: { applyPhotoFix: (url: string, name: string, fix: unknown) => Promise<{ blob: Blob; format: string; notes: string[]; fileName: string }> } }).pf
  const draw = (w: number, h: number, paint: (c: CanvasRenderingContext2D) => void): string => { const c = document.createElement('canvas'); c.width = w; c.height = h; paint(c.getContext('2d')!); return c.toDataURL('image/png') }
  // A warm, flat "photo": orange cast, narrow brightness range.
  const warm = draw(240, 160, (c) => { const g = c.createLinearGradient(0, 0, 240, 160); g.addColorStop(0, 'rgb(150,110,70)'); g.addColorStop(1, 'rgb(200,150,100)'); c.fillStyle = g; c.fillRect(0, 0, 240, 160) })
  // A cutout: a red disc on full transparency.
  const cutout = draw(200, 200, (c) => { c.fillStyle = 'rgb(220,30,30)'; c.beginPath(); c.arc(100, 100, 60, 0, Math.PI * 2); c.fill() })
  const logo = draw(80, 40, (c) => { c.fillStyle = 'rgb(255,255,255)'; c.fillRect(0, 0, 80, 40); c.fillStyle = 'rgb(0,0,160)'; c.fillRect(10, 10, 60, 20) })
  const backdropPic = draw(400, 100, (c) => { c.fillStyle = 'rgb(255,255,0)'; c.fillRect(0, 0, 200, 100); c.fillStyle = 'rgb(0,255,255)'; c.fillRect(200, 0, 200, 100) })
  const photo = draw(300, 200, (c) => { c.fillStyle = 'rgb(30,110,30)'; c.fillRect(0, 0, 300, 200) })
  const read = async (blob: Blob) => {
    const bmp = await createImageBitmap(blob); const c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height
    const x = c.getContext('2d')!; x.drawImage(bmp, 0, 0); const d = x.getImageData(0, 0, bmp.width, bmp.height)
    const at = (px: number, py: number) => Array.from(d.data.slice((py * bmp.width + px) * 4, (py * bmp.width + px) * 4 + 4))
    const head = Array.from(new Uint8Array(await blob.slice(0, 12).arrayBuffer()))
    return { w: bmp.width, h: bmp.height, at, head, type: blob.type, dataUrl: c.toDataURL('image/png') }
  }
  const out: Record<string, unknown> = {}
  const run = async (key: string, url: string, name: string, fix: unknown, probe: Array<[number, number]>) => {
    try {
      const r = await pf.applyPhotoFix(url, name, fix); const d = await read(r.blob)
      out[key] = { ok: true, fileName: r.fileName, format: r.format, notes: r.notes, w: d.w, h: d.h, type: d.type, head: d.head, px: probe.map(([x, y]) => d.at(x, y)), dataUrl: d.dataUrl }
    } catch (e) { out[key] = { ok: false, error: (e as Error).message } }
  }
  const warmIn = (await read(await (await fetch(warm)).blob()))
  out.warmBefore = warmIn.at(120, 80)
  await run('color', warm, 'warm.png', { kind: 'color' }, [[120, 80]])
  await run('outline', cutout, 'disc.png', { kind: 'outline', color: '#ffffff', radiusPx: 6 }, [[100 + 6, 100 + 6], [100 + 6 + 60 + 3, 100 + 6], [2, 2]])
  await run('background', cutout, 'disc.png', { kind: 'background', backdrop: { kind: 'color', color: '#112233' } }, [[100, 100], [3, 3]])
  await run('gradient', cutout, 'disc.png', { kind: 'background', backdrop: { kind: 'gradient', from: '#ff0000', to: '#0000ff', angleDeg: 180 } }, [[100, 100], [100, 2], [100, 197]])
  await run('pictureBg', cutout, 'disc.png', { kind: 'background', backdrop: { kind: 'image-url', url: backdropPic } }, [[100, 100], [8, 6], [192, 6]])
  await run('logoMark', photo, 'shop.png', { kind: 'logo-mark', logoUrl: logo, options: { corner: 'bottom-right', sizePct: 20, opacity: 1 } }, [[290, 190], [20, 20]])
  await run('jpeg', cutout, 'disc.png', { kind: 'convert', format: 'jpeg' }, [[2, 2], [100, 100]])
  await run('webp', photo, 'shop.png', { kind: 'convert', format: 'webp' }, [[10, 10]])
  await run('png', photo, 'shop.png', { kind: 'convert', format: 'png' }, [[10, 10]])
  await run('outlineNoCutout', photo, 'shop.png', { kind: 'outline', color: '#fff' }, [])
  await run('backgroundNoCutout', photo, 'shop.png', { kind: 'background', backdrop: { kind: 'color', color: '#fff' } }, [])
  await run('colorAlreadyFine', draw(100, 100, (c) => { const g = c.createLinearGradient(0, 0, 100, 0); g.addColorStop(0, 'rgb(0,0,0)'); g.addColorStop(1, 'rgb(255,255,255)'); c.fillStyle = g; c.fillRect(0, 0, 100, 100) }), 'fine.png', { kind: 'color' }, [])
  out.inputs = { warm, cutout, logo, photo, backdropPic }
  return out
})
type R = { ok: boolean; error?: string; fileName?: string; format?: string; notes?: string[]; w?: number; h?: number; type?: string; head?: number[]; px?: number[][]; dataUrl?: string }
const r = result as unknown as Record<string, R> & { warmBefore: number[]; inputs: Record<string, string> }
const sig = (h: number[] | undefined, kind: 'png' | 'jpeg' | 'webp') => !!h && (kind === 'png' ? h[0] === 0x89 && h[1] === 0x50 && h[2] === 0x4e && h[3] === 0x47 : kind === 'jpeg' ? h[0] === 0xff && h[1] === 0xd8 : h[0] === 0x52 && h[1] === 0x49 && h[2] === 0x46 && h[3] === 0x46 && h[8] === 0x57 && h[9] === 0x45 && h[10] === 0x42 && h[11] === 0x50)

// colour
const c = r.color; check(c.ok && c.format === 'png' && sig(c.head, 'png'), 'colour fix returns a real PNG file')
const before = r.warmBefore; const after = c.px![0]
const rel = (p: number[]) => (Math.max(...p.slice(0, 3)) - Math.min(...p.slice(0, 3))) / ((p[0] + p[1] + p[2]) / 3)
check(rel(after) < rel(before) * 0.7, `colour cast is clearly smaller after the fix (${before.slice(0, 3)} -> ${after.slice(0, 3)}; relative ${rel(before).toFixed(2)} -> ${rel(after).toFixed(2)})`)
check(/colour cast|brightness range/i.test((c.notes ?? []).join(' ')), `colour fix says what it changed: ${(c.notes ?? []).join(' ')}`)
check(c.fileName === 'warm-colour.png', `file name is warm-colour.png (${c.fileName})`)
// outline
const o = r.outline; check(o.ok && o.w === 212 && o.h === 212, `outline grows the picture by the outline width on each side (${o.w}x${o.h})`)
check(o.px![0][3] === 255 && o.px![0][0] > 200 && o.px![0][1] < 60, 'the disc itself is untouched (red, opaque)')
check(o.px![1][3] === 255 && o.px![1][0] > 240 && o.px![1][1] > 240, 'just outside the disc is the white outline')
check(o.px![2][3] === 0, 'far corner stays transparent')
// background
const b = r.background; check(b.ok && b.w === 200 && b.h === 200, 'background keeps the picture size')
check(b.px![0][0] > 200 && b.px![0][3] === 255, 'the disc is still on top'); check(b.px![1][0] === 17 && b.px![1][1] === 34 && b.px![1][2] === 51 && b.px![1][3] === 255, 'transparent area is now the brand colour (#112233), opaque')
// gradient and another picture
const gr = r.gradient; check(gr.ok && gr.px![0][0] > 200 && gr.px![0][1] < 80, 'the disc is still on top of the gradient')
check(gr.px![1][0] > 200 && gr.px![1][2] < 60, `the gradient starts red at the top (${gr.px![1]})`); check(gr.px![2][2] > 200 && gr.px![2][0] < 60, `and ends blue at the bottom (${gr.px![2]})`)
const pb = r.pictureBg; check(pb.ok && pb.w === 200 && pb.h === 200, 'another-picture background keeps the cutout size')
check(pb.px![1][0] > 240 && pb.px![1][1] > 240 && pb.px![1][2] < 60, `left of the backdrop picture shows (yellow) behind the cutout (${pb.px![1]})`)
check(pb.px![2][0] < 60 && pb.px![2][1] > 240 && pb.px![2][2] > 240, `right of the backdrop picture shows (cyan), cropped not stretched (${pb.px![2]})`)
// logo mark
const l = r.logoMark; check(l.ok && l.w === 300 && l.h === 200, 'logo mark keeps the photo size')
check(l.px![0][2] > 100 || l.px![0][0] > 200, 'the logo sits in the bottom-right corner'); check(l.px![1][0] === 30 && l.px![1][1] === 110, 'the rest of the photo is unchanged')
// formats
check(r.jpeg.ok && r.jpeg.format === 'jpeg' && sig(r.jpeg.head, 'jpeg'), 'JPG is a real JPEG file'); check(r.jpeg.px![0][0] > 240 && r.jpeg.px![0][1] > 240, 'a see-through picture saved as JPG is white where it was transparent, not black')
check(/white/i.test((r.jpeg.notes ?? []).join(' ')), 'the JPG note says the transparent area was filled with white')
check(r.webp.ok && r.webp.format === 'webp' && sig(r.webp.head, 'webp'), 'WebP is a real WebP file'); check(r.png.ok && sig(r.png.head, 'png'), 'PNG is a real PNG file')
check(r.jpeg.fileName === 'disc-converted.jpg' && r.webp.fileName === 'shop-converted.webp', `file extensions follow the format (${r.jpeg.fileName}, ${r.webp.fileName})`)
// refusals
check(!r.outlineNoCutout.ok && /Remove the background first/.test(r.outlineNoCutout.error ?? ''), 'outline on a picture with no cutout is refused with a plain reason')
check(!r.backgroundNoCutout.ok && /Remove the background first/.test(r.backgroundNoCutout.error ?? ''), 'background on a picture with no cutout is refused with a plain reason')
check(!r.colorAlreadyFine.ok && /balanced/i.test(r.colorAlreadyFine.error ?? ''), `a picture that already looks balanced is not changed (${r.colorAlreadyFine.error})`)

// Contact sheet: input and result side by side.
const sheet = `<body style="margin:0;background:#1b1f2a;color:#fff;font:12px system-ui;display:flex;gap:14px;padding:14px;flex-wrap:wrap">${[
  ['Warm photo', r.inputs.warm], ['Fix colours', c.dataUrl], ['Cutout', r.inputs.cutout], ['Outline', o.dataUrl], ['On brand colour', b.dataUrl], ['On gradient', gr.dataUrl], ['Backdrop', r.inputs.backdropPic], ['On a picture', pb.dataUrl], ['Photo', r.inputs.photo], ['Logo mark', l.dataUrl],
].map(([t, u]) => `<div style="text-align:center"><div style="width:160px;height:130px;display:flex;align-items:center;justify-content:center;background:repeating-conic-gradient(#555 0 25%,#444 0 50%) 0 0/16px 16px"><img src="${u}" style="max-width:160px;max-height:130px"></div>${t}</div>`).join('')}</body>`
await page.setContent(sheet); await page.screenshot({ path: `${SHOTS}/photo-fixes.png` })
fs.writeFileSync(`${SHOTS}/photo-fixes.json`, JSON.stringify({ at: new Date().toISOString(), note: 'Component-level: real canvas adapter in headless Chromium on generated pictures.', results: Object.fromEntries(Object.entries(r).filter(([k]) => k !== 'inputs' && k !== 'warmBefore').map(([k, v]) => [k, { ...(v as R), dataUrl: undefined, head: undefined }])) }, null, 2) + '\n')
await browser.close(); server.close()
console.log(bad.length ? `\n${bad.length} FAILED` : '\nall ok'); process.exit(bad.length ? 1 : 0)
