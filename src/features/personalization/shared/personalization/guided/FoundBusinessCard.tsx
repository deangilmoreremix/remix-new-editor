'use client'
/**
 * The left card of the modern "What we found" screen: who the business is at a glance (logo, name, place, phone,
 * website, what its site says about itself, social links) and a short "Ready for your video" checklist. One quiet
 * panel with no boxes inside it, so the content on the right is what the eye lands on.
 */
import { Building2, Check, Globe, MapPin, Phone } from 'lucide-react'
import { C, badgeStyle, panelStyle, secondaryButtonStyle, softPanelStyle } from './tokens'
import { SocialIcons, type SocialLinks } from '../SocialIcons'
import { displayUrl } from '../displayUrl'

export interface ReadyItem { label: string; count: number; /** Said plainly when nothing was found: not an error. */ none: string; /** A way forward when nothing was found, e.g. add one by hand. */ placed?: number; action?: { label: string; onClick: () => void } }

interface Props {
  name: string
  industry?: string
  location?: string
  logoUrl?: string
  phone?: string
  website?: string
  title?: string
  description?: string
  socialLinks?: SocialLinks
  socialTitles?: Partial<Record<string, string>>
  /** True once discovery has returned something from the site. */
  found: boolean
  discovering: boolean
  ready: ReadyItem[]
  onSave: () => void
  onRefresh?: () => void
  /** A deep crawl in progress can be stopped from here, so Cancel is never below the results. */
  onCancel?: () => void
  pagesScanned?: number
}

const chip = {
  display: 'inline-flex', alignItems: 'center', gap: 6, minHeight: 30, padding: '0 11px', borderRadius: 999,
  border: `1px solid ${C.border}`, background: C.field, color: C.text, fontSize: 12, maxWidth: '100%',
} as const

export function FoundBusinessCard({
  name, industry, location, logoUrl, phone, website, title, description, socialLinks, socialTitles, found, discovering, ready, onSave, onRefresh, onCancel, pagesScanned = 0,
}: Props) {
  const place = [industry, location].filter(Boolean).join(' · ')
  const initials = (name || '?').split(/\s+/).map((w) => w[0]).filter(Boolean).slice(0, 2).join('').toUpperCase()
  const hasSocial = Boolean(socialLinks && Object.values(socialLinks).some(Boolean))
  const href = website ? (/^https?:\/\//i.test(website) ? website : `https://${website}`) : undefined

  return (
    <aside data-testid="found-business-card" aria-label="Business" style={{ ...panelStyle, border: `1px solid ${C.cyanBorder}` }}>
      <div style={{ display: 'flex', gap: 14, alignItems: 'center' }}>
        <div
          aria-hidden={!logoUrl}
          style={{ width: 64, height: 64, borderRadius: 16, background: C.field, border: `1px solid ${C.border}`, display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', flexShrink: 0 }}
        >
          {logoUrl ? (
            <img src={logoUrl} alt={name ? `${name} logo` : 'Logo'} style={{ width: '100%', height: '100%', objectFit: 'contain', padding: 6 }} />
          ) : initials ? (
            <span style={{ color: C.cyan, fontSize: 20, fontWeight: 800 }}>{initials}</span>
          ) : (
            <Building2 size={22} color={C.muted} />
          )}
        </div>
        <div style={{ minWidth: 0 }}>
          <h3 style={{ margin: 0, color: C.text, fontSize: 18, fontWeight: 800, lineHeight: 1.25, overflowWrap: 'anywhere' }}>{name || 'Your business'}</h3>
          {place && <div style={{ color: C.muted, fontSize: 12, marginTop: 2 }}>{place}</div>}
        </div>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 14 }}>
        {discovering ? <span style={badgeStyle('cyan')}>Finding assets…</span> : found ? <span style={badgeStyle('green')}>Found on the website</span> : null}
        {phone && <span style={chip}><Phone size={13} color={C.muted} />{phone}</span>}
        {website && (
          <a href={href} target="_blank" rel="noopener noreferrer" title={website} style={{ ...chip, textDecoration: 'none' }}>
            <Globe size={13} color={C.muted} />
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{displayUrl(website)}</span>
          </a>
        )}
        {location && !place.includes(location) && <span style={chip}><MapPin size={13} color={C.muted} />{location}</span>}
      </div>

      {(title || description) && (
        <div style={{ ...softPanelStyle, marginTop: 14 }}>
          {title && <div style={{ color: C.text, fontSize: 13, fontWeight: 700 }}>{title}</div>}
          {description && <p style={{ margin: title ? '4px 0 0' : 0, color: C.muted, fontSize: 12, lineHeight: 1.55 }}>{description}</p>}
        </div>
      )}

      {hasSocial && (
        <div data-testid="pz-found-social" style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 14 }}>
          <SocialIcons size={18} name={name} links={socialLinks ?? {}} titles={socialTitles} />
        </div>
      )}

      <div style={{ marginTop: 18 }}>
        <div style={{ color: C.muted, fontSize: 11, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '.04em', marginBottom: 6 }}>Ready for your video</div>
        <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
          {ready.map((r) => (
            <li key={r.label} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '4px 0', fontSize: 13, color: r.count > 0 ? C.text : C.muted2 }}>
              {r.count > 0 ? <Check size={14} color={C.green} aria-hidden /> : <span aria-hidden style={{ width: 14, textAlign: 'center' }}>–</span>}
              <span>{r.count > 0 ? `${r.label} ${r.count}` : r.none}{r.placed ? <span style={{ color: C.muted2 }}>{` · ${r.placed} already placed on your video`}</span> : null}</span>
              {r.count === 0 && r.action && (
                <button type="button" data-testid="ready-action" onClick={r.action.onClick} style={{ background: 'none', border: 0, padding: 0, color: C.cyan, fontSize: 12, cursor: 'pointer', textDecoration: 'underline', textUnderlineOffset: 2 }}>
                  {r.action.label}
                </button>
              )}
            </li>
          ))}
        </ul>
      </div>

      {onCancel && (
        <div style={{ marginTop: 14 }}>
          <button type="button" data-testid="card-cancel" onClick={onCancel} style={{ ...secondaryButtonStyle, minHeight: 34 }}>
            Cancel{pagesScanned > 0 ? ` (${pagesScanned} pages scanned)` : ''}
          </button>
        </div>
      )}

      <div style={{ display: 'flex', gap: 8, marginTop: 16, flexWrap: 'wrap' }}>
        <button type="button" onClick={onSave} style={{ ...secondaryButtonStyle, minHeight: 36 }}>Save this business</button>
        {onRefresh && <button type="button" data-testid="overview-refresh" onClick={onRefresh} style={{ ...secondaryButtonStyle, minHeight: 36 }}>Refresh from the website</button>}
      </div>
    </aside>
  )
}
