import { describe, expect, it, vi } from 'vitest'
import { describeEnvironmentIssues, detectBrowser, hasEnvironmentIssue } from '../browserCompat'

const UA = {
  chrome: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36',
  headless: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/158.0.0.0 Safari/537.36',
  edge: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36 Edg/130.0.0.0',
  firefox: 'Mozilla/5.0 (X11; Linux x86_64; rv:162.0) Gecko/20100101 Firefox/162.0',
  safari: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15',
  webkitgtk: 'Mozilla/5.0 (X11; Ubuntu; Linux x86_64) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/60.5 Safari/605.1.15',
  iosChrome: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/126.0.0.0 Mobile/15E148 Safari/604.1',
}

describe('detectBrowser', () => {
  it('tells Chrome, Edge, Firefox and Safari apart (Chrome and Edge also say "Safari")', () => {
    expect(detectBrowser(UA.chrome).family).toBe('chrome')
    expect(detectBrowser(UA.headless).family).toBe('chrome')
    expect(detectBrowser(UA.edge).family).toBe('edge')
    expect(detectBrowser(UA.firefox)).toMatchObject({ family: 'firefox', webkit: false })
    expect(detectBrowser(UA.safari)).toMatchObject({ family: 'safari', name: 'Safari', webkit: true })
    expect(detectBrowser(UA.webkitgtk)).toMatchObject({ family: 'safari', webkit: true })
    expect(detectBrowser(UA.iosChrome)).toMatchObject({ family: 'safari', webkit: true })
  })
  it('does not guess for an unknown or empty user agent', () => {
    expect(detectBrowser('').family).toBe('other')
    expect(detectBrowser(undefined).family).toBe('other')
    expect(detectBrowser('curl/8.0').family).toBe('other')
  })
})

describe('describeEnvironmentIssues', () => {
  it('names the browser and says nothing is rendered on a server for a WebGL problem', () => {
    const m = describeEnvironmentIssues([{ type: 'webgl-unsupported' }], detectBrowser(UA.safari))!
    expect(m).toMatch(/^Safari cannot export video in the page/)
    expect(m).toMatch(/OffscreenCanvas/)
    expect(m).toMatch(/not rendered on a server/)
    expect(m).toMatch(/Chrome or Edge/)
  })
  it('says what to check in Firefox', () => {
    const m = describeEnvironmentIssues([{ type: 'webgl-unsupported' }], detectBrowser(UA.firefox))!
    expect(m).toMatch(/^Firefox cannot export/)
    expect(m).toMatch(/hardware acceleration/)
  })
  it('reports a missing WebCodecs encoder before WebGL', () => {
    const m = describeEnvironmentIssues([{ type: 'webgl-unsupported' }, { type: 'webcodecs-unavailable' }], detectBrowser(UA.safari))!
    expect(m).toMatch(/WebCodecs/)
  })
  it('is null for codec-only problems (those keep their own message)', () => {
    expect(describeEnvironmentIssues([{ type: 'video-codec-unsupported' }], detectBrowser(UA.chrome))).toBeNull()
    expect(hasEnvironmentIssue([{ type: 'video-codec-unsupported' }])).toBe(false)
    expect(hasEnvironmentIssue([{ type: 'webgl-unsupported' }])).toBe(true)
  })
})

describe('probeWebExportSupport with a renderer that has encoders but no WebGL', () => {
  it('turns both formats off with the browser message instead of showing them as available', async () => {
    vi.resetModules()
    vi.doMock('@remotion/web-renderer', () => ({
      getEncodableVideoCodecs: async (c: string) => (c === 'mp4' ? ['h264'] : ['vp9', 'vp8']),
      getEncodableAudioCodecs: async () => ['aac', 'opus'],
      canRenderMediaOnWeb: async () => ({ canRender: false, issues: [{ type: 'webgl-unsupported', severity: 'error', message: 'WebGL is not supported. 3D CSS transforms will fail.' }] }),
    }))
    const { probeWebExportSupport } = await import('../webExport')
    const s = await probeWebExportSupport({ userAgent: UA.webkitgtk })
    expect(s.mp4.ok).toBe(false)
    expect(s.webm.ok).toBe(false)
    expect(s.mp4.reason).toMatch(/^Safari cannot export video in the page/)
    expect(s.environment?.issues).toEqual(['webgl-unsupported'])
    vi.doUnmock('@remotion/web-renderer')
  })
  it('keeps both formats available when the renderer reports no environment issue', async () => {
    vi.resetModules()
    vi.doMock('@remotion/web-renderer', () => ({
      getEncodableVideoCodecs: async (c: string) => (c === 'mp4' ? ['h264'] : ['vp9']),
      getEncodableAudioCodecs: async () => ['aac'],
      canRenderMediaOnWeb: async () => ({ canRender: true, issues: [] }),
    }))
    const { probeWebExportSupport } = await import('../webExport')
    const s = await probeWebExportSupport({ userAgent: UA.firefox })
    expect(s.mp4.ok && s.webm.ok).toBe(true)
    expect(s.environment).toBeUndefined()
    vi.doUnmock('@remotion/web-renderer')
  })
  it('does not call the renderer check when no encoder exists (the codec message stands)', async () => {
    vi.resetModules()
    const can = vi.fn()
    vi.doMock('@remotion/web-renderer', () => ({ getEncodableVideoCodecs: async () => [], getEncodableAudioCodecs: async () => [], canRenderMediaOnWeb: can }))
    const { probeWebExportSupport } = await import('../webExport')
    const s = await probeWebExportSupport({ userAgent: UA.safari })
    expect(s.mp4.ok || s.webm.ok).toBe(false)
    expect(can).not.toHaveBeenCalled()
    vi.doUnmock('@remotion/web-renderer')
  })
})
