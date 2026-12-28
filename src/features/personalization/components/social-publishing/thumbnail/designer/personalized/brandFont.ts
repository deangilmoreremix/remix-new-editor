import type { DesignProject, Layer, TextLayer } from '../model'

export const FONT_TYPES = /\.(woff2?|ttf|otf)$/i
/** Largest font file accepted. */
export const MAX_FONT_BYTES = 3 * 1048576

/** Font files loaded this session, as data URLs, so a saved design can carry the font it uses and register it again when reopened. */
const loaded = new Map<string, string>()
/** The face registered by restoreBrandFonts for a family, so a different font saved under the same name can replace it. */
const restored = new Map<string, FontFace>()
const readAsDataUrl = (file: Blob): Promise<string> => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = () => rej(r.error); r.readAsDataURL(file) })

/** Registers a brand font from a file the user owns, using the browser's FontFace API. Returns the CSS family name. */
export async function loadBrandFont(file: File, doc: Document = document): Promise<string> {
  if (!FONT_TYPES.test(file.name)) throw new Error('Use a WOFF, WOFF2, TTF or OTF font file.')
  if (file.size > MAX_FONT_BYTES) throw new Error('That font file is larger than 3 MB.')
  const family = `Brand ${file.name.replace(FONT_TYPES, '').replace(/[^\w ]+/g, ' ').trim().slice(0, 30) || 'font'}`
  const face = new FontFace(family, await file.arrayBuffer())
  await face.load()
  doc.fonts.add(face)
  try { loaded.set(family, await readAsDataUrl(file)) } catch { /* the font still works this session; it just cannot be saved with a design */ }
  return family
}

/** The uploaded fonts a design uses (family -> data URL), for saving with the design. Empty when it uses none. */
export function fontsUsedBy(p: DesignProject): Record<string, string> {
  const out: Record<string, string> = {}
  for (const l of p.layers) {
    if (l.kind !== 'text') continue
    for (const m of String((l as TextLayer).fontFamily || '').matchAll(/"(Brand [^"]+)"/g)) { const d = loaded.get(m[1]); if (d) out[m[1]] = d }
  }
  return out
}

const dataUrlToBytes = (u: string): ArrayBuffer => {
  const bin = atob(u.slice(u.indexOf(',') + 1))
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  return bytes.buffer
}

/** Registers fonts saved with a design again (after a reload). A family already registered with the same bytes is skipped; one registered with DIFFERENT bytes is replaced, so a design (or a bulk batch) always draws with its own saved font. A font that cannot load is left to the fallback. */
export async function restoreBrandFonts(fonts: Record<string, string> | undefined, doc: Document = document): Promise<void> {
  if (!fonts) return
  for (const [family, dataUrl] of Object.entries(fonts)) {
    if (loaded.get(family) === dataUrl || !/^data:/i.test(dataUrl)) continue
    try {
      const buf = dataUrlToBytes(dataUrl)
      const face = new FontFace(family, buf)
      await face.load()
      const old = restored.get(family)
      if (old) { try { doc.fonts.delete(old) } catch { /* already gone */ } }
      doc.fonts.add(face)
      restored.set(family, face)
      loaded.set(family, dataUrl)
    } catch { /* the fallback font is used */ }
  }
}

/** Uses the brand font for every text layer except the play icon. Other properties stay as they are. */
export function applyBrandFont(p: DesignProject, family: string): DesignProject {
  if (!family) return p
  const stack = `"${family}", Inter, system-ui, sans-serif`
  return { ...p, layers: p.layers.map((l: Layer) => (l.kind === 'text' && l.name !== 'Play icon' ? ({ ...(l as TextLayer), fontFamily: stack } as Layer) : l)) }
}

/** Waits (at most a few seconds) for an uploaded brand font to be ready before text is measured or exported. False means it is not usable, so the fallback font is what gets drawn. */
export async function brandFontReady(family: string, doc: Document = document, timeoutMs = 3000): Promise<boolean> {
  if (!family || !doc.fonts?.load) return false
  const safe = family.replace(/["\\]/g, '')
  try {
    await Promise.race([doc.fonts.load(`16px "${safe}"`), new Promise((res) => setTimeout(res, timeoutMs))])
    return doc.fonts.check(`16px "${safe}"`)
  } catch { return false }
}
