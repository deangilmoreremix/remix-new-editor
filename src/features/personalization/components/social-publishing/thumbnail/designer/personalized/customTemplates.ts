/**
 * Your own templates: a saved design that carries a category and tags (project.template). They are stored, synced and
 * versioned exactly like any saved design, so nothing new is needed on the server. A template can hold {{fields}} in its text
 * and logo / website-picture slots; for each contact the fields are filled in, the contact's own logo and website picture
 * replace the slots, and a slot the contact has nothing for is left out (never another contact's picture, never invented).
 */
import { fontString, sanitizeTemplateMeta, textLayout, type DesignProject, type ImageLayer, type ImageRole, type Layer, type Measure, type TemplateMeta, type TextLayer } from '../model'
import { hasFieldTokens, projectHasFields, resolveFieldText } from './fieldText'
import type { ThumbData } from './data'
import type { SavedDesign } from './savedDesigns'

export const DEFAULT_CATEGORY = 'My templates'

/** The design marked as a template (this replaces any earlier template details). */
export function asTemplate(project: DesignProject, meta: Partial<TemplateMeta>): DesignProject {
  const clean = sanitizeTemplateMeta({ ...project.template, ...meta, category: meta.category ?? project.template?.category ?? DEFAULT_CATEGORY })
  return { ...project, template: clean ?? { category: DEFAULT_CATEGORY, tags: [] } }
}

/** The design without its template details (the design itself stays). */
export function withoutTemplate(project: DesignProject): DesignProject {
  const { template: _t, ...rest } = project
  return rest
}

export const isCustomTemplate = (d: Pick<SavedDesign, 'project'>): boolean => !!d.project.template

/** The newest saved version of each template name, newest first. */
export function customTemplates(all: SavedDesign[]): SavedDesign[] {
  const best = new Map<string, SavedDesign>()
  for (const d of all) {
    const cur = best.get(d.name)
    if (!cur || d.at > cur.at) best.set(d.name, d)
  }
  return [...best.values()].filter(isCustomTemplate).sort((a, b) => b.at - a.at)
}

export const customCategories = (list: SavedDesign[]): string[] =>
  Array.from(new Set(list.map((d) => d.project.template?.category || DEFAULT_CATEGORY))).sort((a, b) => a.localeCompare(b))

const fold = (s: string) => s.normalize('NFKD').replace(/\p{M}+/gu, '').toLowerCase()

/** Templates whose name, category or tags contain every word typed (accents and case ignored), optionally inside one category. */
export function filterCustomTemplates(list: SavedDesign[], opts: { query?: string; category?: string }): SavedDesign[] {
  const words = fold(opts.query ?? '').split(/\s+/).filter(Boolean)
  return list.filter((d) => {
    const t = d.project.template
    if (opts.category && opts.category !== 'All' && (t?.category || DEFAULT_CATEGORY) !== opts.category) return false
    const hay = fold(`${d.name} ${t?.category ?? ''} ${(t?.tags ?? []).join(' ')}`)
    return words.every((w) => hay.includes(w))
  })
}

const FIELD_RE = /\{\{\s*([\w.]+)\s*\}\}/g
/** The field names used in the design's text, in order of first use. */
export function fieldsUsed(project: DesignProject): string[] {
  const seen: string[] = []
  const add = (t: string) => { for (const m of t.matchAll(FIELD_RE)) if (!seen.includes(m[1])) seen.push(m[1]) }
  for (const l of project.layers) { if (l.kind === 'text') add(l.text); else if (l.kind === 'shape') add(l.label) }
  return seen
}

/** Which contact pictures the design has a slot for: a logo slot and a website-picture slot are filled per contact. */
export function slotsUsed(project: DesignProject): { logo: boolean; screenshot: boolean } {
  const imgs = project.layers.filter((l): l is ImageLayer => l.kind === 'image')
  return { logo: imgs.some((l) => l.role === 'logo'), screenshot: imgs.some((l) => l.role === 'screenshot') }
}

/** Shrinks the text (down to `min` of its size) until it fits its box; false when even that is too big. */
export function fitTextLayer(l: TextLayer, measure: Measure, min = 0.5): { layer: TextLayer; fits: boolean } {
  let size = l.fontSize
  const floor = Math.max(8, Math.floor(l.fontSize * min))
  for (;;) {
    const trial = { ...l, fontSize: size }
    const lay = textLayout(trial, measure)
    const font = fontString(trial)
    const wide = lay.lines.some((line) => measure(line, font) > l.w - (l.box ? l.box.padding * 2 : 0) + 0.5)
    if (lay.height <= l.h + 0.5 && !wide) return { layer: trial, fits: true }
    if (size <= floor) return { layer: trial, fits: false }
    size = Math.max(floor, Math.floor(size * 0.94))
  }
}

export interface ContactTemplate { project: DesignProject; /** Slots left out because this contact has nothing for them. */ left: Array<'logo' | 'screenshot'>; /** Text that still does not fit at the smallest size. */ overflow: string[]; /** Text made smaller so it fits (a long name). */ shrunk: string[] }

/**
 * The template as one contact's thumbnail: their values in the fields, their own logo and website picture in those slots
 * (a slot they have none for is hidden), and each changed text fitted to its box. Pictures in other slots (the presenter, photos)
 * stay as the template has them: they are the sender's own.
 */
export function templateForContact(project: DesignProject, data: ThumbData, measure: Measure): ContactTemplate {
  const left: Array<'logo' | 'screenshot'> = []
  const overflow: string[] = []
  const shrunk: string[] = []
  const swap: Partial<Record<ImageRole, string>> = { logo: data.logoUrl, screenshot: data.screenshotUrl }
  const layers = project.layers.map((l): Layer => {
    if (l.kind === 'image' && (l.role === 'logo' || l.role === 'screenshot')) {
      const src = swap[l.role] || ''
      if (!src) { if (!left.includes(l.role)) left.push(l.role); return { ...l, hidden: true } }
      return { ...l, src }
    }
    if (l.kind === 'text' && hasFieldTokens(l.text)) {
      const fitted = fitTextLayer({ ...l, text: resolveFieldText(l.text, data) }, measure)
      if (!fitted.fits) overflow.push(l.name)
      else if (fitted.layer.fontSize < l.fontSize) shrunk.push(l.name)
      return fitted.layer
    }
    if (l.kind === 'shape' && hasFieldTokens(l.label)) return { ...l, label: resolveFieldText(l.label, data) }
    return l
  })
  return { project: { ...project, layers }, left, overflow, shrunk }
}

/** A copy for "Duplicate": same design under a new name, not yet saved. */
export const duplicateTemplate = (project: DesignProject): DesignProject => structuredClone(project)

export const templateHasFields = projectHasFields

/** A short stable id for a template name, so it can be starred (ids are letters, digits and dashes) and found again after a new version is saved. */
export function templateKey(name: string): string {
  let h = 0x811c9dc5
  for (const ch of name.normalize('NFKC').trim().toLowerCase()) { h ^= ch.codePointAt(0) as number; h = Math.imul(h, 0x01000193) >>> 0 }
  return `c-${h.toString(36)}`
}
