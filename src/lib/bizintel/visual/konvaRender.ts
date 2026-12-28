/**
 * Konva renderer for template layouts. Konva is passed in (`await import('konva')`) so this file never pulls it into a
 * bundle on its own and tests can inject a node build. Draws the same node list as `canvasRender`.
 */
import type { Layout, TextNode } from './templates'

type KonvaNS = any

const fontStyleOf = (n: TextNode) => (n.fontStyle === 'italic' ? 'italic' : n.fontStyle === 'bold' ? 'bold' : 'normal')

function loadImg(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => { const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => resolve(i); i.onerror = () => resolve(null); i.src = src })
}

/** Builds a Konva stage showing the layout at `scale` (1 = full size). Images that fail to load are listed, not hidden. */
export async function renderLayoutToKonva(Konva: KonvaNS, layout: Layout, container: HTMLDivElement | null, opts: { scale?: number; loadImage?: (src: string) => Promise<HTMLImageElement | null> } = {}): Promise<{ stage: any; failedImages: string[] }> {
  const scale = opts.scale ?? 1
  const load = opts.loadImage ?? loadImg
  const stage = new Konva.Stage({ container: container ?? document.createElement('div'), width: layout.width * scale, height: layout.height * scale })
  const lay = new Konva.Layer({ scaleX: scale, scaleY: scale })
  stage.add(lay)
  lay.add(new Konva.Rect({ x: 0, y: 0, width: layout.width, height: layout.height, fill: layout.background }))
  const failed: string[] = []
  const imgs = new Map<string, HTMLImageElement | null>()
  await Promise.all([...new Set(layout.nodes.flatMap((n) => (n.type === 'image' ? [n.src] : [])))].map(async (s) => { imgs.set(s, await load(s)) }))
  for (const n of layout.nodes) {
    const common = { opacity: n.opacity ?? 1 }
    if (n.type === 'rect') lay.add(new Konva.Rect({ ...common, x: n.x, y: n.y, width: n.width, height: n.height, fill: n.fill, stroke: n.stroke, strokeWidth: n.strokeWidth, dash: n.dash, cornerRadius: n.radius ?? 0 }))
    else if (n.type === 'ellipse') lay.add(new Konva.Ellipse({ ...common, x: n.x + n.width / 2, y: n.y + n.height / 2, radiusX: n.width / 2, radiusY: n.height / 2, fill: n.fill }))
    else if (n.type === 'text') {
      lay.add(new Konva.Text({ ...common, x: n.x, y: n.y, width: n.width, height: n.height, text: n.text, fontSize: n.fontSize, fontFamily: n.fontFamily, fontStyle: fontStyleOf(n), fill: n.fill, align: n.align ?? 'left', verticalAlign: n.verticalAlign ?? 'top', lineHeight: n.lineHeight ?? 1.15, wrap: 'word', ellipsis: true }))
    } else {
      const img = imgs.get(n.src)
      if (!img) { failed.push(n.src); lay.add(new Konva.Rect({ x: n.x, y: n.y, width: n.width, height: n.height, fill: 'rgba(148,163,184,0.2)', cornerRadius: n.radius ?? 0 })); continue }
      const k = n.fit === 'cover' ? Math.max(n.width / img.naturalWidth, n.height / img.naturalHeight) : Math.min(n.width / img.naturalWidth, n.height / img.naturalHeight)
      const vw = n.width / k, vh = n.height / k
      const node = n.fit === 'cover'
        ? new Konva.Image({ ...common, image: img, x: n.x, y: n.y, width: n.width, height: n.height, cornerRadius: n.radius ?? 0, crop: { x: (img.naturalWidth - vw) / 2, y: (img.naturalHeight - vh) / 2, width: vw, height: vh } })
        : new Konva.Image({ ...common, image: img, x: n.x + (n.width - img.naturalWidth * k) / 2, y: n.y + (n.height - img.naturalHeight * k) / 2, width: img.naturalWidth * k, height: img.naturalHeight * k, cornerRadius: n.radius ?? 0 })
      lay.add(node)
    }
  }
  lay.draw()
  return { stage, failedImages: failed }
}

/** Full-resolution PNG data URL, whatever the preview scale was. */
export function konvaToPngDataUrl(stage: any, scale = 1): string {
  return stage.toDataURL({ pixelRatio: 1 / scale, mimeType: 'image/png' })
}
