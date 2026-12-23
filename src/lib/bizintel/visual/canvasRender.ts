/** Canvas 2D renderer for template layouts. No library: works in any browser (and in tests with a node canvas). */
import type { Layout, LayoutNode, TextNode } from './templates'

export type ImageLoader = (src: string) => Promise<CanvasImageSource | null>
export type Ctx2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D

/** Browser loader: decodes with crossOrigin so the canvas stays exportable; null when the image cannot be loaded. */
export const loadImageElement: ImageLoader = (src) => new Promise((resolve) => {
  const img = new Image()
  img.crossOrigin = 'anonymous'
  img.onload = () => resolve(img)
  img.onerror = () => resolve(null)
  img.src = src
})

function roundRect(g: Ctx2D, x: number, y: number, w: number, h: number, r: number) {
  const k = Math.max(0, Math.min(r, w / 2, h / 2))
  g.beginPath(); g.moveTo(x + k, y); g.arcTo(x + w, y, x + w, y + h, k); g.arcTo(x + w, y + h, x, y + h, k); g.arcTo(x, y + h, x, y, k); g.arcTo(x, y, x + w, y, k); g.closePath()
}

/** Word-wraps to `maxWidth`; when more than `maxLines` are needed the last kept line ends with an ellipsis. */
export function wrapLines(g: Ctx2D, text: string, maxWidth: number, maxLines = 99): string[] {
  const out: string[] = []
  for (const para of text.split('\n')) {
    let line = ''
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const t = line ? `${line} ${word}` : word
      if (line && g.measureText(t).width > maxWidth) { out.push(line); line = word } else line = t
    }
    out.push(line)
  }
  if (out.length > maxLines) {
    const kept = out.slice(0, maxLines)
    let last = kept[maxLines - 1]!
    while (last.length > 1 && g.measureText(last + '\u2026').width > maxWidth) last = last.slice(0, -1)
    kept[maxLines - 1] = last.replace(/[\s.,;:]+$/, '') + '\u2026'
    return kept
  }
  return out
}

function drawText(g: Ctx2D, n: TextNode) {
  const lh = n.fontSize * (n.lineHeight ?? 1.15)
  g.font = `${n.fontStyle === 'italic' ? 'italic ' : n.fontStyle === 'bold' ? 'bold ' : ''}${n.fontSize}px ${n.fontFamily}`
  g.fillStyle = n.fill
  g.textBaseline = 'top'
  g.textAlign = n.align ?? 'left'
  const fit = Math.max(1, Math.floor(n.height / lh))
  const lines = wrapLines(g, n.text, n.width, Math.min(n.maxLines ?? 99, fit))
  const total = lines.length * lh
  const y0 = n.verticalAlign === 'middle' ? n.y + (n.height - total) / 2 : n.verticalAlign === 'bottom' ? n.y + n.height - total : n.y
  const x = n.align === 'center' ? n.x + n.width / 2 : n.align === 'right' ? n.x + n.width : n.x
  lines.forEach((l, i) => g.fillText(l, x, y0 + i * lh + (lh - n.fontSize) / 2))
}

function drawImage(g: Ctx2D, img: CanvasImageSource, n: Extract<LayoutNode, { type: 'image' }>) {
  const iw = (img as any).naturalWidth ?? (img as any).width, ih = (img as any).naturalHeight ?? (img as any).height
  if (!iw || !ih) return
  g.save()
  if (n.radius) { roundRect(g, n.x, n.y, n.width, n.height, n.radius); g.clip() }
  const k = n.fit === 'cover' ? Math.max(n.width / iw, n.height / ih) : Math.min(n.width / iw, n.height / ih)
  const dw = iw * k, dh = ih * k
  g.drawImage(img, n.x + (n.width - dw) / 2, n.y + (n.height - dh) / 2, dw, dh)
  g.restore()
}

/** Draws the layout at its own pixel size (scale the context first for previews). Failed images are skipped and returned. */
export async function drawLayout(g: Ctx2D, layout: Layout, load: ImageLoader = loadImageElement): Promise<{ failedImages: string[] }> {
  const failed: string[] = []
  g.save()
  g.fillStyle = layout.background
  g.fillRect(0, 0, layout.width, layout.height)
  const images = new Map<string, CanvasImageSource | null>()
  await Promise.all([...new Set(layout.nodes.flatMap((n) => (n.type === 'image' ? [n.src] : [])))].map(async (s) => { images.set(s, await load(s).catch(() => null)) }))
  for (const n of layout.nodes) {
    g.globalAlpha = n.opacity ?? 1
    if (n.type === 'rect') {
      roundRect(g, n.x, n.y, n.width, n.height, n.radius ?? 0)
      if (n.fill) { g.fillStyle = n.fill; g.fill() }
      if (n.stroke) { g.strokeStyle = n.stroke; g.lineWidth = n.strokeWidth ?? 1; g.setLineDash(n.dash ?? []); g.stroke(); g.setLineDash([]) }
    } else if (n.type === 'ellipse') {
      g.fillStyle = n.fill; g.beginPath(); g.ellipse(n.x + n.width / 2, n.y + n.height / 2, n.width / 2, n.height / 2, 0, 0, Math.PI * 2); g.fill()
    } else if (n.type === 'text') drawText(g, n)
    else {
      const img = images.get(n.src)
      if (img) drawImage(g, img, n)
      else { failed.push(n.src); g.fillStyle = 'rgba(148,163,184,0.2)'; roundRect(g, n.x, n.y, n.width, n.height, n.radius ?? 0); g.fill() }
    }
  }
  g.restore()
  return { failedImages: failed }
}

export async function layoutToPngBlob(layout: Layout, load?: ImageLoader): Promise<Blob> {
  const canvas = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(layout.width, layout.height) : Object.assign(document.createElement('canvas'), { width: layout.width, height: layout.height })
  await drawLayout(canvas.getContext('2d') as Ctx2D, layout, load)
  return 'convertToBlob' in canvas ? canvas.convertToBlob({ type: 'image/png' }) : new Promise((res, rej) => (canvas as HTMLCanvasElement).toBlob((b) => (b ? res(b) : rej(new Error('PNG export failed'))), 'image/png'))
}
