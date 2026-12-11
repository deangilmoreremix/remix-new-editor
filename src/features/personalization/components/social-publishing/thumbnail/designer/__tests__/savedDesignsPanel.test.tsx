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
    // jsdom has no IndexedDB, so storage is the in-memory stand-in: the panel must say so instead of claiming a lasting save.
    await waitFor(() => expect(screen.getByRole('alert').textContent).toMatch(/Kept for now as "Dental spring".*blocking storage/), { timeout: 5000 })
    fireEvent.click(await screen.findByTitle('Open this version', {}, { timeout: 5000 }))
    expect(opened.width).toBe(1080)
    fireEvent.click(screen.getByLabelText('Delete Dental spring'))
    await waitFor(() => expect(screen.getByText('Nothing saved yet.')).toBeTruthy(), { timeout: 5000 })
  })

  it('says it is browser-only when signed out, and keeps working', () => {
    render(<SavedDesignsPanel project={createProject(600, 338)} onOpen={() => {}} userId={null} remote={{ list: async () => [], upsert: async () => {} }} />)
    expect(screen.getByText(/Kept in this browser only/)).toBeTruthy()
    expect(screen.queryByTestId('saved-designs-cloud')).toBeNull()
  })
  it('signed in: saving sends the design to the account and the status says so', async () => {
    const sent: any[] = []
    render(<SavedDesignsPanel project={createProject(600, 338)} onOpen={() => {}} userId="user_a" remote={{ list: async () => [], upsert: async (_u, rows) => { sent.push(...rows) } }} />)
    fireEvent.change(screen.getByLabelText('Design name'), { target: { value: 'Cloud one' } })
    fireEvent.click(screen.getByText('Save'))
    await waitFor(() => expect(sent.some((r) => r.name === 'Cloud one')).toBe(true), { timeout: 5000 })
    await waitFor(() => expect(screen.getByTestId('saved-designs-cloud').textContent).toMatch(/Saved to your account/), { timeout: 5000 })
    expect(screen.getByText(/in your account, so other devices/)).toBeTruthy()
  })
  it('signed in but the account is unreachable: says so and the browser copy stays', async () => {
    render(<SavedDesignsPanel project={createProject(600, 338)} onOpen={() => {}} userId="user_a" remote={{ list: async () => { throw new Error('JWT expired') }, upsert: async () => {} }} />)
    await waitFor(() => expect(screen.getByTestId('saved-designs-cloud').textContent).toMatch(/Sign in again/), { timeout: 5000 })
  })
})
