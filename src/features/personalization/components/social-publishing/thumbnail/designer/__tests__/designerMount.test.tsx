import React from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import ThumbnailDesigner from '../ThumbnailDesigner'

const mount = () => render(<ThumbnailDesigner aspectRatio="16:9" headline="Hello" onDone={vi.fn()} onCancel={vi.fn()} />)

describe('ThumbnailDesigner (whole component)', () => {
  it('mounts and shows every tab, including Personalize and Video frames', () => {
    mount()
    for (const name of ['Personalize', 'Layers', 'Video frames', 'Background']) expect(screen.getByRole('tab', { name })).toBeTruthy()
    expect(screen.getByTestId('export-panel')).toBeTruthy()
  })
  it('applies a template, then re-lays it out at another size', async () => {
    mount()
    fireEvent.click(screen.getByRole('tab', { name: 'Personalize' }))
    fireEvent.change(screen.getByLabelText(/First name/), { target: { value: 'Priya' } })
    fireEvent.click(screen.getAllByLabelText('Use Personal greeting')[0])
    await waitFor(() => expect(screen.getAllByText(/applied/i).length).toBeGreaterThan(0))
    fireEvent.click(screen.getByRole('radio', { name: /Square/ }))
    await waitFor(() => expect(screen.getByRole('radio', { name: /Square/ }).getAttribute('aria-checked')).toBe('true'))
  })
  it('opens the Video frames tab with its empty state, and the play button controls when a template has one', async () => {
    mount()
    fireEvent.click(screen.getByRole('tab', { name: 'Video frames' }))
    expect(screen.getByText(/No video yet/)).toBeTruthy()
    fireEvent.click(screen.getByRole('tab', { name: 'Personalize' }))
    fireEvent.click(screen.getAllByLabelText('Use Website spotlight')[0])
    fireEvent.click(screen.getByRole('tab', { name: 'Layers' }))
    await waitFor(() => expect(screen.getByTestId('play-button-panel')).toBeTruthy())
  })
})
