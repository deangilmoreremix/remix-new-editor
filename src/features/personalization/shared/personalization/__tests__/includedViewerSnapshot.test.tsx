// @vitest-environment jsdom
/**
 * "Include in download" must survive the render starting: starting it swaps the editor for the progress view, the player that
 * published the choice unmounts and withdraws it, and only THEN does the lazily imported exporter get its props. So the
 * choice has to be read before that point.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { createElement } from 'react'
import { createDefaultPreviewSettings } from '../preview/presets'
import { getIncludedViewerOverride, setIncludedViewerOverride, withIncludedViewerAdjustments } from '../preview/viewerAdjustStore'
import type { PreviewInputProps } from '../preview/types'

const handle = { pause: vi.fn(), play: vi.fn(), seekTo: vi.fn(), isPlaying: vi.fn(() => false), getCurrentFrame: vi.fn(() => 0), mute: vi.fn(), unmute: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn() }
vi.mock('@remotion/player', async () => {
  const React = await import('react')
  return { Player: React.forwardRef((_p: Record<string, unknown>, ref) => { React.useImperativeHandle(ref, () => handle as never); return React.createElement('div') }), Thumbnail: () => null }
})
vi.mock('../preview/PersonalizationComposition', () => ({ PersonalizationComposition: () => null }))
import { PersonalizationPlayer } from '../preview/PersonalizationPlayer'

const inputProps = (): PreviewInputProps => ({ videoUrl: '/v.webm', posterUrl: '/p.png', isImageSource: false, audioUrl: null, settings: createDefaultPreviewSettings(), brand: {} as PreviewInputProps['brand'] })

beforeEach(() => { localStorage.clear(); setIncludedViewerOverride(null) })
afterEach(() => cleanup())

describe('the included changes are read before the player goes away', () => {
  it('the player withdraws its choice when it unmounts (so it must be read first)', () => {
    render(createElement(PersonalizationPlayer, { inputProps: inputProps() }))
    fireEvent.click(screen.getByLabelText('Switch to advanced view'))
    fireEvent.click(document.querySelector('[data-viewer-panel="picture"]')!)
    fireEvent.click(document.querySelector('[data-picture-preset="blackWhite"]')!)
    fireEvent.click(document.querySelector('[data-viewer-include]')!)
    const snapshot = withIncludedViewerAdjustments({ a: 1 })
    expect(snapshot.apply).toBe(true)
    cleanup() // the progress view replaced the editor
    expect(getIncludedViewerOverride()).toBeNull()
    // the snapshot taken before is unaffected
    expect(snapshot.apply).toBe(true)
    expect(snapshot.props).toMatchObject({ viewerOverride: { pictureCss: expect.stringMatching(/grayscale/) } })
    // while reading after would have lost it
    expect(withIncludedViewerAdjustments({ a: 1 }).apply).toBe(false)
  })
})

describe('the provider reads it up front, in both export paths', () => {
  const src = readFileSync(join(process.cwd(), 'src/features/personalization/shared/personalization/DemoPersonalizeProvider.tsx'), 'utf-8')
  it('final render: the snapshot comes before the lazy exporter import and is what the exporter gets', () => {
    const snap = src.indexOf('const includedViewerAdjustments = withIncludedViewerAdjustments(inputProps)')
    const lazy = src.indexOf("await import('./webExport')", snap)
    expect(snap).toBeGreaterThan(-1)
    expect(lazy).toBeGreaterThan(snap)
    expect(src.slice(lazy, lazy + 400)).toContain('const included = includedViewerAdjustments')
    // and it is not read again from the store after the import
    expect(src.slice(lazy, lazy + 600)).not.toContain('withIncludedViewerAdjustments(')
  })
  it('all shapes: the choice is read before any state change', () => {
    const fn = src.indexOf('const exportAllShapes = useCallback')
    const read = src.indexOf('const includedForShapes = getIncludedViewerOverride()', fn)
    const firstState = src.indexOf('setShapeExport(', fn)
    expect(read).toBeGreaterThan(fn)
    expect(read).toBeLessThan(firstState)
  })
})
