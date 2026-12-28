/** Brand kit slots that marketing graphics and videos bind to. Pure types plus a safe neutral default. */
import type { BrandRoles } from './colorRoles'

export interface BrandSlots {
  name: string
  logoUrl?: string
  primary: string
  secondary: string
  accent: string
  neutralLight: string
  neutralDark: string
  text: { onPrimary: string; onSecondary: string; onAccent: string; onLight: string; onDark: string }
  fontHeading: string
  fontBody: string
}

/** What templates use before the customer has built a kit. Visibly neutral so nobody mistakes it for their brand. */
export const NEUTRAL_BRAND: BrandSlots = {
  name: '',
  primary: '#334155', secondary: '#64748b', accent: '#0ea5e9', neutralLight: '#f8fafc', neutralDark: '#0f172a',
  text: { onPrimary: '#f8fafc', onSecondary: '#ffffff', onAccent: '#000000', onLight: '#0f172a', onDark: '#f8fafc' },
  fontHeading: 'Inter, system-ui, sans-serif', fontBody: 'Inter, system-ui, sans-serif',
}

/** Fonts the site declared (first is the heading font) override the default; roles override the colours. */
export function brandSlotsFrom(parts: { name?: string; logoUrl?: string; roles?: Pick<BrandRoles, 'primary' | 'secondary' | 'accent' | 'neutralLight' | 'neutralDark' | 'text'> | null; fonts?: string[] }): BrandSlots {
  const f = (parts.fonts ?? []).filter(Boolean)
  const stack = (n: string) => `'${n.replace(/['"]/g, '')}', system-ui, sans-serif`
  return {
    ...NEUTRAL_BRAND,
    ...(parts.roles ?? {}),
    name: parts.name ?? '',
    logoUrl: parts.logoUrl,
    fontHeading: f[0] ? stack(f[0]) : NEUTRAL_BRAND.fontHeading,
    fontBody: f[1] ? stack(f[1]) : f[0] ? stack(f[0]) : NEUTRAL_BRAND.fontBody,
  }
}
