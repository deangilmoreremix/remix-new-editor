'use client'
/**
 * One business from the name-and-location search, drawn like the rest of "What we found": an initials tile, the name,
 * "kind · place", small chips for the phone and website, and one quiet Use this button. The words, the ownership badge
 * and the "social page only" note are the ones the search always showed; only the look changed.
 */
import { Globe, Phone } from 'lucide-react'
import type { CSSProperties, ReactNode } from 'react'
import { C, secondaryButtonStyle } from './tokens'
import { ownershipBadgeStyle, ownershipLabel } from '../ownershipBadge'
import { displayHost } from '../displayUrl'
import type { BusinessOwnership } from '../types'

interface Props {
  name: string
  category?: string
  place?: string
  phone?: string
  website?: string
  /** True when only a social page is listed, so the site has to be looked up. */
  socialOnly?: boolean
  ownership?: BusinessOwnership
  active: boolean
  onUse: () => void
  /** Extra detail under the chips (the enrichment line SmartVideo AI adds to a result). */
  extra?: ReactNode
}

const chip: CSSProperties = {
  display: 'inline-flex', alignItems: 'center', gap: 5, minHeight: 24, padding: '0 9px', borderRadius: 999,
  border: `1px solid ${C.border}`, background: C.field, color: C.muted, fontSize: 11, maxWidth: '100%',
}

export function FoundBusinessRow({ name, category, place, phone, website, socialOnly, ownership, active, onUse, extra }: Props) {
  const initials = (name || '?').split(/\s+/).map((w) => w[0]).filter(Boolean).slice(0, 2).join('').toUpperCase()
  const sub = [category, place].filter(Boolean).join(' · ')
  return (
    <li data-testid="business-result" style={{ display: 'flex', gap: 12, alignItems: 'center', padding: '10px 0', borderBottom: `1px solid ${C.border}` }}>
      <div aria-hidden style={{ width: 40, height: 40, borderRadius: 12, background: C.field, border: `1px solid ${C.border}`, color: C.cyan, fontSize: 14, fontWeight: 800, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
        {initials}
      </div>
      <div style={{ minWidth: 0, flex: 1 }}>
        <div style={{ color: C.text, fontSize: 13, fontWeight: 700, overflowWrap: 'anywhere' }}>{name}</div>
        {sub && <div style={{ color: C.muted, fontSize: 12, marginTop: 1 }}>{sub}</div>}
        {(phone || website || ownership) && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
            {phone && <span style={chip}><Phone size={11} aria-hidden />{phone}</span>}
            {website && <span style={chip} title={website}><Globe size={11} aria-hidden /><span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{displayHost(website)}</span></span>}
            {ownership && <span style={ownershipBadgeStyle(ownership)}>{ownershipLabel(ownership)}</span>}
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
