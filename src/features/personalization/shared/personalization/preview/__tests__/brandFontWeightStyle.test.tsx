// @vitest-environment jsdom
/**
 * The website's font weight and style reach the drawn text: a headline, tagline, call to action and the end card take the brand font's
 * weight and italic (snapped to a face the font ships), a layer with its own font keeps its own look, and a project without them is
 * drawn exactly as before (800 upright).
 */
import React from 'react'
import { describe, it, expect, vi, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { PersonalizationComposition } from '../PersonalizationComposition'
import { createDefaultPreviewSettings, createLayer } from '../presets'
import type { PreviewInputProps, PreviewLayer } from '../types'

vi.mock('@remotion/media', () => ({ Video: () => <div /> }))
vi.mock('remotion', async () => ({
  AbsoluteFill: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
  Img: ({ src }: { src: string }) => <img src={src} alt="" />,
  Sequence: ({ children }: { children?: React.ReactNode }) => <>{children}</>,
  Internals: { SequenceManager: { Provider: ({ children }: { children?: React.ReactNode }) => <>{children}</> } },
  useCurrentFrame: () => 30,
  useDelayRender: () => ({ delayRender: () => 1, continueRender: () => {} }),
  useVideoConfig: () => ({ width: 1920, height: 1080, fps: 30, durationInFrames: 150 }),
  interpolate: (_i: number, _r: number[], out: number[]) => out[out.length - 1] ?? 1,
  spring: () => 1,
  Easing: (await vi.importActual<typeof import('remotion')>('remotion')).Easing,
}))

const mounted: Array<{ root: ReturnType<typeof createRoot>; container: HTMLElement }> = []
afterEach(() => { mounted.splice(0).forEach(({ root, container }) => { act(() => root.unmount()); container.remove() }) })

type Fonts = NonNullable<PreviewInputProps['settings']['brandFonts']>

function mount(layers: PreviewLayer[], brandFonts?: Fonts, showEndCard = false) {
  const settings = { ...createDefaultPreviewSettings({ showEndCard }), layers, ...(brandFonts ? { brandFonts } : {}) }
  const props: PreviewInputProps = {
    videoUrl: null, posterUrl: null, isImageSource: true, audioUrl: null, settings,
    brand: { businessName: 'Joe', headline: '', offer: '', cta: '', phone: '555 0100', website: '', logoUrl: null, productUrl: null, serviceUrl: null },
  }
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)
  mounted.push({ root, container })
  act(() => { root.render(<PersonalizationComposition {...props} />) })
  return container
}

/** The styled text element: text is split into word spans when it animates in, so match on the whole text and a set weight. */
const find = (c: HTMLElement, text: string) => [...c.querySelectorAll<HTMLElement>('div,span')].find((e) => e.textContent === text && e.style.fontWeight !== '') as HTMLElement

describe('brand weight and style in the composition', () => {
  it('draws a headline at the brand heading weight and italic', () => {
    const c = mount([{ ...createLayer('headline'), text: 'Hello weight' }], { heading: 'brand:Inter', headingWeight: 700, headingStyle: 'italic' })
    const el = find(c, 'Hello weight')
    expect(el.style.fontWeight).toBe('700')
    expect(el.style.fontStyle).toBe('italic')
  })

  it('draws the tagline with the body weight and the call to action with the heading weight', () => {
    const c = mount(
      [{ ...createLayer('tagline'), text: 'Small line' }, { ...createLayer('cta'), text: 'Book now' }],
      { heading: 'brand:Inter', headingWeight: 600, body: 'brand:Lato', bodyWeight: 400 },
    )
    expect(find(c, 'Small line').style.fontWeight).toBe('400')
    expect(find(c, 'Book now').style.fontWeight).toBe('600')
  })

  it('snaps to a face the font ships: Oswald has no italic and no 800', () => {
    const c = mount([{ ...createLayer('headline'), text: 'Snap' }], { heading: 'brand:Oswald', headingWeight: 800, headingStyle: 'italic' })
    const el = find(c, 'Snap')
    expect(el.style.fontWeight).toBe('700')
    expect(el.style.fontStyle).toBe('')
  })

  it('a project without weight or style draws exactly as before: 800, upright', () => {
    const c = mount([{ ...createLayer('headline'), text: 'Plain' }, { ...createLayer('tagline'), text: 'Plain tag' }], { heading: 'brand:Oswald', body: 'brand:Lato' })
    expect(find(c, 'Plain').style.fontWeight).toBe('800')
    expect(find(c, 'Plain').style.fontStyle).toBe('')
    expect(find(c, 'Plain tag').style.fontWeight).toBe('500')
  })

  it('a layer with its own font keeps its own weight and style', () => {
    const c = mount([{ ...createLayer('headline'), text: 'Own font', fontFamily: 'brand:Anton' }], { heading: 'brand:Inter', headingWeight: 700, headingStyle: 'italic' })
    const el = find(c, 'Own font')
    expect(el.style.fontWeight).toBe('800')
    expect(el.style.fontStyle).toBe('')
  })

  it('the end card follows the brand fonts too', () => {
    const c = mount([], { heading: 'brand:Inter', headingWeight: 700, headingStyle: 'italic', body: 'brand:Lato', bodyWeight: 400 }, true)
    const name = find(c, 'Joe')
    expect(name.style.fontWeight).toBe('700')
    expect(name.style.fontStyle).toBe('italic')
    expect(find(c, '555 0100').style.fontWeight).toBe('400')
  })
})
