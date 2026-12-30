import { describe, it, expect, vi, beforeEach } from 'vitest'
import { memoryBlobStore } from '../localAI/batch/speechBatch'
import { overlayVideoProcessor, resetBrandFontCache } from '../localAI/batch/overlayVideoBatch'
import { profileFromLead } from '../registry/variableRegistry'
import { createDefaultPreviewSettings } from '../preview/presets'
import { resetExportPrefs, setExportPrefs } from '../exportPrefs'
import type { PreviewInputProps } from '../preview/types'

const calls: Array<Record<string, unknown>> = []
vi.mock('../webExport', async (orig) => ({
  ...(await orig<typeof import('../webExport')>()),
  exportPersonalizedVideo: vi.fn(async (o: Record<string, unknown>) => { calls.push(o); return { ok: true, blob: new Blob(['x'], { type: 'video/webm' }), mimeType: 'video/webm', extension: 'webm' } }),
}))

const template = (): PreviewInputProps => ({ videoUrl: null, posterUrl: null, isImageSource: false, audioUrl: null, settings: createDefaultPreviewSettings({ showEndCard: false }), brand: { businessName: '', headline: 'Hi', offer: '', cta: '', phone: '', website: '' } } as unknown as PreviewInputProps)

beforeEach(() => { calls.length = 0; resetBrandFontCache(); resetExportPrefs() })

describe('batch renders follow the export settings', () => {
  it('passes scale, codec and quality of the export settings to every batch render (not only GIF/WebP)', async () => {
    setExportPrefs({ resolution: '720p', format: 'webm', quality: 'low' })
    const proc = overlayVideoProcessor({ template: template(), batchId: 'b', blobs: memoryBlobStore() as never })
    const ctl = new AbortController()
    await proc({ id: 'a', profile: profileFromLead({ businessName: 'Acme' }) } as never, { signal: ctl.signal, onProgress: () => {} } as never)
    expect(calls).toHaveLength(1)
    expect(calls[0].scale).toBeCloseTo(720 / 1080, 5)
    expect(calls[0].videoCodec).toBe('vp9')
    expect(calls[0].videoBitrate).toBe('low')
  })
  it('keeps the defaults untouched when nothing was chosen', async () => {
    const proc = overlayVideoProcessor({ template: template(), batchId: 'b', blobs: memoryBlobStore() as never })
    await proc({ id: 'a', profile: profileFromLead({ businessName: 'Acme' }) } as never, { signal: new AbortController().signal, onProgress: () => {} } as never)
    expect(calls[0].scale).toBeUndefined(); expect(calls[0].videoCodec).toBeUndefined(); expect(calls[0].videoBitrate).toBeUndefined()
  })
})
