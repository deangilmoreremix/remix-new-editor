import type { DesignProject, Layer, TextLayer } from '../model'

export const FONT_TYPES = /\.(woff2?|ttf|otf)$/i
/** Largest font file accepted. */
export const MAX_FONT_BYTES = 3 * 1048576

/** Registers a brand font from a file the user owns, using the browser's FontFace API. Returns the CSS family name. */
export async function loadBrandFont(file: File, doc: Document = document): Promise<string> {
  if (!FONT_TYPES.test(file.name)) throw new Error('Use a WOFF, WOFF2, TTF or OTF font file.')
  if (file.size > MAX_FONT_BYTES) throw new Error('That font file is larger than 3 MB.')
  const family = `Brand ${file.name.replace(FONT_TYPES, '').replace(/[^\w ]+/g, ' ').trim().slice(0, 30) || 'font'}`
  const face = new FontFace(family, await file.arrayBuffer())
  await face.load()
  doc.fonts.add(face)
  return family
}

/** Uses the brand font for every text layer except the play icon. Other properties stay as they are. */
export function applyBrandFont(p: DesignProject, family: string): DesignProject {
  if (!family) return p
  const stack = `"${family}", Inter, system-ui, sans-serif`
  return { ...p, layers: p.layers.map((l: Layer) => (l.kind === 'text' && l.name !== 'Play icon' ? ({ ...(l as TextLayer), fontFamily: stack } as Layer) : l)) }
}
