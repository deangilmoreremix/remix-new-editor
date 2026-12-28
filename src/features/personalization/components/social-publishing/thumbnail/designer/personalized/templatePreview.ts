/** A small picture of a design, drawn with the same renderer as every export, to show on its template card. */
import type { DesignProject } from '../model'
import { loadImage } from '../designerAssets'
import { exportProject } from '../exportImage'
import type { RenderAssets } from '../render'

const PREVIEW_MAX_BYTES = 90_000

export async function makeTemplatePreview(p: DesignProject, width = 320): Promise<string | undefined> {
  const srcs = new Set<string>()
  for (const l of p.layers) if (l.kind === 'image' && l.src && !l.hidden) srcs.add(l.src)
  if (p.background.imageSrc) srcs.add(p.background.imageSrc)
  const assets: RenderAssets = {}
  await Promise.all([...srcs].map(async (u) => { try { assets[u] = await loadImage(u) } catch { /* a picture that no longer loads is drawn as missing, as in the editor */ } }))
  try {
    const out = await exportProject(p, assets, { format: 'image/jpeg', maxBytes: PREVIEW_MAX_BYTES, width })
    return out.dataUrl.startsWith('data:image/jpeg;base64,') ? out.dataUrl : undefined
  } catch { return undefined }
}
