// @vitest-environment jsdom
/** final49: paragraph spacing for justified text, the justified background box, and the text painted above its background. */
import React from 'react'
import { afterEach, beforeEach, describe, it, expect } from 'vitest'
import { setTextMeasurer, type TextMeasurer } from '../textLayout'
import { createRoot } from 'react-dom/client'
import { act } from 'react'
import { Player } from '@remotion/player'
import { PersonalizationComposition } from '../PersonalizationComposition'
import { createDefaultPreviewSettings, createLayer, layerTextLayout, toBox } from '../presets'
import { textBackgroundShape } from '../textTypography'
import type { PreviewInputProps, PreviewLayer } from '../types'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const fixed: TextMeasurer = (text, font, size) => {
  let em = 0
  for (const ch of text) em += (ch === ' ' ? 0.25 : /[A-Z]/.test(ch) ? 0.7 : 0.5) + font.letterSpacingEm
  return em * size
}
let previous: TextMeasurer
beforeEach(() => { previous = setTextMeasurer(fixed) })
afterEach(() => { setTextMeasurer(previous) })

const TEXT = 'Same day repairs\nTrusted by your neighbours\nCall us today'

function props(headline: string, patch: Partial<PreviewLayer>): PreviewInputProps {
  const base = createDefaultPreviewSettings({ aspectRatio: '16:9', showEndCard: false })
  const settings = { ...base, layers: base.layers.map((l) => (l.kind === 'headline' ? { ...l, visible: true, startFrame: 0, animationDelay: 0, ...patch } : { ...l, visible: false })) }
  return { videoUrl: null, posterUrl: null, isImageSource: false, audioUrl: null, settings, brand: { businessName: '', headline, offer: '', cta: '', phone: '', website: '', logoUrl: null, productUrl: null, serviceUrl: null } as never } as PreviewInputProps
}
async function draw(p: PreviewInputProps, frame: number) {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  await act(async () => {
    root.render(<Player component={PersonalizationComposition as never} inputProps={p as never} durationInFrames={p.settings.durationInFrames} compositionWidth={p.settings.width} compositionHeight={p.settings.height} fps={p.settings.fps} initialFrame={frame} controls={false} acknowledgeRemotionLicense />)
  })
  await act(async () => { await new Promise((r) => setTimeout(r, 50)) })
  return { host, done: async () => { await act(async () => root.unmount()); host.remove() } }
}

describe('final49 paragraph spacing for justified text', () => {
  const l = (extra: Partial<PreviewLayer>) => createLayer('headline', { x: 0.5, y: 0.3, scale: 0.06, ...extra })
  it('the layout engine adds the gap for justify, and the box height grows by it', () => {
    const plain = layerTextLayout(l({ textAlign: 'justify' }), 1920, 1080, TEXT)
    const spaced = layerTextLayout(l({ textAlign: 'justify', typography: { paragraphSpacing: 0.6 } }), 1920, 1080, TEXT)
    expect(spaced.paragraphStarts).toHaveLength(2)
    expect(spaced.heightPx - plain.heightPx).toBeCloseTo(2 * spaced.paragraphGapPx, 3)
    const box = toBox(l({ textAlign: 'justify', typography: { paragraphSpacing: 0.6 } }), 1920, 1080, TEXT)
    expect(box.paragraphStarts).toEqual(spaced.paragraphStarts)
  })
  it('a CTA is one paragraph (newlines are cleaned), so it never gains a gap', () => {
    const cta = createLayer('cta', { typography: { paragraphSpacing: 0.6 } })
    expect(layerTextLayout(cta, 1920, 1080, 'Book now Today only').paragraphStarts).toEqual([])
  })
  it('the composition draws each paragraph of justified text as a block with the gap above all but the first', async () => {
    const { host, done } = await draw(props(TEXT, { textAlign: 'justify', typography: { paragraphSpacing: 0.6 } }), 90)
    const blocks = [...host.querySelectorAll<HTMLElement>('[data-testid="text-paragraph"]')]
    expect(blocks).toHaveLength(3)
    expect(blocks[0].style.marginTop).toBe('')
    expect(blocks[1].style.marginTop).toMatch(/px$/)
    expect(parseFloat(blocks[2].style.marginTop)).toBeGreaterThan(0)
    expect(blocks.map((b) => b.textContent)).toEqual(['Same day repairs', 'Trusted by your neighbours', 'Call us today'])
    await done()
  })
  it('justified text without a break stays one block as before', async () => {
    const { host, done } = await draw(props('Same day repairs you can trust', { textAlign: 'justify' }), 90)
    expect(host.querySelectorAll('[data-testid="text-paragraph"]')).toHaveLength(0)
    await done()
  })
})

describe('final49 justified text background', () => {
  it('has one full-width measurement per row (it was one row high) and covers the paragraph gap', () => {
    const base = { background: { color: '#000', opacity: 1, padding: 0.3, radius: 0 }, lineWidthsPx: [500, 300, 200], lineHeightPx: 40, fontSizePx: 40, blockTopPx: 0, inkLeftPx: 0, inkWidthPx: 500, align: 'justify' as const }
    const plain = textBackgroundShape(base)!
    const one = textBackgroundShape({ ...base, lineWidthsPx: [500] })!
    expect(plain.heightPx - one.heightPx).toBeCloseTo(2 * 40, 3)
    expect(plain.widthPx).toBe(one.widthPx)
    const spaced = textBackgroundShape({ ...base, gapBeforePx: [0, 20, 0] })!
    expect(spaced.heightPx - plain.heightPx).toBeCloseTo(20, 3)
  })
})

describe('final49 text above its background box', () => {
  it('the text block is positioned (paints above the absolutely positioned box), also for left-aligned text', async () => {
    for (const textAlign of ['left', 'center', 'right'] as const) {
      const { host, done } = await draw(props(TEXT, { textAlign, typography: { background: { color: '#0000ff', opacity: 1, padding: 0.4, radius: 0.3 } } }), 90)
      expect(host.querySelector('[data-testid="text-background-svg"]')).not.toBeNull()
      const word = host.querySelector('[data-testid="entrance-word"]')!
      const block = word.closest('[style*="font-size"]') as HTMLElement
      expect(block.style.position).toBe('relative')
      await done()
    }
  })
})
