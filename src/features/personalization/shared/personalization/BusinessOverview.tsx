'use client'
/**
 * The whole business on one screen, organised by what a video needs: who they are, their brand, what they sell,
 * where to reach them, offers and proof, photos, and how ready the video is. Every value keeps its source page.
 * Nothing is applied until a person ticks it and presses a button. Brand colors, fonts, photos and wording are
 * applied together in "Prepare this video" (Personalize); this panel handles the business details and the picks.
 */
import { useMemo, useState } from 'react'
import { applicableInfo, businessOverview, type InfoChoice, type OverviewValue } from './businessOverview'
import { catalogChoices } from './personalizationPlan'
import { usePlanSelection } from './planUiStore'
import type { BeamBusinessProfile } from './beamProfileContent'
import type { DiscoveredAsset } from './types'

interface Props {
  profile: BeamBusinessProfile | null
  assets?: readonly DiscoveredAsset[]
  client?: { businessName?: string; phone?: string; email?: string; website?: string; location?: string; brandDescription?: string }
  /** Puts the ticked business details into the business form. */
  onApplyClient?: (patch: Record<string, string>) => void
  /** Runs the website discovery again. */
  onRefresh?: () => void
  /** Saves this business (and its profile) to the person's list. */
  onSave?: () => void
  colors: { cyan: string; muted: string; border: string }
}

const host = (u: string): string => { try { return new URL(u).hostname.replace(/^www\./, '') } catch { return u } }

function Row({ r, colors }: { r: OverviewValue; colors: Props['colors'] }) {
  return (
    <li style={{ fontSize: 11, overflowWrap: 'anywhere', padding: '1px 0' }}>
      <span style={{ color: colors.muted }}>{r.label}: </span>{r.value}
      {r.sourceUrl && <> <a href={r.sourceUrl} target="_blank" rel="noopener noreferrer" style={{ fontSize: 10, color: colors.cyan }} title={`Found on ${r.sourceUrl}`}>{host(r.sourceUrl)}</a></>}
    </li>
  )
}

export function BusinessOverview({ profile, assets = [], client, onApplyClient, onRefresh, onSave, colors }: Props) {
  const sections = useMemo(() => businessOverview({ profile, assets, client }), [profile, assets, client])
  const info = useMemo(() => applicableInfo({ profile, client }), [profile, client])
  const catalog = useMemo(() => catalogChoices(profile), [profile])
  const [sel, setSel] = usePlanSelection()
  const [ticked, setTicked] = useState<Record<string, boolean>>({})
  const [done, setDone] = useState<string[] | null>(null)
  if (!profile || sections.length === 0) return null

  const isOn = (c: InfoChoice) => (c.key in ticked ? ticked[c.key] : !c.conflict)
  const chosen = info.filter(isOn)
  const toggle = (kind: 'products' | 'services', name: string) => {
    const cur = sel[kind]
    setSel({ ...sel, [kind]: cur.includes(name) ? cur.filter((n) => n !== name) : [...cur, name] })
  }
  const apply = () => {
    if (!onApplyClient || chosen.length === 0) return
    onApplyClient(Object.assign({}, ...chosen.map((c) => c.patch)))
    setDone(chosen.map((c) => c.label))
  }
  const btn = { border: `1px solid ${colors.border}`, borderRadius: 8, padding: '2px 10px', fontSize: 11, background: 'transparent', color: colors.cyan } as const

  return (
    <section data-testid="business-overview" aria-label="Business overview" style={{ marginBottom: 10, padding: 10, border: `1px solid ${colors.border}`, borderRadius: 10 }}>
      <div style={{ fontSize: 12, fontWeight: 800 }}>Business overview</div>
      <p style={{ margin: '2px 0 6px', fontSize: 10, color: colors.muted }}>Everything the website told us, in one place, each with the page it came from. Nothing changes your video until you apply it.</p>

      {sections.map((s) => (
        <details key={s.id} data-section={s.id} open={s.id === 'identity' || s.id === 'readiness'} style={{ borderTop: `1px solid ${colors.border}`, padding: '4px 0' }}>
          <summary style={{ fontSize: 11, fontWeight: 800, cursor: 'pointer' }}>{s.title}</summary>
          {s.rows.length === 0 ? <p style={{ margin: '2px 0', fontSize: 10, color: colors.muted }}>{s.empty}</p> : (
            <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>{s.rows.map((r, i) => <Row key={i} r={r} colors={colors} />)}</ul>
          )}
          {(s.id === 'products' || s.id === 'services') && (s.id === 'products' ? catalog.products : catalog.services).length > 0 && (
            <div data-testid={`overview-pick-${s.id}`} style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 4 }}>
              {(s.id === 'products' ? catalog.products : catalog.services).slice(0, 24).map((p) => {
                const name = (p.name ?? '').trim()
                const on = sel[s.id as 'products' | 'services'].includes(name)
                return (
                  <label key={name} style={{ display: 'inline-flex', gap: 4, alignItems: 'center', fontSize: 11, border: `1px solid ${colors.border}`, borderRadius: 14, padding: '2px 8px', background: on ? 'rgba(0,200,255,.12)' : 'transparent' }}>
                    <input type="checkbox" checked={on} onChange={() => toggle(s.id as 'products' | 'services', name)} aria-label={`Feature ${name}`} />
                    {name}
                  </label>
                )
              })}
              <span style={{ fontSize: 10, color: colors.muted }}>Ticked ones are used when you prepare the video.</span>
            </div>
          )}
        </details>
      ))}

      {onApplyClient && info.length > 0 && (
        <div data-testid="overview-apply-info" style={{ borderTop: `1px solid ${colors.border}`, marginTop: 6, paddingTop: 6 }}>
          <div style={{ fontSize: 11, fontWeight: 800 }}>Use these business details</div>
          <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
            {info.map((c) => (
              <li key={c.key} style={{ fontSize: 11 }}>
                <label style={{ display: 'flex', gap: 6, alignItems: 'flex-start' }}>
                  <input type="checkbox" data-testid={`info-${c.key}`} checked={isOn(c)} onChange={(e) => setTicked((p) => ({ ...p, [c.key]: e.target.checked }))} />
                  <span style={{ overflowWrap: 'anywhere' }}>
                    <strong>{c.label}</strong>: {c.value.length > 120 ? `${c.value.slice(0, 117)}…` : c.value}
                    {c.conflict && <span style={{ color: colors.muted }}> (replaces “{c.current}”)</span>}
                  </span>
                </label>
              </li>
            ))}
          </ul>
          <button type="button" data-testid="overview-apply" disabled={chosen.length === 0} onClick={apply} style={{ ...btn, marginTop: 4 }}>
            Apply selected business information ({chosen.length})
          </button>
          {done && <span role="status" data-testid="overview-applied" style={{ marginLeft: 8, fontSize: 10, color: colors.muted }}>Applied: {done.join(', ')}. Edit any of it in the form.</span>}
        </div>
      )}

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
        {onRefresh && <button type="button" data-testid="overview-refresh" onClick={onRefresh} style={btn}>Refresh business information</button>}
        {onSave && <button type="button" data-testid="overview-save" onClick={onSave} style={btn}>Save business profile</button>}
      </div>
      <p style={{ margin: '6px 0 0', fontSize: 10, color: colors.muted }}>
        Brand colors and fonts, photos for each scene, headlines, offers and the end screen are applied in the Personalize step under “Prepare this video”. Export the profile below.
      </p>
    </section>
  )
}
