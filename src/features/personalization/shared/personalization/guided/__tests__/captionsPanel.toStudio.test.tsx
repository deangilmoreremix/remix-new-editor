// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { normalizeCaptions } from '../../preview/captions'

const state: { settings: Record<string, unknown> } = { settings: {} }
const updatePreviewComposition = vi.fn((patch: { captions?: unknown }) => { if ('captions' in patch) state.settings = { ...state.settings, captions: patch.captions } })
vi.mock('../../DemoPersonalizeProvider', () => ({ useDemoPersonalize: () => ({ previewSettings: state.settings, updatePreviewComposition }) }))
vi.mock('../../../../../../lib/captionStudio/modal.js', () => ({ openCaptionStudio: vi.fn() }))
vi.mock('../../../../../../lib/captionStudio/studioData.js', () => ({ studioPayload: vi.fn() }))

import { CaptionsPanel } from '../CaptionsPanel'

afterEach(() => { cleanup(); vi.clearAllMocks() })
const brandColors = { primary: '#112233', accent: '#ddeeff', text: '#ffffff', backgroundDim: 0.18 }
const plain = () => normalizeCaptions({ enabled: true, cues: [{ id: 'c1', start: 0, end: 2, text: 'Fast friendly repairs' }, { id: 'c2', start: 2.5, end: 4, text: 'Call today' }], style: {} })!

describe('CaptionsPanel: plain lines in the Studio look (CAPT-009, official page maker)', () => {
  it('offers the button for plain lines, makes the pages and stores them as the captions studio', () => {
    state.settings = { durationInFrames: 150, fps: 30, width: 1920, height: 1080, brandColors, captions: plain(), layers: [] }
    render(<CaptionsPanel inputProps={{ videoUrl: null, posterUrl: null, isImageSource: false, brand: { businessName: 'A', headline: 'B', offer: 'C', cta: 'D' } } as never} />)
    fireEvent.click(screen.getByTestId('captions-to-studio'))
    const saved = (state.settings.captions as { studio?: { pages: Array<{ tokens: Array<{ text: string }> }> }; cues: unknown[] })
    expect(saved.studio!.pages.length).toBeGreaterThanOrEqual(2) // the official page maker groups words that are spoken within 0.9 s
    expect(saved.studio?.pages.flatMap((p) => p.tokens.map((t) => t.text.trim())).join(' ')).toBe('Fast friendly repairs Call today')
    expect(saved.cues).toHaveLength(2) // the lines stay for the list and the downloads
  })
  it('is not offered once the captions already have a Studio look, nor without lines', () => {
    const withStudio = normalizeCaptions({ ...plain(), studio: { pages: [{ startMs: 0, durationMs: 1000, tokens: [{ text: 'a', fromMs: 0, toMs: 500 }] }], style: {} } })!
    state.settings = { durationInFrames: 150, fps: 30, width: 1920, height: 1080, brandColors, captions: withStudio, layers: [] }
    render(<CaptionsPanel inputProps={{ videoUrl: null, posterUrl: null, isImageSource: false, brand: { businessName: 'A', headline: 'B', offer: 'C', cta: 'D' } } as never} />)
    expect(screen.queryByTestId('captions-to-studio')).toBeNull()
  })
})
