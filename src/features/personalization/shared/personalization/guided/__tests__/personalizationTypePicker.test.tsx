// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'

const env = vi.hoisted(() => ({ hasWasm: true, hasWebGpu: false, hasIndexedDb: true }))
vi.mock('../../../../../../cinegen/lib/local-ai/capabilities', () => ({ probeEnvironment: async () => ({ ...env }) }))

import { PersonalizationTypePicker } from '../PersonalizationTypePicker'
import { PERSONALIZATION_CATEGORIES } from '../../registry/personalizationTypes'
import { __resetSelectionStore, getSelectedFeatures } from '../../registry/selectionStore'

beforeEach(() => { localStorage.clear(); __resetSelectionStore(); env.hasWasm = true })
afterEach(() => { cleanup(); vi.resetModules() })

const open = async (key = 's1') => {
  render(<PersonalizationTypePicker sourceKey={key} />)
  fireEvent.click(screen.getByTestId('ptype-toggle'))
  await waitFor(() => expect(screen.queryByText(/Checking what this browser can run/)).toBeNull())
}

describe('PersonalizationTypePicker', () => {
  it('is collapsed until opened and then lists all 13 categories', async () => {
    render(<PersonalizationTypePicker sourceKey="s1" />)
    expect(screen.queryByTestId('ptype-search')).toBeNull()
    fireEvent.click(screen.getByTestId('ptype-toggle'))
    await waitFor(() => expect(screen.getAllByTestId(/^pcat-(?!toggle)/)).toHaveLength(PERSONALIZATION_CATEGORIES.length))
    expect(PERSONALIZATION_CATEGORIES).toHaveLength(13)
  })

  it('lets several categories be ticked at once and shows the count', async () => {
    await open()
    fireEvent.click(screen.getByTestId('pcat-toggle-business'))
    fireEvent.click(screen.getByTestId('ptype-cb-business-logo'))
    fireEvent.click(screen.getByTestId('pcat-toggle-marketing'))
    fireEvent.click(screen.getByTestId('ptype-cb-cta'))
    fireEvent.click(screen.getByTestId('ptype-cb-spoken-variables'))
    expect(getSelectedFeatures('s1')).toEqual(['business-logo', 'cta', 'spoken-variables'])
    expect(screen.getByTestId('ptype-toggle').textContent).toMatch(/3 selected/)
    fireEvent.click(screen.getByTestId('ptype-cb-cta'))
    expect(getSelectedFeatures('s1')).toEqual(['business-logo', 'spoken-variables'])
  })

  it('filters by search across label, tooltip and category', async () => {
    await open()
    fireEvent.change(screen.getByTestId('ptype-search'), { target: { value: 'pronunciation' } })
    expect(screen.getByTestId('ptype-pronunciation')).toBeTruthy()
    expect(screen.queryByTestId('pcat-business')).toBeNull()
    fireEvent.change(screen.getByTestId('ptype-search'), { target: { value: 'zzzz-nothing' } })
    expect(screen.getByText(/Nothing matches/)).toBeTruthy()
  })

  it('disables planned features with a reason and never lets them be ticked', async () => {
    await open()
    fireEvent.click(screen.getByTestId('pcat-toggle-lipsync'))
    const local = screen.getByTestId('ptype-cb-lipsync-local') as HTMLInputElement
    expect(local.disabled).toBe(true)
    expect(screen.getByTestId('ptype-why-lipsync-local').textContent).toMatch(/Not available yet/)
    fireEvent.click(local)
    expect(getSelectedFeatures('s1')).not.toContain('lipsync-local')
  })

  it('shows the premium provider badge for Recast and does not select it by itself', async () => {
    await open()
    fireEvent.click(screen.getByTestId('pcat-toggle-person'))
    expect(screen.getByTestId('ptype-recast').textContent).toMatch(/Premium AI/)
    expect((screen.getByTestId('ptype-cb-recast') as HTMLInputElement).checked).toBe(false)
  })

  it('disables local features with a plain reason on a browser without WebAssembly', async () => {
    env.hasWasm = false
    vi.resetModules()
    const mod = await import('../PersonalizationTypePicker')
    render(<mod.PersonalizationTypePicker sourceKey="s2" />)
    fireEvent.click(screen.getByTestId('ptype-toggle'))
    await waitFor(() => expect(screen.getByTestId('ptype-why-spoken-variables').textContent).toMatch(/WebAssembly/))
    expect((screen.getByTestId('ptype-cb-spoken-variables') as HTMLInputElement).disabled).toBe(true)
    // basic features keep working
    expect((screen.getByTestId('ptype-cb-spoken-variables') as HTMLInputElement).disabled).toBe(true)
    fireEvent.click(screen.getByTestId('pcat-toggle-business'))
    expect((screen.getByTestId('ptype-cb-business-name') as HTMLInputElement).disabled).toBe(false)
  })

  it('keeps the selection when remounted (Simple <-> Advanced switch) and per source', async () => {
    await open('src-a')
    fireEvent.click(screen.getByTestId('ptype-cb-spoken-variables'))
    expect(screen.getByTestId('ptype-toggle').textContent).toMatch(/1 selected/)
    cleanup()
    render(<PersonalizationTypePicker sourceKey="src-a" />)
    expect(screen.getByTestId('ptype-toggle').textContent).toMatch(/1 selected/)
    cleanup()
    render(<PersonalizationTypePicker sourceKey="src-b" />)
    expect(screen.getByTestId('ptype-toggle').textContent).not.toMatch(/selected/)
  })
})
