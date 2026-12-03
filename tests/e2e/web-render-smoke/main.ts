// Harness page for the web-render smoke test: runs the personalization modal's REAL export function.
import { exportPersonalizedVideo } from '../../../src/features/personalization/shared/personalization/webExport'
import {
  createDefaultPreviewSettings,
  getCompositionDimensions,
} from '../../../src/features/personalization/shared/personalization/preview/presets'

type Aspect = '16:9' | '9:16' | '1:1' | '4:5'

;(window as unknown as { runExport: (a: Aspect, videoUrl: string, videoCodec?: 'h264' | 'vp9' | 'vp8' | null) => Promise<unknown> }).runExport = async (aspectRatio, videoUrl, videoCodec = null) => {
  const settings = createDefaultPreviewSettings({
    durationInFrames: 60,
    aspectRatio,
    ...getCompositionDimensions(aspectRatio),
  } as never)
  const res = await exportPersonalizedVideo({
    videoCodec,
    inputProps: {
      videoUrl,
      posterUrl: null,
      isImageSource: false,
      audioUrl: null,
      settings,
      brand: {
        businessName: 'Acme Roofing', headline: 'Roofing done right', offer: '20% off', cta: 'Call today',
        phone: '555-0100', website: 'acme.example', logoUrl: null, productUrl: null, serviceUrl: null,
      },
    } as never,
  })
  if (!res.ok) return { ok: false, reason: res.reason, error: res.error }
  const buf = new Uint8Array(await res.blob.arrayBuffer())
  let s = ''
  for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000))
  return { ok: true, mime: res.mimeType, extension: res.extension, b64: btoa(s) }
}
