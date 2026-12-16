// @vitest-environment jsdom
/** Side-by-side Before/After: the Before pane follows the After's viewing-only picture filter and zoom. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { createElement } from 'react'
import { createDefaultPreviewSettings } from '../presets'
import type { PreviewInputProps } from '../types'

const handle = { pause: vi.fn(), play: vi.fn(), seekTo: vi.fn(), isPlaying: vi.fn(() => false), getCurrentFrame: vi.fn(() => 0), mute: vi.fn(), unmute: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn() }
vi.mock('@remotion/player', async () => {
  const React = await import('react')
  return {
    Player: React.forwardRef((props: Record<string, unknown>, ref) => {
      React.useImperativeHandle(ref, () => handle as never)
      const ov = (props.inputProps as { viewerOverride?: unknown }).viewerOverride
      return React.createElement('div', { 'data-testid': 'stub-player', 'data-override': JSON.stringify(ov ?? null) })
    }),
    Thumbnail: () => null,
  }
})
vi.mock('../PersonalizationComposition', () => ({ PersonalizationComposition: () => null }))
import { BeforeAfterPreview } from '../BeforeAfterPreview'
import { PersonalizationPlayer } from '../PersonalizationPlayer'

const inputProps = (): PreviewInputProps => ({ videoUrl: '/after.webm', posterUrl: '/p.png', isImageSource: false, audioUrl: null, settings: createDefaultPreviewSettings(), brand: {} as PreviewInputProps['brand'] })
const players = () => Array.from(document.querySelectorAll('[data-testid="stub-player"]')) as HTMLElement[]
const stageOf = (el: HTMLElement) => el.closest('[data-testid="player-view-wrapper"]') as HTMLElement
const override = (el: HTMLElement) => JSON.parse(el.getAttribute('data-override') || 'null') as { pictureCss?: string } | null
const split = () => { render(createElement(BeforeAfterPreview, { inputProps: inputProps(), defaultMode: 'split', beforeVideoUrl: '/before.webm' })); if (screen.queryByLabelText('Switch to advanced view')) fireEvent.click(screen.getByLabelText('Switch to advanced view')) }
const click = (sel: string) => fireEvent.click(document.querySelector(sel)!)

beforeEach(() => localStorage.clear())
afterEach(() => cleanup())

describe('Before follows the After (side by side)', () => {
  it('starts as the original, untouched', () => {
    split()
    const [before, after] = players()
    expect(override(before)).toBeNull()
    expect(override(after)).toBeNull()
  })
  it('a picture preset on After shows on Before too; reset clears both', () => {
    split()
    click('[data-viewer-panel="picture"]')
    click('[data-picture-preset="blackWhite"]')
    const [before, after] = players()
    expect(override(after)?.pictureCss).toMatch(/grayscale/)
    expect(override(before)?.pictureCss).toBe(override(after)?.pictureCss)
    click('[data-picture-reset]')
    expect(override(players()[0])).toBeNull()
  })
  it('hold-to-compare drops the filter on both panes while pressed', () => {
    split()
    click('[data-viewer-panel="picture"]')
    click('[data-picture-preset="vivid"]')
    const hold = document.querySelector('[data-picture-compare]')!
    fireEvent.pointerDown(hold)
    expect(override(players()[0])).toBeNull()
    fireEvent.pointerUp(hold)
    expect(override(players()[0])?.pictureCss).toBeTruthy()
  })
  it('zoom on After zooms Before as well', () => {
    split()
    click('[data-viewer-panel="view"]')
    click('[data-zoom="2"]')
    const wrappers = Array.from(document.querySelectorAll('[data-testid="player-view-wrapper"]')) as HTMLElement[]
    expect(wrappers).toHaveLength(2)
    expect(wrappers[0].style.transform).toMatch(/scale\(2\)/)
    expect(wrappers[1].style.transform).toMatch(/scale\(2\)/)
    click('[data-view="reset"]')
    expect(wrappers[0].style.transform).toBe('')
  })
  it('the Before pane never offers its own tools', () => {
    split()
    expect(document.querySelectorAll('[data-viewer-panel="picture"]')).toHaveLength(1)
  })
})

describe('no mirroring outside side-by-side', () => {
  it('a follower on its own (no provider) shows nothing from anywhere', () => {
    render(createElement(PersonalizationPlayer, { inputProps: inputProps(), hideTransport: true, mirrorViewer: true }))
    expect(override(players()[0])).toBeNull()
  })
  it('toggle mode is a single player and is unchanged', () => {
    render(createElement(BeforeAfterPreview, { inputProps: inputProps(), defaultMode: 'toggle' }))
    expect(players()).toHaveLength(1)
    void stageOf
  })
})
