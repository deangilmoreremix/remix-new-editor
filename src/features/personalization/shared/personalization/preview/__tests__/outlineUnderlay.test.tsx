// @vitest-environment jsdom
/** Outline on opaque gradient text: a decorative underlay copy of the text carries the ring (the exporter cannot draw it on the gradient copy). */
import React from 'react'
import { describe, it, expect } from 'vitest'
import { createRoot } from 'react-dom/client'
import { act } from 'react'
import { Player } from '@remotion/player'
import { PersonalizationComposition } from '../PersonalizationComposition'
import { createDefaultPreviewSettings } from '../presets'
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


const GRAD = { gradient: { from: '#ff0000', to: '#0000ff', angle: 90 } }
const OUT = { outline: { color: '#00ff00', width: 0.05 } }
describe('outline on gradient text (underlay copy)', () => {
  it('draws one ring copy under the gradient copy; test ids and text content are not doubled', async () => {
    const { host, done } = await draw(props('Same-day repairs', { animation: 'slide-up', typography: { ...GRAD, ...OUT } }), 10)
    const under = host.querySelectorAll('[data-testid="text-outline-underlay"]')
    expect(under).toHaveLength(1)
    expect(under[0].getAttribute('aria-hidden')).toBe('true')
    expect(host.textContent!.split('Same-day repairs').length - 1).toBe(2)
    expect(under[0].querySelectorAll('[data-testid]').length).toBe(0)
    const ring = (under[0].firstElementChild as HTMLElement).style
    expect(ring.textShadow).toContain('#00ff00')
    expect(ring.backgroundImage).toBe('none')
    await done()
  })
  it('the underlay follows a staggered entrance unit for unit, and exists only for gradient text with an outline', async () => {
    const early = await draw(props('Same-day repairs', { animation: 'slide-up', motion: { stagger: 'word' }, typography: { ...GRAD, ...OUT } }), 4)
    const under = early.host.querySelector('[data-testid="text-outline-underlay"]')!
    const mainUnits = [...early.host.querySelectorAll<HTMLElement>('[data-testid="motion-unit"]')]
    // The outline is the true SVG stroke: each unit's own span holds the layout copy of its text and its stroke drawing (so the text is there twice).
    const underUnits = [...under.querySelectorAll<HTMLElement>('span')].filter((e) => e.querySelector('[data-testid="unit-stroke"]'))
    expect(mainUnits.length).toBeGreaterThan(1)
    expect(underUnits.map((e) => e.textContent)).toEqual(mainUnits.map((e) => `${e.textContent}${e.textContent}`))
    expect(underUnits.map((e) => e.style.opacity)).toEqual(mainUnits.map((e) => e.style.opacity))
    expect([...under.querySelectorAll('[data-testid]')].every((e) => e.getAttribute('data-testid') === 'unit-stroke')).toBe(true)
    await early.done()
    for (const typography of [{ ...GRAD }, { ...OUT }]) {
      const r = await draw(props('Same-day repairs', { typography }), 10)
      const u = r.host.querySelector('[data-testid="text-outline-underlay"]')
      // Gradient alone: no underlay. Plain outlined text: the true SVG stroke (never the ring copy).
      if ('outline' in typography) expect(u?.getAttribute('data-outline-kind')).toMatch(/^svg-stroke/)
      else expect(u).toBeNull()
      await r.done()
    }
  })
  it('see-through text is faded by one group wrapper (opacity on the wrapper, none on the text); opaque text has no wrapper', async () => {
    const r = await draw(props('Same-day repairs', { animation: 'slide-up', typography: { ...GRAD, ...OUT, textOpacity: 0.4 } }), 10)
    const g = r.host.querySelector<HTMLElement>('[data-testid="text-opacity-group"]')!
    expect(g.style.opacity).toBe('0.4')
    expect(g.querySelector('[data-testid="text-outline-underlay"]')).not.toBeNull()
    const main = g.querySelector('[data-testid="text-outline-underlay"]')!.nextElementSibling as HTMLElement
    expect(main.style.opacity).toBe('')
    expect(main.textContent).toBe('Same-day repairs')
    await r.done()
    const o = await draw(props('Same-day repairs', { typography: { ...OUT } }), 120)
    expect(o.host.querySelector('[data-testid="text-opacity-group"]')).toBeNull()
    await o.done()
  })
})
