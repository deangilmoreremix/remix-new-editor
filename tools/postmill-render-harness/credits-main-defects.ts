/** QA: renders ONE short MP4 through the real exportPersonalizedVideo with provenance on the footage URL, to check the credits description lands in the file. */
import { applyLayoutPreset, createDefaultPreviewSettings } from '../../src/features/personalization/shared/personalization/preview/presets'
import { exportPersonalizedVideo } from '../../src/features/personalization/shared/personalization/webExport'
import type { PreviewInputProps } from '../../src/features/personalization/shared/personalization/preview/types'

const w = window as unknown as Record<string, unknown>
function toB64(buf: ArrayBuffer): string { let s = ''; const b = new Uint8Array(buf); for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s) }
w.__credits = {
  async run(o: { masterUrl: string; withProvenance: boolean }) {
    const settings = { ...applyLayoutPreset(createDefaultPreviewSettings({ aspectRatio: '16:9', durationInFrames: 60 }), 'product-showcase'),
      ...(o.withProvenance ? { assetProvenance: { [o.masterUrl]: { provider: 'openverse:jamendo', assetId: 'qa-1', creator: 'QA Creator', license: 'by 4.0', creditLine: '"QA Song" by QA Creator, CC BY 4.0', sourceUrl: 'https://openverse.org/audio/qa-1', importedAt: new Date().toISOString() } } } : {}) }
    const input: PreviewInputProps = { videoUrl: o.masterUrl, posterUrl: null, isImageSource: false, settings, audioUrl: null,
      brand: { businessName: 'Credit Check', headline: 'Credit Check', offer: '', cta: 'Go', phone: '', website: '', logoUrl: null, productUrl: null, serviceUrl: null } }
    const r = await exportPersonalizedVideo({ inputProps: input })
    if (!r.ok) throw new Error(r.error)
    return toB64(await r.blob.arrayBuffer())
  },
}
document.getElementById('log')!.textContent = 'ready'
