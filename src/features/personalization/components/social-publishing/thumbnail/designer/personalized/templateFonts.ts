/**
 * The display fonts the template looks use (a condensed headline face, a serif, a hand-written face and a marker).
 * They are small open-licence files served from /thumbnail-fonts (see LICENSES.txt there) and registered through the
 * browser's FontFace API, so a thumbnail is drawn the same way in the preview and in an export, with no network call
 * to a font service. Until a font has loaded, the next family in the list is used, so nothing is ever left blank.
 */
export interface TemplateFont { family: string; file: string; weight: string }

export const TEMPLATE_FONTS: Record<'display' | 'serif' | 'hand' | 'marker', TemplateFont> = {
  display: { family: 'SV Anton', file: 'anton-latin-400-normal.woff2', weight: '400' },
  serif: { family: 'SV DM Serif', file: 'dm-serif-display-latin-400-normal.woff2', weight: '400' },
  hand: { family: 'SV Caveat', file: 'Caveat-700-latin.woff2', weight: '700' },
  marker: { family: 'SV Marker', file: 'permanent-marker-latin-400-normal.woff2', weight: '400' },
}

const BASE = '/thumbnail-fonts/'
let ready: Promise<void> | null = null
const listeners = new Set<() => void>()
let loadedOnce = false

/** Loads and registers every template font once. Never rejects: a font that cannot load leaves the fallback in place. */
export function ensureTemplateFonts(doc: Document | undefined = typeof document !== 'undefined' ? document : undefined): Promise<void> {
  if (!doc || typeof FontFace === 'undefined' || !doc.fonts) return Promise.resolve()
  if (!ready) {
    ready = Promise.all(Object.values(TEMPLATE_FONTS).map(async (f) => {
      if ([...doc.fonts].some((x) => x.family.replace(/["']/g, '') === f.family && x.status === 'loaded')) return
      try {
        const face = new FontFace(f.family, `url(${BASE}${f.file}) format("woff2")`, { weight: f.weight })
        await face.load()
        doc.fonts.add(face)
      } catch { /* the fallback font is used */ }
    })).then(() => { loadedOnce = true; listeners.forEach((fn) => fn()) })
  }
  return ready
}

export const templateFontsLoaded = () => loadedOnce
/** Runs `fn` once the fonts are ready (immediately if they already are). Returns an unsubscribe function. */
export function onTemplateFonts(fn: () => void): () => void {
  if (loadedOnce) { fn(); return () => {} }
  listeners.add(fn)
  void ensureTemplateFonts()
  return () => { listeners.delete(fn) }
}
