// @vitest-environment jsdom
/** "Remember my choices" and "Include in download" on the personalization player, with Remotion's Player stubbed. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { createElement } from 'react'
import { createDefaultPreviewSettings } from '../presets'
import { getIncludedViewerOverride, setIncludedViewerOverride } from '../viewerAdjustStore'
import { loadPrefs } from '../../../../../../lib/playback/playbackCore.js'
import type { PreviewInputProps } from '../types'

const handle = { pause: vi.fn(), play: vi.fn(), seekTo: vi.fn(), isPlaying: vi.fn(() => false), getCurrentFrame: vi.fn(() => 0), mute: vi.fn(), unmute: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn() }
let playerProps: Record<string, unknown> = {}
vi.mock('@remotion/player', async () => {
  const React = await import('react')
  return { Player: React.forwardRef((props: Record<string, unknown>, ref) => { playerProps = props; React.useImperativeHandle(ref, () => handle as never); return React.createElement('div') }), Thumbnail: () => null }
})
vi.mock('../PersonalizationComposition', () => ({ PersonalizationComposition: () => null }))
import { PersonalizationPlayer } from '../PersonalizationPlayer'

const inputProps = (): PreviewInputProps => ({ videoUrl: '/v.webm', posterUrl: '/p.png', isImageSource: false, audioUrl: null, settings: createDefaultPreviewSettings(), brand: {} as PreviewInputProps['brand'] })
const override = () => (playerProps.inputProps as { viewerOverride?: { pictureCss?: string } }).viewerOverride
const mount = () => { render(createElement(PersonalizationPlayer, { inputProps: inputProps() })); screen.queryByLabelText('Switch to advanced view') && fireEvent.click(screen.getByLabelText('Switch to advanced view')) } // a second visit already remembers Advanced
const pickPreset = (id: string) => { fireEvent.click(document.querySelector('[data-viewer-panel="picture"]')!); fireEvent.click(document.querySelector(`[data-picture-preset="${id}"]`)!) }
const click = (sel: string) => fireEvent.click(document.querySelector(sel)!)

beforeEach(() => { playerProps = {}; localStorage.clear(); setIncludedViewerOverride(null) })
afterEach(() => { cleanup() })

describe('Remember my choices', () => {
  it('is off by default: nothing is stored and the next visit starts clean', () => {
    mount(); pickPreset('blackWhite')
    expect(loadPrefs(null).viewer).toEqual({})
    cleanup(); mount()
    expect(override()).toBeUndefined()
  })
  it('when switched on, the next visit starts with the same picture and captions choices', () => {
    mount(); click('[data-viewer-remember]'); pickPreset('blackWhite')
    expect(loadPrefs(null).viewer).toMatchObject({ remember: true, picture: { grayscale: 100 } })
    cleanup(); mount()
    expect(override()?.pictureCss).toMatch(/grayscale/)
    expect(document.querySelector('[data-viewer-remember]')!.getAttribute('aria-pressed')).toBe('true')
  })
  it('switching it off again forgets them', () => {
    mount(); click('[data-viewer-remember]'); pickPreset('vivid'); click('[data-viewer-remember]')
    expect(loadPrefs(null).viewer).toEqual({})
    cleanup(); mount()
    expect(override()).toBeUndefined()
  })
  it('never applies to a player without a transport', () => {
    mount(); click('[data-viewer-remember]'); pickPreset('vivid'); cleanup()
    render(createElement(PersonalizationPlayer, { inputProps: inputProps(), hideTransport: true }))
    expect(override()).toBeUndefined()
  })
})

describe('Include in download', () => {
  it('is off by default: the download gets nothing from the player', () => {
    mount(); pickPreset('blackWhite')
    expect(getIncludedViewerOverride()).toBeNull()
  })
  it('when switched on, publishes the sanitised choices for the download; off or unmounted withdraws them', () => {
    mount(); pickPreset('blackWhite'); click('[data-viewer-include]')
    expect(getIncludedViewerOverride()?.pictureCss).toMatch(/grayscale/)
    click('[data-viewer-include]')
    expect(getIncludedViewerOverride()).toBeNull()
    click('[data-viewer-include]')
    expect(getIncludedViewerOverride()).not.toBeNull()
    cleanup()
    expect(getIncludedViewerOverride()).toBeNull()
  })
  it('does not change what the person sees', () => {
    mount(); pickPreset('blackWhite')
    const before = override()?.pictureCss
    click('[data-viewer-include]')
    expect(override()?.pictureCss).toBe(before)
  })
})
