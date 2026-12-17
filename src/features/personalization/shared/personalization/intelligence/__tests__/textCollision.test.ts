import { describe, expect, it } from 'vitest'
import { applyLayoutPreset, createDefaultPreviewSettings } from '../../preview/presets'
import { classifyOcrLines, linesOf } from '../ocrIntel'
import { clearTextShift, imageContentRect, textCollisionIssues, textRegionsInComposition } from '../textCollision'
import { layerBoxMetrics } from '../../guided/overlayGeometry'
import type { OcrEntry } from '../ocrStore'

// Captured from running the real Tesseract v7 (eng) on a 900x500 sign image with these lines drawn at y=60,190,280,370.
const REAL = { blocks: [{ paragraphs: [{ lines: [
  { text: "JOE'S PIZZA\n", confidence: 86.4, bbox: { x0: 57, y0: 70, x1: 430, y1: 123 } },
  { text: 'Large pizza $12.99\n', confidence: 96.1, bbox: { x0: 63, y0: 197, x1: 400, y1: 231 } },
  { text: 'Open Mon-Fri 9am-5pm\n', confidence: 93.2, bbox: { x0: 62, y0: 287, x1: 482, y1: 321 } },
  { text: 'Call 555-123-4567\n', confidence: 96.0, bbox: { x0: 62, y0: 377, x1: 391, y1: 404 } },
] }] }] }
const SIZE = { w: 900, h: 500 }

describe('reading real OCR output', () => {
  it('extracts lines from the v7 block layout (data.lines no longer exists) and positions them as fractions', () => {
    const lines = classifyOcrLines(linesOf(REAL), 55, SIZE)
    expect(lines.map((l) => [l.text, l.kind, l.needsConfirm])).toEqual([["JOE'S PIZZA", 'text', false], ['Large pizza $12.99', 'price', true], ['Open Mon-Fri 9am-5pm', 'text', false], ['Call 555-123-4567', 'phone', false]])
    expect(lines[1]!.box!.x).toBeCloseTo(63 / 900, 3); expect(lines[1]!.box!.y).toBeCloseTo(197 / 500, 3); expect(lines[1]!.box!.w).toBeCloseTo(337 / 900, 3)
    expect(classifyOcrLines(linesOf(REAL), 55)[0]!.box).toBeUndefined()   // no size, no positions: never a guess
    expect(linesOf({ blocks: null })).toEqual([])
  })
})

describe('where a picture’s text lands in the video', () => {
  it('maps contain and cover fits like the composition draws them', () => {
    expect(imageContentRect(900, 500, 'contain')).toEqual({ x: 0, y: (1 - 500 / 900) / 2, w: 1, h: 500 / 900 })
    const cover = imageContentRect(900, 500, 'cover'); expect(cover.h).toBe(1); expect(cover.w).toBeCloseTo(1.8)
    expect(imageContentRect(0, 0, 'contain')).toEqual({ x: 0, y: 0, w: 1, h: 1 })
  })
  it('drops text that a cover crop cuts off', () => {
    const entry: OcrEntry = { size: SIZE, lines: classifyOcrLines(linesOf(REAL), 55, SIZE) }
    const box = { x: 0.1, y: 0.1, w: 0.4, h: 0.4 }
    expect(textRegionsInComposition(entry, box, 'contain')).toHaveLength(4)
    // Cover scales to 1.8 box-widths: the text starting at x=7% of the picture is mostly outside the visible square
    const cropped = textRegionsInComposition({ size: SIZE, lines: [{ text: 'edge', kind: 'text', needsConfirm: false, confidence: 90, box: { x: 0.0, y: 0.4, w: 0.12, h: 0.1 } }] }, box, 'cover')
    expect(cropped).toHaveLength(0)
  })
})

describe('overlays covering text inside a picture', () => {
  const build = () => {
    const base = applyLayoutPreset(createDefaultPreviewSettings(), 'product-showcase')
    const layers = base.layers.map((l) => ({ ...l, visible: true, startFrame: 0, endFrame: undefined, ...(l.kind === 'productImage' ? { imageUrl: 'https://x/sign.png', x: 0.5, y: 0.1, scale: 0.4 } : {}), ...(l.kind === 'headline' ? { scale: 0.045 } : {}) }))
    return { ...base, width: 1920, height: 1080, durationInFrames: 300, layers }
  }
  const entries = (): Map<string, OcrEntry> => new Map([['https://x/sign.png', { size: SIZE, lines: classifyOcrLines(linesOf(REAL), 55, SIZE) }]])
  it('reports an overlay that hides a line of the picture’s text, naming the words', () => {
    const s = build()
    const img = s.layers.find((l) => l.kind === 'productImage')!
    const m = layerBoxMetrics(img, 1920, 1080, undefined)
    // put the headline right over the "Large pizza" line
    const region = textRegionsInComposition(entries().get('https://x/sign.png')!, { x: m.leftPx / 1920, y: m.topPx / 1080, w: m.widthPx / 1920, h: m.heightPx / 1080 }, 'contain')[1]!.rect
    const layers = s.layers.map((l) => (l.kind === 'headline' ? { ...l, x: region.x, y: region.y - 0.005 } : l))
    const issues = textCollisionIssues(layers, { entries: entries() }, s)
    const hit = issues.find((i) => i.layerId === layers.find((l) => l.kind === 'headline')!.id)!
    expect(hit.code).toBe('overlay-collision'); expect(hit.source).toBe('ocr')
    expect(hit.message).toMatch(/Headline covers text in the product image/); expect(hit.message).toMatch(/Large pizza/)
    expect(hit.regions.length).toBeGreaterThan(0)
  })
  it('stays quiet when nothing covers the text, when the picture has no OCR, or when the layer is hidden', () => {
    const s = build()
    const far = s.layers.map((l) => (l.kind === 'headline' ? { ...l, x: 0.02, y: 0.9 } : l))
    expect(textCollisionIssues(far, { entries: entries() }, s).filter((i) => i.message.includes('Headline'))).toEqual([])
    expect(textCollisionIssues(s.layers, { entries: new Map() }, s)).toEqual([])
    const hidden = s.layers.map((l) => ({ ...l, visible: l.kind === 'productImage' }))
    expect(textCollisionIssues(hidden, { entries: entries() }, s)).toEqual([])
  })
  it('finds a static move that clears the text, or none when it cannot', () => {
    const regions = [{ x: 0.4, y: 0.4, w: 0.2, h: 0.05 }]
    const box = { x: 0.42, y: 0.38, w: 0.2, h: 0.06 }
    const shift = clearTextShift(box, regions)!
    const moved = { x: box.x + shift.dx, y: box.y + shift.dy, w: box.w, h: box.h }
    const overlap = moved.x < 0.6 && moved.x + moved.w > 0.4 && moved.y < 0.45 && moved.y + moved.h > 0.4
    expect(overlap).toBe(false)
    expect(clearTextShift({ x: 0.3, y: 0.3, w: 0.1, h: 0.1 }, [{ x: 0.8, y: 0.8, w: 0.1, h: 0.1 }])).toBeNull()
    expect(clearTextShift({ x: 0.1, y: 0.1, w: 0.8, h: 0.8 }, [{ x: 0, y: 0, w: 1, h: 1 }])).toBeNull()
  })
})
