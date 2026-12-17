import { describe, expect, it } from 'vitest'
import { CLIP_MODE_LABEL, CLIP_OVER_Z_INDEX, MAX_CLIPS, clipGroup, clipZIndex, clipBox, clipDefaults, clipFrames, clipProblems, clipRole, forgetClipBlob, newClip, normalizeClips, registerClipBlob, type PreviewClip } from '../preview/clipLayers'
import { normalizePreviewSettings } from '../preview/presets'
import { checkDecoding } from '../videoImport'

const make = (o: Partial<PreviewClip> = {}): PreviewClip => ({
  id: 'c1', url: '', mediaUrl: 'https://shop.example/m/tour.mp4', title: 'Shop tour', mode: 'pip', startSec: 1, durationSec: 4, trimStartSec: 0, corner: 'bottom-right', sizePct: 30, volume: 0, ...o,
})

describe('where each footage role sits', () => {
  it('a cut-in covers the whole frame and has no frame or radius', () => {
    expect(clipBox(make({ mode: 'broll' }), 1920, 1080)).toEqual({ left: 0, top: 0, width: 1920, height: 1080, fullFrame: true, radius: 0 })
  })
  it('a picture-in-picture inset sits in its corner, inside the margin, in 16:9', () => {
    const b = clipBox(make({ corner: 'bottom-right', sizePct: 30 }), 1920, 1080)
    expect(b.width).toBe(576); expect(b.height).toBe(324)
    expect(b.left + b.width).toBeLessThan(1920); expect(b.top + b.height).toBeLessThan(1080)
    expect(1920 - (b.left + b.width)).toBe(1080 - (b.top + b.height))         // the same margin on both sides of the corner
    expect(clipBox(make({ corner: 'top-left' }), 1920, 1080)).toMatchObject({ left: 49, top: 49 })
  })
  it('a window is centred', () => {
    const b = clipBox(make({ mode: 'window', corner: 'center', sizePct: 62 }), 1920, 1080)
    expect(Math.abs(b.left * 2 + b.width - 1920)).toBeLessThanOrEqual(1); expect(Math.abs(b.top * 2 + b.height - 1080)).toBeLessThanOrEqual(1)
  })
  it('every corner of every frame shape keeps the box inside the frame', () => {
    for (const [w, h] of [[1920, 1080], [1080, 1920], [1080, 1080], [1080, 1350]] as const) {
      for (const corner of ['bottom-right', 'bottom-left', 'top-right', 'top-left', 'center'] as const) {
        for (const sizePct of [12, 30, 62, 100]) {
          const b = clipBox(make({ corner, sizePct }), w, h)
          expect(b.left).toBeGreaterThanOrEqual(0); expect(b.top).toBeGreaterThanOrEqual(0)
          expect(b.left + b.width).toBeLessThanOrEqual(w); expect(b.top + b.height).toBeLessThanOrEqual(h)
        }
      }
    }
  })
  it('roles: a cut-in replaces the frame, the others float over it', () => {
    expect(clipRole({ mode: 'broll' })).toBe('full-frame-replacement')
    expect(clipRole({ mode: 'pip' })).toBe('picture-in-picture'); expect(clipRole({ mode: 'window' })).toBe('picture-in-picture')
    expect(Object.keys(CLIP_MODE_LABEL)).toEqual(['pip', 'window', 'broll'])
  })
})

describe('stacking', () => {
  it('a cut-in sits behind every layer, an inset floats over them all and under the captions (9000) and end card (10000)', () => {
    expect(clipGroup({ mode: 'broll' })).toBe('behind'); expect(clipGroup({ mode: 'pip' })).toBe('over'); expect(clipGroup({ mode: 'window' })).toBe('over')
    expect(clipZIndex({ mode: 'broll' }, 0)).toBeUndefined()                                               // painted in drawing order, as the export does
    expect(CLIP_OVER_Z_INDEX).toBeGreaterThan(6599); expect(CLIP_OVER_Z_INDEX + MAX_CLIPS).toBeLessThan(9000)
    expect(clipZIndex({ mode: 'pip' }, 2)).toBe(CLIP_OVER_Z_INDEX + 2)
  })
})

describe('timing', () => {
  it('turns seconds into frames and keeps the clip inside the video', () => {
    expect(clipFrames({ startSec: 2, durationSec: 4 }, 30)).toEqual({ from: 60, duration: 120 })
    expect(clipFrames({ startSec: 8, durationSec: 4 }, 30, 300)).toEqual({ from: 240, duration: 60 })      // cut short at the end of the video
    expect(clipFrames({ startSec: 0, durationSec: 0.01 }, 30).duration).toBe(1)
  })
  it('a new clip is never longer than the clip itself or the video, and starts inside the video', () => {
    const c = newClip({ id: 'x', mediaUrl: 'https://a.example/v.mp4', url: 'blob:https://app/1', title: 'T', mode: 'broll', aspect: 16 / 9, videoSeconds: 3, clipSeconds: 2 })
    expect(c.startSec).toBeLessThan(3); expect(c.durationSec).toBeLessThanOrEqual(2); expect(c.startSec + c.durationSec).toBeLessThanOrEqual(3)
    expect(c.volume).toBe(0)                                                                                 // the clip's own sound is off until the customer turns it up
  })
  it('defaults suit the frame: a portrait frame gets a larger inset', () => {
    expect(clipDefaults('pip', 9 / 16).sizePct).toBeGreaterThan(clipDefaults('pip', 16 / 9).sizePct)
    expect(clipDefaults('broll', null).sizePct).toBe(100)
  })
  it('says in plain words what would stop a clip showing', () => {
    expect(clipProblems(make({ url: 'blob:x' }), 10)).toEqual([])
    expect(clipProblems(make({ url: 'blob:x', startSec: 12 }), 10)).toEqual(['It starts after your video ends.'])
    expect(clipProblems(make({ url: 'blob:x', startSec: 8, durationSec: 4 }), 10)[0]).toMatch(/cut short/)
    expect(clipProblems(make({ url: '' }), 10)[0]).toMatch(/not loaded in this tab/)
  })
})

describe('saved footage settings', () => {
  it('a file brought in during this session is kept; one saved by an earlier session is blanked and asks to be brought in again', () => {
    registerClipBlob('blob:https://app/live')
    const [live, stale] = normalizeClips([make({ id: 'a', url: 'blob:https://app/live' }), make({ id: 'b', url: 'blob:https://app/old' })])!
    expect(live.url).toBe('blob:https://app/live')
    expect(stale.url).toBe(''); expect(stale.mediaUrl).toBe('https://shop.example/m/tour.mp4')       // the website address is what brings it back
    forgetClipBlob('blob:https://app/live')
    expect(normalizeClips([make({ url: 'blob:https://app/live' })])![0].url).toBe('')
  })
  it('drops what cannot be brought back, clamps numbers, de-duplicates ids and caps the list', () => {
    expect(normalizeClips('x')).toBeUndefined()
    expect(normalizeClips([null, 5, { mediaUrl: 'http://insecure.example/v.mp4' }, { url: 'javascript:alert(1)' }, make({ mediaUrl: '' })])).toBeUndefined()
    const [c] = normalizeClips([make({ startSec: -5, durationSec: 99999, sizePct: 500, volume: 9, corner: 'nowhere' as never, mode: 'spin' as never })])!
    expect(c).toMatchObject({ startSec: 0, durationSec: 600, sizePct: 100, volume: 1, corner: 'bottom-right', mode: 'pip' })
    expect(new Set(normalizeClips([make({ id: 'd' }), make({ id: 'd' }), make({ id: 'd' })])!.map((x) => x.id)).size).toBe(3)
    expect(normalizeClips(Array.from({ length: 20 }, (_, i) => make({ id: `c${i}` })))!).toHaveLength(MAX_CLIPS)
  })
  it('goes through the saved preview settings and comes back the same, without a dead file address', () => {
    const s = normalizePreviewSettings({ clips: [make({ url: 'blob:https://app/gone', mode: 'window', corner: 'center', sizePct: 62, volume: 0.4 })] })
    expect(s.clips).toHaveLength(1)
    expect(s.clips![0]).toMatchObject({ mode: 'window', sizePct: 62, volume: 0.4, url: '', mediaUrl: 'https://shop.example/m/tour.mp4' })
    expect(normalizePreviewSettings({}).clips).toBeUndefined()
  })
})

describe('Media Capabilities check', () => {
  const caps = (info: { supported: boolean; smooth: boolean }) => ({ decodingInfo: async () => ({ ...info, powerEfficient: true }) }) as never
  it('says nothing when the browser says it is fine', async () => {
    expect(await checkDecoding('https://a.example/v.mp4', { width: 1920, height: 1080 }, { capabilities: caps({ supported: true, smooth: true }) })).toEqual({ supported: true, smooth: true, message: '' })
  })
  it('warns about uneven preview, and says the export is not affected', async () => {
    const r = await checkDecoding('https://a.example/v.mp4', { width: 3840, height: 2160 }, { capabilities: caps({ supported: true, smooth: false }) })
    expect(r).toMatchObject({ supported: true, smooth: false }); expect(r.message).toMatch(/3840×2160.*unevenly.*exported file is not affected/)
  })
  it('explains a video the browser cannot decode', async () => {
    const r = await checkDecoding('https://a.example/v.webm', { width: 7680, height: 4320 }, { capabilities: caps({ supported: false, smooth: false }) })
    expect(r.supported).toBe(false); expect(r.message).toMatch(/cannot decode/)
  })
  it('claims nothing without the API, without a size, or when the API throws', async () => {
    expect(await checkDecoding('https://a.example/v.mp4', { width: 1920, height: 1080 }, { capabilities: null })).toEqual({ supported: null, smooth: null, message: '' })
    expect(await checkDecoding('https://a.example/v.mp4', {}, { capabilities: caps({ supported: true, smooth: true }) })).toEqual({ supported: null, smooth: null, message: '' })
    expect(await checkDecoding('https://a.example/v.mp4', { width: 1, height: 1 }, { capabilities: { decodingInfo: async () => { throw new Error('nope') } } as never })).toMatchObject({ supported: null })
  })
})
