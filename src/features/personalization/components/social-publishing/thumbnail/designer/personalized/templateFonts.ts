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

/** The part of a FontFaceSet this needs: a page's document.fonts, or a worker's self.fonts. */
type FontSet = { add(f: FontFace): unknown; [Symbol.iterator](): Iterator<FontFace> }
const hasFace = (set: FontSet, family: string) => [...(set as unknown as Iterable<FontFace>)].some((x) => x.family.replace(/["']/g, '') === family && x.status === 'loaded')

/** Loads and registers every template font once. Never rejects: a font that cannot load leaves the fallback in place. */
export function ensureTemplateFonts(doc: Document | undefined = typeof document !== 'undefined' ? document : undefined): Promise<void> {
  if (!doc || typeof FontFace === 'undefined' || !doc.fonts) return Promise.resolve()
  return loadInto(doc.fonts as unknown as FontSet)
}

/** The same fonts for a Web Worker (self.fonts), so the render worker draws with the faces the page does. */
export function ensureTemplateFontsInWorker(): Promise<void> {
  const set = (globalThis as unknown as { fonts?: FontSet }).fonts
  if (!set || typeof FontFace === 'undefined') return Promise.resolve()
  return Promise.all([loadInto(set), loadInterInto(set)]).then(() => undefined)
}

/**
 * The page's text font is Inter, a web font a worker cannot see. The repo already ships Inter 4.001 (variable, weights 100-900, SIL OFL,
 * Latin subset) for deterministic drawing, so the worker registers that file as "Inter". A design set in Inter is sent to the worker only
 * when the page has Inter loaded too (see workerRender.ts), so both draw the same typeface.
 */
export const INTER_FILE = '/fonts/personalization-sans-latin.woff2'
let interReady: Promise<void> | null = null
function loadInterInto(set: FontSet): Promise<void> {
  if (!interReady) {
    interReady = (async () => {
      if (hasFace(set, 'Inter')) return
      try {
        const face = new FontFace('Inter', `url(${INTER_FILE}) format("woff2")`, { weight: '100 900', style: 'normal' })
        await face.load()
        set.add(face)
      } catch { /* the design is then drawn on the page instead (see workerRender.ts) */ }
    })()
  }
  return interReady
}

function loadInto(set: FontSet): Promise<void> {
  if (!ready) {
    ready = Promise.all(Object.values(TEMPLATE_FONTS).map(async (f) => {
      if (hasFace(set, f.family)) return
      try {
        const face = new FontFace(f.family, `url(${BASE}${f.file}) format("woff2")`, { weight: f.weight })
        await face.load()
        set.add(face)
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
