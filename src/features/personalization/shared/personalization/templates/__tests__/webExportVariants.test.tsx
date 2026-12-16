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

const Host: React.FC<{ id: string; at: number }> = ({ id, at }) => {
  const t = getRemotionDesignTemplate(id)!
  const C = t.component
  const props: RemotionDesignComponentProps = {
    text: 'Acme', textSlots: { headline: 'Acme', businessName: 'Acme', cta: 'Book', offer: 'Deal' },
    colors: { primary: '#29d3f2', accent: '#28c98b', text: '#ffffff', backgroundDim: 0.18 },
    media: { logo: null, product: null, service: null },
    box: { leftPx: 0, topPx: 0, widthPx: 1920, heightPx: 1080 }, width: 1920, height: 1080, frame: at, fps: 30, opacity: 1, color: '#ffffff',
  }
  return <C {...(t.defaultProps ?? {})} {...props} />
}

async function html(id: string, frame: number, compat: boolean): Promise<string> {
  forceWebExportCompat(compat)
  const host = document.createElement('div'); document.body.appendChild(host)
  const root = createRoot(host); roots.push({ root, host })
  await act(async () => {
    root.render(
      <Thumbnail component={Host as React.ComponentType<Record<string, unknown>>} compositionWidth={1920} compositionHeight={1080} frameToDisplay={frame} durationInFrames={300} fps={30} inputProps={{ id, at: frame }} errorFallback={({ error }) => <div data-render-error>{String(error?.message)}</div>} />,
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
    expect((exp.match(/rotateX\(/g) ?? []).length).toBe(8)
  })
})
