/** Whose brand a thumbnail wears: the person receiving it, the sender, or both. Pure, so it can be tested and reused by Bulk. */
import type { DesignProject } from '../model'
import type { ThumbData } from './data'

export type BrandingMode = 'prospect' | 'sender' | 'both'
export interface SenderBrand { logoUrl: string; color: string }

export const BRANDING_MODES: Array<{ id: BrandingMode; label: string; help: string }> = [
  { id: 'prospect', label: 'Their brand', help: "The contact's logo and colour. This is the default." },
  { id: 'sender', label: 'My brand', help: 'Your logo and colour only. The contact is still named in the wording.' },
  { id: 'both', label: 'Both brands', help: "The contact's logo and colour, with a small badge carrying your logo in the corner." },
]

const HEX = /^#[0-9a-f]{6}$/i

/**
 * Returns the data a template should be built from. Nothing is borrowed across brands: with "My brand" and no sender logo the
 * logo stays empty (the layout then shows no logo) rather than showing the contact's logo as if it were yours.
 */
export function applyBranding(d: ThumbData, mode: BrandingMode, sender: SenderBrand): ThumbData {
  const color = HEX.test(sender.color) ? sender.color : ''
  if (mode === 'sender') return { ...d, logoUrl: sender.logoUrl, brandColor: color, coLogoUrl: '' }
  if (mode === 'both') return { ...d, brandColor: d.brandColor || color, coLogoUrl: sender.logoUrl }
  return { ...d, coLogoUrl: '' }
}

/** A re-applied layout must not overwrite layers the user locked: they are kept, on top, exactly as they were. */
export function keepLocked(old: DesignProject, next: DesignProject): DesignProject {
  const locked = old.layers.filter((l) => l.locked)
  if (!locked.length) return next
  const ids = new Set(next.layers.map((l) => l.id))
  return { ...next, layers: [...next.layers, ...locked.filter((l) => !ids.has(l.id))] }
}
