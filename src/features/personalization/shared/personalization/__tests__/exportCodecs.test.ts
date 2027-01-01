// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest'
import {
  CONTAINER_VIDEO_CODECS, TRANSPARENT_MP4_MESSAGE, chooseWebExportProfile, containerHoldsCodec, transparentBlocker, webRenderProfileLabel,
  type WebExportAudioSupport, type WebRenderCodecSupport,
} from '../finalOutput'
import {
  DEFAULT_EXPORT_PREFS, MAX_BITRATE_KBPS, MIN_BITRATE_KBPS, formatHoldsCodec, formatsForCodec, normalizeExportPrefs, resolveExportOptions,
} from '../exportPrefs'
import { MAX_EXPORT_BITRATE, MIN_EXPORT_BITRATE, chosenExportBitrate, describeExportSupport, exportPersonalizedVideo, resetActiveExport, validExportBitrate } from '../webExport'
import { makeInputProps, makeStubBlob } from './_webRendererHarness'

const mocks = vi.hoisted(() => ({ canRenderMediaOnWeb: vi.fn(), renderMediaOnWeb: vi.fn(), getEncodableVideoCodecs: vi.fn(), getEncodableAudioCodecs: vi.fn() }))
vi.mock('@remotion/web-renderer', async (importOriginal) => ({ ...(await importOriginal<Record<string, unknown>>()), canRenderMediaOnWeb: mocks.canRenderMediaOnWeb, renderMediaOnWeb: mocks.renderMediaOnWeb, getEncodableVideoCodecs: mocks.getEncodableVideoCodecs, getEncodableAudioCodecs: mocks.getEncodableAudioCodecs }))

/** What the Chromium used for the evidence run reported (docs/remotion-upgrade/evidence/codecs/capability-matrix.json): no HEVC encoder. */
const CHROMIUM: WebRenderCodecSupport = { h264: true, h265: false, vp9: true, vp8: true, av1: true }
const ALL: WebRenderCodecSupport = { h264: true, h265: true, vp9: true, vp8: true, av1: true }
const AUDIO: WebExportAudioSupport = { mp4: ['aac', 'opus'], webm: ['opus'], mkv: ['aac', 'opus'], mov: ['aac'] }

describe('container / codec table', () => {
  it('equals what the installed @remotion/web-renderer says each container can hold', async () => {
    const r = await vi.importActual<typeof import('@remotion/web-renderer')>('@remotion/web-renderer')
    for (const c of ['mp4', 'webm', 'mkv', 'mov'] as const) expect([...CONTAINER_VIDEO_CODECS[c]].sort()).toEqual([...r.getSupportedVideoCodecsForContainer(c)].sort())
  })
  it('knows which containers hold which codec', () => {
    expect(containerHoldsCodec('webm', 'h264')).toBe(false)
    expect(containerHoldsCodec('webm', 'av1')).toBe(true)
    expect(containerHoldsCodec('mkv', 'h265')).toBe(true)
    expect(formatsForCodec('h264')).toEqual(['mp4', 'mkv', 'mov'])
    expect(formatsForCodec('vp9')).toEqual(['mp4', 'webm', 'mkv', 'mov'])
  })
})

describe('chooseWebExportProfile with codec and container', () => {
  const plan = (o: Parameters<typeof chooseWebExportProfile>[0]) => chooseWebExportProfile(o)
  it('honours an AV1 request in WebM, MKV and MP4', () => {
    expect(plan({ video: CHROMIUM, audio: AUDIO, requestedVideoCodec: 'av1', requestedContainer: 'webm' }).profile).toMatchObject({ container: 'webm', videoCodec: 'av1', label: 'WebM (AV1)' })
    expect(plan({ video: CHROMIUM, audio: AUDIO, requestedVideoCodec: 'av1', requestedContainer: 'mkv' }).profile.container).toBe('mkv')
    expect(plan({ video: CHROMIUM, audio: AUDIO, requestedVideoCodec: 'av1' }).profile).toMatchObject({ container: 'mp4', videoCodec: 'av1' })
  })
  it('refuses HEVC with a compatibility message when the browser cannot encode it, never swapping codec silently', () => {
    const p = plan({ video: CHROMIUM, audio: AUDIO, requestedVideoCodec: 'h265', requestedContainer: 'mp4' })
    expect(p.error).toMatch(/cannot encode HEVC \(H\.265\).*no HEVC encoder.*Supported alternative: MP4 \(H\.264\)/)
    expect(p.errorReason).toBe('unsupported-codec')
  })
  it('produces HEVC where the browser reports it can (MP4 and MOV)', () => {
    expect(plan({ video: ALL, audio: AUDIO, requestedVideoCodec: 'h265', requestedContainer: 'mov' }).profile).toMatchObject({ container: 'mov', videoCodec: 'h265' })
    expect(plan({ video: ALL, audio: AUDIO, requestedVideoCodec: 'h265' }).profile.container).toBe('mp4')
  })
  it('rejects a codec the container cannot hold and names the containers that can', () => {
    const p = plan({ video: ALL, audio: AUDIO, requestedVideoCodec: 'h264', requestedContainer: 'webm' })
    expect(p.error).toMatch(/WebM cannot hold H\.264.*MP4, MKV, MOV/)
  })
  it('picks a default codec that fits a chosen container (MKV and MOV default to H.264, WebM to VP9)', () => {
    expect(plan({ video: CHROMIUM, audio: AUDIO, requestedContainer: 'mkv' }).profile).toMatchObject({ container: 'mkv', videoCodec: 'h264', label: 'MKV (H.264)' })
    expect(plan({ video: CHROMIUM, audio: AUDIO, requestedContainer: 'mov' }).profile.container).toBe('mov')
    expect(plan({ video: CHROMIUM, audio: AUDIO, requestedContainer: 'webm' }).profile).toMatchObject({ container: 'webm', videoCodec: 'vp9' })
    expect(plan({ video: { vp9: false, vp8: false, h264: true }, audio: AUDIO, requestedContainer: 'webm' }).error).toMatch(/cannot encode any video codec that WebM can hold/)
  })
  it('uses the audio codec of the CHOSEN container', () => {
    expect(plan({ video: CHROMIUM, audio: AUDIO, requestedContainer: 'mov' }).audioCodec).toBe('aac')
    expect(plan({ video: CHROMIUM, audio: AUDIO, requestedVideoCodec: 'av1', requestedContainer: 'webm' }).audioCodec).toBe('opus')
  })
  it('keeps the old default: H.264 in MP4, else VP9 in WebM', () => {
    expect(plan({ video: CHROMIUM, audio: AUDIO }).profile.label).toBe('MP4 (H.264)')
    expect(plan({ video: { vp9: true }, audio: AUDIO }).profile.label).toBe('WebM (VP9)')
    expect(webRenderProfileLabel('mkv', 'vp9')).toBe('MKV (VP9)')
  })
})

describe('transparent video', () => {
  it('allows VP9/VP8 in WebM or MKV only, and explains why MP4/H.264/HEVC cannot carry alpha', () => {
    expect(transparentBlocker('vp9', 'webm')).toBeNull()
    expect(transparentBlocker('vp8', 'mkv')).toBeNull()
    expect(transparentBlocker(null, null)).toBeNull()
    expect(transparentBlocker('h264', 'mp4')).toBe(TRANSPARENT_MP4_MESSAGE)
    expect(transparentBlocker('vp9', 'mp4')).toMatch(/^MP4 cannot hold a transparent picture/)
    expect(transparentBlocker('vp9', 'mov')).toMatch(/^MOV cannot hold a transparent picture/)
    expect(transparentBlocker('h265', null)).toMatch(/cannot carry a transparent picture/)
    expect(transparentBlocker('av1', 'webm')).toMatch(/AV1 cannot carry a transparent picture/)
    expect(TRANSPARENT_MP4_MESSAGE).toMatch(/H\.264 has no alpha channel/)
    expect(TRANSPARENT_MP4_MESSAGE).toMatch(/Choose WebM/)
  })
})

describe('export prefs: codec, container and exact bitrate', () => {
  const s = { width: 1920, height: 1080 }
  const base = DEFAULT_EXPORT_PREFS
  it('resolves each codec to its container and the engine options', () => {
    expect(resolveExportOptions({ ...base, codec: 'av1' }, s)).toEqual({ videoCodec: 'av1', container: 'mp4' })
    expect(resolveExportOptions({ ...base, format: 'webm', codec: 'av1' }, s)).toEqual({ videoCodec: 'av1', container: 'webm' })
    expect(resolveExportOptions({ ...base, format: 'mkv', codec: 'vp9' }, s)).toEqual({ videoCodec: 'vp9', container: 'mkv' })
    expect(resolveExportOptions({ ...base, format: 'mov' }, s)).toEqual({ videoCodec: 'h264', container: 'mov' })
    expect(resolveExportOptions({ ...base, codec: 'h265' }, s)).toEqual({ videoCodec: 'h265', container: 'mp4' })
    expect(resolveExportOptions({ ...base, codec: 'vp8' }, s)).toEqual({ videoCodec: 'vp8', container: 'webm' })
  })
  it('a numeric bitrate in kbps is sent in bits per second and beats the preset; no number keeps the preset', () => {
    expect(resolveExportOptions({ ...base, bitrateKbps: 4000, quality: 'low' }, s).videoBitrate).toBe(4_000_000)
    expect(resolveExportOptions({ ...base, bitrateKbps: 750 }, s).videoBitrate).toBe(750_000)
    expect(resolveExportOptions({ ...base, quality: 'low' }, s).videoBitrate).toBe('low')
    expect(resolveExportOptions(base, s).videoBitrate).toBeUndefined()
  })
  it('transparent works with Automatic, WebM and MKV and forces VP9 (or VP8); MP4, MOV and GIF ignore it', () => {
    const t = { ...base, transparent: true }
    expect(resolveExportOptions({ ...t, format: 'mkv' }, s)).toEqual({ transparent: true, videoCodec: 'vp9', container: 'mkv' })
    expect(resolveExportOptions({ ...t, codec: 'vp8' }, s)).toEqual({ transparent: true, videoCodec: 'vp8', container: 'webm' })
    expect(resolveExportOptions({ ...t, format: 'mov' }, s).transparent).toBeUndefined()
    expect(resolveExportOptions({ ...t, format: 'mp4' }, s).transparent).toBeUndefined()
  })
  it('GIF and WebP ignore codec and bitrate', () => {
    expect(resolveExportOptions({ ...base, format: 'gif', codec: 'av1', bitrateKbps: 900 }, s)).toEqual({ gif: true })
  })
  it('normalises stored values: unknown codec, out-of-range bitrate and a format that cannot hold the codec are dropped', () => {
    expect(normalizeExportPrefs({ codec: 'divx' }).codec).toBeUndefined()
    expect(normalizeExportPrefs({ codec: 'av1' }).codec).toBe('av1')
    expect(normalizeExportPrefs({ bitrateKbps: 4000 }).bitrateKbps).toBe(4000)
    expect(normalizeExportPrefs({ bitrateKbps: 10 }).bitrateKbps).toBeUndefined()
    expect(normalizeExportPrefs({ bitrateKbps: MAX_BITRATE_KBPS + 1 }).bitrateKbps).toBeUndefined()
    expect(normalizeExportPrefs({ bitrateKbps: 'fast' }).bitrateKbps).toBeUndefined()
    expect(normalizeExportPrefs({ format: 'webm', codec: 'h264' })).toMatchObject({ format: 'auto', codec: 'h264' })
    expect(normalizeExportPrefs({ format: 'mkv' }).format).toBe('mkv')
    // projects and prefs saved before these fields existed load unchanged
    expect(normalizeExportPrefs({ resolution: '720p', format: 'mp4', quality: 'low' })).toEqual({ resolution: '720p', format: 'mp4', quality: 'low' })
    expect(formatHoldsCodec('webm', 'h265')).toBe(false)
    expect(formatHoldsCodec('gif', 'h265')).toBe(true)
  })
  it('keeps the kbps limits equal to the engine limits', () => {
    expect(MIN_BITRATE_KBPS * 1000).toBe(MIN_EXPORT_BITRATE)
    expect(MAX_BITRATE_KBPS * 1000).toBe(MAX_EXPORT_BITRATE)
  })
})

describe('describeExportSupport', () => {
  it('reports each codec with a compatibility message for the ones this browser cannot encode', () => {
    const s = describeExportSupport(CHROMIUM)
    expect(s.codecs!.h264).toEqual({ ok: true, reason: null })
    expect(s.codecs!.av1.ok).toBe(true)
    expect(s.codecs!.h265.ok).toBe(false)
    expect(s.codecs!.h265.reason).toMatch(/cannot encode HEVC/)
    expect(s.mkv!.ok && s.mov!.ok).toBe(true)
  })
  it('MKV and MOV are unavailable when no codec they can hold is encodable', () => {
    const s = describeExportSupport({ h264: false, vp9: false, vp8: false, av1: false, h265: false })
    expect(s.mkv!.ok).toBe(false)
    expect(s.mov!.ok).toBe(false)
  })
})

describe('numeric video bitrate', () => {
  it('accepts whole bits per second in range and rejects the rest', () => {
    expect(validExportBitrate(4_000_000)).toBe(4_000_000)
    expect(validExportBitrate(MIN_EXPORT_BITRATE - 1)).toBeNull()
    expect(validExportBitrate(MAX_EXPORT_BITRATE + 1)).toBeNull()
    expect(validExportBitrate(Number.NaN)).toBeNull()
    expect(chosenExportBitrate('medium')).toBe('medium')
    expect(chosenExportBitrate('ultra')).toBeNull()
    expect(chosenExportBitrate(2_500_000)).toBe(2_500_000)
  })
})

describe('exportPersonalizedVideo with codec, container and bitrate (renderer mocked)', () => {
  beforeEach(() => {
    resetActiveExport(); vi.clearAllMocks()
    mocks.getEncodableVideoCodecs.mockImplementation(async (c: string) => (c === 'webm' ? ['vp8', 'vp9', 'av1'] : ['h264', 'vp8', 'vp9', 'av1']))
    mocks.getEncodableAudioCodecs.mockImplementation(async (c: string) => (c === 'webm' ? ['opus'] : ['aac', 'opus']))
    mocks.canRenderMediaOnWeb.mockResolvedValue({ canRender: true, issues: [] as unknown[] })
    mocks.renderMediaOnWeb.mockImplementation(async () => ({ getBlob: async () => makeStubBlob() }))
  })
  it('AV1 in MKV: reaches the renderer with its container, and the file gets the .mkv name and mime', async () => {
    const res = await exportPersonalizedVideo({ inputProps: makeInputProps(), videoCodec: 'av1', container: 'mkv' })
    expect(res).toMatchObject({ ok: true, extension: 'mkv', mimeType: 'video/x-matroska' })
    expect(mocks.renderMediaOnWeb.mock.calls[0][0]).toMatchObject({ container: 'mkv', videoCodec: 'av1' })
    expect(mocks.canRenderMediaOnWeb.mock.calls[0][0]).toMatchObject({ container: 'mkv', videoCodec: 'av1' })
  })
  it('MOV and AV1-in-WebM get their own extensions', async () => {
    expect(await exportPersonalizedVideo({ inputProps: makeInputProps(), container: 'mov' })).toMatchObject({ ok: true, extension: 'mov', mimeType: 'video/quicktime' })
    expect(await exportPersonalizedVideo({ inputProps: makeInputProps(), videoCodec: 'av1', container: 'webm' })).toMatchObject({ ok: true, extension: 'webm' })
  })
  it('HEVC is refused up front with the compatibility message, and nothing renders', async () => {
    const res = await exportPersonalizedVideo({ inputProps: makeInputProps(), videoCodec: 'h265', container: 'mp4' })
    expect(res).toMatchObject({ ok: false, reason: 'unsupported-codec' })
    expect((res as { error: string }).error).toMatch(/HEVC \(H\.265\)/)
    expect(mocks.renderMediaOnWeb).not.toHaveBeenCalled()
  })
  it('HEVC is rendered when the browser reports an HEVC encoder', async () => {
    mocks.getEncodableVideoCodecs.mockImplementation(async (c: string) => (c === 'webm' ? ['vp9'] : ['h264', 'h265']))
    const res = await exportPersonalizedVideo({ inputProps: makeInputProps(), videoCodec: 'h265', container: 'mp4' })
    expect(res).toMatchObject({ ok: true, extension: 'mp4' })
    expect(mocks.renderMediaOnWeb.mock.calls[0][0]).toMatchObject({ container: 'mp4', videoCodec: 'h265' })
  })
  it('a codec the container cannot hold is refused before rendering', async () => {
    const res = await exportPersonalizedVideo({ inputProps: makeInputProps(), videoCodec: 'h264', container: 'webm' })
    expect(res).toMatchObject({ ok: false, reason: 'unsupported-codec' })
    expect(mocks.renderMediaOnWeb).not.toHaveBeenCalled()
  })
  it('a numeric bitrate (bits per second) reaches the capability check and the renderer unchanged; out-of-range numbers are dropped', async () => {
    await exportPersonalizedVideo({ inputProps: makeInputProps(), videoBitrate: 3_500_000 })
    expect(mocks.renderMediaOnWeb.mock.calls[0][0].videoBitrate).toBe(3_500_000)
    expect(mocks.canRenderMediaOnWeb.mock.calls[0][0].videoBitrate).toBe(3_500_000)
    mocks.renderMediaOnWeb.mockClear()
    await exportPersonalizedVideo({ inputProps: makeInputProps(), videoBitrate: 12 })
    expect(mocks.renderMediaOnWeb.mock.calls[0][0].videoBitrate).toBeUndefined()
  })
  it('transparent MP4 / H.264 is refused with the reason; transparent MKV (VP9) is allowed', async () => {
    const bad = await exportPersonalizedVideo({ inputProps: makeInputProps(), transparent: true, videoCodec: 'h264', container: 'mp4' })
    expect(bad).toMatchObject({ ok: false, reason: 'unsupported-codec' })
    expect((bad as { error: string }).error).toBe(TRANSPARENT_MP4_MESSAGE)
    expect(mocks.renderMediaOnWeb).not.toHaveBeenCalled()
    const ok = await exportPersonalizedVideo({ inputProps: makeInputProps(), transparent: true, container: 'mkv' })
    expect(ok).toMatchObject({ ok: true, extension: 'mkv' })
    expect(mocks.renderMediaOnWeb.mock.calls[0][0]).toMatchObject({ container: 'mkv', videoCodec: 'vp9', transparent: true })
  })
})
