/**
 * Service-area map export. A self-contained SVG (no tile requests, so it never taints a canvas and works
 * offline) plus a browser helper that rasterises it to PNG through a canvas. Competitor positions come
 * from OpenStreetMap; the export carries the OpenStreetMap attribution.
 */
import type { LatLon } from './competitorStats'

export interface MapMarker { id: string; name: string; lat: number; lon: number }
export interface ServiceAreaMapInput {
  center: LatLon
  radiusKm: number
  serviceRadiusKm?: number
  competitors: MapMarker[]
  pockets?: Array<LatLon & { nearestCompetitorKm?: number }>
  title?: string
  width?: number
  height?: number
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string)
const KM_PER_DEG_LAT = 111.32

export function buildServiceAreaSvg(input: ServiceAreaMapInput): string {
  const W = input.width ?? 900; const H = input.height ?? 640
  const pad = 40; const bar = 28
  const reach = Math.max(input.radiusKm, 0.1)
  const cosLat = Math.max(0.05, Math.cos((input.center.lat * Math.PI) / 180))
  // Equirectangular projection around the centre: accurate enough at city scale, and exact distances are not read from the picture.
  const scale = Math.min((W - 2 * pad) / (2 * reach), (H - 2 * pad - bar) / (2 * reach)) // px per km
  const cx = W / 2; const cy = (H - bar) / 2 + 8
  const px = (lon: number) => cx + (lon - input.center.lon) * KM_PER_DEG_LAT * cosLat * scale
  const py = (lat: number) => cy - (lat - input.center.lat) * KM_PER_DEG_LAT * scale
  const sr = input.serviceRadiusKm
  const parts: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(input.title ?? 'Service area and competitors')}">`,
    `<rect width="${W}" height="${H}" fill="#0b1015"/>`,
    `<circle cx="${cx}" cy="${cy}" r="${(reach * scale).toFixed(1)}" fill="rgba(34,211,238,0.06)" stroke="#22d3ee" stroke-width="2" stroke-dasharray="6 4"/>`,
  ]
  if (sr) for (const c of input.competitors) parts.push(`<circle cx="${px(c.lon).toFixed(1)}" cy="${py(c.lat).toFixed(1)}" r="${(sr * scale).toFixed(1)}" fill="rgba(239,91,103,0.07)" stroke="rgba(239,91,103,0.25)" stroke-width="1"/>`)
  for (const p of input.pockets ?? []) parts.push(`<circle cx="${px(p.lon).toFixed(1)}" cy="${py(p.lat).toFixed(1)}" r="9" fill="none" stroke="#28c98b" stroke-width="2.5"/>`)
  for (const c of input.competitors) parts.push(`<circle cx="${px(c.lon).toFixed(1)}" cy="${py(c.lat).toFixed(1)}" r="5" fill="#ef5b67" stroke="#fff" stroke-width="1"><title>${esc(c.name)}</title></circle>`)
  parts.push(
    `<circle cx="${cx}" cy="${cy}" r="7" fill="#22d3ee" stroke="#fff" stroke-width="2"><title>Search centre</title></circle>`,
    `<text x="${pad}" y="26" fill="#f7f9fb" font-family="system-ui,sans-serif" font-size="16" font-weight="700">${esc(input.title ?? 'Service area and competitors')}</text>`,
    `<g font-family="system-ui,sans-serif" font-size="11" fill="rgba(255,255,255,0.75)"><circle cx="${pad + 4}" cy="${H - bar - 4}" r="5" fill="#ef5b67"/><text x="${pad + 14}" y="${H - bar}">competitor (OpenStreetMap)</text><circle cx="${pad + 190}" cy="${H - bar - 4}" r="5" fill="#22d3ee"/><text x="${pad + 200}" y="${H - bar}">search centre</text><circle cx="${pad + 300}" cy="${H - bar - 4}" r="5" fill="none" stroke="#28c98b" stroke-width="2"/><text x="${pad + 310}" y="${H - bar}">possible gap (estimate)</text></g>`,
    `<text x="${pad}" y="${H - 8}" fill="rgba(255,255,255,0.6)" font-family="system-ui,sans-serif" font-size="11">Study radius ${reach} km${sr ? `, service radius ${sr} km` : ''}. Positions from available OpenStreetMap data; estimates only.   \u00a9 OpenStreetMap contributors</text>`,
    '</svg>',
  )
  return parts.join('')
}

/** Browser only: rasterise an SVG string to a PNG Blob through a canvas. */
export function svgToPngBlob(svg: string, width: number, height: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }))
    const img = new Image()
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas')
        canvas.width = width; canvas.height = height
        const ctx = canvas.getContext('2d')
        if (!ctx) throw new Error('canvas unavailable')
        ctx.drawImage(img, 0, 0, width, height)
        canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG encoding failed'))), 'image/png')
      } catch (e) { reject(e) } finally { URL.revokeObjectURL(url) }
    }
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('SVG could not be rendered')) }
    img.src = url
  })
}
