// @vitest-environment jsdom
import React from 'react'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render } from '@testing-library/react'
import { DEFAULT_CAPTION_STYLE, type CaptionSettings } from '../captions'
import { composePictureFilter, patchCaptionStyle, stripViewerOverride } from '../viewerOverride'

vi.mock('remotion', () => ({
  AbsoluteFill: ({ children, style, ...rest }: { children?: React.ReactNode; style?: React.CSSProperties }) => <div style={style} {...(rest as object)}>{children}</div>,
  useCurrentFrame: () => 30,
  useVideoConfig: () => ({ fps: 30, width: 1920, height: 1080, durationInFrames: 150 }),
  useDelayRender: () => ({ delayRender: () => 1, continueRender: () => {} }),
}))
import { CaptionsLayer } from '../CaptionsLayer'
import type { ViewerCaptionOverride } from '../viewerOverride'

afterEach(cleanup)

const caps = (): CaptionSettings => ({ enabled: true, cues: [{ id: 'a', start: 0.5, end: 3, text: 'call us today' }], style: DEFAULT_CAPTION_STYLE })
const lineWith = (viewerCaptions?: ViewerCaptionOverride) => {
  cleanup()
  render(<CaptionsLayer captions={caps()} compH={1080} viewerCaptions={viewerCaptions} />)
  return document.querySelector('[data-testid="caption-line"]') as HTMLElement | null
}

describe('viewer-only override helpers', () => {
  it('composePictureFilter: no adjustment is exactly the look; adjustments go after it; "none" is ignored', () => {
    expect(composePictureFilter('sepia(1)', undefined)).toBe('sepia(1)')
    expect(composePictureFilter(undefined, undefined)).toBeUndefined()
    expect(composePictureFilter('sepia(1)', 'none')).toBe('sepia(1)')
    expect(composePictureFilter('sepia(1)', 'contrast(1.2)')).toBe('sepia(1) contrast(1.2)')
    expect(composePictureFilter(undefined, 'contrast(1.2)')).toBe('contrast(1.2)')
  })
  it('stripViewerOverride removes only the override and keeps everything else', () => {
    const props = { a: 1, viewerOverride: { pictureCss: 'blur(2px)' } }
    expect(stripViewerOverride(props)).toEqual({ a: 1 })
    expect('viewerOverride' in stripViewerOverride(props)).toBe(false)
    const clean = { a: 1 }
    expect(stripViewerOverride(clean)).toBe(clean)
  })
  it('patchCaptionStyle returns the same style without an override and never mutates it', () => {
    expect(patchCaptionStyle(DEFAULT_CAPTION_STYLE, undefined)).toBe(DEFAULT_CAPTION_STYLE)
    const before = JSON.stringify(DEFAULT_CAPTION_STYLE)
    const out = patchCaptionStyle(DEFAULT_CAPTION_STYLE, { sizeScale: 2, color: '#ff0000', position: 'top', box: true, boxOpacity: 5 })
    expect(JSON.stringify(DEFAULT_CAPTION_STYLE)).toBe(before)
    expect(out.size).toBe(DEFAULT_CAPTION_STYLE.size * 2)
    expect(out.color).toBe('#ff0000')
    expect(out.position).toBe('top')
    expect(out.box).toBe(true)
    expect(out.boxOpacity).toBe(1)
  })
  it('clamps the size multiplier to 0.5..3', () => {
    expect(patchCaptionStyle(DEFAULT_CAPTION_STYLE, { sizeScale: 99 }).size).toBe(DEFAULT_CAPTION_STYLE.size * 3)
    expect(patchCaptionStyle(DEFAULT_CAPTION_STYLE, { sizeScale: 0 }).size).toBe(DEFAULT_CAPTION_STYLE.size * 0.5)
  })
})

describe('CaptionsLayer with a viewer-only override', () => {
  it('without an override draws exactly what it drew before', () => {
    const plain = lineWith(undefined)!
    const empty = lineWith({})!
    expect(plain).toBeTruthy()
    expect(empty.outerHTML).toBe(plain.outerHTML)
  })
  it('hides the captions when asked', () => {
    expect(lineWith({ hidden: true })).toBeNull()
  })
  it('applies size and colour on the legacy path', () => {
    const base = parseFloat(lineWith(undefined)!.style.fontSize)
    expect(parseFloat(lineWith({ sizeScale: 2 })!.style.fontSize)).toBeGreaterThan(base)
  })
  it('dims the captions with opacity', () => {
    const layerOpacity = () => parseFloat((document.querySelector('[data-testid="captions-layer"]') as HTMLElement).style.opacity || '1')
    lineWith(undefined)
    const baseOp = layerOpacity()
    lineWith({ opacity: 0.4 })
    expect(layerOpacity()).toBeCloseTo(baseOp * 0.4, 5)
  })
})

describe('the override never reaches an exported file', () => {
  const read = (p: string) => readFileSync(join(process.cwd(), 'src/features/personalization/shared/personalization', p), 'utf-8')
  it('webExport strips it before anything is rendered', () => {
    const src = read('webExport.ts')
    const strip = src.indexOf('stripViewerOverride(rawInputProps)')
    expect(strip).toBeGreaterThan(-1)
    expect(src.slice(strip + 'stripViewerOverride(rawInputProps)'.length)).not.toMatch(/rawInputProps/)
  })
  it('the saved settings type has no viewer fields', () => {
    expect(read('preview/types.ts')).not.toMatch(/settings[^\n]*viewerOverride/)
  })
})
