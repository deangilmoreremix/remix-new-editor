import React from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import ThumbnailDesigner from '../ThumbnailDesigner'
import { addLayer, createProject, makeTextLayer } from '../model'

const mount = () => render(<ThumbnailDesigner aspectRatio="16:9" headline="Hello" onDone={vi.fn()} onCancel={vi.fn()} />)

describe('ThumbnailDesigner (whole component)', () => {
  it('never puts one button inside another, on any tab (invalid HTML that screen readers and React both flag)', () => {
    const { container } = mount()
    for (const name of ['Personalize', 'Layers', 'Video frames', 'Background']) {
      fireEvent.click(screen.getByRole('tab', { name }))
      expect(container.querySelectorAll('button button, a button, button a').length).toBe(0)
    }
    fireEvent.click(screen.getByRole('button', { name: /Animated GIF and email-ready picture/ }))
    expect(container.querySelectorAll('button button').length).toBe(0)
    // the help button for the GIF section is still there, beside the toggle
    expect(screen.getByRole('button', { name: /About Animated GIF/ })).toBeTruthy()
  })
  it('mounts and shows every tab, including Personalize and Video frames', () => {
    mount()
    for (const name of ['Personalize', 'Layers', 'Video frames', 'Background']) expect(screen.getByRole('tab', { name })).toBeTruthy()
    expect(screen.getByTestId('export-panel')).toBeTruthy()
  })
  it('applies a template, then re-lays it out at another size', async () => {
    mount()
    fireEvent.click(screen.getByRole('tab', { name: 'Personalize' }))
    fireEvent.click(screen.getByRole('tab', { name: /Contact details/ }))
    fireEvent.change(screen.getByRole('textbox', { name: /First name/ }), { target: { value: 'Priya' } })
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
  it('undo and redo bring the applied template back with the layers, so re-laying out stays in step', async () => {
    mount()
    const square = () => screen.getByRole('radio', { name: /Square/ }) as HTMLButtonElement
    expect(square().disabled).toBe(true) // a plain design cannot change shape without distorting
    fireEvent.click(screen.getByRole('tab', { name: 'Personalize' }))
    fireEvent.click(screen.getAllByLabelText('Use Personal greeting')[0])
    await waitFor(() => expect(square().disabled).toBe(false))
    fireEvent.click(screen.getByLabelText('Undo'))
    await waitFor(() => expect(square().disabled).toBe(true)) // the template record went back with the design
    fireEvent.click(screen.getByLabelText('Redo'))
    await waitFor(() => expect(square().disabled).toBe(false))
  })
})

describe('ThumbnailDesigner opening tab', () => {
  it('opens a new design on Personalize (even with a starting headline), but a reopened saved design on Layers', () => {
    const { unmount } = mount()
    expect(screen.getByRole('tab', { name: 'Personalize' }).getAttribute('aria-selected')).toBe('true')
    unmount()
    const project = addLayer(createProject(1280, 720), makeTextLayer(createProject(1280, 720), 'headline', 'Saved design'))
    render(<ThumbnailDesigner aspectRatio="16:9" headline="Hello" initialProject={project} onDone={vi.fn()} onCancel={vi.fn()} />)
    expect(screen.getByRole('tab', { name: 'Layers' }).getAttribute('aria-selected')).toBe('true')
    expect(screen.getByRole('tab', { name: 'Personalize' }).getAttribute('aria-selected')).toBe('false')
  })
})

describe('ThumbnailDesigner saved designs', () => {
  it('opening a saved design switches from Personalize to Layers', async () => {
    mount()
    expect(screen.getByRole('tab', { name: 'Personalize' }).getAttribute('aria-selected')).toBe('true')
    fireEvent.change(screen.getByLabelText('Design name'), { target: { value: 'Kept one' } })
    fireEvent.click(screen.getByText('Save'))
    fireEvent.click(await screen.findByTitle('Open this version', {}, { timeout: 5000 }))
    await waitFor(() => expect(screen.getByRole('tab', { name: 'Layers' }).getAttribute('aria-selected')).toBe('true'))
  })
  it('in a narrow host, shows the layouts before an empty picture, then moves the picture up once a layout is chosen', async () => {
    render(<ThumbnailDesigner aspectRatio="16:9" compact onDone={vi.fn()} onCancel={vi.fn()} />)
    expect(screen.getByTestId('designer-panels').className).toContain('order-1')
    expect(screen.getByTestId('designer-stage-wrap').className).toContain('order-2')
    fireEvent.click(screen.getAllByLabelText('Use Website spotlight')[0])
    await waitFor(() => expect(screen.getByTestId('designer-panels').className).not.toContain('order-1'))
    expect(screen.getByTestId('designer-stage-wrap').className).not.toContain('order-2')
  })
  it('keeps the picture first on a wide screen, where the layouts sit beside it', () => {
    render(<ThumbnailDesigner aspectRatio="16:9" onDone={vi.fn()} onCancel={vi.fn()} />)
    expect(screen.getByTestId('designer-panels').className).not.toContain('order-1')
  })
})
