// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { BulkDiscoveryPanel } from '../BulkDiscoveryPanel'
import type { BulkApi } from '../bulkDiscovery'
import type { CampaignApi } from '../BulkDiscoveryPanel'
import type { CampaignView } from '../bulkCampaignClient'

const colors = { cyan: '#0ff', muted: '#999', border: '#333' }
const results: any[] = [
  { id: 'a', name: 'Alpha Plumbing', category: 'plumber', website: 'https://alpha.example', city: 'Austin', phone: '555-1' },
  { id: 'b', name: 'Beta Roofing', category: 'roofer', website: 'https://beta.example' },
  { id: 'c', name: 'No Site Co' },
]
const prof: any = { name: 'X', products: [{ name: 'P', source_url: 'https://alpha.example/p' }] }
const okApi = (): BulkApi & { starts: string[] } => {
  const starts: string[] = []
  return { starts, start: async (u) => { starts.push(u); return { profile: prof, assetCount: 2 } }, poll: async () => ({ status: 'complete' }), cancel: async () => {} }
}

afterEach(cleanup)

describe('BulkDiscoveryPanel', () => {
  it('stays hidden unless there are at least two businesses with a website', () => {
    const { container } = render(<BulkDiscoveryPanel results={[results[0], results[2]]} clients={[]} saveClient={vi.fn()} colors={colors} api={okApi()} />)
    expect(container.innerHTML).toBe('')
  })

  it('saves each selected business as a client with its profile, and lists businesses without a site nowhere', async () => {
    const saved: any[] = []
    const api = okApi()
    render(<BulkDiscoveryPanel results={results} clients={[]} saveClient={(c) => saved.push(c)} colors={colors} api={api} />)
    expect(screen.queryByLabelText('Select No Site Co')).toBeNull()
    fireEvent.click(screen.getByTestId('bulk-select-all'))
    fireEvent.click(screen.getByTestId('bulk-start'))
    await waitFor(() => expect(saved).toHaveLength(2))
    expect(api.starts.sort()).toEqual(['https://alpha.example', 'https://beta.example'])
    expect(saved.map((c) => c.businessName).sort()).toEqual(['Alpha Plumbing', 'Beta Roofing'])
    expect(saved[0].savedProfile.profile.products[0].name).toBe('P')
    expect(saved[0].website).toMatch(/\.example$/)
  })

  it('does not re-read a business that already has a fresh saved profile', async () => {
    const api = okApi()
    const saved: any[] = []
    const { snapshotProfile } = await import('../savedProfile')
    const fresh = snapshotProfile(prof, 'deep', 'alpha.example', new Date(), [])!
    render(<BulkDiscoveryPanel results={results} clients={[{ id: 'k', website: 'alpha.example', businessName: 'Alpha', savedProfile: fresh } as any]} saveClient={(c) => saved.push(c)} colors={colors} api={api} />)
    fireEvent.click(screen.getByTestId('bulk-select-all'))
    fireEvent.click(screen.getByTestId('bulk-start'))
    await waitFor(() => expect(saved).toHaveLength(1))
    expect(api.starts).toEqual(['https://beta.example'])
    expect(screen.getByText(/1 already saved/)).toBeTruthy()
  })

  it('shows a per-business failure and offers Retry failed', async () => {
    let n = 0
    const api: BulkApi = { start: async () => { if (++n === 1) throw new Error('blocked by site'); return { profile: prof } }, poll: async () => ({ status: 'complete' }), cancel: async () => {} }
    render(<BulkDiscoveryPanel results={results} clients={[]} saveClient={vi.fn()} colors={colors} api={api} />)
    fireEvent.click(screen.getByTestId('bulk-select-all'))
    fireEvent.click(screen.getByTestId('bulk-start'))
    await waitFor(() => expect(screen.getByTestId('bulk-retry')).toBeTruthy())
    expect(screen.getByText(/blocked by site/)).toBeTruthy()
  })
})

const many: any[] = Array.from({ length: 120 }, (_, i) => ({ id: `r${i}`, name: `Biz ${i}`, website: `https://site${i}.example` }))
const view = (counts: CampaignView['counts'], extra: Partial<CampaignView> = {}): CampaignView => ({ id: 'camp-1', tier: 100, depth: 'deep', cancelled: false, createdAt: '2026-12-10T00:00:00Z', counts, items: [], ...extra })
const campaignApi = (over: Partial<CampaignApi> = {}): CampaignApi => ({
  create: vi.fn(async () => ({ ok: true as const, campaignId: 'camp-1', queued: 100, skipped: 0 })),
  get: vi.fn(async () => ({ ok: true as const, campaign: view({ queued: 98, running: 2 }) })),
  list: vi.fn(async () => []),
  cancel: vi.fn(async () => ({ ok: true as const })),
  ...over,
})

describe('BulkDiscoveryPanel: background campaigns', () => {
  it('offers 30, 100, 250 and 500 and can select up to the chosen size', () => {
    render(<BulkDiscoveryPanel results={many} clients={[]} saveClient={vi.fn()} colors={colors} api={okApi()} campaignApi={campaignApi()} />)
    const tier = screen.getByTestId('bulk-tier') as HTMLSelectElement
    expect([...tier.options].map((o) => o.value)).toEqual(['30', '100', '250', '500'])
    fireEvent.click(screen.getByTestId('bulk-select-all'))
    expect(screen.getByTestId('bulk-start').textContent).toContain('30')
    fireEvent.change(tier, { target: { value: '100' } })
    fireEvent.click(screen.getByTestId('bulk-select-all'))
    expect(screen.getByTestId('bulk-start').textContent).toContain('100')
  })

  it('runs a size above 30 in the background through the server, not in this page', async () => {
    const api = okApi()
    const cApi = campaignApi()
    render(<BulkDiscoveryPanel results={many} clients={[]} saveClient={vi.fn()} colors={colors} api={api} campaignApi={cApi} />)
    fireEvent.change(screen.getByTestId('bulk-tier'), { target: { value: '100' } })
    expect((screen.getByTestId('bulk-background') as HTMLInputElement).checked).toBe(true)
    expect((screen.getByTestId('bulk-background') as HTMLInputElement).disabled).toBe(true)
    fireEvent.click(screen.getByTestId('bulk-select-all'))
    fireEvent.click(screen.getByTestId('bulk-start'))
    await waitFor(() => expect(cApi.create).toHaveBeenCalledTimes(1))
    expect((cApi.create as any).mock.calls[0][0]).toMatchObject({ tier: 100, depth: 'deep' })
    expect((cApi.create as any).mock.calls[0][0].businesses).toHaveLength(100)
    expect(api.starts).toHaveLength(0)
    await waitFor(() => expect(screen.getByTestId('campaign-status').textContent).toMatch(/Running in the background/))
  })

  it('keeps a size of 30 in this page unless the user asks for the background', async () => {
    const api = okApi()
    const cApi = campaignApi()
    render(<BulkDiscoveryPanel results={results} clients={[]} saveClient={vi.fn()} colors={colors} api={api} campaignApi={cApi} />)
    expect((screen.getByTestId('bulk-background') as HTMLInputElement).checked).toBe(false)
    fireEvent.click(screen.getByTestId('bulk-select-all'))
    fireEvent.click(screen.getByTestId('bulk-start'))
    await waitFor(() => expect(api.starts).toHaveLength(2))
    expect(cApi.create).not.toHaveBeenCalled()
  })

  it('shows the server\'s message when a campaign cannot start', async () => {
    const cApi = campaignApi({ create: vi.fn(async () => ({ ok: false as const, error: 'Wait for one to finish' })) })
    render(<BulkDiscoveryPanel results={many} clients={[]} saveClient={vi.fn()} colors={colors} api={okApi()} campaignApi={cApi} />)
    fireEvent.change(screen.getByTestId('bulk-tier'), { target: { value: '100' } })
    fireEvent.click(screen.getByTestId('bulk-select-all'))
    fireEvent.click(screen.getByTestId('bulk-start'))
    await waitFor(() => expect(screen.getByTestId('campaign-note').textContent).toBe('Wait for one to finish'))
  })

  it('picks an unfinished campaign back up when the panel opens, and can cancel it', async () => {
    const running = view({ queued: 5, running: 1, done: 4 })
    const cApi = campaignApi({
      list: vi.fn(async () => [running]),
      get: vi.fn(async () => ({ ok: true as const, campaign: running })),
    })
    render(<BulkDiscoveryPanel results={many} clients={[]} saveClient={vi.fn()} colors={colors} api={okApi()} campaignApi={cApi} />)
    await waitFor(() => expect(screen.getByTestId('campaign-status').textContent).toMatch(/4 saved/))
    fireEvent.click(screen.getByTestId('campaign-cancel'))
    await waitFor(() => expect(cApi.cancel).toHaveBeenCalledWith('camp-1'))
  })

  it('does not resume a campaign that is already finished', async () => {
    const cApi = campaignApi({ list: vi.fn(async () => [view({ done: 10 })]) })
    render(<BulkDiscoveryPanel results={many} clients={[]} saveClient={vi.fn()} colors={colors} api={okApi()} campaignApi={cApi} />)
    await new Promise((r) => setTimeout(r, 20))
    expect(screen.queryByTestId('campaign-status')).toBeNull()
  })
})

describe('plans per business', () => {
  it('lists a sourced plan for a business that has a saved profile', () => {
    const results = [{ id: 'r1', name: 'Alpha Tea', website: 'https://alpha.test' }, { id: 'r2', name: 'Beta Garage', website: 'https://beta.test' }] as never
    const clients = [{ id: 'c1', website: 'https://alpha.test', businessName: 'Alpha Tea', savedProfile: { profile: { name: 'Alpha Tea', ctas: [{ text: 'Order online', url: 'https://alpha.test/o', intent: 'purchase', source_url: 'https://alpha.test/' }] } } }] as never
    render(<BulkDiscoveryPanel results={results} clients={clients} saveClient={() => {}} colors={{ cyan: '#0ff', muted: '#888', border: '#333' }} />)
    const box = screen.getByTestId('bulk-plans')
    expect(box.textContent).toContain('Alpha Tea')
    expect(box.textContent).toContain('CTA: Order online')
    expect(screen.getByTestId('bulk-plans-csv').getAttribute('href')).toContain('text/csv')
    expect(screen.getByTestId('bulk-rows-csv').getAttribute('href')).toContain('text/csv')
  })
})


describe('BulkDiscoveryPanel: refreshing saved businesses', () => {
  const withFreshAlpha = async () => {
    const { snapshotProfile } = await import('../savedProfile')
    const fresh = snapshotProfile(prof, 'deep', 'alpha.example', new Date(), [])!
    return [{ id: 'k', website: 'alpha.example', businessName: 'Alpha', savedProfile: fresh } as any]
  }

  it('reads a saved business again when asked, in this page', async () => {
    const api = okApi()
    const clients = await withFreshAlpha()
    render(<BulkDiscoveryPanel results={results} clients={clients} saveClient={vi.fn()} colors={colors} api={api} campaignApi={campaignApi()} />)
    fireEvent.click(screen.getByTestId('bulk-select-all'))
    fireEvent.click(screen.getByTestId('bulk-start'))
    await waitFor(() => expect(screen.getByTestId('bulk-refresh')).toBeTruthy())
    expect(api.starts).toEqual(['https://beta.example']) // alpha was fresh, so it was not read
    fireEvent.click(screen.getByTestId('bulk-refresh'))
    await waitFor(() => expect(api.starts).toContain('https://alpha.example'))
  })

  it('does not offer a refresh for a background run, because the server would reuse every fresh business and do nothing', async () => {
    const api = okApi()
    const cApi = campaignApi()
    const clients = await withFreshAlpha()
    render(<BulkDiscoveryPanel results={results} clients={clients} saveClient={vi.fn()} colors={colors} api={api} campaignApi={cApi} />)
    fireEvent.click(screen.getByTestId('bulk-select-all'))
    fireEvent.click(screen.getByTestId('bulk-start'))
    await waitFor(() => expect(screen.getByTestId('bulk-refresh')).toBeTruthy())
    fireEvent.click(screen.getByTestId('bulk-background')) // "Keep going if I close this page"
    const refresh = screen.getByTestId('bulk-refresh') as HTMLButtonElement
    expect(refresh.disabled).toBe(true)
    expect(screen.getByTestId('bulk-refresh-note').textContent).toMatch(/runs in this page/)
    fireEvent.click(refresh)
    expect(cApi.create).not.toHaveBeenCalled() // no ordinary campaign is started in its place
    expect(api.starts).toEqual(['https://beta.example'])
  })
})
