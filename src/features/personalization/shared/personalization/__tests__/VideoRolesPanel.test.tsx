// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { VideoRolesPanel } from '../VideoRolesPanel'
import { deriveVideoRoles, suggestForRoles } from '../roleSuggestions'
import type { DiscoveredAsset } from '../types'

const colors = { cyan: '#0ff', muted: '#999', border: '#333' }
const asset = (id: string, category: string, extra: object = {}): DiscoveredAsset => ({
  id, category, sourceUrl: `https://acme.example/${id}.jpg`, previewUrl: `https://acme.example/${id}.jpg`, confidence: 0.8, qualityScore: 0.8, relevanceScore: 0.8,
  recommended: false, rejected: false, assignedSection: null, autoAssigned: false, sourcePage: 'https://acme.example/p', ...extra,
} as DiscoveredAsset)
const assets = [asset('logo1', 'logo'), asset('prod1', 'product', { relatedName: 'Faucet' })]
const profile: any = { name: 'Acme', phone: { value: '555-0100' }, about_source_url: 'https://acme.example/about', ctas: [{ text: 'Book online', url: 'https://acme.example/book', intent: 'booking', source_url: 'https://acme.example/book' }] }
const rows = () => suggestForRoles(
  deriveVideoRoles({ layers: [{ kind: 'logo' }, { kind: 'productImage' }, { kind: 'cta' }], showEndCard: true, hasSpokesperson: true }),
  { assets, profile, client: { businessName: 'Acme' } },
)

afterEach(cleanup)

describe('VideoRolesPanel', () => {
  it('renders nothing when there are no roles', () => {
    const { container } = render(<VideoRolesPanel rows={[]} assets={[]} onUse={vi.fn()} colors={colors} />)
    expect(container.innerHTML).toBe('')
  })

  it('says the roles come from the layers and that nothing changes until Use', () => {
    render(<VideoRolesPanel rows={rows()} assets={assets} onUse={vi.fn()} colors={colors} />)
    expect(screen.getByTestId('video-roles').textContent).toMatch(/not from looking at the footage/)
    expect(screen.getByTestId('video-roles').textContent).toMatch(/Nothing changes until you click Use/)
  })

  it('shows each suggestion with its source link and runs the action only on click', () => {
    const onUse = vi.fn()
    render(<VideoRolesPanel rows={rows()} assets={assets} onUse={onUse} colors={colors} />)
    expect(onUse).not.toHaveBeenCalled()
    const cta = document.querySelector('[data-role="cta"]')!
    expect(cta.textContent).toContain('Book online')
    expect(cta.querySelector('a')?.getAttribute('href')).toBe('https://acme.example/book')
    fireEvent.click(screen.getByTestId('use-cta'))
    expect(onUse).toHaveBeenCalledTimes(1)
    expect(onUse.mock.calls[0][0].action).toEqual({ type: 'text', field: 'callToAction', text: 'Book online' })
    expect(screen.getByTestId('use-cta').textContent).toBe('Used')
  })

  it('offers the logo photo and phone, and no button for the spokesperson', () => {
    render(<VideoRolesPanel rows={rows()} assets={assets} onUse={vi.fn()} colors={colors} />)
    expect(screen.getByTestId('use-logo')).toBeTruthy()
    expect(screen.getByTestId('use-phone')).toBeTruthy()
    expect(screen.queryByTestId('use-spokesperson')).toBeNull()
    expect(document.querySelector('[data-role="spokesperson"]')?.textContent).toMatch(/never picked automatically/)
    expect(document.querySelector('[data-role="logo"] img')?.getAttribute('src')).toContain('logo1.jpg')
  })

  it('labels a value the user already set as Replace', () => {
    const r = suggestForRoles(deriveVideoRoles({ layers: [{ kind: 'cta' }], showEndCard: false }), { assets, profile, client: { callToAction: 'Call us' } })
    render(<VideoRolesPanel rows={r} assets={assets} onUse={vi.fn()} colors={colors} />)
    expect(screen.getByTestId('use-cta').textContent).toBe('Replace')
    expect(document.querySelector('[data-role="cta"]')?.textContent).toContain('Now: Call us')
  })
})

import { endScreenPlan } from '../roleSuggestions'

describe('VideoRolesPanel: end screen', () => {
  const plan = () => endScreenPlan({ assets, profile, client: { businessName: 'Acme', website: 'https://acme.example' }, showEndCard: false, logoPlaced: false })!
  it('lists the changes first and applies them only on click', () => {
    const onApply = vi.fn()
    render(<VideoRolesPanel rows={rows()} assets={assets} onUse={vi.fn()} endScreen={plan()} onApplyEndScreen={onApply} colors={colors} />)
    const box = screen.getByTestId('end-screen')
    expect(box.textContent).toMatch(/these changes, and nothing else/)
    expect(box.querySelector('[data-change="showEndCard"]')?.textContent).toContain('Off → On')
    expect(box.querySelector('[data-change="phone"]')?.textContent).toContain('555-0100')
    expect(onApply).not.toHaveBeenCalled()
    fireEvent.click(screen.getByTestId('apply-end-screen'))
    expect(onApply).toHaveBeenCalledTimes(1)
    expect((screen.getByTestId('apply-end-screen') as HTMLButtonElement).disabled).toBe(true)
  })
  it('says it is ready when there is nothing to change', () => {
    const done = endScreenPlan({ assets, profile, client: { businessName: 'Acme', phone: '1', callToAction: 'Go' }, showEndCard: true, logoPlaced: true })!
    render(<VideoRolesPanel rows={rows()} assets={assets} onUse={vi.fn()} endScreen={done} onApplyEndScreen={vi.fn()} colors={colors} />)
    expect(screen.getByTestId('end-screen').textContent).toMatch(/Ready/)
    expect(screen.queryByTestId('apply-end-screen')).toBeNull()
  })
})
