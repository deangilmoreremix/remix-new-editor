'use client'
/**
 * The business itself, its brand, its photos and what is ready for a video, shown the way the rest of the found
 * content is: a small heading, then one row per fact with the page it came from and a Use button. Nothing is applied
 * until a person presses Use. Products, services, offers, quotes and places keep their own lists in the panel;
 * brand colors, fonts, photos and wording are applied together in "Prepare this video" (Personalize).
 */
import { useMemo, useState } from 'react'
import { applicableInfo, businessOverview, type InfoChoice, type OverviewValue } from './businessOverview'
import type { BeamBusinessProfile } from './beamProfileContent'
import type { DiscoveredAsset } from './types'
import { ReputationPanel } from '../../../../components/bizintel/reputation/ReputationPanel'
import { reviewRecords } from './reviewIntel'

interface Props {
  profile: BeamBusinessProfile | null
  assets?: readonly DiscoveredAsset[]
  client?: { businessName?: string; phone?: string; email?: string; website?: string; location?: string; brandDescription?: string }
  /** Puts the ticked business details into the business form. */
  onApplyClient?: (patch: Record<string, string>) => void
  colors: { cyan: string; muted: string; border: string }
}

const host = (u: string): string => { try { return new URL(u).hostname.replace(/^www\./, '') } catch { return u } }

/** Only what the lists below do not already show: the business itself, its brand, its photos and what is ready. Products, services, offers, quotes, places and calls to action keep their own lists in the panel. */
const SHOWN: readonly string[] = ['identity', 'brand', 'assets', 'readiness']

/** Same look as the panel's other found content: a small uppercase heading, then one row per fact with its source page. */
function Row({ r, colors }: { r: OverviewValue; colors: Props['colors'] }) {
  return (
    <li style={{ display: 'flex', gap: 8, alignItems: 'baseline', justifyContent: 'space-between', padding: '4px 0' }}>
      <span style={{ fontSize: 12, minWidth: 0, overflowWrap: 'anywhere' }}>
        {r.label}: {r.value}
        {r.sourceUrl && <> <a href={r.sourceUrl} target="_blank" rel="noopener noreferrer" style={{ color: colors.cyan, fontSize: 10 }} title={`Found on ${r.sourceUrl}`}>{host(r.sourceUrl)}</a></>}
      </span>
    </li>
  )
}

export function BusinessOverview({ profile, assets = [], client, onApplyClient, colors }: Props) {
  const sections = useMemo(() => businessOverview({ profile, assets, client }).filter((s) => SHOWN.includes(s.id)), [profile, assets, client])
  const info = useMemo(() => applicableInfo({ profile, client }), [profile, client])
  const [used, setUsed] = useState<Set<string>>(new Set())
  const [repOpen, setRepOpen] = useState(false)
  const siteReviews = useMemo(() => reviewRecords(profile), [profile])
  if (!profile || sections.length === 0) return null

  const useOne = (c: InfoChoice) => { onApplyClient?.(c.patch); setUsed((p) => new Set(p).add(c.key)) }
  const open = info.filter((c) => !used.has(c.key) && !c.conflict)
  const useAll = () => { if (!onApplyClient || open.length === 0) return; onApplyClient(Object.assign({}, ...open.map((c) => c.patch))); setUsed((p) => new Set([...p, ...open.map((c) => c.key)])) }
  const btn = { border: `1px solid ${colors.border}`, borderRadius: 8, padding: '2px 10px', fontSize: 11, background: 'transparent', color: colors.cyan, flexShrink: 0 } as const
  const heading = { fontSize: 11, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '.04em', color: colors.muted } as const

  return (
    <div data-testid="business-overview" aria-label="Business overview">
      {sections.map((s) => (
        <section key={s.id} data-section={s.id} style={{ marginTop: 10 }}>
          <h4 style={heading}>{s.title}</h4>
          {s.rows.length === 0 ? <p style={{ margin: '2px 0', fontSize: 10, color: colors.muted }}>{s.empty}</p> : (
            <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>{s.rows.map((r, i) => <Row key={i} r={r} colors={colors} />)}</ul>
          )}
        </section>
      ))}

      {onApplyClient && info.length > 0 && (
        <section data-testid="overview-apply-info" style={{ marginTop: 10 }}>
          <h4 style={heading}>Business details ({info.length})</h4>
          <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
            {info.map((c) => (
              <li key={c.key} style={{ display: 'flex', gap: 8, alignItems: 'baseline', justifyContent: 'space-between', padding: '4px 0' }}>
                <span style={{ fontSize: 12, minWidth: 0, overflowWrap: 'anywhere' }}>
                  {c.label}: {c.value.length > 120 ? `${c.value.slice(0, 117)}…` : c.value}
                  {c.conflict && <> <em style={{ color: colors.muted, fontSize: 10 }}>(replaces “{c.current}”)</em></>}
                </span>
                <button type="button" data-testid={`info-${c.key}`} onClick={() => useOne(c)} aria-label={`Use: ${c.label}`} style={{ ...btn, color: used.has(c.key) ? colors.muted : colors.cyan }}>
                  {used.has(c.key) ? 'Used' : 'Use'}
                </button>
              </li>
            ))}
          </ul>
          {open.length > 1 && (
            <button type="button" data-testid="overview-apply" onClick={useAll} style={{ ...btn, marginTop: 4 }}>Use all that do not replace anything ({open.length})</button>
          )}
        </section>
      )}

      <section data-testid="overview-reputation" style={{ marginTop: 10 }}>
        <button type="button" onClick={() => setRepOpen((v) => !v)} aria-expanded={repOpen} style={btn}>{repOpen ? 'Hide' : 'Show'} customer reputation (indicative)</button>
        {repOpen && <div style={{ marginTop: 8 }}><ReputationPanel siteReviews={siteReviews} businessName={client?.businessName} accent={colors.cyan} /></div>}
      </section>
    </div>
  )
}
