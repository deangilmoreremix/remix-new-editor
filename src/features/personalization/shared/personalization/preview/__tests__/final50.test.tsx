// @vitest-environment jsdom
/** final50: justified gradient text draws each word as its own box (the exporter measures a word by wrapping it in a span; a comma ending a justified row moved ~5 px). */
import React from 'react'
import { afterEach, beforeEach, describe, it, expect } from 'vitest'
import { setTextMeasurer, type TextMeasurer } from '../textLayout'
import { createRoot } from 'react-dom/client'
import { act } from 'react'
import { Player } from '@remotion/player'
import { PersonalizationComposition } from '../PersonalizationComposition'
import { createDefaultPreviewSettings } from '../presets'
import type { PreviewInputProps, PreviewLayer } from '../types'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const fixed: TextMeasurer = (text, font, size) => {
  let em = 0
  for (const ch of text) em += (ch === ' ' ? 0.25 : 0.5) + font.letterSpacingEm
  return em * size
}
let previous: TextMeasurer
beforeEach(() => { previous = setTextMeasurer(fixed) })
afterEach(() => { setTextMeasurer(previous) })

function props(headline: string, patch: Partial<PreviewLayer>): PreviewInputProps {
  const base = createDefaultPreviewSettings({ aspectRatio: '9:16', showEndCard: false })
  const settings = { ...base, layers: base.layers.map((l) => (l.kind === 'headline' ? { ...l, visible: true, startFrame: 0, animationDelay: 0, animation: 'none' as never, ...patch } : { ...l, visible: false })) }
  return { videoUrl: null, posterUrl: null, isImageSource: false, audioUrl: null, settings, brand: { businessName: '', headline, offer: '', cta: '', phone: '', website: '', logoUrl: null, productUrl: null, serviceUrl: null } as never } as PreviewInputProps
}
async function draw(p: PreviewInputProps) {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  await act(async () => {
    root.render(<Player component={PersonalizationComposition as never} inputProps={p as never} durationInFrames={p.settings.durationInFrames} compositionWidth={p.settings.width} compositionHeight={p.settings.height} fps={p.settings.fps} initialFrame={90} controls={false} acknowledgeRemotionLicense />)
  })
  await act(async () => { await new Promise((r) => setTimeout(r, 50)) })
  return { host, done: async () => { await act(async () => root.unmount()); host.remove() } }
}
const TEXT = 'Reliable comfort for every home, installed by certified local technicians'
const gradient = { from: '#ff0000', to: '#0000ff', angle: 90 }

describe('final50 justified gradient text', () => {
  it('draws every word as an inline-block box', async () => {
    const { host, done } = await draw(props(TEXT, { textAlign: 'justify', typography: { gradient } }))
    const words = [...host.querySelectorAll<HTMLElement>('span')].filter((s) => s.style.display === 'inline-block' && /^[A-Za-z,]+$/.test(s.textContent ?? ''))
    expect(words.map((w) => w.textContent)).toEqual(TEXT.split(' '))
    await done()
  })
  it('plain justified text and left-aligned gradient text keep their text as one run', async () => {
    for (const patch of [{ textAlign: 'justify' as const }, { textAlign: 'left' as const, typography: { gradient } }]) {
      const { host, done } = await draw(props(TEXT, patch))
      expect([...host.querySelectorAll<HTMLElement>('span')].some((s) => s.style.display === 'inline-block' && s.textContent === 'Reliable')).toBe(false)
      expect(host.textContent).toContain('Reliable')
      await done()
    }
  })
})
