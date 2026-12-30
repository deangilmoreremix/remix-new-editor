/**
 * Slice final31: the virtual 1920-wide canvas of the library lower thirds is taller than a 9:16 frame (3413 px). The web renderer skips a faded group whose layout
 * rectangle does not meet the frame, so the entrance fade of the bottom-anchored block was not drawn at all in the export (lib-lt-color-block 9:16 frame 4: 3.3 %).
 * The export anchors the canvas at its bottom-left (same pixels on screen); the preview markup keeps its top-left anchor.
 */
import React, { act } from 'react'
import { describe, it, expect, afterEach } from 'vitest'
import { createRoot, type Root } from 'react-dom/client'
import { Thumbnail } from '@remotion/player'
import { LIBRARY_LOWER_THIRD_SPECS, makeLibraryLowerThird } from '../designs/libraryLowerThirds'
import { forceWebExportCompat } from '../designs/webExportCompat/compat'
import type { RemotionDesignComponentProps } from '../types'

;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const roots: Array<{ root: Root; host: HTMLElement }> = []
afterEach(() => {
  forceWebExportCompat(null)
  for (const { root, host } of roots.splice(0)) { act(() => root.unmount()); host.remove() }
})

const Host: React.FC<{ id: string; w: number; h: number }> = ({ id, w, h }) => {
  const C = makeLibraryLowerThird(LIBRARY_LOWER_THIRD_SPECS.find((x) => x.id === id)!)
  const props: RemotionDesignComponentProps = {
    text: 'Acme', textSlots: { headline: 'Acme', businessName: 'Acme' },
    colors: { primary: '#29d3f2', accent: '#28c98b', text: '#ffffff', backgroundDim: 0.18 },
    media: { logo: null, product: null, service: null },
    box: { leftPx: 0, topPx: 0, widthPx: w, heightPx: h }, width: w, height: h, frame: 4, fps: 30, opacity: 1, color: '#ffffff',
  }
  return <C {...props} />
}

async function canvasStyle(id: string, w: number, h: number, compat: boolean): Promise<CSSStyleDeclaration> {
  forceWebExportCompat(compat)
  const host = document.createElement('div'); document.body.appendChild(host)
  const root = createRoot(host); roots.push({ root, host })
  await act(async () => {
    root.render(<Thumbnail component={Host as React.ComponentType<Record<string, unknown>>} compositionWidth={w} compositionHeight={h} frameToDisplay={4} durationInFrames={300} fps={30} inputProps={{ id, w, h }} errorFallback={({ error }) => <div data-render-error>{String(error?.message)}</div>} />)
  })
  await act(async () => { await new Promise((r) => setTimeout(r, 30)) })
  const el = host.querySelector('[data-library-lower-third-canvas]') as HTMLElement
  if (!el) throw new Error(host.innerHTML.slice(0, 600))
  expect(el).not.toBeNull()
  return el.style
}

describe('library lower third canvas in a frame narrower than 1920', () => {
  it('export: anchored at the bottom with a whole-pixel height so the block stays inside the frame in layout space', async () => {
    const s = await canvasStyle('lib-lt-color-block', 1080, 1920, true)
    expect(s.transformOrigin).toBe('0 100%')
    expect(parseFloat(s.height)).toBe(3414)
    expect(parseFloat(s.top)).toBe(1920 - 3414)
  })
  it('preview: top-left anchor, exact height (markup unchanged)', async () => {
    const s = await canvasStyle('lib-lt-color-block', 1080, 1920, false)
    expect(s.transformOrigin).toBe('0 0')
    expect(parseFloat(s.top)).toBe(0)
    expect(parseFloat(s.height)).toBeCloseTo(1920 / 0.5625, 3)
  })
  it('export at 16:9: no change (the canvas is not taller than the frame)', async () => {
    const s = await canvasStyle('lib-lt-color-block', 1920, 1080, true)
    expect(s.transformOrigin).toBe('0 0')
    expect(parseFloat(s.top)).toBe(0)
  })
})
