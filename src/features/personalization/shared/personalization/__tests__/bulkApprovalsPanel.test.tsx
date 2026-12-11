// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { BulkDiscoveryPanel } from '../BulkDiscoveryPanel'
import { snapshotProfile, type SavedAssetRef } from '../savedProfile'
import type { BulkApi } from '../bulkDiscovery'
import type { ApprovalsApi, PutItem, PutOutcome, ServerApproval } from '../bulkApprovalsSync'

const colors = { cyan: '#0ff', muted: '#999', border: '#333' }
const results: any[] = [{ id: 'a', name: 'Alpha Pizza', website: 'https://alpha.example' }, { id: 'b', name: 'Beta Pizza', website: 'https://beta.example' }]
const profile = (host: string): any => ({ name: host, products: [{ name: 'Margherita', source_url: `https://${host}/menu` }], ctas: [{ text: 'Order online', url: `https://${host}/o`, intent: 'purchase', source_url: `https://${host}/` }] })
const ref = (host: string, id: string, category: SavedAssetRef['category'], over: Partial<SavedAssetRef> = {}): SavedAssetRef => ({ id, category, url: `https://${host}/${id}.jpg`, sourcePage: `https://${host}/`, quality: 0.8, relevance: 0.8, confidence: 0.8, width: 1200, height: 800, ...over })
const full = (host: string) => [ref(host, 'logo', 'logo', { subtype: 'primary', transparency: 'likely' }), ref(host, 'dish', 'product', { relatedName: 'Margherita', relatedKind: 'product' }), ref(host, 'front', 'storefront'), ref(host, 'inside', 'office', { width: 1500, height: 900 })]
const client = (id: string, host: string): any => ({ id, website: host, businessName: host, savedProfile: snapshotProfile(profile(host), 'deep', host, new Date(), full(host)) })
const clients = () => [client('c1', 'alpha.example'), client('c2', 'beta.example')]
const bulkApi: BulkApi = { start: async () => ({ profile: profile('x') as never, assetCount: 1, assets: [] }), poll: async () => ({ status: 'complete' }), cancel: async () => {} }

/** A fake account server behind the same interface the route exposes. */
function server(initial: ServerApproval[] = []) {
  const rows = new Map(initial.map((r) => [r.host, r]))
  const puts: PutItem[][] = []
  let mode: 'up' | 'offline' | 'signedOut' = 'up'
  const api: ApprovalsApi = {
    async list() { if (mode === 'offline') return { status: 'offline' }; if (mode === 'signedOut') return { status: 'signed_out' }; return { status: 'ok', approvals: [...rows.values()] } },
    async put(items) {
      puts.push(items)
      if (mode === 'offline') return { status: 'offline' }
      if (mode === 'signedOut') return { status: 'signed_out' }
      const results: PutOutcome[] = items.map((it) => {
        const cur = rows.get(it.host)
        if (!cur ? it.expectedRevision !== 0 : cur.revision !== it.expectedRevision) return { host: it.host, result: 'conflict', current: cur ?? null }
        const next: ServerApproval = { host: it.host, campaignId: it.campaignId, sourceVideo: it.sourceVideo, review: it.review, plan: it.plan, approved: Boolean(it.review.approvedSig), approvedAt: it.review.approvedAt ?? null, revision: (cur?.revision ?? 0) + 1, updatedAt: new Date().toISOString() }
        rows.set(it.host, next)
        return { host: it.host, result: 'ok', current: next }
      })
      return { status: 'ok', results }
    },
  }
  return { api, rows, puts, set: (m: typeof mode) => { mode = m } }
}

const mount = (approvalsApi: ApprovalsApi) => render(<BulkDiscoveryPanel results={results} clients={clients()} saveClient={vi.fn()} colors={colors} api={bulkApi} approvalsApi={approvalsApi} video={{ url: 'https://cdn.example/promo.mp4', title: 'Promo' }} />)
const approveBoth = async () => {
  fireEvent.click(screen.getByLabelText('Approve Alpha Pizza'))
  fireEvent.click(screen.getByLabelText('Approve Beta Pizza'))
  fireEvent.click(screen.getByTestId('bulk-approve-selected'))
}
const status = (h: string) => screen.getByTestId(`bulk-status-${h}`).textContent

beforeEach(() => { window.localStorage.clear() })
afterEach(cleanup)

describe('approvals follow the account', () => {
  it('approving two businesses is ONE call, tagged with the source video and the approved plan', async () => {
    const s = server()
    mount(s.api)
    await approveBoth()
    await waitFor(() => expect(s.rows.size).toBe(2), { timeout: 4000 })
    expect(s.puts.flat().length).toBe(2)
    expect(s.puts.filter((p) => p.length === 2).length).toBe(1) // one call carried both
    const row = s.rows.get('alpha.example')!
    expect(row.sourceVideo?.title).toBe('Promo')
    expect(row.sourceVideo?.id).toMatch(/^v[0-9a-f]+$/)
    expect(row.review.approvedSig).toBeTruthy()
    expect((row.plan as any).signature).toBe(row.review.approvedSig)
    expect((row.plan as any).slots.map((x: any) => x.key)).toContain('logo')
    await waitFor(() => expect(screen.getByTestId('approval-sync').textContent).toMatch(/saved to your account/i))
  })

  it('a second device (empty browser) shows the same approvals after signing in', async () => {
    const s = server()
    const first = mount(s.api)
    await approveBoth()
    await waitFor(() => expect(s.rows.size).toBe(2), { timeout: 4000 })
    first.unmount()
    window.localStorage.clear() // a different device: nothing cached here
    mount(s.api)
    await waitFor(() => expect(status('alpha.example')).toBe('Approved'), { timeout: 4000 })
    expect(status('beta.example')).toBe('Approved')
  })

  it('another device approved a different plan: both are shown, nothing is overwritten, and "Use the other device’s" takes theirs', async () => {
    const s = server()
    // This device approved alpha and synced it (revision 1).
    const first = mount(s.api)
    fireEvent.click(screen.getByLabelText('Approve Alpha Pizza'))
    fireEvent.click(screen.getByTestId('bulk-approve-selected'))
    await waitFor(() => expect(s.rows.get('alpha.example')?.revision).toBe(1), { timeout: 4000 })
    // Meanwhile another device changes it (revision 2).
    const theirs = s.rows.get('alpha.example')!
    s.rows.set('alpha.example', { ...theirs, revision: 2, review: { ...theirs.review, approvedSig: 'other-device-plan' } })
    // This device then swaps a photo from the stale revision.
    first.unmount()
    window.localStorage.setItem('personalization.bulkApprovals.meta.v1', JSON.stringify({ 'alpha.example': { revision: 1, dirty: true } }))
    window.localStorage.setItem('personalization.bulkReview.v1', JSON.stringify({ 'alpha.example': { approvedSig: 'this-device-plan', approvedAt: '2026-12-10T10:00:00.000Z' } }))
    mount(s.api)
    await waitFor(() => expect(screen.getByTestId('approval-conflict-alpha.example')).toBeTruthy(), { timeout: 4000 })
    expect(s.rows.get('alpha.example')!.review.approvedSig).toBe('other-device-plan') // not overwritten
    expect(screen.getByTestId('approval-sync').textContent).toMatch(/Another device changed an approval/)
    fireEvent.click(screen.getByTestId('approval-use-theirs-alpha.example'))
    await waitFor(() => expect(screen.queryByTestId('approval-conflict-alpha.example')).toBeNull())
    expect(s.rows.get('alpha.example')!.review.approvedSig).toBe('other-device-plan')
  })

  it('"Keep this device’s" sends it again on purpose and then it wins', async () => {
    const s = server([{ host: 'alpha.example', campaignId: '', sourceVideo: null, review: { approvedSig: 'other-device-plan', approvedAt: '2026-12-10T09:00:00.000Z' }, plan: null, approved: true, approvedAt: '2026-12-10T09:00:00.000Z', revision: 2, updatedAt: '2026-12-10T09:00:00.000Z' }])
    window.localStorage.setItem('personalization.bulkApprovals.meta.v1', JSON.stringify({ 'alpha.example': { revision: 1, dirty: true } }))
    window.localStorage.setItem('personalization.bulkReview.v1', JSON.stringify({ 'alpha.example': { approvedSig: 'this-device-plan', approvedAt: '2026-12-10T10:00:00.000Z' } }))
    mount(s.api)
    await waitFor(() => expect(screen.getByTestId('approval-keep-mine-alpha.example')).toBeTruthy(), { timeout: 4000 })
    expect(s.puts.length).toBeLessThanOrEqual(1) // only the first try, which was refused
    fireEvent.click(screen.getByTestId('approval-keep-mine-alpha.example'))
    await waitFor(() => expect(s.rows.get('alpha.example')!.review.approvedSig).toBe('this-device-plan'), { timeout: 4000 })
    expect(s.rows.get('alpha.example')!.revision).toBe(3)
  })
})

describe('offline and signed out', () => {
  it('offline: the approval is kept here, a plain message says so, and it is sent when the connection returns', async () => {
    const s = server()
    s.set('offline')
    mount(s.api)
    fireEvent.click(screen.getByLabelText('Approve Alpha Pizza'))
    fireEvent.click(screen.getByTestId('bulk-approve-selected'))
    await waitFor(() => expect(screen.getByTestId('approval-sync').textContent).toMatch(/offline/i), { timeout: 4000 })
    expect(status('alpha.example')).toBe('Approved') // still approved on this device
    expect(s.rows.size).toBe(0)
    s.set('up')
    fireEvent.click(screen.getByTestId('approval-retry'))
    await waitFor(() => expect(s.rows.get('alpha.example')?.review.approvedSig).toBeTruthy(), { timeout: 4000 })
  })

  it('signed out: nothing is sent, approvals still work and say they are kept in this browser', async () => {
    const s = server()
    s.set('signedOut')
    mount(s.api)
    fireEvent.click(screen.getByLabelText('Approve Alpha Pizza'))
    fireEvent.click(screen.getByTestId('bulk-approve-selected'))
    await waitFor(() => expect(screen.getByTestId('approval-sync').textContent).toMatch(/this browser only/i), { timeout: 4000 })
    expect(status('alpha.example')).toBe('Approved')
    expect(s.rows.size).toBe(0)
  })
})

describe('a photo swap', () => {
  it('is uploaded with the plan that shows the swapped photo, not the plan from before the swap', async () => {
    const s = server()
    s.set('offline')
    mount(s.api)
    // The first slot of Alpha Pizza that offers another photo.
    const selects = (screen.getAllByTestId(/^replace-alpha\.example-/) as HTMLSelectElement[]).filter((el) => Array.from(el.options).some((o) => o.value && o.value !== '__none'))
    expect(selects.length).toBeGreaterThan(0)
    const select = selects[0]
    const slotKey = select.getAttribute('data-testid')!.replace('replace-alpha.example-', '')
    const swapTo = Array.from(select.options).find((o) => o.value && o.value !== '__none')!.value
    fireEvent.change(select, { target: { value: swapTo } })
    await waitFor(() => expect(screen.getByTestId('approval-sync').textContent).toMatch(/offline/i), { timeout: 4000 })
    expect(s.rows.size).toBe(0)
    s.set('up')
    fireEvent.click(screen.getByTestId('approval-retry'))
    await waitFor(() => expect(s.rows.get('alpha.example')).toBeTruthy(), { timeout: 4000 })
    const sent = s.rows.get('alpha.example')!
    const slot = ((sent.plan as any)?.slots ?? []).find((x: any) => x.key === slotKey)
    expect(slot?.refId).toBe(swapTo)
    expect(slot?.chosenByPerson).toBe(true)
  })
})

describe('another tab', () => {
  it('an approval made in one tab appears in the other, through the storage event, without a reload', async () => {
    const s = server()
    s.set('signedOut') // browser copy only: this isolates the cross-tab path
    const tabA = mount(s.api)
    const tabB = mount(s.api)
    const a = within(tabA.container)
    const b = within(tabB.container)
    await waitFor(() => expect(b.getByTestId('approval-sync')).toBeTruthy(), { timeout: 4000 })
    expect(b.getByTestId('bulk-status-alpha.example').textContent).not.toBe('Approved')
    fireEvent.click(a.getByLabelText('Approve Alpha Pizza'))
    fireEvent.click(a.getByTestId('bulk-approve-selected'))
    expect(a.getByTestId('bulk-status-alpha.example').textContent).toBe('Approved')
    // Tab A wrote the browser copy; the browser tells the OTHER tab with a storage event (jsdom does not, so we do).
    act(() => { window.dispatchEvent(new StorageEvent('storage', { key: 'personalization.bulkReview.v1' })) })
    await waitFor(() => expect(b.getByTestId('bulk-status-alpha.example').textContent).toBe('Approved'))
    expect(b.getByTestId('bulk-status-beta.example').textContent).not.toBe('Approved')
  })
})
