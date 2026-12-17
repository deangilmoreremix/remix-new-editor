// @vitest-environment jsdom
/**
 * Render defects found in real MP4 frames: (1) a 9:16 end card wrapped "phone · website" and left the dot dangling at the end
 * of the first line; (2) a logo tile in the brand colour vanished on the brand-coloured end card; (3) a 1:1 headline sat on
 * the logo. Pure rules are tested directly; the composition is rendered for the wiring.
 */
import React from 'react'
import { describe, it, expect, vi, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { PersonalizationComposition } from '../PersonalizationComposition'
import { createDefaultPreviewSettings, layoutLayerGeometry } from '../presets'
import { contactRows } from '../endCard'
import { colorDistance, dominantVisibleColor, logoBlendsWithCard, parseHexColor } from '../logoPlate'
import type { PreviewInputProps } from '../types'

vi.mock('../useLogoPlate', () => ({ useLogoNeedsPlate: (url: string | null) => Boolean(url && url.includes('samecolour')) }))
vi.mock('@remotion/media', () => ({ Video: () => <div /> }))
vi.mock('remotion', async () => ({
  AbsoluteFill: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
  Img: ({ src, style, ...rest }: any) => <img src={src} alt="" style={style} {...rest} />,
  Sequence: ({ children }: { children?: React.ReactNode }) => <>{children}</>,
  Internals: { SequenceManager: { Provider: ({ children }: { children?: React.ReactNode }) => <>{children}</> } },
  useDelayRender: () => ({ delayRender: () => 1, continueRender: () => undefined }),
  useCurrentFrame: () => 30,
  useVideoConfig: () => ({ width: 1080, height: 1920, fps: 30, durationInFrames: 150 }),
  interpolate: (_i: number, _r: number[], out: number[]) => out[out.length - 1] ?? 1,
  spring: () => 1,
  Easing: (await vi.importActual<typeof import('remotion')>('remotion')).Easing,
}))

const mounted: Array<{ root: ReturnType<typeof createRoot>; container: HTMLElement }> = []
afterEach(() => { mounted.splice(0).forEach(({ root, container }) => { act(() => root.unmount()); container.remove() }) })

function mount(aspect: '9:16' | '16:9' | '1:1', brand: Partial<PreviewInputProps['brand']>) {
  const props: PreviewInputProps = {
    videoUrl: null, posterUrl: null, isImageSource: false, audioUrl: null,
    settings: createDefaultPreviewSettings({ aspectRatio: aspect, showEndCard: true }),
    brand: { businessName: 'Bright Smile Dental', headline: '', offer: '', cta: '', phone: '(555) 010-0101', website: 'brightsmile.example', logoUrl: null, productUrl: null, serviceUrl: null, ...brand },
  }
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)
  mounted.push({ root, container })
  act(() => { root.render(<PersonalizationComposition {...props} />) })
  return container
}

describe('contactRows', () => {
  it('keeps phone and website on one row with a dot when they fit', () => {
    expect(contactRows(['(555) 010-0101', 'brightsmile.example'], 1900 * 0.88, 35)).toEqual(['(555) 010-0101   ·   brightsmile.example'])
  })
  it('stacks them without a separator when the joined row would not fit (never a dangling dot)', () => {
    const rows = contactRows(['(555) 010-0101', 'brightsmile.example'], 1080 * 0.88, 61)
    expect(rows).toEqual(['(555) 010-0101', 'brightsmile.example'])
    expect(rows.join('')).not.toContain('·')
  })
  it('handles one or no detail and blank values', () => {
    expect(contactRows(['', 'site.example'], 500, 60)).toEqual(['site.example'])
    expect(contactRows([undefined, '  '], 500, 60)).toEqual([])
  })
})

describe('end card contact line in the composition', () => {
  it('9:16: two rows, no dot anywhere', () => {
    const el = mount('9:16', {}).querySelector('[data-testid="pz-endcard-contact"]')!
    expect(el.children).toHaveLength(2)
    expect(el.textContent).not.toContain('·')
    expect(el.textContent).toContain('(555) 010-0101')
    expect(el.textContent).toContain('brightsmile.example')
  })
  it('16:9: one row joined by a dot', () => {
    const el = mount('16:9', {}).querySelector('[data-testid="pz-endcard-contact"]')!
    expect(el.children).toHaveLength(1)
    expect(el.textContent).toContain('·')
  })
  it('renders no contact block when there are no details', () => {
    expect(mount('9:16', { phone: '', website: '' }).querySelector('[data-testid="pz-endcard-contact"]')).toBeNull()
  })
})

describe('logo plate rules', () => {
  const px = (rgba: number[], n: number) => Uint8ClampedArray.from(Array.from({ length: n }, () => rgba).flat())
  it('finds the dominant visible colour and ignores transparent pixels', () => {
    const data = Uint8ClampedArray.from([...px([220, 38, 38, 255], 40), ...px([0, 0, 0, 0], 100), ...px([255, 255, 255, 255], 10)])
    expect(dominantVisibleColor(data, 15, 10)).toEqual([220, 38, 38])
    expect(dominantVisibleColor(px([0, 0, 0, 0], 100), 10, 10)).toBeNull()
  })
  it('a logo in the card colour needs a plate; a contrasting one does not', () => {
    expect(logoBlendsWithCard([220, 38, 38], '#dc2626')).toBe(true)
    expect(logoBlendsWithCard([228, 50, 50], '#dc2626')).toBe(true)
    expect(logoBlendsWithCard([255, 255, 255], '#dc2626')).toBe(false)
    expect(logoBlendsWithCard([17, 24, 39], '#dc2626')).toBe(false)
    expect(logoBlendsWithCard(null, '#dc2626')).toBe(false)
    expect(logoBlendsWithCard([1, 2, 3], 'not-a-colour')).toBe(false)
  })
  it('parses short and long hex', () => {
    expect(parseHexColor('#fff')).toEqual([255, 255, 255])
    expect(parseHexColor('0ea5e9')).toEqual([14, 165, 233])
    expect(colorDistance([0, 0, 0], [3, 4, 0])).toBe(5)
  })
  it('the composition draws the plate only for a logo the rule flags', () => {
    const flagged = mount('9:16', { logoUrl: 'https://cdn/samecolour.png' }).querySelector('[data-testid="pz-endcard-logo"]') as HTMLElement
    expect(flagged.getAttribute('data-plate')).toBe('true')
    expect(flagged.style.background).toContain('255')
    const plain = mount('9:16', { logoUrl: 'https://cdn/other.png' }).querySelector('[data-testid="pz-endcard-logo"]') as HTMLElement
    expect(plain.getAttribute('data-plate')).toBe('false')
    expect(plain.style.background).toBe('')
  })
})

describe('1:1 product-showcase headline clears the logo', () => {
  // The geometry is pinned here explicitly: normalised centres, scale is the logo's width as a fraction of the frame width.
  it('headline top edge is below the logo bottom edge with room to spare', () => {
    const W = 1080, H = 1080
    const logo = layoutLayerGeometry('product-showcase', 'logo', '1:1')!
    const head = layoutLayerGeometry('product-showcase', 'headline', '1:1')!
    const logoBottom = logo.y * H + (logo.scale * W) / 2
    const headTopOneLine = head.y * H - (head.scale * H * 1.2) / 2
    expect(headTopOneLine - logoBottom).toBeGreaterThanOrEqual(H * 0.02)
  })
  it('the offer and product image keep their order below the headline', () => {
    const g = (k: any) => layoutLayerGeometry('product-showcase', k, '1:1')!
    expect(g('headline').y).toBeLessThan(g('offer').y)
    expect(g('offer').y).toBeLessThan(g('productImage').y - g('productImage').scale / 2)
  })
})
