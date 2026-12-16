// @vitest-environment jsdom
import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render } from '@testing-library/react'
import { DEFAULT_CAPTION_STYLE, type CaptionSettings } from '../captions'
import { patchStudioStyle } from '../viewerOverride'
import type { StudioCaptionStyle } from '../../captions/studioCaptions'

vi.mock('remotion', () => ({
  AbsoluteFill: ({ children, style }: { children?: React.ReactNode; style?: React.CSSProperties }) => <div style={style}>{children}</div>,
  useCurrentFrame: () => 30,
  useVideoConfig: () => ({ fps: 30, width: 1920, height: 1080, durationInFrames: 150 }),
  useDelayRender: () => ({ delayRender: () => 1, continueRender: () => {} }),
}))
const seen: StudioCaptionStyle[] = []
vi.mock('../StudioCaptionLine', () => ({
  StudioCaptionLine: ({ studio }: { studio: { style: StudioCaptionStyle } }) => { seen.push(studio.style); return <div data-testid="studio-line" /> },
}))
import { CaptionsLayer } from '../CaptionsLayer'

const style = (over: Partial<StudioCaptionStyle> = {}): StudioCaptionStyle => ({
  fontFamily: 'Inter', fontSize: 6, position: 'bottom', positionY: 0.8, color: '#ffffff', highlightColor: '#ffff00', strokeColor: '#000000',
  backgroundColor: 'rgba(0, 0, 0, 0.5)', bold: true, italic: false, uppercase: false, stroke: false, background: false, highlightActive: true,
  combineMs: 800, animation: 'highlight', ...over,
})

afterEach(() => { cleanup(); seen.length = 0 })

describe('patchStudioStyle', () => {
  it('returns the same style without an override and never changes the original', () => {
    const s = style()
    expect(patchStudioStyle(s, undefined)).toBe(s)
    const before = JSON.stringify(s)
    patchStudioStyle(s, { sizeScale: 2, color: '#ff0000', box: true, boxOpacity: 0.4, position: 'top' })
    expect(JSON.stringify(s)).toBe(before)
  })
  it('scales the size within the Studio range', () => {
    expect(patchStudioStyle(style({ fontSize: 6 }), { sizeScale: 2 }).fontSize).toBe(12)
    expect(patchStudioStyle(style({ fontSize: 15 }), { sizeScale: 3 }).fontSize).toBe(20)
    expect(patchStudioStyle(style({ fontSize: 2 }), { sizeScale: 0.5 }).fontSize).toBe(1)
  })
  it('sets colours, a background box with its colour and opacity, and clears a dragged height on position', () => {
    const out = patchStudioStyle(style(), { color: '#00ff00', highlightColor: '#0000ff', box: true, boxColor: '#102030', boxOpacity: 0.4, position: 'top' })
    expect(out).toMatchObject({ color: '#00ff00', highlightColor: '#0000ff', background: true, backgroundColor: 'rgba(16, 32, 48, 0.4)', position: 'top' })
    expect(out.positionY).toBeUndefined()
  })
  it('turning the box off on a "box" animation falls back to a highlight so the text stays legible', () => {
    const out = patchStudioStyle(style({ animation: 'box', background: true }), { box: false })
    expect(out.background).toBe(false)
    expect(out.animation).toBe('highlight')
    expect(out.stroke).toBe(true)
  })
})

describe('CaptionsLayer with Studio captions', () => {
  const studioCaps = (): CaptionSettings => ({ enabled: true, cues: [], style: DEFAULT_CAPTION_STYLE, studio: { pages: [], style: style() } as never })
  it('passes the Studio line its own style when the viewer changed nothing', () => {
    render(<CaptionsLayer captions={studioCaps()} compH={1080} />)
    expect(seen.at(-1)).toEqual(style())
  })
  it('passes a patched copy when the viewer changed size and position', () => {
    const caps = studioCaps()
    render(<CaptionsLayer captions={caps} compH={1080} viewerCaptions={{ sizeScale: 2, position: 'top' }} />)
    expect(seen.at(-1)).toMatchObject({ fontSize: 12, position: 'top' })
    expect(caps.studio!.style.fontSize).toBe(6)
  })
  it('still hides and dims', () => {
    render(<CaptionsLayer captions={studioCaps()} compH={1080} viewerCaptions={{ hidden: true }} />)
    expect(document.querySelector('[data-testid="studio-line"]')).toBeNull()
  })
})
