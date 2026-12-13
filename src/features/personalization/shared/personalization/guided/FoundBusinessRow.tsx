'use client'
/**
 * One business from the name-and-location search, drawn like the rest of "What we found": an initials tile, the name,
 * "kind · place", small chips for the phone and website, and one quiet Use this button. The words, the ownership badge
 * and the "social page only" note are the ones the search always showed; only the look changed.
 */
import { Clock, Globe, Mail, Phone } from 'lucide-react'
import type { CSSProperties, ReactNode } from 'react'
import { C, secondaryButtonStyle } from './tokens'
import { ownershipBadgeStyle, ownershipLabel } from '../ownershipBadge'
import { displayHost } from '../displayUrl'
import { SocialIcons, type SocialLinks } from '../SocialIcons'
import type { BusinessOwnership } from '../types'

interface Props {
  name: string
  category?: string
  place?: string
  phone?: string
  website?: string
  /** Street address, shown under the town so two branches can be told apart. */
  address?: string
  email?: string
  /** The listing's own opening-hours text, shown as written. */
  openingHours?: string
  /** Profile links the listing publishes; only valid profile addresses are drawn. */
  socialLinks?: SocialLinks
  /** Extra detail under the chips (the enrichment line SmartVideo AI adds to a result). */
  extra?: ReactNode
  /** True when only a social page is listed, so the site has to be looked up. */
  socialOnly?: boolean
  ownership?: BusinessOwnership
  active: boolean
  onUse: () => void
}

const chip: CSSProperties = {
  display: 'inline-flex', alignItems: 'center', gap: 5, minHeight: 24, padding: '0 9px', borderRadius: 999,
  border: `1px solid ${C.border}`, background: C.field, color: C.muted, fontSize: 11, maxWidth: '100%',
}

/** Short, honest form of the listing's hours: "24/7" reads as such, anything else is shown as written and cut at 34 letters. */
export function hoursLabel(raw?: string): string | undefined {
  const t = (raw ?? '').replace(/\s+/g, ' ').trim()
  if (!t) return undefined
  if (/^24\/7$/i.test(t)) return 'Open 24/7'
  return t.length > 34 ? `${t.slice(0, 33).trimEnd()}…` : t
}

export function FoundBusinessRow({ name, category, place, phone, website, address, email, openingHours, socialLinks, socialOnly, ownership, active, onUse, extra }: Props) {
  const initials = (name || '?').split(/\s+/).map((w) => w[0]).filter(Boolean).slice(0, 2).join('').toUpperCase()
  const sub = [category, place].filter(Boolean).join(' · ')
  const hours = hoursLabel(openingHours)
  const hasSocial = Object.values(socialLinks ?? {}).some(Boolean)
  return (
    <li data-testid="business-result" style={{ display: 'flex', gap: 12, alignItems: 'center', padding: '10px 0', borderBottom: `1px solid ${C.border}` }}>
      <div aria-hidden style={{ width: 40, height: 40, borderRadius: 12, background: C.field, border: `1px solid ${C.border}`, color: C.cyan, fontSize: 14, fontWeight: 800, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
        {initials}
      </div>
      <div style={{ minWidth: 0, flex: 1 }}>
        <div style={{ color: C.text, fontSize: 13, fontWeight: 700, overflowWrap: 'anywhere' }}>{name}</div>
        {sub && <div style={{ color: C.muted, fontSize: 12, marginTop: 1 }}>{sub}</div>}
        {address && <div data-testid="business-address" style={{ color: C.muted2, fontSize: 11, marginTop: 1, overflowWrap: 'anywhere' }}>{address}</div>}
        {(phone || website || email || hours || ownership || hasSocial) && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
            {phone && <span style={chip}><Phone size={11} aria-hidden />{phone}</span>}
            {website && <span style={chip} title={website}><Globe size={11} aria-hidden /><span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{displayHost(website)}</span></span>}
            {email && <span style={chip} title={email}><Mail size={11} aria-hidden /><span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{email}</span></span>}
            {hours && <span style={chip} title={openingHours} data-testid="business-hours"><Clock size={11} aria-hidden />{hours}</span>}
            {ownership && <span style={ownershipBadgeStyle(ownership)}>{ownershipLabel(ownership)}</span>}
            {hasSocial && <SocialIcons size={14} name={name} links={socialLinks ?? {}} />}
          </div>
        )}
        {extra}
        {socialOnly && <div style={{ color: C.muted2, fontSize: 11, marginTop: 4 }}>Social page only — we'll look for its website</div>}
      </div>
      <button
        type="button"
        onClick={onUse}
        aria-pressed={active}
        style={{ ...secondaryButtonStyle, minHeight: 34, flexShrink: 0, border: `1px solid ${active ? C.cyanBorder : C.border}`, color: active ? C.cyan : C.text, background: active ? C.cyanSoft : undefined }}
      >
        {active ? 'Selected' : 'Use this'}
      </button>
    </li>
  )
}
