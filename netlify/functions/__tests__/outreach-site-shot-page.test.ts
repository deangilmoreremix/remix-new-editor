// @vitest-environment node
import { describe, expect, it, vi } from 'vitest'
// The route's own imports (rate limiting, the headless browser, auth) are not what is tested here: only its pure functions.
vi.mock('../_personalization/lib/rateLimit', () => ({ rateLimit: () => ({ allowed: true }), rateLimit429: () => new Response(null, { status: 429 }) }))
vi.mock('../_personalization/src/server/browserDiscovery', () => ({ BrowserSsrfError: class extends Error {}, capturePageScreenshots: vi.fn(), createSsrfGuard: vi.fn() }))
vi.mock('../_personalization/src/server/motionCapture', () => ({ CAPTURE_BUCKET: 'captures' }))
vi.mock('../_personalization/app/api/motion-studio/lib/auth', () => ({ requireMotionStudioUser: vi.fn() }))
import { normalizePage, siteShot, shotPath, SITE_SHOT_OPTIONS } from '../_personalization/app/api/outreach/site-shot/route'

// VO-V02/V03/V04: a product, service or offer PAGE of the prospect's own site can be the background. It can never be a page of another site.
const storage = () => { const uploads: string[] = []; return { uploads, upload: vi.fn(async (p: string) => { uploads.push(p); return { error: null } }), getPublicUrl: (p: string) => ({ data: { publicUrl: `https://cdn.test/${p}` } }), download: async () => ({ data: null, error: null }) } }
const png = Buffer.from('jpeg')

describe('normalizePage', () => {
  it('accepts a page on the same site, keeps its path and query, and drops the fragment', () => {
    expect(normalizePage('https://acme.example/', 'https://www.acme.example/products/heater?id=3#reviews')).toBe('https://www.acme.example/products/heater?id=3')
    expect(normalizePage('acme.example', '/services/drains')).toBe('https://acme.example/services/drains')
  })
  it('refuses another host, other schemes, credentials, social profiles, a huge address and nothing', () => {
    for (const bad of ['https://evil.example/products/x', 'https://acme.example.evil.example/', 'javascript:alert(1)', 'ftp://acme.example/x', 'https://u:p@acme.example/x', 'http://169.254.169.254/', '', 'x'.repeat(600)]) expect(normalizePage('https://acme.example/', bad), bad).toBeNull()
    expect(normalizePage('https://www.facebook.com/acme', 'https://www.facebook.com/acme/posts')).toBeNull()
    expect(normalizePage('', '/x')).toBeNull()
  })
})

describe('siteShot with a page', () => {
  it('captures THAT page, stores it under its own path, and keeps no logo for it', async () => {
    const s = storage(); const capture = vi.fn(async () => ({ page: png, logo: png }))
    const r = await siteShot('user_1', 'https://acme.example/', false, { capture, storage: s }, '/products/heater')
    expect(capture).toHaveBeenCalledWith('https://acme.example/products/heater', SITE_SHOT_OPTIONS)
    expect(r).toMatchObject({ ok: true, url: 'https://acme.example/products/heater', logoUrl: null })
    expect(s.uploads).toEqual([shotPath('user_1', 'https://acme.example/products/heater')])
    expect(shotPath('user_1', 'https://acme.example/products/heater')).not.toBe(shotPath('user_1', 'https://acme.example/'))
  })
  it('refuses a page that is not on the site, without capturing anything', async () => {
    const capture = vi.fn()
    const r = await siteShot('user_1', 'https://acme.example/', false, { capture, storage: storage() }, 'https://evil.example/')
    expect(r).toMatchObject({ ok: false, status: 400, code: 'PAGE_NOT_ON_SITE' }); expect(capture).not.toHaveBeenCalled()
  })
  it('without a page it still captures the home page and keeps the logo (unchanged behaviour)', async () => {
    const s = storage(); const capture = vi.fn(async () => ({ page: png, logo: png }))
    const r = await siteShot('user_1', 'acme.example/about', false, { capture, storage: s })
    expect(capture).toHaveBeenCalledWith('https://acme.example/', SITE_SHOT_OPTIONS)
    expect(r).toMatchObject({ ok: true, url: 'https://acme.example/' }); expect((r as { logoUrl: string }).logoUrl).toMatch(/-logo\.png$/)
  })
})
