/** Runs the product's own on-device background removal (removeAssetBackground -> worker -> @bg0/browser, BiRefNet from huggingface.co) on a given image URL and returns the PNG plus measured alpha. */
import { removeAssetBackground } from '../../../src/features/personalization/shared/personalization/backgroundRemoval/backgroundRemovalClient'
const w = window as unknown as Record<string, unknown>
w.__removeBg = async (url: string, quality: 'fast' | 'quality' = 'fast') => {
  const blob = await (await fetch(url)).blob()
  const progress: unknown[] = []
  const t0 = performance.now()
  const out = await removeAssetBackground(blob, { quality, onProgress: (p) => { if (progress.length < 40) progress.push({ stage: p.stage, progress: +p.progress.toFixed(2), t: Math.round(performance.now() - t0) }) } })
  const buf = new Uint8Array(await out.blob.arrayBuffer())
  let bin = ''; for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000))
  // Keep the blob URL alive so the composition can draw it.
  w.__lastCutoutUrl = URL.createObjectURL(out.blob)
  return { width: out.width, height: out.height, provider: out.provider, quality: out.quality, durationMs: out.durationMs, wallMs: Math.round(performance.now() - t0), png: btoa(bin), progress }
}
w.__ready = true
