import { describe, expect, it, beforeEach } from 'vitest'
import { normalizeScenes, sceneTracks, sceneTokens, scenesActive, defaultScenes } from '../../scenes.js'
import { sceneValues, suggestSlots, chosenSlots, slotKey } from '../../research/scenes.js'
import {
  buildPageSections, normalizePage, pageTokens, pageCoverage, saveProfile, removeProfile, loadProfile, pageForProject, textOn,
} from '../../pageProfile.js'
import { defaultDraft, buildCampaignProject, campaignLinks, registerVariableSource, contactProfile } from '../../draft.js'
import { personalLink } from '../../../editor/personalize/perContact.js'
import { profileFromQuery, preparePublishProject } from '../../../editor/publish/publishClient.js'

const IMG = 'https://acme.example/img/'
const rec = (overrides: Record<string, string> = {}, extra: object = {}) => ({ overrides, rejectedAssets: [], ...extra }) as never

describe('scenes in the video (VO-V08..V13)', () => {
  it('does nothing until you switch something on, and clamps what you type', () => {
    expect(scenesActive({})).toBe(false)
    expect(sceneTracks({}, 30)).toEqual([])
    const n = normalizeScenes({ opening: { on: true, seconds: 99 }, product: { on: true, start: -5, seconds: 0, mode: 'weird' }, overlay: { on: true, position: 'nowhere', size: 500 }, junk: 1 })
    expect(n.opening.seconds).toBe(8); expect(n.product.start).toBe(0); expect(n.product.seconds).toBe(0.5); expect(n.product.mode).toBe('pip')
    expect(n.overlay.position).toBe('bl'); expect(n.overlay.size).toBe(30); expect((n as never as { junk?: number }).junk).toBeUndefined()
  })
  it('opening and closing frames sit at the start and the end and fill the screen; each is a picture clip filled per prospect', () => {
    const t = sceneTracks({ opening: { on: true, seconds: 2 }, closing: { on: true, seconds: 3 } }, 20)
    const items = t[0].items
    const open = items.find((i: { id: string }) => i.id === 'scene-opening'); const close = items.find((i: { id: string }) => i.id === 'scene-closing')
    expect(open.src).toBe('{{firstFrameUrl}}'); expect(open.left).toBe(0); expect(open.width).toBeCloseTo(10)
    expect(close.src).toBe('{{lastFrameUrl}}'); expect(close.left).toBeCloseTo(85); expect(close.left + close.width).toBeCloseTo(100)
    expect(open.transform).toBeUndefined(); expect(close.transform).toBeUndefined()
    expect(open.fallbackSrc).toBeUndefined() // a prospect without the picture gets no clip, not a wrong one
  })
  it('product, service and location scenes are either a corner picture or a whole-screen background for a while (several backgrounds in one video)', () => {
    const t = sceneTracks({ product: { on: true, start: 4, seconds: 4, mode: 'full' }, service: { on: true, start: 8, seconds: 4, mode: 'pip' }, location: { on: true, start: 12, seconds: 4, mode: 'pip' } }, 30)
    const by = (id: string) => t[0].items.find((i: { id: string }) => i.id === id)
    expect(by('scene-product').transform).toBeUndefined(); expect(by('scene-product').src).toBe('{{productImageUrl}}')
    expect(by('scene-service').transform.scale).toBeGreaterThan(0); expect(by('scene-service').src).toBe('{{serviceImageUrl}}')
    expect(by('scene-location').src).toBe('{{locationImageUrl}}')
    expect(by('scene-service').transform).not.toEqual(by('scene-location').transform) // two corner pictures do not sit on each other
  })
  it('a scene that would start after the video ends is left out, and one that overruns is cut', () => {
    const t = sceneTracks({ product: { on: true, start: 50, seconds: 4 }, service: { on: true, start: 8, seconds: 20 } }, 12)
    const ids = t[0].items.map((i: { id: string }) => i.id)
    expect(ids).toEqual(['scene-service']); const s = t[0].items[0]; expect(s.left + s.width).toBeLessThanOrEqual(100.0001)
  })
  it('the brand overlay is their logo in a free corner, never the top right where the player draws its labels', () => {
    const t = sceneTracks({ overlay: { on: true, position: 'br', size: 12 } }, 20)
    const o = t[0].items[0]; expect(o.type).toBe('overlay-personalized-image'); expect(o.addon.src).toBe('{{logoUrl}}'); expect(o.addon.fallbackSrc).toBe('')
    expect(o.addon.geometry.left + o.addon.geometry.width).toBeLessThanOrEqual(100); expect(o.addon.geometry.top).toBeGreaterThan(50)
    expect(sceneTokens({ overlay: { on: true } })).toEqual(['logoUrl'])
  })
  it('links carry only the pictures a scene needs', () => {
    expect(sceneTokens({ opening: { on: true }, product: { on: true } })).toEqual(['firstFrameUrl', 'productImageUrl'])
    expect(sceneTokens(defaultScenes())).toEqual([])
  })
})

describe('the pictures chosen for each prospect (research card)', () => {
  it('only pictures you chose, only https, only a plain hex colour; the logo only if you approved it', () => {
    const r = rec({ [slotKey('product')]: `${IMG}p.jpg`, [slotKey('service')]: 'http://acme.example/s.jpg', [slotKey('opening')]: 'javascript:alert(1)', color: '#0A5CFF' })
    expect(chosenSlots(r)).toEqual({ product: `${IMG}p.jpg` })
    expect(sceneValues(r, { logo: `${IMG}logo.png` })).toEqual({ productImageUrl: `${IMG}p.jpg`, logoUrl: `${IMG}logo.png`, brandColor: '#0a5cff' })
    expect(sceneValues(rec({ color: 'red; background:url(x)' }), { logo: 'data:image/png;base64,AAAA' })).toEqual({})
    expect(sceneValues(undefined)).toEqual({})
  })
  it('"prepare" fills EMPTY slots from the scan labels, never replaces your pick or uses a rejected or already used picture', () => {
    const profile = { assets: [
      { url: `${IMG}a.jpg`, category: 'product' }, { url: `${IMG}b.jpg`, category: 'product' }, { url: `${IMG}c.jpg`, category: 'service' },
      { url: `${IMG}d.jpg`, category: 'storefront' }, { url: `${IMG}bad.jpg`, category: 'office' }, { url: 'http://x.example/e.jpg', category: 'office' },
    ] }
    const r = rec({ [slotKey('product')]: `${IMG}mine.jpg` }, { rejectedAssets: [`${IMG}bad.jpg`] })
    const sug = suggestSlots(r, profile)
    expect(sug.product).toBeUndefined() // yours stays
    expect(sug.service).toBe(`${IMG}c.jpg`); expect(sug.location).toBe(`${IMG}d.jpg`)
    expect(Object.values(sug)).not.toContain(`${IMG}bad.jpg`); expect(Object.values(sug)).not.toContain('http://x.example/e.jpg')
    expect(new Set(Object.values(sug)).size).toBe(Object.values(sug).length) // each picture once
    expect(suggestSlots(r, { assets: [] })).toEqual({})
  })
})

describe('the video page (VO-L02..L13)', () => {
  const values = { brandColor: '#0a5cff', logoUrl: `${IMG}logo.png`, pageBackgroundUrl: `${IMG}bg.jpg`, productImageUrl: `${IMG}p.jpg`, serviceImageUrl: `${IMG}s.jpg`, locationImageUrl: 'http://insecure.example/l.jpg' }
  const page = { on: true, brand: true, background: true, gallery: { product: true, service: true, location: true }, intro: 'Hi {{firstName}}', proposal: 'We could <b>help</b> {{company}}', offer: 'Free audit this month' }
  const fill = (t: string) => t.replace('{{firstName}}', 'Ann').replace('{{company}}', 'Acme')
  it('shows nothing unless switched on', () => { expect(buildPageSections({ on: false }, values)).toBeNull(); expect(pageForProject({})).toBeNull(); expect(pageTokens({})).toEqual([]) })
  it('draws their colour, logo, background, galleries and your three texts, and drops anything unsafe', () => {
    const s = buildPageSections(page, values, fill)!
    expect(s.accent).toBe('#0a5cff'); expect(s.onAccent).toBe('#ffffff'); expect(s.logo).toBe(`${IMG}logo.png`); expect(s.background).toBe(`${IMG}bg.jpg`)
    expect(s.gallery.map((g: { key: string }) => g.key)).toEqual(['product', 'service']) // the http:// picture is left out
    expect(s.intro).toBe('Hi Ann'); expect(s.proposal).toBe('We could help Acme'); expect(s.proposal).not.toMatch(/</); expect(s.offer).toBe('Free audit this month')
  })
  it('never lets a link value turn into markup or a script address', () => {
    const s = buildPageSections(page, { brandColor: 'red;}</style><script>', logoUrl: 'javascript:alert(1)', pageBackgroundUrl: 'data:image/png;base64,AA', productImageUrl: `https://u:p@evil.example/x.jpg` }, fill)!
    expect(s.accent).toBe(''); expect(s.logo).toBe(''); expect(s.background).toBe(''); expect(s.gallery).toEqual([])
    expect(() => buildPageSections(page, null as never, () => { throw new Error('boom') })).not.toThrow()
  })
  it('a prospect with nothing chosen still gets your texts and a normal page', () => {
    const s = buildPageSections(page, {}, fill)!; expect(s.accent).toBe(''); expect(s.gallery).toEqual([]); expect(s.intro).toBe('Hi Ann')
  })
  it('the links carry exactly what the settings need, and the counts say who will get what', () => {
    expect(pageTokens(page)).toEqual(['brandColor', 'logoUrl', 'pageBackgroundUrl', 'productImageUrl', 'serviceImageUrl', 'locationImageUrl'])
    expect(pageTokens({ on: true, brand: false })).toEqual([])
    const cov = pageCoverage(page, { a: values, b: {}, c: { logoUrl: `${IMG}x.png` } })
    expect(cov).toMatchObject({ total: 3, brand: 2, background: 1, product: 1, service: 1, location: 0 })
  })
  it('readable text on any colour', () => { expect(textOn('#ffffff')).toBe('#111111'); expect(textOn('#000000')).toBe('#ffffff'); expect(textOn('nonsense')).toBe('#111111') })
  it('saved setups: one per name, re-checked on load, deletable', () => {
    let list = saveProfile([], 'Agency', { scenes: { opening: { on: true, seconds: 99 } }, page }, normalizeScenes)
    list = saveProfile(list, 'agency', { scenes: {}, page: { on: true } }, normalizeScenes)
    expect(list).toHaveLength(1); expect(saveProfile(list, '   ', { scenes: {}, page: {} }, normalizeScenes)).toHaveLength(1)
    const bad = [{ name: 'Hacked', scenes: { opening: { on: true, seconds: 1e9 } }, page: { on: true, intro: '<script>x</script>' } }]
    const got = loadProfile(bad, 'Hacked', normalizeScenes)!
    expect(got.scenes.opening.seconds).toBe(8); expect(got.page.intro).not.toMatch(/</)
    expect(loadProfile(list, 'Nope', normalizeScenes)).toBeNull(); expect(removeProfile(list, 'agency')).toEqual([])
  })
})

describe('end to end through the draft: video clips, links and the published page setting', () => {
  beforeEach(() => registerVariableSource(null))
  const ready = () => {
    const d = defaultDraft() as Record<string, unknown> & { contacts: unknown[] }
    d.video = { url: 'https://store/rec.webm', duration: 20, hasAudio: true, type: 'both' }
    d.voice = { ...(d.voice as object), mode: 'clone', cloneVoiceId: 'voice_abc123', consent: { at: '2026-11-15T00:00:00Z', userId: 'u1' }, fallbackUrl: 'https://store/g.mp3', fallbackDuration: 1.8 }
    d.cta = { enabled: true, label: 'Book', url: 'https://cal.com/me' }
    d.contacts = [{ id: 'c1', firstName: 'Ann', lastName: '', email: 'ann@acme.example', company: 'Acme', website: 'https://acme.example' }, { id: 'c2', firstName: 'Bo', lastName: '', email: 'bo@stay.example', company: 'Stay', website: '' }]
    return d as never
  }
  it('leaves a campaign without scenes exactly as before', () => {
    const p = buildCampaignProject(ready(), {}); expect(p.tracks.some((t: { id: string }) => /scene|brand-overlay/.test(t.id))).toBe(false); expect(p.landing.page).toBeUndefined()
  })
  it('adds the scene tracks and the page setting, and the published copy keeps the page setting', () => {
    const d = ready() as Record<string, unknown>
    d.scenes = { opening: { on: true, seconds: 2 }, product: { on: true, start: 5, seconds: 4 }, overlay: { on: true } }
    d.pageSettings = { on: true, brand: true, gallery: { product: true }, intro: 'Hi {{firstName}}', offer: 'Free audit' }
    const p = buildCampaignProject(d as never, {})
    expect(p.tracks.map((t: { id: string }) => t.id)).toEqual(expect.arrayContaining(['track-scenes', 'track-brand-overlay']))
    expect(p.landing.page.intro).toBe('Hi {{firstName}}')
    const pub = preparePublishProject(p as never) as { landing?: { page?: { offer?: string } } }
    expect(pub.landing?.page?.offer).toBe('Free audit')
  })
  it('each prospect\'s link carries their own pictures; one without them gets a plain link; the page reads them back safely', () => {
    const d = ready() as Record<string, unknown>
    d.scenes = { opening: { on: true }, product: { on: true } }; d.pageSettings = { on: true, brand: true, gallery: { product: true } }
    registerVariableSource((c: { id: string }) => (c.id === 'c1' ? { firstFrameUrl: `${IMG}open.jpg`, productImageUrl: `${IMG}p.jpg`, logoUrl: `${IMG}logo.png`, brandColor: '#0a5cff' } : {}))
    const links = campaignLinks(d as never, 'https://smartvid.app/v/abc', personalLink as never)
    const q1 = new URL(links[0].link).search; const q2 = new URL(links[1].link).search
    const v1 = profileFromQuery(q1)!.variables as Record<string, string>
    expect(v1.firstFrameUrl).toBe(`${IMG}open.jpg`); expect(v1.productImageUrl).toBe(`${IMG}p.jpg`); expect(v1.logoUrl).toBe(`${IMG}logo.png`); expect(v1.brandColor).toBe('#0a5cff')
    expect(q2).not.toMatch(/firstFrameUrl|productImageUrl|logoUrl|brandColor/)
    const s = buildPageSections(d.pageSettings, v1)!; expect(s.accent).toBe('#0a5cff'); expect(s.gallery).toHaveLength(1)
  })
  it('a faulty picture source cannot break a link', () => {
    registerVariableSource(() => { throw new Error('boom') })
    expect(() => contactProfile({ id: 'c1', firstName: 'A', lastName: '', email: 'a@b.example', company: '', website: '' })).not.toThrow()
  })
})
