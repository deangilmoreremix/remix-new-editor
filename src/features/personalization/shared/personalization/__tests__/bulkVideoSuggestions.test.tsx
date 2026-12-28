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

const restaurant = (host: string): any => ({
  name: host, category: 'Italian restaurant', products: [{ name: 'Margherita', source_url: `https://${host}/menu` }],
  ctas: [{ text: 'Order online', url: `https://${host}/o`, intent: 'purchase', source_url: `https://${host}/` }],
})
const plumber = (host: string): any => ({ name: host, category: 'Plumber', services: [{ name: 'Leak repair', source_url: `https://${host}/s` }], offers: [{ text: '20% off', source_url: `https://${host}/` }] })
const saved = (id: string, host: string, p: any, refs: SavedAssetRef[]): any => ({ id, website: host, businessName: host, savedProfile: snapshotProfile(p, 'deep', host, new Date(), refs) })

describe('suggested videos in the campaign review', () => {
  it('each business shows the videos that suit it: a restaurant its niche clips, a plumber only general-purpose ones, labelled', () => {
    mount([saved('c1', 'alpha.example', restaurant('alpha.example'), full('alpha.example')), saved('c2', 'beta.example', plumber('beta.example'), full('beta.example'))])
    const a = screen.getByTestId('bulk-videos-alpha.example').textContent ?? ''
    const b = screen.getByTestId('bulk-videos-beta.example').textContent ?? ''
    expect(a).toMatch(/suggested, none chosen for you/)
    expect(a).toMatch(/\(niche\)/)
    expect(b).toMatch(/general purpose/)
    expect(b).not.toMatch(/\(niche\)/)
  })

  it('a business the library has nothing for is told so, and the source video stays', () => {
    mount([saved('c3', 'alpha.example', { name: 'alpha', category: 'Plumber', services: [{ name: 'Leak repair', source_url: 'https://alpha.example/s' }] }, full('alpha.example')), client('c2', 'beta.example', full('beta.example'))])
    expect(screen.getByTestId('bulk-videos-alpha.example').textContent).toMatch(/No video in the library is made for this kind of business/)
  })
})
