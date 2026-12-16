// @vitest-environment jsdom
/** The composition's text motion in the REAL Remotion Player: staggered units never split a character, and old layers draw as before. */
import React from 'react'
import { describe, it, expect } from 'vitest'
import { createRoot } from 'react-dom/client'
import { act } from 'react'
import { Player } from '@remotion/player'
import { PersonalizationComposition } from '../PersonalizationComposition'
import { createDefaultPreviewSettings } from '../presets'
import { splitGraphemes } from '../textUnits'
import type { PreviewInputProps, PreviewLayer } from '../types'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const EMOJI_HEADLINE = 'Sale \u{1F468}‍\u{1F469}‍\u{1F467} \u{1F44D}\u{1F3FD} done'
const ARABIC_HEADLINE = 'مرحبا بالعالم'

function props(headline: string, patch: Partial<PreviewLayer>): PreviewInputProps {
  const base = createDefaultPreviewSettings({ aspectRatio: '16:9', showEndCard: false })
  const settings = {
    ...base,
    layers: base.layers.map((l) => (l.kind === 'headline' ? { ...l, visible: true, startFrame: 0, animationDelay: 0, ...patch } : { ...l, visible: false })),
  }
  return { videoUrl: null, posterUrl: null, isImageSource: false, audioUrl: null, settings, brand: { businessName: '', headline, offer: '', cta: '', phone: '', website: '', logoUrl: null, productUrl: null, serviceUrl: null } as PreviewInputProps['brand'] }
}

async function draw(p: PreviewInputProps, frame: number): Promise<{ host: HTMLElement; done: () => Promise<void> }> {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  await act(async () => {
    root.render(
      <Player component={PersonalizationComposition as never} inputProps={p as never} durationInFrames={p.settings.durationInFrames} compositionWidth={p.settings.width} compositionHeight={p.settings.height} fps={p.settings.fps} initialFrame={frame} controls={false} acknowledgeRemotionLicense />,
    )
  })
  await act(async () => { await new Promise((r) => setTimeout(r, 50)) })
  return { host, done: async () => { await act(async () => root.unmount()); host.remove() } }
}

describe('text motion in the composition', () => {
  it('character stagger makes one unit per grapheme (the emoji family and skin-tone thumb stay whole) and keeps the text', async () => {
    const { host, done } = await draw(props(EMOJI_HEADLINE, { animation: 'slide-up', motion: { stagger: 'char' } }), 120)
    const units = [...host.querySelectorAll('[data-testid="motion-unit"]')].map((e) => e.textContent)
    const expected = splitGraphemes(EMOJI_HEADLINE).filter((g) => g.trim() !== '')
    expect(units).toEqual(expected)
    expect(units).toContain('\u{1F468}‍\u{1F469}‍\u{1F467}')
    expect(units).toContain('\u{1F44D}\u{1F3FD}')
    expect(host.textContent).toContain(EMOJI_HEADLINE)
    await done()
  })

  it('character stagger of Arabic falls back to words so letters keep joining', async () => {
    const { host, done } = await draw(props(ARABIC_HEADLINE, { animation: 'fade', motion: { stagger: 'char' } }), 120)
    expect([...host.querySelectorAll('[data-testid="motion-unit"]')].map((e) => e.textContent)).toEqual(ARABIC_HEADLINE.split(' '))
    await done()
  })

  it('typewriter shows part of the text early and all of it when settled, without changing the text', async () => {
    const text = 'Same-day repairs'
    const early = await draw(props(text, { animation: 'typewriter' }), 4)
    const visibleEarly = [...early.host.querySelectorAll<HTMLElement>('[data-testid="motion-unit"]')].filter((e) => e.style.opacity === '1').length
    expect(early.host.textContent).toContain(text)
    await early.done()
    const late = await draw(props(text, { animation: 'typewriter' }), 120)
    const units = [...late.host.querySelectorAll<HTMLElement>('[data-testid="motion-unit"]')]
    expect(units.every((e) => e.style.opacity === '1')).toBe(true)
    expect(visibleEarly).toBeLessThan(units.length)
    await late.done()
  })

  it('a layer with no motion draws no motion units; a wipe clips the text block while entering', async () => {
    const plain = await draw(props('Plain headline', { animation: 'fade' }), 120)
    expect(plain.host.querySelectorAll('[data-testid="motion-unit"]').length).toBe(0)
    await plain.done()
    const wipe = await draw(props('Plain headline', { animation: 'wipe' }), 3)
    const clipped = [...wipe.host.querySelectorAll<HTMLElement>('div')].some((e) => e.style.clipPath.startsWith('inset('))
    expect(clipped).toBe(true)
    await wipe.done()
    const settled = await draw(props('Plain headline', { animation: 'wipe' }), 120)
    expect([...settled.host.querySelectorAll<HTMLElement>('div')].some((e) => e.style.clipPath !== '')).toBe(false)
    await settled.done()
  })
})
