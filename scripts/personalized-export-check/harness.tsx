// Built by scripts/check-personalized-export.mjs. Runs the app's real export (exportPersonalizedVideo, Remotion web renderer) on a small personalized composition.
import { exportPersonalizedVideo } from '@ohb/shared/personalization/webExport'
import { createDefaultPreviewSettings } from '@ohb/shared/personalization/preview/presets'
const abs = (p: string) => new URL(p, location.href).href
;(window as any).run = async (opts: { font?: string; weight?: number }) => {
  const settings = createDefaultPreviewSettings({ durationInFrames: 90, showEndCard: false, audio: { url: abs('/speech.wav'), name: 'Personalized speech' } as any, brandColors: { primary: '#0b6e4f', accent: '#f2b705', text: '#ffffff', backgroundDim: 0.35 }, brandFonts: opts.font ? { heading: 'brand:' + opts.font, body: 'brand:' + opts.font, headingWeight: opts.weight ?? 700 } : undefined })
  const t0 = performance.now()
  const r = await exportPersonalizedVideo({ inputProps: { videoUrl: abs('/src.mp4'), posterUrl: null, isImageSource: false, settings, brand: { businessName: 'Bright Smile Dental', headline: 'Gentle care for the whole family', offer: 'Free first check-up', cta: 'Book online today', phone: '(555) 010-2030', website: 'brightsmile.example', logoUrl: abs('/logo.png'), productUrl: abs('/product.jpg'), serviceUrl: null }, audioUrl: abs('/speech.wav') } as any })
  if (!r.ok) return { ok: false, error: r.error, reason: r.reason }
  const buf = new Uint8Array(await r.blob.arrayBuffer()); let s = ''
  for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000) as any)
  return { ok: true, mime: r.mimeType, warning: r.warning, bytes: buf.length, ms: Math.round(performance.now() - t0), b64: btoa(s) }
}
;(window as any).ready = true
