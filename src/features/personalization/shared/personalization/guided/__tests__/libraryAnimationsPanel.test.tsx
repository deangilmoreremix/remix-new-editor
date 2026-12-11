// @vitest-environment jsdom
import React from 'react'
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react'
import { createDefaultPreviewSettings } from '../../preview/presets'

vi.mock('../../DemoPersonalizeProvider', () => ({ useDemoPersonalize: vi.fn() }))
import { useDemoPersonalize } from '../../DemoPersonalizeProvider'
import { LibraryAnimationsPanel } from '../LibraryAnimationsPanel'
import LIBRARY from '../../../../../../data/libraryDesigns.json'

afterEach(() => { cleanup(); vi.restoreAllMocks() })

const setup = (libraryAnimations?: unknown[]) => {
  const add = vi.fn(async () => {})
  const remove = vi.fn()
  const update = vi.fn()
  vi.mocked(useDemoPersonalize).mockImplementation(() => ({
    previewSettings: { ...createDefaultPreviewSettings(), ...(libraryAnimations ? { libraryAnimations } : {}) },
    addLibraryAnimation: add, removeLibraryAnimation: remove, updateLibraryAnimation: update,
  }) as unknown as ReturnType<typeof useDemoPersonalize>)
  const root = render(<LibraryAnimationsPanel />)
  return { add, remove, update, root }
}

describe('LibraryAnimationsPanel', () => {
  it('lists the whole library by category, with no engine or editor names', async () => {
    const { container } = setup().root
    await waitFor(() => expect(screen.getAllByTestId('library-card').length).toBeGreaterThan(40))
    const groups = screen.getAllByTestId('library-group').map((g) => g.textContent ?? '')
    expect(groups[0]).toMatch(new RegExp(`^All \\(${LIBRARY.length}\\)`))
    expect(groups.join(' ')).toMatch(/Lower thirds/)
    expect(groups.join(' ')).toMatch(/Charts/)
    expect(container.textContent).not.toMatch(/Timeline Editor|HyperFrames|Remotion|Motion graphics/)
  })
  it('adds an over-the-video animation as an overlay', async () => {
    const { add } = setup()
    await waitFor(() => expect(screen.getAllByTestId('library-animation-add').length).toBeGreaterThan(1))
    fireEvent.click(screen.getAllByTestId('library-animation-add')[0])
    expect(add).toHaveBeenCalledWith(expect.any(String), 'overlay')
  })
  it('adds a full-frame animation as an intro or an outro', async () => {
    const { add } = setup()
    await waitFor(() => expect(screen.getAllByTestId('library-group').some((g) => /^Charts/.test(g.textContent ?? ''))).toBe(true))
    fireEvent.click(screen.getAllByTestId('library-group').find((g) => /^Charts/.test(g.textContent ?? ''))!)
    // One add at a time: the next button is live again once the first has finished.
    fireEvent.click(screen.getAllByTestId('library-animation-add-intro')[0])
    await waitFor(() => expect((screen.getAllByTestId('library-animation-add-outro')[0] as HTMLButtonElement).disabled).toBe(false))
    fireEvent.click(screen.getAllByTestId('library-animation-add-outro')[0])
    expect(add).toHaveBeenNthCalledWith(1, expect.any(String), 'intro')
    expect(add).toHaveBeenNthCalledWith(2, expect.any(String), 'outro')
  })
  it('tells the customer when an animation could not be loaded instead of doing nothing', async () => {
    const { add } = setup()
    add.mockRejectedValueOnce(new Error('library-item-unavailable'))
    await waitFor(() => expect(screen.getAllByTestId('library-animation-add').length).toBeGreaterThan(1))
    fireEvent.click(screen.getAllByTestId('library-animation-add')[0])
    await waitFor(() => expect(screen.getByTestId('library-add-error').textContent).toMatch(/could not be loaded/))
  })
  it('filters by search and shows more on request', async () => {
    setup()
    await waitFor(() => expect(screen.getAllByTestId('library-card').length).toBe(48))
    fireEvent.click(screen.getByTestId('library-show-more'))
    expect(screen.getAllByTestId('library-card').length).toBe(96)
    fireEvent.change(screen.getByLabelText('Search library animations'), { target: { value: 'bottom up letters' } })
    expect(screen.getAllByTestId('library-card')).toHaveLength(1)
  })
  it('shows an added animation with editable text and removes it', async () => {
    const { remove, update } = setup([{ id: 'a1', blockId: 'lt-clean-bar', title: 'Clean bar', startFrame: 0, durationInFrames: 120, props: { t1: 'Acme', t2: 'Sale' } }])
    await waitFor(() => expect(screen.getByDisplayValue('Acme')).toBeTruthy())
    fireEvent.change(screen.getByDisplayValue('Acme'), { target: { value: 'Acme Co' } })
    expect(update).toHaveBeenCalledWith('a1', { props: { t1: 'Acme Co' } })
    fireEvent.click(screen.getByLabelText('Remove Clean bar'))
    expect(remove).toHaveBeenCalledWith('a1')
  })
  it('lets a full-frame animation be moved between intro and outro', async () => {
    const { update } = setup([{ id: 'a2', blockId: 'lt-clean-bar', placement: 'intro', title: 'Chart', startFrame: 0, durationInFrames: 90, props: {} }])
    const select = await screen.findByLabelText('Plays')
    fireEvent.change(select, { target: { value: 'outro' } })
    expect(update).toHaveBeenCalledWith('a2', { placement: 'outro' })
    expect(screen.queryByLabelText('Starts at (seconds)')).toBeNull()
  })
})
