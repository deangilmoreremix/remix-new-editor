// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render, screen } from '@testing-library/react'

const h = vi.hoisted(() => ({ tracks: [] as Array<{ id: string; name: string; kind: string }> }))

vi.mock('../../DemoPersonalizeProvider', () => ({
  useDemoPersonalize: () => ({ source: { id: 'demo-1' }, previewSettings: { audioTracks: h.tracks } }),
}))
vi.mock('../PersonalizationOptionPanels', () => ({ PersonalizationOptionPanels: () => <div data-testid="option-panels" /> }))
vi.mock('../SpeechCompare', () => ({ SpeechCompare: (p: { personalizedUrl: string }) => <div data-testid="speech-compare">{p.personalizedUrl}</div> }))

import { PersonalizationOptions, optionRows } from '../PersonalizationOptions'
import { __resetSelectionStore, clearSelectedFeatures, toggleFeature } from '../../registry/selectionStore'
import { clearCompare, publishCompare } from '../../localAI/audio/compareStore'

beforeEach(() => { h.tracks = []; localStorage.clear(); __resetSelectionStore() })
afterEach(() => { cleanup(); clearSelectedFeatures('demo-1'); clearCompare('demo-1') })

describe('PersonalizationOptions', () => {
  it('step 3 offers the option picker', () => {
    render(<PersonalizationOptions mode="choose" />)
    expect(screen.getByTestId('options-choose')).toBeTruthy()
    expect(screen.getByTestId('ptype-toggle')).toBeTruthy()
    // the set-up panels for ticked options live in step 3 too, under the picker
    expect(screen.getByTestId('options-choose').contains(screen.getByTestId('option-panels'))).toBe(true)
  })

  it('step 4 shows nothing until an option was ticked, then says whether each one is part of the video', () => {
    render(<PersonalizationOptions mode="review" />)
    expect(screen.queryByTestId('options-review')).toBeNull()
    act(() => { toggleFeature('demo-1', 'spoken-variables'); toggleFeature('demo-1', 'translate') })
    expect(screen.getByTestId('options-review-spoken-variables').textContent).toMatch(/Not added to the video yet/)
    expect(screen.getByTestId('options-review-translate').textContent).toMatch(/Separate download, not part of the approved video/)
  })

  it('does not tell the visitor to add spoken audio when no spoken option is ticked', () => {
    render(<PersonalizationOptions mode="review" />)
    act(() => { toggleFeature('demo-1', 'translate') })
    expect(screen.getByTestId('options-review')).toBeTruthy()
    expect(screen.queryByTestId('options-review-hint')).toBeNull()
    act(() => { toggleFeature('demo-1', 'spoken-variables') })
    expect(screen.getByTestId('options-review-hint').textContent).toMatch(/Set up and add the spoken audio in step 3/)
  })

  it('marks spoken audio as part of the preview once a personalized soundtrack is in the mix', () => {
    h.tracks = [{ id: 't1', name: 'Hi, I made this video for Zed.wav', kind: 'voiceover' }]
    render(<PersonalizationOptions mode="review" />)
    act(() => { toggleFeature('demo-1', 'spoken-variables') })
    expect(screen.getByTestId('options-review-spoken-variables').textContent).toMatch(/In the video preview/)
  })

  it('plays original versus personalized speech in step 4 once the editor published it, and drops it when cleared', () => {
    act(() => { toggleFeature('demo-1', 'transcript-variables') })
    render(<PersonalizationOptions mode="review" />)
    expect(screen.queryByTestId('options-review-compare')).toBeNull()
    act(() => { publishCompare('demo-1', { originalUrl: 'blob:orig', personalizedUrl: 'blob:new', windows: [], labels: [] }) })
    expect(screen.getByTestId('speech-compare').textContent).toBe('blob:new')
    act(() => { clearCompare('demo-1') })
    expect(screen.queryByTestId('options-review-compare')).toBeNull()
  })

  it('does not count a background music track as spoken audio', () => {
    h.tracks = [{ id: 'm1', name: 'Video soundtrack', kind: 'music' }]
    render(<PersonalizationOptions mode="review" />)
    act(() => { toggleFeature('demo-1', 'spoken-variables') })
    expect(screen.getByTestId('options-review-spoken-variables').textContent).toMatch(/Not added to the video yet/)
  })

  it('lists only ticked options, in registry order', () => {
    expect(optionRows([]).length).toBe(0)
    expect(optionRows(['translate', 'spoken-variables']).map((r) => r.feature.id)).toEqual(['spoken-variables', 'translate'])
  })
})
