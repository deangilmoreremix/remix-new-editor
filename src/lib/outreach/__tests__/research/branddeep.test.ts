// @vitest-environment jsdom
// Find My Brand / Brand Kit uses the same deep website read as the research card (VO-B01, B02, B03): "Look deeper" fills only what is empty and offers the other logos.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { foldDeepProfile, deepenBrandKit } from '../../../brandKitDeep.js'
import { openBrandKitModal } from '../../../../components/modals/BrandKitModal.js'
import { listBrandKits } from '../../../brandKitStore.js'
import { resultToProfile } from '../../research/client.js'
import { BEAM_CONTRACT } from './fixtures'

const H = 'https://acme-plumbing.example'
const CONTRACT = {
  ...BEAM_CONTRACT,
  discovered_assets: [
    { id: 'a1', source_url: `${H}/img/logo.png`, preview_url: `${H}/img/logo.png`, category: 'logo', quality_score: 0.9, source_page: `${H}/` },
    { id: 'a2', source_url: `${H}/img/logo-old.jpg`, preview_url: `${H}/img/logo-old.jpg`, category: 'logo', quality_score: 0.4, source_page: `${H}/` },
    { id: 'a3', source_url: 'http://169.254.169.254/logo.png', preview_url: 'http://169.254.169.254/logo.png', category: 'logo', source_page: `${H}/` },
  ],
}
const profileOf = (c = CONTRACT) => resultToProfile({ result: c }, { website: H, depth: 'complete_profile' }).profile
const okClient = (c: unknown = CONTRACT) => ({
  start: async () => ({ ok: true, jobId: 'j1' }),
  follow: async (_id: string, o?: { onUpdate?: (u: unknown) => void }) => { o?.onUpdate?.({ status: 'running', pagesCrawled: 3 }); return { state: 'complete', body: { providerAttempts: ['scrapling_beam'], result: c } } },
})

describe('foldDeepProfile (pure)', () => {
  it('fills only what is empty, and never replaces what the free scan or you already have', () => {
    const bare = foldDeepProfile({ website: H }, profileOf())
    expect(bare.brand.primaryColors).toEqual(['#0a5cff', '#ffffff']); expect(bare.brand.fonts).toEqual(['Inter']); expect(bare.brand.tagline).toBe('Fixed right, first time')
    expect(bare.brand.logoUrl).toBe(`${H}/img/logo.png`); expect(bare.filled).toEqual(expect.arrayContaining(['colours', 'fonts', 'tagline', 'logo']))
    const had = foldDeepProfile({ website: H, primaryColors: ['#111111'], fonts: ['Mine'], tagline: 'Mine', logoUrl: 'https://mine.example/l.png' }, profileOf())
    expect(had.brand).toMatchObject({ primaryColors: ['#111111'], fonts: ['Mine'], tagline: 'Mine', logoUrl: 'https://mine.example/l.png' })
    expect(had.filled).not.toContain('colours'); expect(had.filled).not.toContain('logo')
  })
  it('lists the other logos it found, https only, each with what its file type can do', () => {
    const { logos } = foldDeepProfile({ website: H }, profileOf())
    expect(logos.map((l: { url: string }) => l.url)).toEqual(expect.arrayContaining([`${H}/img/logo.png`, `${H}/img/logo-old.jpg`]))
    expect(logos.every((l: { url: string }) => l.url.startsWith('https://'))).toBe(true) // the http address is never offered
    expect(logos.find((l: { url: string }) => l.url.endsWith('.png')).note).toMatch(/may have a transparent/)
    expect(logos.find((l: { url: string }) => l.url.endsWith('.jpg')).note).toMatch(/solid background/)
  })
  it('does nothing to a brand when there is no profile', () => {
    const r = foldDeepProfile({ website: H, tagline: 'Keep' }, null); expect(r.brand).toEqual({ website: H, tagline: 'Keep' }); expect(r.filled).toEqual([])
  })
})

describe('deepenBrandKit', () => {
  it('reads the site through the research client and folds it in', async () => {
    const seen: unknown[] = []
    const r = await deepenBrandKit({ website: H }, { client: okClient() as never, onUpdate: (u: unknown) => seen.push(u) })
    expect(r.ok).toBe(true); expect(r.brand.primaryColors).toEqual(['#0a5cff', '#ffffff']); expect(seen).toEqual([{ status: 'running', pagesCrawled: 3 }])
  })
  it('uses an immediate (cached) answer without following a job', async () => {
    const follow = vi.fn(); const r = await deepenBrandKit({ website: H }, { client: { start: async () => ({ ok: true, jobId: 'j', immediate: { result: CONTRACT } }), follow } as never })
    expect(r.ok).toBe(true); expect(follow).not.toHaveBeenCalled()
  })
  it('says why it could not, and never throws', async () => {
    expect((await deepenBrandKit({ website: '' }, { client: okClient() as never })).error).toMatch(/no https website/)
    expect((await deepenBrandKit({ website: 'http://insecure.example' }, { client: okClient() as never })).ok).toBe(false)
    expect((await deepenBrandKit({ website: H }, { client: { start: async () => ({ ok: false, error: 'busy' }), follow: async () => ({}) } as never })).error).toBe('busy')
    expect((await deepenBrandKit({ website: H }, { client: { start: async () => ({ ok: true, jobId: 'j' }), follow: async () => ({ state: 'failed', error: 'the job failed' }) } as never })).error).toBe('the job failed')
    expect((await deepenBrandKit({ website: H }, { client: { start: async () => ({ ok: true, jobId: 'j' }), follow: async () => ({ state: 'resumable' }) } as never })).ok).toBe(false)
    expect((await deepenBrandKit({ website: H }, { client: { start: async () => ({ ok: true, jobId: 'j' }), follow: async () => ({ state: 'cancelled' }) } as never })).error).toBe('Cancelled')
    expect((await deepenBrandKit({ website: H }, { client: { start: async () => { throw new Error('boom') }, follow: async () => ({}) } as never })).error).toBe('boom')
  })
})

describe('the Brand Kit modal', () => {
  const $ = (sel: string) => document.querySelector(sel) as HTMLElement
  const $$ = (sel: string) => [...document.querySelectorAll(sel)] as HTMLElement[]
  const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms))
  const flush = async () => { for (let i = 0; i < 10; i++) await tick(2) }
  let close: () => void
  beforeEach(() => {
    localStorage.clear()
    vi.stubGlobal('fetch', async () => ({ ok: true, status: 200, json: async () => ({ ok: true, url: H, title: 'Acme Plumbing', description: 'Plumbers in Tampa who fix it right the first time.', logo: `${H}/img/free-logo.png`, brandColors: {}, assets: [{ kind: 'logo', url: `${H}/img/free-logo.png` }] }) }))
  })
  afterEach(() => { close?.(); vi.unstubAllGlobals() })

  const openAndFind = async (client: unknown) => {
    close = openBrandKitModal({ url: H, researchClient: client as never })
    ;($('[data-testid="brand-kit-modal"] form') as HTMLFormElement).dispatchEvent(new Event('submit', { cancelable: true })); await flush()
  }

  it('Look deeper adds what is missing, offers the other logos, and the logo you pick survives Save (B01, B02, B03)', async () => {
    await openAndFind(okClient())
    const deep = $('[data-testid="brand-kit-deep"]') as HTMLButtonElement
    expect(deep.textContent).toBe('Look deeper'); expect(listBrandKits()).toHaveLength(0) // nothing is saved just by finding
    deep.click(); await flush()
    expect($('[data-testid="brand-kit-deep-message"]').textContent).toMatch(/^Added: /)
    expect(listBrandKits()).toHaveLength(1)
    const saved = listBrandKits()[0] as Record<string, unknown>
    expect(saved.logoUrl).toBe(`${H}/img/free-logo.png`) // the free scan's logo is not replaced
    expect(saved.fonts).toEqual(['Inter'])
    const opts = $$('[data-testid="brand-kit-logo-use"]'); expect(opts.length).toBeGreaterThanOrEqual(2)
    expect($('[data-testid="brand-kit-logo-options"]').textContent).toMatch(/PNG: may have a transparent background/)
    const old = opts.find((b) => b.closest('div')?.querySelector('img')?.getAttribute('src')?.endsWith('logo-old.jpg'))!
    old.click(); await flush()
    expect((listBrandKits()[0] as Record<string, unknown>).logoUrl).toBe(`${H}/img/logo-old.jpg`)
    ;($('[data-testid="brand-kit-save"]') as HTMLButtonElement).click(); await flush()
    expect((listBrandKits()[0] as Record<string, unknown>).logoUrl).toBe(`${H}/img/logo-old.jpg`) // saving again does not put the free scan's logo back
    expect(listBrandKits()).toHaveLength(1)
  })

  it('a failed deeper read shows the reason and leaves the saved kit alone', async () => {
    await openAndFind({ start: async () => ({ ok: false, error: 'the research service is busy' }), follow: async () => ({}) })
    ;($('[data-testid="brand-kit-deep"]') as HTMLButtonElement).click(); await flush()
    expect($('[data-testid="brand-kit-deep-message"]').textContent).toBe('the research service is busy')
    expect(($('[data-testid="brand-kit-deep"]') as HTMLButtonElement).disabled).toBe(false)
  })

  it('Find again while a deeper read is running does not leave Look deeper stuck on "reading"', async () => {
    let release: (v: unknown) => void = () => {}
    await openAndFind({ start: async () => ({ ok: true, jobId: 'j1' }), follow: () => new Promise((res) => { release = res }) })
    const deep = () => $('[data-testid="brand-kit-deep"]') as HTMLButtonElement
    deep().click(); await flush()
    expect(deep().disabled).toBe(true) // reading
    ;($('[data-testid="brand-kit-modal"] form') as HTMLFormElement).dispatchEvent(new Event('submit', { cancelable: true })); await flush() // Find again, same website
    expect(deep().disabled).toBe(false); expect(deep().textContent).toBe('Look deeper')
    release({ state: 'cancelled' }); await flush() // the old read returns late and is ignored
    expect(deep().disabled).toBe(false)
  })

  it('the existing Scan more pages button is still there and unchanged', async () => {
    await openAndFind(okClient())
    expect($('[data-testid="brand-kit-scan"]').textContent).toBe('Scan more pages')
  })
})
