import { describe, expect, it } from 'vitest'
import { discoveredVideos, recommendVideo, videoFit, videosForSelection } from '../discoveredVideos'
import { mergeProfiles } from '../profileMerge'
import { sanitizeProfile } from '../savedProfile'

const src = { source_url: 'https://shop.example/' }
const vid = (o: Record<string, unknown>) => ({ video_id: 'v' + String(o.url).length, kind: 'direct', import_eligible: true, method: 'json-ld', confidence: 0.9, ...src, ...o })
const profile: any = {
  website: 'https://shop.example/',
  products: [{ name: 'Walnut desk', ...src }, { name: 'Oak shelf', ...src }],
  services: [{ name: 'Furniture assembly', ...src }],
  video_items: [
    vid({ url: 'https://shop.example/m/desk.mp4', title: 'Walnut desk demonstration', purpose: 'product_demo', product: 'Walnut desk', width: 1920, height: 1080, duration_seconds: 90 }),
    vid({ url: 'https://shop.example/m/shelf.mp4', title: 'Oak shelf demo', purpose: 'product_demo', product: 'Oak shelf' }),
    vid({ url: 'https://www.youtube.com/embed/abc', kind: 'embed', provider: 'youtube', import_eligible: false, title: 'Assembly walkthrough', purpose: 'service_demo', service: 'Furniture assembly' }),
    vid({ url: 'https://shop.example/m/intro.mp4', title: 'Meet us', purpose: 'promotional' }),
  ],
}

describe('discoveredVideos', () => {
  it('normalizes the worker list and keeps embeds reference-only', () => {
    const v = discoveredVideos(profile)
    expect(v).toHaveLength(4)
    expect(v.find((x) => x.provider === 'youtube')).toMatchObject({ kind: 'embed', importEligible: false })
    expect(v.find((x) => x.product === 'Walnut desk')).toMatchObject({ importEligible: true, durationSeconds: 90, width: 1920 })
  })
  it('never trusts a non-https file or a server flag on an embed', () => {
    const v = discoveredVideos({ video_items: [vid({ url: 'http://a.example/x.mp4' }), vid({ url: 'https://a.example/y', kind: 'embed', import_eligible: true })] } as any)
    expect(v.every((x) => !x.importEligible)).toBe(true)
  })
  it('falls back to the older bare address lists, without attributing them, and drops junk', () => {
    const v = discoveredVideos({ videos: ['https://a.example/a.mp4', 'javascript:alert(1)'], products: [{ name: 'Faucet', video_urls: ['https://a.example/faucet.mp4'], ...src }] } as any)
    expect(v.map((x) => x.url)).toEqual(['https://a.example/a.mp4', 'https://a.example/faucet.mp4'])
    expect(v[1]).toMatchObject({ product: 'Faucet', purpose: 'product_demo', importEligible: true })
    expect(discoveredVideos(null)).toEqual([])
  })
})

describe('videosForSelection', () => {
  const all = discoveredVideos(profile)
  it('returns only the chosen product’s own demonstration, never the other product’s', () => {
    const b = videosForSelection(all, 'Oak shelf')
    expect(b.own.map((v) => v.title)).toEqual(['Oak shelf demo'])
    expect(b.general.map((v) => v.title)).toEqual(['Meet us'])
    expect(videosForSelection(all, 'Walnut desk').own.map((v) => v.title)).toEqual(['Walnut desk demonstration'])
  })
  it('returns the chosen service’s footage and says so when a chosen item has none', () => {
    expect(videosForSelection(all, 'Furniture assembly').own.map((v) => v.title)).toEqual(['Assembly walkthrough'])
    const none = videosForSelection(all.filter((v) => v.product !== 'Oak shelf'), 'Oak shelf')
    expect(none.own).toEqual([]); expect(none.unavailableFor).toBe('Oak shelf')
    expect(none.general.every((v) => !v.product && !v.service)).toBe(true)
  })
  it('offers general footage when nothing is chosen', () => {
    const b = videosForSelection(all, '')
    expect(b.own).toEqual([]); expect(b.unavailableFor).toBeUndefined(); expect(b.general.map((v) => v.title)).toEqual(['Meet us'])
  })
})

describe('recommendVideo', () => {
  it('prefers the chosen item’s own importable demonstration', () => {
    expect(recommendVideo(profile, 'Oak shelf')).toMatchObject({ status: 'selected_item', video: { title: 'Oak shelf demo' } })
  })
  it('falls back to labelled business footage when the chosen item has no demonstration', () => {
    const r = recommendVideo({ ...profile, video_items: profile.video_items.filter((v: any) => v.product !== 'Oak shelf') }, 'Oak shelf')
    expect(r.status).toBe('general'); expect(r.video?.title).toBe('Meet us'); expect(r.reason).toMatch(/No demonstration of Oak shelf was published/)
  })
  it('reports missing, never an embed as footage, and never another product’s video', () => {
    const onlyEmbed = { video_items: [profile.video_items[2]], services: profile.services }
    const r = recommendVideo(onlyEmbed as any, 'Furniture assembly')
    expect(r.status).toBe('missing'); expect(r.video).toBeNull(); expect(r.reason).toMatch(/reference-only/)
    const otherOnly = { video_items: [profile.video_items[0]] }
    expect(recommendVideo(otherOnly as any, 'Oak shelf')).toMatchObject({ status: 'missing', video: null })
    expect(recommendVideo(null, 'x')).toMatchObject({ status: 'missing' })
  })
})

describe('videoFit', () => {
  it('compares the published shape to the video and says nothing when no size was published', () => {
    expect(videoFit({ width: 1920, height: 1080 }, 16 / 9)).toMatchObject({ fits: true })
    expect(videoFit({ width: 1920, height: 1080 }, 9 / 16)).toMatchObject({ fits: false })
    expect(videoFit({}, 1)).toMatchObject({ fits: null })
  })
})

describe('profile plumbing', () => {
  it('keeps video_items through sanitizing (needs a source page) and merges repeated discovery by address', () => {
    const s = sanitizeProfile({ video_items: [vid({ url: 'https://a.example/a.mp4' }), { url: 'https://a.example/nosource.mp4' }] })
    expect(s?.video_items).toHaveLength(1)
    const m = mergeProfiles({ video_items: [vid({ url: 'https://a.example/a.mp4', title: 'A' })] } as any, { video_items: [vid({ url: 'https://a.example/a.mp4', poster_url: 'https://a.example/p.jpg' }), vid({ url: 'https://a.example/b.mp4' })] } as any)
    expect(m?.video_items).toHaveLength(2)
    expect((m?.video_items as any[])[0]).toMatchObject({ title: 'A', poster_url: 'https://a.example/p.jpg' })
  })
})
