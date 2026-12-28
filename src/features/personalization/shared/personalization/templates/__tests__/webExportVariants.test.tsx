/**
 * Export-only variants of the five transitions that did not export like their preview (slice tplfix).
 * The web renderer ignores the CSS `perspective` property, `preserve-3d` and `mask-image: radial-gradient`, so with the export-compat mode on
 * the designs must be written with `perspective()` in each face's transform and a `clip-path` hole; the preview markup must stay untouched.
 */
import React, { act } from 'react'
import { describe, it, expect, afterEach } from 'vitest'
import { createRoot, type Root } from 'react-dom/client'
import { Thumbnail } from '@remotion/player'
import '../catalog'
import { getRemotionDesignTemplate } from '../registry'
import { forceWebExportCompat } from '../designs/webExportCompat/compat'
import type { RemotionDesignComponentProps } from '../types'

;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const roots: Array<{ root: Root; host: HTMLElement }> = []
afterEach(() => {
  forceWebExportCompat(null)
  for (const { root, host } of roots.splice(0)) { act(() => root.unmount()); host.remove() }
})

const Host: React.FC<{ id: string; at: number; headline?: string }> = ({ id, at, headline }) => {
  const t = getRemotionDesignTemplate(id)!
  const C = t.component
  const props: RemotionDesignComponentProps = {
    text: headline ?? 'Acme', textSlots: { headline: headline ?? 'Acme', title: headline ?? 'Acme', text: headline ?? 'Acme', businessName: 'Acme', cta: 'Book', offer: 'Deal' },
    colors: { primary: '#29d3f2', accent: '#28c98b', text: '#ffffff', backgroundDim: 0.18 },
    media: { logo: null, product: null, service: null },
    box: { leftPx: 0, topPx: 0, widthPx: 1920, heightPx: 1080 }, width: 1920, height: 1080, frame: at, fps: 30, opacity: 1, color: '#ffffff',
  }
  return <C {...(t.defaultProps ?? {})} {...props} />
}

async function html(id: string, frame: number, compat: boolean, headline?: string): Promise<string> {
  forceWebExportCompat(compat)
  const host = document.createElement('div'); document.body.appendChild(host)
  const root = createRoot(host); roots.push({ root, host })
  await act(async () => {
    root.render(
      <Thumbnail component={Host as React.ComponentType<Record<string, unknown>>} compositionWidth={1920} compositionHeight={1080} frameToDisplay={frame} durationInFrames={300} fps={30} inputProps={{ id, at: frame, headline }} errorFallback={({ error }) => <div data-render-error>{String(error?.message)}</div>} />,
    )
  })
  await act(async () => { await new Promise((r) => setTimeout(r, 30)) })
  return host.innerHTML
}

const FLIPS: Array<[string, number]> = [['card-flip-transition', 40], ['flip-page-transition', 40], ['rve-card-flip', 40]]

describe('3D flip transitions in export-compat mode', () => {
  for (const [id, frame] of FLIPS) {
    it(`${id}: no CSS perspective property, faces carry perspective() (preview markup keeps its own structure)`, async () => {
      const preview = await html(id, frame, false)
      const exp = await html(id, frame, true)
      expect(preview).not.toContain('data-render-error')
      expect(exp).not.toContain('data-render-error')
      expect(exp).not.toMatch(/(^|[;"\s])perspective:/)
      expect(exp).not.toContain('preserve-3d')
      expect(exp).toContain('perspective(')
      expect(exp).toContain('rotateY(')
      expect(exp.length).toBeGreaterThan(200)
    })
  }
})

describe('transition-circle-wipe in export-compat mode', () => {
  it('uses a clip-path hole instead of a radial-gradient mask', async () => {
    const preview = await html('transition-circle-wipe', 40, false)
    const exp = await html('transition-circle-wipe', 40, true)
    expect(preview).not.toContain('data-render-error')
    expect(preview).toMatch(/mask-image|mask:|-webkit-mask/)
    expect(exp).not.toMatch(/mask-image|-webkit-mask-image/)
    expect(exp).toContain('clip-path')
    expect(exp).toContain('evenodd')
  })
})

describe('rve-film-burn in export-compat mode', () => {
  it('draws no off-center radial gradients (the renderer paints nothing for them)', async () => {
    const preview = await html('rve-film-burn', 40, false)
    const exp = await html('rve-film-burn', 40, true)
    expect(exp).not.toContain('data-render-error')
    expect(exp).not.toMatch(/radial-gradient\([^)]*\bat \d+(\.\d+)?% \d+(\.\d+)?%/)
    expect(preview.length).toBeGreaterThan(100)
    expect(exp.length).toBeGreaterThan(100)
  })
})

describe('rve-blinds-transition in export-compat mode', () => {
  it('keeps eight slats, each turned with rotateX(), and renders without error', async () => {
    const preview = await html('rve-blinds-transition', 50, false)
    const exp = await html('rve-blinds-transition', 50, true)
    expect(preview).not.toContain('data-render-error')
    expect(exp).not.toContain('data-render-error')
    expect((preview.match(/rotateX\(/g) ?? []).length).toBe(8)
    // slice final37: the web renderer cannot draw the 3D slats at the design perspective, so the export draws them as flat affine bands (no rotateX); the preview keeps 8 rotateX()
    expect((exp.match(/rotateX\(/g) ?? []).length + (exp.match(/matrix\(/g) ?? []).length).toBeGreaterThanOrEqual(8)
  })
})

describe('slice designs2: the 19 designs that differed more than 5% from their preview (export-compat structure, preview markup unchanged)', () => {
  it('rve-spotlight-reveal and rve-iris-transition: the outside layer is a fill with a clip-path hole, not a sized radial-gradient', async () => {
    for (const [id, frame] of [['rve-spotlight-reveal', 30], ['rve-iris-transition', 20]] as const) {
      const preview = await html(id, frame, false)
      const exp = await html(id, frame, true)
      expect(preview).not.toContain('data-render-error')
      expect(exp).not.toContain('data-render-error')
      expect(preview).toMatch(/radial-gradient\(circle [\d.]+px at 50% 50%/)
      expect(exp).not.toMatch(/radial-gradient\(circle [\d.]+px at 50% 50%/)
      expect(exp).toContain('evenodd')
    }
  })

  it('social-reel: no off-centre sized radial gradient (stage backdrop, player vignette) in the export', async () => {
    const preview = await html('social-reel', 30, false)
    const exp = await html('social-reel', 30, true)
    expect(exp).not.toContain('data-render-error')
    // the upstream's own two gradients (the adapter also keeps a brand-tinted backdrop of the same shape behind them, which the renderer ignores)
    expect(preview).toMatch(/radial-gradient\(120% 80% at 50% 35%/)
    expect(preview).toMatch(/radial-gradient\(120% 120% at 50% 0%, rgb\(42, 45, 58\)/)
    expect(exp).not.toMatch(/radial-gradient\(120% 80% at 50% 35%/)
    expect(exp).not.toMatch(/radial-gradient\(120% 120% at 50% 0%, rgb\(42, 45, 58\)/)
    expect(exp).toContain('radial-gradient')
  })

  it('pixel-kit CRT overlays (pixel-mosaic-transition, pixel-waterfall-cycle, pourover-drip-fill-gauge): no repeating-linear-gradient scanlines and no off-centre vignette in the export', async () => {
    for (const id of ['pixel-mosaic-transition', 'pixel-waterfall-cycle', 'pourover-drip-fill-gauge']) {
      const preview = await html(id, 20, false)
      const exp = await html(id, 20, true)
      expect(exp).not.toContain('data-render-error')
      expect(preview).toContain('repeating-linear-gradient')
      expect(exp).not.toContain('repeating-linear-gradient')
      expect(preview).toMatch(/radial-gradient\((ellipse )?78% 72% at 50% 48%/)
      expect(exp).not.toMatch(/radial-gradient\((ellipse )?78% 72% at 50% 48%/)
    }
  })

  it('opacity groups: the faded cards/scenes carry the group marker in the export only (masonry, gallery, carousel, zoom-through, ink-spread, gradient-text-sweep)', async () => {
    for (const [id, frame] of [['rve-masonry-gallery', 40], ['rve-gallery-grid', 40], ['rve-image-carousel', 40], ['rve-zoom-through', 20], ['ink-spread-transition', 40], ['gradient-text-sweep', 20]] as const) {
      const preview = await html(id, frame, false)
      const exp = await html(id, frame, true)
      expect(exp).not.toContain('data-render-error')
      expect(preview).not.toContain('data-export-group-marker')
      // masonry: the cards are drawn on one canvas in the export (slice final25), the DOM cards are hidden measuring copies
      if (id === 'rve-masonry-gallery') expect(exp).toContain('data-export-masonry-canvas')
      else expect(exp).toContain('data-export-group-marker')
    }
  })

  it('rve-masonry-gallery: the export draws the cards on one canvas (hidden, untransformed DOM copies); the preview keeps the scaled, faded DOM cards', async () => {
    const preview = await html('rve-masonry-gallery', 40, false)
    const exp = await html('rve-masonry-gallery', 40, true)
    expect(exp).not.toContain('data-render-error')
    expect(preview).not.toContain('data-export-masonry-canvas')
    expect(preview).toMatch(/transform:\s*scale\(/)
    expect(exp).toContain('data-export-masonry-canvas')
    const scales = (h: string) => (h.match(/transform:\s*scale\(/g) ?? []).length
    expect(scales(preview) - scales(exp)).toBe(6) // the six cards
    expect(exp).toMatch(/opacity:\s*0[;"]/)
  })

  it('shatter-reveal / scene-shatter-reveal: while the fragments move the export draws them on one canvas (hidden unrotated measuring tile in the DOM), and so are the settled frames (one window, the shadow drawn once by the canvas); the preview keeps the DOM fragments', async () => {
    for (const id of ['shatter-reveal', 'scene-shatter-reveal']) {
      const preview = await html(id, 20, false)
      const moving = await html(id, 20, true)
      const settled = await html(id, 140, true)
      expect(moving, id).not.toContain('data-render-error')
      expect(preview, id).not.toContain('data-export-shatter-canvas')
      expect(moving, id).toContain('data-export-shatter-canvas')
      expect(moving, id).toContain('data-shatter-title')
      // one measuring fragment instead of 36 rotated, clipped, faded ones
      expect((preview.match(/overflow:\s*hidden/g) ?? []).length - (moving.match(/overflow:\s*hidden/g) ?? []).length, id).toBe(35)
      expect(settled, id).toContain('data-export-shatter-canvas')
      expect(settled, id).not.toContain('data-export-text-shadow')
      expect(((await html(id, 140, false)).match(/data-shatter-title/g) ?? []).length, id).toBe(36)
      expect((settled.match(/data-shatter-title/g) ?? []).length, id).toBe(1)
    }
  })

  it('rve-credits-roll: the two edge fades come after the scrolling list in DOM order (the renderer ignores z-index), in the preview too (same stacking there: z-index 2)', async () => {
    for (const compat of [false, true]) {
      const out = await html('rve-credits-roll', 60, compat)
      expect(out).not.toContain('data-render-error')
      const list = out.indexOf('translateY(')
      const fadeTop = out.indexOf('linear-gradient(rgb')
      const fadeBottom = out.indexOf('linear-gradient(to top')
      expect(list).toBeGreaterThan(-1)
      expect(fadeTop).toBeGreaterThan(list)
      expect(fadeBottom).toBeGreaterThan(fadeTop)
      expect((out.match(/z-index:\s*2/g) ?? []).length).toBe(2)
    }
  })

  it('visual-effect: the glow is an SVG-blurred circle, not a box-shadow with a spread radius (the renderer ignores the spread)', async () => {
    const preview = await html('visual-effect', 30, false)
    const exp = await html('visual-effect', 30, true)
    expect(exp).not.toContain('data-render-error')
    expect(preview).toMatch(/box-shadow: 0 0 [\d.]+px [\d.]+px/)
    expect(exp).toContain('feGaussianBlur')
    expect(exp).not.toContain('box-shadow')
  })

  it('rve-floating-bubble-text: the z-index -1 rim (hidden behind the pill in a browser) is not drawn over the fill', async () => {
    const preview = await html('rve-floating-bubble-text', 40, false)
    const exp = await html('rve-floating-bubble-text', 40, true)
    expect(preview).toContain('z-index: -1')
    expect(exp).not.toContain('z-index: -1')
  })

  it('community-chat: the tilt is a perspective() transform on the window, not the perspective property on its parent', async () => {
    const preview = await html('community-chat', 30, false)
    const exp = await html('community-chat', 30, true)
    expect(exp).not.toContain('data-render-error')
    expect(preview).toMatch(/(^|[;"\s])perspective: 1500px/)
    expect(exp).not.toMatch(/(^|[;"\s])perspective: 1500px/)
    expect(exp).toContain('perspective(1500px) rotateX(6deg)')
  })

  it('gradient-text-sweep (both registrations): no off-centre ambient radial gradient in the export, glyph gradient tinted towards the accent', async () => {
    for (const id of ['gradient-text-sweep', 'scene-gradient-text-sweep']) {
      const preview = await html(id, 40, false)
      const exp = await html(id, 40, true)
      expect(exp).not.toContain('data-render-error')
      expect(preview).toMatch(/radial-gradient\(circle at 50% 46%/)
      expect(exp).not.toMatch(/radial-gradient\(circle at 50% 46%/)
    }
  })

  it('rve-image-zoom-reveal: the blur radius is multiplied by the scale in the export (canvas filter is applied after the transform)', async () => {
    const preview = await html('rve-image-zoom-reveal', 6, false)
    const exp = await html('rve-image-zoom-reveal', 6, true)
    const blurOf = (h: string) => Number(/filter: blur\(([\d.]+)px\)/.exec(h)?.[1])
    const scaleOf = (h: string) => Number(/transform: scale\(([\d.]+)\); filter: blur/.exec(h)?.[1])
    expect(blurOf(preview)).toBeGreaterThan(0)
    expect(scaleOf(preview)).toBeGreaterThan(1)
    expect(blurOf(exp) / blurOf(preview)).toBeCloseTo(scaleOf(preview), 2)
  })

  it('shatter-reveal: a 30-character headline is shown in full (fitted into the tile), not cut to "can tr..."', async () => {
    const headline = 'Same-day repairs you can trust'
    expect(headline).toHaveLength(30)
    const preview = await html('shatter-reveal', 140, false, headline)
    expect(preview).not.toContain('data-render-error')
    expect(preview).toContain(headline)
    expect(preview).not.toContain('can tr…')
  })
})

// ---- slice designs3 ----
describe('slice designs3 export-only variants and headline caps', () => {
  const LONG = 'Same-day plumbing repairs you can trust' // 39 characters

  it('rve-title-split: the outlined line carries an export-only blurred glow copy, the preview markup has none', async () => {
    const preview = await html('rve-title-split', 60, false)
    const exp = await html('rve-title-split', 60, true)
    expect(preview).not.toContain('aria-hidden="true"')
    expect(exp).toMatch(/aria-hidden="true"[^>]*style="[^"]*blur\(/)
    expect(preview).toContain('-webkit-text-stroke')
    expect(exp).toContain('-webkit-text-stroke')
  })

  it('slice final22 rve-title-split: the blurred glow copy is kept on one line in the export when the headline fits (it wrapped a word early on 21:9); the preview has no copy', async () => {
    const exp = await html('rve-title-split', 60, true)
    expect(exp).toMatch(/aria-hidden="true"[^>]*style="[^"]*white-space: nowrap/)
    expect((await html('rve-title-split', 60, false))).not.toContain('white-space: nowrap')
  })

  it('slice final22 social-reel: the brand-tinted backdrop beside the stage is a sized gradient in the export (21:9 showed the default stage colour, 24% off), the preview keeps the off-centre gradient', async () => {
    const preview = await html('social-reel', 30, false)
    const exp = await html('social-reel', 30, true)
    expect(preview).toMatch(/background: radial-gradient\(120% 120% at 50% 0%[^>]*data-batch3a-backdrop/)
    expect(exp).toContain('data-batch3a-backdrop')
    expect(exp).not.toMatch(/background: radial-gradient\(120% 120% at 50% 0%[^>]*data-batch3a-backdrop/)
    expect(exp).toMatch(/data-batch3a-backdrop="true"><div style="position: absolute; left: -[\d.]+px; top: -[\d.]+px; [^"]*background: radial-gradient\(rgb/)
  })

  it('social-reel, gradient-text-sweep, floating-bubble-text and shatter-reveal show a 39-character headline in full', async () => {
    for (const [id, frame] of [['social-reel', 40], ['gradient-text-sweep', 120], ['rve-floating-bubble-text', 120], ['shatter-reveal', 140]] as const) {
      const text = (await html(id, frame, false, LONG)).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')
      expect(text, id).not.toContain('...')
      expect(text.toLowerCase(), id).toContain('same-day')
      expect(text.toLowerCase(), id).toContain('trust')
    }
  })

  it('scramble-text scopes its font-size rule to the headline span only (the renderer wraps text nodes in its own spans)', async () => {
    const preview = await html('scramble-text', 120, false, LONG)
    expect(preview).toMatch(/> div:last-child > span \{ font-size:/)
  })
})
