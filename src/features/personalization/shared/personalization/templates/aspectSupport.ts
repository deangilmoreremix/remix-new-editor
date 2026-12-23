import type { PreviewAspectRatio } from '../preview/types'

/**
 * Does a design that lists `declared` shapes work in `aspect`? Designs written before 4:3 and 21:9 existed list only the standard four, so for the two
 * newer shapes support is inferred from the neighbours the design already handles (and is then proven by the real-browser audit, not assumed):
 *   - 4:3 sits between 16:9 and 1:1: supported when the design handles both.
 *   - 21:9 is a wider 16:9: supported when the design handles 16:9.
 * A design that lists the shape explicitly is taken at its word. No list means every standard shape.
 */
export function designSupportsAspect(declared: readonly PreviewAspectRatio[] | undefined, aspect: PreviewAspectRatio): boolean {
  if (!declared || declared.length === 0) return true
  if (declared.includes(aspect)) return true
  if (aspect === '4:3') return declared.includes('16:9') && declared.includes('1:1')
  if (aspect === '21:9') return declared.includes('16:9')
  return false
}
