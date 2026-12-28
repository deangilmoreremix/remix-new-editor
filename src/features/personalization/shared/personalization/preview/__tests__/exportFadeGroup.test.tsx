import { afterEach, describe, expect, it, vi } from 'vitest'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

vi.mock('../textLayout', async (orig) => ({ ...(await orig<typeof import('../textLayout')>()), remotionMeasurer: (text: string, _f: unknown, size: number) => [...text].length * size * 0.5 }))

import { MotionText } from '../MotionText'
import { forceWebExportCompat } from '../../templates/designs/webExportCompat/compat'

afterEach(() => forceWebExportCompat(null))

// Slice final31: the web renderer draws a text-shadowed glyph once per shadow plus once, so a unit faded by `opacity` stacked up to 1 - (1 - a)^3 (the headline
// fading in over a scene came out at about twice its alpha). The export composites each faded unit as a group (an empty multiply marker); the preview is unchanged.
describe('faded text units are composited as a group in the export only', () => {
  const props = { lines: ['ab cd'], rows: true, mode: 'char' as const, frame: 1, startFrame: 0, fps: 30, motion: undefined, animation: 'fade', fontSizePx: 10 }
  it('adds a group marker to every unit that is not fully visible when exporting', () => {
    forceWebExportCompat(true)
    const html = renderToStaticMarkup(React.createElement(MotionText, props))
    expect(html).toContain('data-export-group-marker')
    expect(html.match(/data-testid="motion-unit"/g)?.length).toBe(4)
  })
  it('leaves the preview markup untouched', () => {
    forceWebExportCompat(false)
    expect(renderToStaticMarkup(React.createElement(MotionText, props))).not.toContain('data-export-group-marker')
  })
  it('adds no marker to units that finished fading in', () => {
    forceWebExportCompat(true)
    expect(renderToStaticMarkup(React.createElement(MotionText, { ...props, frame: 200 }))).not.toContain('data-export-group-marker')
  })
})
