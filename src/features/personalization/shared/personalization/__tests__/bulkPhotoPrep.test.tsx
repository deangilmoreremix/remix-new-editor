// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { BulkDiscoveryPanel } from '../BulkDiscoveryPanel'
import { snapshotProfile, type SavedAssetRef } from '../savedProfile'
import type { BulkApi } from '../bulkDiscovery'

const colors = { cyan: '#0ff', muted: '#999', border: '#333' }
const results: any[] = [
  { id: 'a', name: 'Alpha Pizza', website: 'https://alpha.example' },
  { id: 'b', name: 'Beta Pizza', website: 'https://beta.example' },
]
const profile = (host: string): any => ({
  name: host, products: [{ name: 'Margherita', source_url: `https://${host}/menu` }],
  ctas: [{ text: 'Order online', url: `https://${host}/o`, intent: 'purchase', source_url: `https://${host}/` }],
})
const ref = (host: string, id: string, category: SavedAssetRef['category'], over: Partial<SavedAssetRef> = {}): SavedAssetRef => ({
  id, category, url: `https://${host}/${id}.jpg`, sourcePage: `https://${host}/`, quality: 0.8, relevance: 0.8, confidence: 0.8, width: 1200, height: 800, ...over,
})
const client = (id: string, host: string, refs: SavedAssetRef[]): any => ({
  id, website: host, businessName: host, savedProfile: snapshotProfile(profile(host), 'deep', host, new Date(), refs),
})
const full = (host: string) => [
  ref(host, 'logo', 'logo', { subtype: 'primary', transparency: 'likely' }),
  ref(host, 'dish', 'product', { relatedName: 'Margherita', relatedKind: 'product' }),
  ref(host, 'front', 'storefront'), ref(host, 'inside', 'office', { width: 1500, height: 900 }),
]
const noLogo = (host: string) => full(host).filter((r) => r.category !== 'logo')
const api: BulkApi = { start: async () => ({ profile: profile('x') as never, assetCount: 1, assets: [] }), poll: async () => ({ status: 'complete' }), cancel: async () => {} }

const mount = (clients: any[], extra: Record<string, unknown> = {}) =>
  render(<BulkDiscoveryPanel results={results} clients={clients} saveClient={vi.fn()} colors={colors} api={api} {...extra} />)

beforeEach(() => { window.localStorage.clear() })
afterEach(cleanup)

describe('photos prepared per business', () => {
  it('each business shows its OWN photos, never another business’s', () => {
    mount([client('c1', 'alpha.example', full('alpha.example')), client('c2', 'beta.example', full('beta.example'))])
    const a = screen.getByTestId('bulk-row-alpha.example')
    const b = screen.getByTestId('bulk-row-beta.example')
    const srcs = (el: HTMLElement) => Array.from(el.querySelectorAll('img')).map((i) => i.getAttribute('src'))
    expect(srcs(a).length).toBeGreaterThan(2)
    expect(srcs(a).every((s) => s!.startsWith('https://alpha.example/'))).toBe(true)
    expect(srcs(b).every((s) => s!.startsWith('https://beta.example/'))).toBe(true)
    expect(a.textContent).toMatch(/Logo/)
    expect(a.textContent).toMatch(/Product scene 1/)
    expect(a.textContent).toMatch(/Background/)
    expect(screen.getByTestId('bulk-status-alpha.example').textContent).toBe('Ready for review')
  })

  it('a business with no logo says so, is filtered as missing, and cannot be approved', () => {
    mount([client('c1', 'alpha.example', full('alpha.example')), client('c2', 'beta.example', noLogo('beta.example'))])
    expect(screen.getByTestId('bulk-status-beta.example').textContent).toBe('Missing required assets')
    expect((screen.getByTestId('approve-beta.example') as HTMLButtonElement).disabled).toBe(true)
    fireEvent.change(screen.getByTestId('bulk-filter'), { target: { value: 'missing' } })
    expect(screen.queryByTestId('bulk-row-alpha.example')).toBeNull()
    expect(screen.getByTestId('bulk-row-beta.example')).toBeTruthy()
    fireEvent.change(screen.getByTestId('bulk-filter'), { target: { value: 'ready' } })
    expect(screen.queryByTestId('bulk-row-beta.example')).toBeNull()
  })

  it('the strategy changes which photos are wanted', () => {
    mount([client('c1', 'alpha.example', full('alpha.example')), client('c2', 'beta.example', full('beta.example'))])
    expect(screen.queryByTestId('slot-alpha.example-product-1')).toBeTruthy()
    fireEvent.change(screen.getByTestId('bulk-strategy'), { target: { value: 'general' } })
    expect(screen.queryByTestId('slot-alpha.example-product-1')).toBeNull()
    expect(screen.queryByTestId('slot-alpha.example-logo')).toBeTruthy()
  })

  it('a profile saved before photos were kept still lists, with its profile-named photos and no slots', () => {
    const old = { id: 'c1', website: 'alpha.example', businessName: 'Alpha', savedProfile: snapshotProfile(profile('alpha.example'), 'deep', 'alpha.example') } as any
    mount([old, client('c2', 'beta.example', full('beta.example'))])
    expect(screen.getByTestId('bulk-row-alpha.example')).toBeTruthy()
    expect(screen.queryByTestId('slot-alpha.example-logo')).toBeNull()
  })
})

describe('swapping, approving and opening', () => {
  it('a swapped photo is kept, marked as your choice, and still there after the panel is reopened', async () => {
    const clients = [client('c1', 'alpha.example', full('alpha.example')), client('c2', 'beta.example', full('beta.example'))]
    const first = mount(clients)
    const before = screen.getByTestId('slot-alpha.example-background').querySelector('img')!.getAttribute('src')
    const select = screen.getByTestId('replace-alpha.example-background') as HTMLSelectElement
    const alt = Array.from(select.options).find((o) => o.value && o.value !== '__none')!
    fireEvent.change(select, { target: { value: alt.value } })
    const after = screen.getByTestId('slot-alpha.example-background').querySelector('img')!.getAttribute('src')
    expect(after).not.toBe(before)
    expect(screen.getByTestId('slot-alpha.example-background').textContent).toMatch(/your choice/)
    first.unmount()
    mount(clients)
    expect(screen.getByTestId('slot-alpha.example-background').querySelector('img')!.getAttribute('src')).toBe(after)
  })

  it('approving a plan marks it approved, and swapping a photo afterwards withdraws the approval', () => {
    mount([client('c1', 'alpha.example', full('alpha.example')), client('c2', 'beta.example', full('beta.example'))])
    fireEvent.click(screen.getByTestId('approve-alpha.example'))
    expect(screen.getByTestId('bulk-status-alpha.example').textContent).toBe('Approved')
    expect(screen.getByTestId('bulk-counts').textContent).toMatch(/1 approved/)
    fireEvent.change(screen.getByTestId('replace-alpha.example-opening'), { target: { value: '__none' } })
    expect(screen.getByTestId('bulk-status-alpha.example').textContent).not.toBe('Approved')
  })

  it('"Approve selected plans" approves only the ticked businesses', () => {
    mount([client('c1', 'alpha.example', full('alpha.example')), client('c2', 'beta.example', full('beta.example'))])
    fireEvent.click(screen.getByLabelText('Approve Alpha Pizza'))
    fireEvent.click(screen.getByTestId('bulk-approve-selected'))
    expect(screen.getByTestId('bulk-status-alpha.example').textContent).toBe('Approved')
    expect(screen.getByTestId('bulk-status-beta.example').textContent).toBe('Ready for review')
  })

  it('an approval is not carried over to a different plan when the strategy changes', () => {
    mount([client('c1', 'alpha.example', full('alpha.example')), client('c2', 'beta.example', full('beta.example'))])
    fireEvent.click(screen.getByTestId('approve-alpha.example'))
    fireEvent.change(screen.getByTestId('bulk-strategy'), { target: { value: 'general' } })
    expect(screen.getByTestId('bulk-status-alpha.example').textContent).toBe('Requires manual approval')
    expect(screen.getByTestId('bulk-row-alpha.example').textContent).toMatch(/changed since you approved/i)
  })

  it('opens the business with the photos chosen for it, by reference id', () => {
    const open = vi.fn()
    mount([client('c1', 'alpha.example', full('alpha.example')), client('c2', 'beta.example', full('beta.example'))], { onOpenBusiness: open })
    fireEvent.click(screen.getByTestId('open-alpha.example'))
    expect(open).toHaveBeenCalledTimes(1)
    expect(open.mock.calls[0][0]).toBe('c1')
    expect(open.mock.calls[0][1].preferred).toEqual(expect.arrayContaining(['logo', 'dish']))
    expect(open.mock.calls[0][1].preferred.every((id: string) => !id.includes('beta'))).toBe(true)
  })
})

describe('Prepare all', () => {
  it('reads every business in the first tier and keeps their photos for later', async () => {
    const saved: any[] = []
    const shot = [{ id: 'l', category: 'logo', url: 'https://alpha.example/l.svg', sourcePage: 'https://alpha.example/' }] as SavedAssetRef[]
    const a: BulkApi = { start: async () => ({ profile: profile('alpha.example') as never, assetCount: 1, assets: shot }), poll: async () => ({ status: 'complete' }), cancel: async () => {} }
    render(<BulkDiscoveryPanel results={results} clients={[]} saveClient={(c) => saved.push(c)} colors={colors} api={a} />)
    fireEvent.click(screen.getByTestId('bulk-prepare-all'))
    await waitFor(() => expect(saved).toHaveLength(2))
    expect(saved[0].savedProfile.assets).toEqual(shot)
  })
})
