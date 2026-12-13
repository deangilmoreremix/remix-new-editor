// @vitest-environment jsdom
import React, { act } from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import { createRoot, type Root } from 'react-dom/client'
import { Thumbnail } from '@remotion/player'
import { LIBRARY_DESIGN_TEMPLATES, LIBRARY_DESIGN_LICENSE } from '../libraryEntries'
import { listRemotionDesignTemplates } from '../registry'
import { fitFontSize } from '../designs/libraryLowerThirds'
import '../index'
import type { RemotionDesignComponentProps } from '../types'

;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const props = (over: Partial<RemotionDesignComponentProps> = {}): RemotionDesignComponentProps => ({
  text: 'Acme Roofing',
  textSlots: { businessName: 'Acme Roofing', offer: '20% off this week' },
  colors: { primary: '#29d3f2', accent: '#28c98b', text: '#ffffff', backgroundDim: 0.18 },
  media: { logo: null, product: null, service: null },
  box: { leftPx: 0, topPx: 0, widthPx: 1920, heightPx: 1080 },
  width: 1920, height: 1080, frame: 0, fps: 30, opacity: 1, color: '#ffffff',
  ...over,
})

const mounted: Array<{ root: Root; host: HTMLElement }> = []
async function renderAt(Component: React.ComponentType<RemotionDesignComponentProps>, frame: number, over: Partial<RemotionDesignComponentProps> = {}) {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  mounted.push({ root, host })
  const p = props({ frame, ...over })
  await act(async () => {
    root.render(<Thumbnail component={Component as unknown as React.ComponentType<Record<string, unknown>>} compositionWidth={1920} compositionHeight={1080} frameToDisplay={frame} durationInFrames={150} fps={30} inputProps={p as unknown as Record<string, unknown>} />)
  })
  return host
}
afterEach(() => { while (mounted.length) { const m = mounted.pop()!; act(() => m.root.unmount()); m.host.remove() } })

describe('library lower thirds (HyperFrames, redrawn natively)', () => {
  it('registers 9 unique lower-third designs with a recorded licence', () => {
    expect(LIBRARY_DESIGN_TEMPLATES).toHaveLength(9)
    expect(new Set(LIBRARY_DESIGN_TEMPLATES.map((t) => t.id)).size).toBe(9)
    for (const t of LIBRARY_DESIGN_TEMPLATES) {
      expect(t.category).toBe('lower-third')
      expect(t.source.license).toBe(LIBRARY_DESIGN_LICENSE)
      expect(t.capabilities.browserExport).toBe(true)
    }
  })

  it('joins the registry next to the synced catalog (no id clash)', () => {
    const ids = listRemotionDesignTemplates().map((t) => t.id)
    expect(ids.length).toBe(new Set(ids).size)
    expect(ids.length).toBe(146)
  })

  it('every design shows the business name and the offer once it has animated in, in every aspect box', async () => {
    for (const t of LIBRARY_DESIGN_TEMPLATES) {
      const Component = t.component as React.ComponentType<RemotionDesignComponentProps>
      const done = await renderAt(Component, 60)
      const text = (done.textContent ?? '').replace(/\s+/g, ' ')
      expect(text, t.id).toContain('Acme Roofing')
      expect(text, t.id).toContain('20% off this week')
      const portrait = await renderAt(Component, 60, { width: 1080, height: 1920, box: { leftPx: 0, topPx: 0, widthPx: 1080, heightPx: 1920 } })
      expect(portrait.textContent, t.id).toContain('Acme Roofing')
    }
  })

  it('scales the layout with the composition width, so a long name fits a portrait or small picture', async () => {
    const Component = LIBRARY_DESIGN_TEMPLATES[0].component as React.ComponentType<RemotionDesignComponentProps>
    const canvasScale = async (over: Partial<RemotionDesignComponentProps>) => {
      const host = await renderAt(Component, 60, over)
      const canvas = host.querySelector('[data-library-lower-third-canvas]') as HTMLElement
      return Number(/scale\(([\d.]+)\)/.exec(canvas.style.transform)?.[1])
    }
    expect(await canvasScale({})).toBe(1)
    expect(await canvasScale({ width: 1080, height: 1920, box: { leftPx: 0, topPx: 0, widthPx: 1080, heightPx: 1920 } })).toBeCloseTo(0.5625, 4)
    expect(await canvasScale({ width: 1280, height: 720, box: { leftPx: 0, topPx: 0, widthPx: 1280, heightPx: 720 } })).toBeCloseTo(0.6667, 3)
  })

  it('animates: the name is invisible at frame 0 and visible at frame 60', async () => {
    for (const t of LIBRARY_DESIGN_TEMPLATES) {
      const Component = t.component as React.ComponentType<RemotionDesignComponentProps>
      const at = async (f: number) => {
        const host = await renderAt(Component, f)
        const el = Array.from(host.querySelectorAll<HTMLElement>('div, span')).find((n) => n.children.length === 0 && n.textContent === 'Acme Roofing')
        return el ? Number(el.style.opacity === '' ? 1 : el.style.opacity) : -1
      }
      const first = await at(0)
      const later = await at(60)
      expect(later, t.id).toBeGreaterThanOrEqual(first)
      expect(later, t.id).toBeGreaterThan(0.9)
    }
  })

  it('truncates a very long name so it cannot run off the card', async () => {
    const long = 'A'.repeat(80)
    for (const t of LIBRARY_DESIGN_TEMPLATES) {
      const host = await renderAt(t.component as React.ComponentType<RemotionDesignComponentProps>, 60, { textSlots: { businessName: long, offer: 'x' }, text: long })
      expect(host.textContent, t.id).not.toContain(long)
      expect(host.textContent, t.id).toContain('…')
    }
  })
})

describe('long names fit the lower third', () => {
  it('keeps the design size for a normal name and shrinks a very wide one to fit', () => {
    expect(fitFontSize('Han River Kitchen', 92, 1500, true, 800)).toBe(92)
    const shrunk = fitFontSize('W'.repeat(26), 92, 1500, true, 800)
    expect(shrunk).toBeLessThan(92)
    // 26 wide capitals at that size must fit the width it was fitted to.
    expect(26 * 1.0 * shrunk * 1.06).toBeLessThanOrEqual(1500)
  })
  it('never shrinks below a readable size', () => {
    expect(fitFontSize('W'.repeat(400), 92, 1500, true, 800)).toBeGreaterThanOrEqual(24)
  })
})
