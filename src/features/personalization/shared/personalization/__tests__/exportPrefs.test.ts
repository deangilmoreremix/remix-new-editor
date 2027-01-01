import { beforeEach, describe, expect, it } from 'vitest'
import { DEFAULT_EXPORT_PREFS, exportOutputSize, getExportPrefs, normalizeExportPrefs, resetExportPrefs, resolveExportOptions, scaleForResolution, setExportPrefs, subscribeExportPrefs } from '../exportPrefs'
import { WEB_EXPORT_QUALITIES, describeExportSupport, exportScaleForResolution } from '../webExport'

describe('exportPrefs', () => {
  beforeEach(() => { localStorage.clear(); resetExportPrefs() })
  it('defaults mean "exactly what the product did before": no scale, no forced codec, no bitrate', () => {
    expect(resolveExportOptions(DEFAULT_EXPORT_PREFS, { width: 1920, height: 1080 })).toEqual({})
  })
  it('720p/1080p use the exact fraction on the SHORT side, never enlarge, and give even sizes', () => {
    const wide = { width: 1920, height: 1080 }
    expect(resolveExportOptions({ ...DEFAULT_EXPORT_PREFS, resolution: '720p' }, wide).scale).toBeCloseTo(2 / 3, 10)
    expect(exportOutputSize({ ...DEFAULT_EXPORT_PREFS, resolution: '720p' }, wide)).toEqual({ width: 1280, height: 720 })
    expect(exportOutputSize({ ...DEFAULT_EXPORT_PREFS, resolution: '720p' }, { width: 1080, height: 1920 })).toEqual({ width: 720, height: 1280 })
    expect(resolveExportOptions({ ...DEFAULT_EXPORT_PREFS, resolution: '1080p' }, wide)).toEqual({})
    expect(resolveExportOptions({ ...DEFAULT_EXPORT_PREFS, resolution: '1080p' }, { width: 1280, height: 720 })).toEqual({}) // never enlarged
    expect(exportOutputSize({ ...DEFAULT_EXPORT_PREFS, resolution: '720p' }, { width: 1080, height: 1080 })).toEqual({ width: 720, height: 720 })
  })
  it('format and quality map to the codec and the renderer preset', () => {
    expect(resolveExportOptions({ ...DEFAULT_EXPORT_PREFS, format: 'mp4' }, { width: 1920, height: 1080 }).videoCodec).toBe('h264')
    expect(resolveExportOptions({ ...DEFAULT_EXPORT_PREFS, format: 'webm' }, { width: 1920, height: 1080 }).videoCodec).toBe('vp9')
    expect(resolveExportOptions({ ...DEFAULT_EXPORT_PREFS, quality: 'low' }, { width: 1920, height: 1080 }).videoBitrate).toBe('low')
  })
  it('stays in step with webExport (lazy module, so the rules are mirrored, not imported)', () => {
    for (const s of [{ width: 1920, height: 1080 }, { width: 1080, height: 1920 }, { width: 1080, height: 1350 }, { width: 2520, height: 1080 }]) {
      for (const r of ['720p', '1080p'] as const) expect(scaleForResolution(s, r)).toBe(exportScaleForResolution(s, r))
    }
    expect(normalizeExportPrefs({ quality: 'very-high' }).quality).toBe('very-high')
    for (const q of WEB_EXPORT_QUALITIES) expect(normalizeExportPrefs({ quality: q }).quality).toBe(q)
  })
  it('normalizes garbage and persists choices', () => {
    expect(normalizeExportPrefs({ resolution: '8k', format: 'avi', quality: 3 })).toEqual(DEFAULT_EXPORT_PREFS)
    expect(normalizeExportPrefs(null)).toEqual(DEFAULT_EXPORT_PREFS)
    let n = 0
    const off = subscribeExportPrefs(() => { n++ })
    setExportPrefs({ resolution: '720p', format: 'webm' })
    expect(getExportPrefs()).toMatchObject({ resolution: '720p', format: 'webm' })
    expect(JSON.parse(localStorage.getItem('smartvideo.exportPrefs.v1')!)).toMatchObject({ resolution: '720p' })
    expect(n).toBe(1)
    off()
  })
})

describe('describeExportSupport (capability messages)', () => {
  it('names the alternative when one format is unavailable and the browser problem when none is', () => {
    expect(describeExportSupport({ h264: true, vp9: true })).toMatchObject({ mp4: { ok: true, codec: 'h264' }, webm: { ok: true, codec: 'vp9' } })
    expect(describeExportSupport({ vp8: true }).webm).toMatchObject({ ok: true, codec: 'vp8' })
    const noH264 = describeExportSupport({ vp9: true })
    expect(noH264.mp4.ok).toBe(false)
    expect(noH264.mp4.reason).toMatch(/WebM is available instead/)
    const noWebm = describeExportSupport({ h264: true })
    expect(noWebm.webm.reason).toMatch(/MP4 is available instead/)
    const none = describeExportSupport({})
    expect(none.mp4.ok || none.webm.ok).toBe(false)
    expect(none.mp4.reason).toMatch(/cannot encode video/)
  })
})

describe('animated GIF format', () => {
  it('is accepted, resolves to the gif path and caps the width', async () => {
    const m = await import('../exportPrefs')
    const n = m.normalizeExportPrefs({ ...m.DEFAULT_EXPORT_PREFS, format: 'gif' } as never)
    expect(n.format).toBe('gif')
    expect(m.resolveExportOptions(n, { width: 1920, height: 1080 } as never)).toMatchObject({ gif: true })
    expect(m.exportOutputSize(n, { width: 1920, height: 1080 })?.width).toBe(m.GIF_MAX_WIDTH)
  })
})

describe('animated WebP format', () => {
  it('is accepted (old stored values still load), resolves to the webp path and caps the width', async () => {
    const m = await import('../exportPrefs')
    const n = m.normalizeExportPrefs({ ...m.DEFAULT_EXPORT_PREFS, format: 'webp' } as never)
    expect(n.format).toBe('webp')
    expect(m.resolveExportOptions(n, { width: 1920, height: 1080 } as never)).toMatchObject({ webp: true })
    expect(m.exportOutputSize(n, { width: 1920, height: 1080 })?.width).toBe(m.GIF_MAX_WIDTH)
    expect(m.normalizeExportPrefs({ format: 'bogus' } as never).format).toBe('auto')
  })
})

describe('transparent output', () => {
  it('is off by default and only kept when true', () => {
    expect(normalizeExportPrefs({}).transparent).toBeUndefined()
    expect(normalizeExportPrefs({ transparent: 'yes' }).transparent).toBeUndefined()
    expect(normalizeExportPrefs({ transparent: true }).transparent).toBe(true)
  })
  it('asks for VP9 + alpha with Automatic and WebM, and is ignored for MP4, GIF and WebP', () => {
    const base = { resolution: 'source' as const, quality: 'default' as const, transparent: true }
    const s = { width: 1920, height: 1080 }
    expect(resolveExportOptions({ ...base, format: 'auto' }, s)).toEqual({ transparent: true, videoCodec: 'vp9', container: 'webm' })
    expect(resolveExportOptions({ ...base, format: 'webm' }, s)).toEqual({ transparent: true, videoCodec: 'vp9', container: 'webm' })
    expect(resolveExportOptions({ ...base, format: 'mp4' }, s)).toEqual({ videoCodec: 'h264', container: 'mp4' })
    expect(resolveExportOptions({ ...base, format: 'gif' }, s)).toEqual({ gif: true })
    expect(resolveExportOptions({ ...base, format: 'webp' }, s)).toEqual({ webp: true })
  })
})
