// @vitest-environment jsdom
import React from 'react'
import { describe, it, expect } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import SavedDesignsPanel from '../SavedDesignsPanel'
import { createProject } from '../model'

describe('SavedDesignsPanel', () => {
  it('saves a design and reopens it', async () => {
    let opened: any = null
    render(<SavedDesignsPanel project={createProject(1080, 1080)} onOpen={(p) => { opened = p }} />)
    expect(screen.getByText('Nothing saved yet.')).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Design name'), { target: { value: 'Dental spring' } })
    fireEvent.click(screen.getByText('Save'))
    await waitFor(() => expect(screen.getByText(/Saved "Dental spring"/)).toBeTruthy(), { timeout: 5000 })
    fireEvent.click(await screen.findByTitle('Open this version', {}, { timeout: 5000 }))
    expect(opened.width).toBe(1080)
    fireEvent.click(screen.getByLabelText('Delete Dental spring'))
    await waitFor(() => expect(screen.getByText('Nothing saved yet.')).toBeTruthy(), { timeout: 5000 })
  })
})
