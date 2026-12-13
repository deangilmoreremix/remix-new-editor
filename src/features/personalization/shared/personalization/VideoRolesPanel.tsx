'use client'
/**
 * "For this video": each part of the chosen video with what the business's own website offers for it, the page it
 * came from, and one Use button. Nothing changes until the user clicks. Roles come from the video's layers, not from
 * looking at the footage, and the panel says so.
 */
import { useState } from 'react'
import type { EndScreenPlan, RoleSuggestion } from './roleSuggestions'
import type { DiscoveredAsset } from './types'

interface Props {
  rows: RoleSuggestion[]
  assets: readonly DiscoveredAsset[]
  onUse: (row: RoleSuggestion) => void
  /** The end screen, with every change it would make listed before it is applied. */
  endScreen?: EndScreenPlan | null
  onApplyEndScreen?: (plan: EndScreenPlan) => void
  colors: { cyan: string; muted: string; border: string }
}

const STATUS_LABEL: Record<RoleSuggestion['status'], string> = { suggested: 'Ready', set: 'Already set', 'nothing-found': 'Nothing found', manual: 'Your choice' }

export function VideoRolesPanel({ rows, assets, onUse, endScreen = null, onApplyEndScreen, colors }: Props) {
  const [used, setUsed] = useState<Set<string>>(new Set())
  const [endApplied, setEndApplied] = useState(false)
  if (rows.length === 0) return null
  const byId = new Map(assets.map((a) => [a.id, a]))
  const ready = rows.filter((r) => r.status === 'suggested' && r.action.type !== 'none').length

  return (
    <section data-testid="video-roles" aria-label="For this video" style={{ marginTop: 12, padding: 12, border: `1px solid ${colors.border}`, borderRadius: 10 }}>
      <div style={{ fontSize: 12, fontWeight: 800 }}>For this video</div>
      <p style={{ margin: '4px 0 8px', fontSize: 10, color: colors.muted }}>
        The parts of this video and what the business&apos;s own website has for each. The list comes from the video&apos;s layers, not from looking at the footage.
        Nothing changes until you click Use. {ready > 0 ? `${ready} ready.` : ''}
      </p>
      <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
        {rows.map((r) => {
          const a = r.assetId ? byId.get(r.assetId) : undefined
          const can = r.action.type !== 'none'
          const done = used.has(r.role)
          return (
            <li key={r.role} data-role={r.role} data-status={r.status} style={{ display: 'flex', gap: 10, alignItems: 'flex-start', padding: '6px 0', borderTop: `1px solid ${colors.border}` }}>
              {a && (
                <img src={a.editedDataUrl || a.previewUrl} alt={r.suggestion || r.label} style={{ width: 56, height: 40, objectFit: 'cover', borderRadius: 6, flexShrink: 0 }} />
              )}
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 12 }}>
                  <strong>{r.label}</strong>{' '}
                  <span style={{ fontSize: 10, color: colors.muted }}>{STATUS_LABEL[r.status]}</span>
                </div>
                {r.current && <div style={{ fontSize: 11, color: colors.muted, overflowWrap: 'anywhere' }}>Now: {r.current}</div>}
                {r.suggestion && (
                  <div style={{ fontSize: 12, overflowWrap: 'anywhere' }}>
                    {r.suggestion}{' '}
                    {r.origin && <em style={{ fontSize: 10, color: colors.muted }}>({r.origin === 'composed' ? 'drafted from their facts' : r.origin === 'extracted' ? 'their own words' : 'from their website'})</em>}
                    {r.sourceUrl && <> <a href={r.sourceUrl} target="_blank" rel="noopener noreferrer" style={{ fontSize: 10, color: colors.cyan }}>source</a></>}
                  </div>
                )}
                {r.note && <div style={{ fontSize: 10, color: colors.muted }}>{r.note}</div>}
                {!r.suggestion && !r.note && r.why && <div style={{ fontSize: 10, color: colors.muted }}>{r.why}</div>}
              </div>
              {can && (
                <button
                  type="button" data-testid={`use-${r.role}`} aria-label={`${r.status === 'set' ? 'Replace' : 'Use'} ${r.label}`}
                  onClick={() => { onUse(r); setUsed((p) => new Set(p).add(r.role)) }}
                  style={{ border: `1px solid ${colors.border}`, borderRadius: 8, padding: '2px 10px', fontSize: 11, background: 'transparent', color: done ? colors.muted : colors.cyan, flexShrink: 0 }}
                >
                  {done ? 'Used' : r.status === 'set' ? 'Replace' : 'Use'}
                </button>
              )}
            </li>
          )
        })}
      </ul>
      {endScreen && (
        <div data-testid="end-screen" style={{ marginTop: 8, paddingTop: 8, borderTop: `1px solid ${colors.border}` }}>
          <div style={{ fontSize: 12, fontWeight: 800 }}>End screen</div>
          {endScreen.changes.length === 0 ? (
            <p style={{ margin: '2px 0 0', fontSize: 11, color: colors.muted }}>Ready. It will show: {endScreen.shows.join(' · ') || 'nothing yet'}.</p>
          ) : (
            <>
              <p style={{ margin: '2px 0 4px', fontSize: 11, color: colors.muted }}>Clicking the button makes these changes, and nothing else:</p>
              <ul style={{ margin: 0, paddingLeft: 16, fontSize: 11 }}>
                {endScreen.changes.map((c) => (
                  <li key={c.key} data-change={c.key}>
                    {c.label}: {c.from ? `${c.from} → ` : ''}{c.to}
                    {c.sourceUrl && <> <a href={c.sourceUrl} target="_blank" rel="noopener noreferrer" style={{ color: colors.cyan }}>source</a></>}
                  </li>
                ))}
              </ul>
              <p style={{ margin: '4px 0', fontSize: 10, color: colors.muted }}>The end screen will show: {endScreen.shows.join(' · ')}. Values you already set are kept.</p>
              {onApplyEndScreen && (
                <button type="button" data-testid="apply-end-screen" disabled={endApplied} onClick={() => { onApplyEndScreen(endScreen); setEndApplied(true) }}
                  style={{ border: `1px solid ${colors.border}`, borderRadius: 8, padding: '2px 10px', fontSize: 11, background: 'transparent', color: endApplied ? colors.muted : colors.cyan }}>
                  {endApplied ? 'Applied' : 'Fill the end screen'}
                </button>
              )}
            </>
          )}
        </div>
      )}
    </section>
  )
}
