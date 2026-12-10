// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render, screen } from '@testing-library/react'

vi.mock('../../DemoPersonalizeProvider', () => ({ useDemoPersonalize: () => ({ source: { id: 'demo-1' } }) }))
vi.mock('../SpokenPersonalizationPanel', () => ({ SpokenPersonalizationPanel: () => <div data-testid="panel-spoken" /> }))
vi.mock('../TranslatePanel', () => ({ TranslatePanel: () => <div data-testid="panel-translate" /> }))
vi.mock('../BatchSpeechPanel', () => ({ BatchSpeechPanel: () => <div data-testid="panel-batch-speech" /> }))
vi.mock('../TalkingPhotoPanel', () => ({ TalkingPhotoPanel: () => <div data-testid="panel-talking" /> }))
vi.mock('../BatchTalkingPhotoPanel', () => ({ BatchTalkingPhotoPanel: () => <div data-testid="panel-batch-video" /> }))

import { PersonalizationOptionPanels } from '../PersonalizationOptionPanels'
import { __resetSelectionStore, clearSelectedFeatures, toggleFeature } from '../../registry/selectionStore'

beforeEach(() => { localStorage.clear(); __resetSelectionStore() })
afterEach(() => { cleanup(); clearSelectedFeatures('demo-1') })

describe('PersonalizationOptionPanels (set-up inside step 3)', () => {
  it('renders nothing until an option is ticked', () => {
    render(<PersonalizationOptionPanels />)
    expect(screen.queryByTestId('option-panels')).toBeNull()
  })

  it('shows the spoken set-up panel for a ticked voice option, and only that one', () => {
    render(<PersonalizationOptionPanels />)
    act(() => { toggleFeature('demo-1', 'spoken-variables') })
    expect(screen.getByTestId('panel-spoken')).toBeTruthy()
    expect(screen.queryByTestId('panel-translate')).toBeNull()
    expect(screen.queryByTestId('panel-talking')).toBeNull()
  })

  it('mounts one panel per ticked option, and removes it when unticked', () => {
    render(<PersonalizationOptionPanels />)
    act(() => { for (const f of ['translate', 'batch-queue', 'talking-photo', 'batch-video']) toggleFeature('demo-1', f) })
    for (const id of ['panel-translate', 'panel-batch-speech', 'panel-talking', 'panel-batch-video']) expect(screen.getAllByTestId(id)).toHaveLength(1)
    act(() => { toggleFeature('demo-1', 'translate') })
    expect(screen.queryByTestId('panel-translate')).toBeNull()
  })
})
