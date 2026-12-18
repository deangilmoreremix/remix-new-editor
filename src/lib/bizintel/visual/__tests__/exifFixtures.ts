/** Builds small real JPEGs with EXIF (orientation, camera, GPS) so the report logic is tested on real bytes. */
import { createRequire } from 'node:module'

// Loaded on first use so a missing @napi-rs/canvas only skips the tests that need it instead of breaking the import.
const createCanvas = (w: number, h: number): any => createRequire(import.meta.url)('@napi-rs/canvas').createCanvas(w, h)

const u16 = (n: number) => [n & 255, (n >> 8) & 255]
const u32 = (n: number) => [n & 255, (n >> 8) & 255, (n >> 16) & 255, (n >>> 24) & 255]
const asc = (s: string) => [...s].map((c) => c.charCodeAt(0)).concat([0])

interface Entry { tag: number; type: 1 | 2 | 3 | 4 | 5; count: number; data: number[] }
const entry = (tag: number, type: Entry['type'], count: number, data: number[]): Entry => ({ tag, type, count, data })

function ifd(entries: Entry[], base: number): { bytes: number[]; size: number } {
  const n = entries.length
  const headLen = 2 + n * 12 + 4
  const out: number[] = [...u16(n)]
  const tail: number[] = []
  for (const e of entries) {
    out.push(...u16(e.tag), ...u16(e.type), ...u32(e.count))
    if (e.data.length <= 4) out.push(...e.data, ...new Array(4 - e.data.length).fill(0))
    else { out.push(...u32(base + headLen + tail.length)); tail.push(...e.data) }
  }
  out.push(0, 0, 0, 0)
  return { bytes: [...out, ...tail], size: headLen + tail.length }
}

const rational = (n: number, d: number) => [...u32(n), ...u32(d)]
const dms = (deg: number) => { const d = Math.floor(deg), m = Math.floor((deg - d) * 60), s = Math.round(((deg - d) * 60 - m) * 60 * 100); return [...rational(d, 1), ...rational(m, 1), ...rational(s, 100)] }

export function exifApp1(o: { orientation?: number; make?: string; model?: string; gps?: { lat: number; lon: number } }): Uint8Array {
  const gpsBase = 8 + 2 + 5 * 12 + 4 + 64 // generous: computed below precisely
  void gpsBase
  // Layout: TIFF header (8) | IFD0 | GPS IFD. IFD0 length is known after assembling, so build twice.
  const build = (gpsOffset: number) => {
    const e0: Entry[] = []
    if (o.make) e0.push(entry(0x010f, 2, o.make.length + 1, asc(o.make)))
    if (o.model) e0.push(entry(0x0110, 2, o.model.length + 1, asc(o.model)))
    if (o.orientation) e0.push(entry(0x0112, 3, 1, u16(o.orientation)))
    if (o.gps) e0.push(entry(0x8825, 4, 1, u32(gpsOffset)))
    return ifd(e0.sort((a, b) => a.tag - b.tag), 8)
  }
  const first = build(0)
  const gpsOffset = 8 + first.size
  const main = build(gpsOffset)
  let gps: number[] = []
  if (o.gps) {
    const { lat, lon } = o.gps
    gps = ifd([
      entry(1, 2, 2, asc(lat >= 0 ? 'N' : 'S')), entry(2, 5, 3, dms(Math.abs(lat))), entry(3, 2, 2, asc(lon >= 0 ? 'E' : 'W')), entry(4, 5, 3, dms(Math.abs(lon))),
    ], gpsOffset).bytes
  }
  const tiff = [0x49, 0x49, 0x2a, 0, ...u32(8), ...main.bytes, ...gps]
  const body = [...asc('Exif'), 0, ...tiff].slice(0) // "Exif\0" + extra \0 => "Exif\0\0"
  const len = body.length + 2
  return new Uint8Array([0xff, 0xe1, (len >> 8) & 255, len & 255, ...body])
}

export function makeJpeg(opts: { width: number; height: number; quality?: number; noisy?: boolean; exif?: Parameters<typeof exifApp1>[0] }): Uint8Array {
  const c = createCanvas(opts.width, opts.height)
  const g = c.getContext('2d')
  const grad = g.createLinearGradient(0, 0, opts.width, opts.height)
  grad.addColorStop(0, '#1d4ed8'); grad.addColorStop(1, '#f97316')
  g.fillStyle = grad; g.fillRect(0, 0, opts.width, opts.height)
  if (opts.noisy) { let s = 7; for (let i = 0; i < opts.width * opts.height / 40; i++) { s = (s * 1103515245 + 12345) & 0x7fffffff; g.fillStyle = `rgb(${s & 255},${(s >> 8) & 255},${(s >> 16) & 255})`; g.fillRect(s % opts.width, (s >> 5) % opts.height, 6, 6) } }
  g.fillStyle = '#fff'; g.font = `${Math.round(opts.height / 8)}px sans-serif`; g.fillText('Sample', 20, opts.height / 2)
  const jpg = c.toBuffer('image/jpeg', opts.quality ?? 90)
  if (!opts.exif) return new Uint8Array(jpg)
  const app1 = exifApp1(opts.exif)
  const out = new Uint8Array(jpg.length + app1.length)
  out.set(jpg.subarray(0, 2), 0); out.set(app1, 2); out.set(jpg.subarray(2), 2 + app1.length)
  return out
}

export function makePng(width: number, height: number, alpha = false): Uint8Array {
  const c = createCanvas(width, height)
  const g = c.getContext('2d')
  if (!alpha) { g.fillStyle = '#fff'; g.fillRect(0, 0, width, height) }
  g.fillStyle = '#e11d48'; g.fillRect(width * 0.2, height * 0.2, width * 0.6, height * 0.6)
  return new Uint8Array(c.toBuffer('image/png'))
}
