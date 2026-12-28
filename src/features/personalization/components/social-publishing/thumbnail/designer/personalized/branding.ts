/** Whose brand a thumbnail wears: the person receiving it, the sender, or both. Pure, so it can be tested and reused by Bulk. */
import type { DesignProject } from '../model'
import type { ThumbData } from './data'
import { isCoLogoPos, isHex, type CoLogoPos } from './brandKit'

export type BrandingMode = 'prospect' | 'sender' | 'both'
export interface SenderBrand { logoUrl: string; color: string; secondary?: string; accent?: string; logoPos?: CoLogoPos }

export const BRANDING_MODES: Array<{ id: BrandingMode; label: string; help: string }> = [
  { id: 'prospect', label: 'Their brand', help: "The contact's logo and colour. This is the default." },
  { id: 'sender', label: 'My brand', help: 'Your logo and colour only. The contact is still named in the wording.' },
  { id: 'both', label: 'Both brands', help: "The contact's logo and colour, with a small badge carrying your logo in the corner." },
]

/**
 * Returns the data a template should be built from. Nothing is borrowed across brands: with "My brand" and no sender logo the
 * logo stays empty (the layout then shows no logo) rather than showing the contact's logo as if it were yours, and the
 * contact's accent colour never colours your thumbnail. The result also carries the mode and the sender's brand, so a
 * Bulk run can brand every contact the same way.
 */
export function applyBranding(d: ThumbData, mode: BrandingMode, sender: SenderBrand): ThumbData {
  const pick = (v: string | undefined) => (isHex(v ?? '') ? (v as string) : '')
  const color = pick(sender.color), second = pick(sender.secondary), accent = pick(sender.accent)
  const pos: CoLogoPos = isCoLogoPos(sender.logoPos) ? sender.logoPos : 'bottom-left'
  const carried = { brandMode: mode, senderBrand: sender }
  if (mode === 'sender') return { ...d, ...carried, logoUrl: sender.logoUrl, brandColor: color, secondaryColor: second, accentColor: accent, coLogoUrl: '', coLogoPos: undefined }
  if (mode === 'both') {
    const theirs = !!d.brandColor
    return { ...d, ...carried, brandColor: d.brandColor || color, secondaryColor: theirs ? d.secondaryColor : second, accentColor: theirs ? d.accentColor : accent, coLogoUrl: sender.logoUrl, coLogoPos: pos }
  }
  return { ...d, ...carried, coLogoUrl: '', coLogoPos: undefined }
}

/** A re-applied layout must not overwrite layers the user locked: they are kept, on top, exactly as they were. */
export function keepLocked(old: DesignProject, next: DesignProject): DesignProject {
  const locked = old.layers.filter((l) => l.locked)
  if (!locked.length) return next
  const ids = new Set(next.layers.map((l) => l.id))
  return { ...next, layers: [...next.layers, ...locked.filter((l) => !ids.has(l.id))] }
}
