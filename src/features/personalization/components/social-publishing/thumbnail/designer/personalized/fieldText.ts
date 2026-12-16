/**
 * Field tokens in a single design's text ({{firstName}}, {{businessName}} ...), using the app's own token format and resolver.
 * The design keeps the token (so a saved design can be reused for another contact); what is drawn and exported is the
 * resolved text. A token with no value is dropped, so an unresolved {{token}} can never be exported.
 */
import { TOKEN_PATTERN } from '../../../../../../../components/personalize/tokenSchema.js'
import { resolveTokensInText } from '../../../../../../../components/personalize/tokenSchema.js'
import type { DesignProject, Layer } from '../model'
import { profileOf, scrubTokens, type ThumbData } from './data'

export const hasFieldTokens = (text: string): boolean => new RegExp(TOKEN_PATTERN.source).test(text)

/** The text with every {{field}} replaced by the contact's value, or removed when the contact has none. */
export function resolveFieldText(text: string, data: ThumbData): string {
  if (!hasFieldTokens(text)) return text
  return scrubTokens(resolveTokensInText(text, profileOf(data)))
}

/** The text with `token` put where the cursor is (replacing a selection), and the cursor position that follows it. */
export function insertField(text: string, start: number, end: number, token: string): { text: string; cursor: number } {
  const a = Math.max(0, Math.min(start, text.length))
  const b = Math.max(a, Math.min(end, text.length))
  return { text: text.slice(0, a) + token + text.slice(b), cursor: a + token.length }
}

const fieldsIn = (l: Layer): boolean => (l.kind === 'text' && hasFieldTokens(l.text)) || (l.kind === 'shape' && hasFieldTokens(l.label))

/** True when any text in the design holds a field. */
export const projectHasFields = (p: DesignProject): boolean => p.layers.some(fieldsIn)

/** The design as it is drawn and exported: same layers and positions, with each field replaced by the contact's value. The same object when there is none. */
export function resolveProjectFields(project: DesignProject, data: ThumbData): DesignProject {
  if (!projectHasFields(project)) return project
  return {
    ...project,
    layers: project.layers.map((l): Layer => {
      if (l.kind === 'text' && hasFieldTokens(l.text)) return { ...l, text: resolveFieldText(l.text, data) }
      if (l.kind === 'shape' && hasFieldTokens(l.label)) return { ...l, label: resolveFieldText(l.label, data) }
      return l
    }),
  }
}

/**
 * The stage works on the resolved copy, so what it hands back has the contact's values in place of the fields. Puts each
 * field back from the saved design (matched by layer id), keeping the stage's moves, sizes and turns.
 */
export function restoreFields(next: DesignProject, saved: DesignProject): DesignProject {
  if (!projectHasFields(saved)) return next
  const was = new Map(saved.layers.map((l) => [l.id, l]))
  return {
    ...next,
    layers: next.layers.map((l): Layer => {
      const old = was.get(l.id)
      if (!old) return l
      if (l.kind === 'text' && old.kind === 'text' && hasFieldTokens(old.text)) return { ...l, text: old.text }
      if (l.kind === 'shape' && old.kind === 'shape' && hasFieldTokens(old.label)) return { ...l, label: old.label }
      return l
    }),
  }
}
