// @vitest-environment jsdom
import React from 'react'
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react'
import { createDefaultPreviewSettings } from '../../preview/presets'

vi.mock('../../DemoPersonalizeProvider', () => ({ useDemoPersonalize: vi.fn() }))
import { useDemoPersonalize } from '../../DemoPersonalizeProvider'
import { LibraryAnimationsPanel } from '../LibraryAnimationsPanel'

afterEach(() => { cleanup(); vi.restoreAllMocks() })

const setup = (libraryAnimations?: unknown[]) => {
  const add = vi.fn(async () => {})
  const remove = vi.fn()
  const update = vi.fn()
  vi.mocked(useDemoPersonalize).mockImplementation(() => ({
    previewSettings: { ...createDefaultPreviewSettings(), ...(libraryAnimations ? { libraryAnimations } : {}) },
    addLibraryAnimation: add, removeLibraryAnimation: remove, updateLibraryAnimation: update,
  }) as unknown as ReturnType<typeof useDemoPersonalize>)
  render(<LibraryAnimationsPanel />)
  return { add, remove, update }
}

describe('LibraryAnimationsPanel', () => {
  it('lists the library lower thirds and adds one', async () => {
    const { add } = setup()
    await waitFor(() => expect(screen.getAllByTestId('library-animation-add').length).toBeGreaterThanOrEqual(13))
    fireEvent.click(screen.getAllByTestId('library-animation-add')[0])
    expect(add).toHaveBeenCalledTimes(1)
  })
  it('filters by search', async () => {
    setup()
    await waitFor(() => expect(screen.getAllByTestId('library-animation-add').length).toBeGreaterThan(1))
    fireEvent.change(screen.getByLabelText('Search library animations'), { target: { value: 'clean bar' } })
    expect(screen.getAllByTestId('library-animation-add')).toHaveLength(1)
  })
  it('shows an added animation with editable text and removes it', async () => {
    const { remove, update } = setup([{ id: 'a1', blockId: 'lt-clean-bar', title: 'Clean bar', startFrame: 0, durationInFrames: 120, props: { t1: 'Acme', t2: 'Sale' } }])
    await waitFor(() => expect(screen.getByDisplayValue('Acme')).toBeTruthy())
    fireEvent.change(screen.getByDisplayValue('Acme'), { target: { value: 'Acme Co' } })
    expect(update).toHaveBeenCalledWith('a1', { props: { t1: 'Acme Co' } })
    fireEvent.click(screen.getByLabelText('Remove Clean bar'))
    expect(remove).toHaveBeenCalledWith('a1')
  })
})
