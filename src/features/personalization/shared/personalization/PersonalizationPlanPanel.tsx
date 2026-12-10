'use client'
/**
 * "Prepare this video": choose what the video should promote, review what the business's website offers for each
 * part of it, and apply the ticked recommendations in one click. Every row shows where it came from and why. Rows
 * that would replace something you already set are unticked. Applying can be undone.
 *
 * Nothing here starts a paid generation. Script lines are text to copy.
 */
import { useEffect, useMemo, useState } from 'react'
import { GROUP_LABEL, GROUP_ORDER, planReadiness, type PlanItem } from './personalizationPlan'
import { withAlternative, type PlanApplyResult } from './planApply'
import type { ProfileProduct } from './beamProfileContent'
import type { DiscoveredAsset } from './types'

export interface PlanSelection { products: string[]; services: string[] }

interface Props {
  plan: PlanItem[]
  catalog: { products: ProfileProduct[]; services: ProfileProduct[] }
  selection: PlanSelection
  onSelectionChange: (next: PlanSelection) => void
  assets: readonly DiscoveredAsset[]
  /** Applies the chosen items. The caller wires the real personalization controls. */
  onApply: (items: PlanItem[]) => Promise<PlanApplyResult>
  colors: { cyan: string; muted: string; border: string }
  /** Opens the existing image editor (background removal, crop, edit with AI) on a discovered photo. */
  onEditAsset?: (asset: DiscoveredAsset) => void
  /** Puts the reviewed script line in the spoken-line box. Text only; speech is generated when the person asks. */
  onUseAsScript?: (text: string) => void
}

const STATUS: Record<PlanItem['status'], string> = { ready: 'Ready', conflict: 'You already set this', 'nothing-found': 'Nothing found', info: 'For your information' }

export function PersonalizationPlanPanel({ plan, catalog, selection, onSelectionChange, assets, onApply, colors, onEditAsset, onUseAsScript }: Props) {
  const [ticked, setTicked] = useState<Record<string, boolean>>({})
  const [alt, setAlt] = useState<Record<string, number>>({})
  const [busy, setBusy] = useState(false)
  const [last, setLast] = useState<{ result: PlanApplyResult; count: number } | null>(null)
  const [copied, setCopied] = useState('')
  const byAsset = useMemo(() => new Map(assets.map((a) => [a.id, a])), [assets])

  // A new plan (different selection or discovery) starts from its own defaults, but keeps what the user already ticked by hand.
  const planKey = plan.map((p) => `${p.id}:${p.status}`).join('|')
  useEffect(() => { setAlt({}) }, [planKey])

  const effective = (it: PlanItem): PlanItem => {
    const i = alt[it.id]
    return i !== undefined && it.alternatives[i] ? withAlternative(it, it.alternatives[i]) : it
  }
  const applicable = (it: PlanItem) => (it.status === 'ready' || it.status === 'conflict') && it.action.type !== 'none' && it.action.type !== 'copy'
  const isOn = (it: PlanItem) => (it.id in ticked ? ticked[it.id] : it.selectedByDefault) && applicable(it)
  const chosen = plan.filter(isOn).map(effective)
  const readiness = useMemo(() => planReadiness(plan), [plan])

  if (plan.length === 0 && catalog.products.length === 0 && catalog.services.length === 0) return null

  const toggleName = (kind: 'products' | 'services', name: string) => {
    const cur = selection[kind]
    onSelectionChange({ ...selection, [kind]: cur.includes(name) ? cur.filter((n) => n !== name) : [...cur, name] })
  }

  const apply = async () => {
    setBusy(true)
    try { const result = await onApply(chosen); setLast({ result, count: result.applied.length }) } finally { setBusy(false) }
  }

  const groups = GROUP_ORDER.map((g) => ({ g, items: plan.filter((p) => p.group === g) })).filter((x) => x.items.length > 0)

  return (
    <section data-testid="personalization-plan" aria-label="Prepare this video" style={{ marginTop: 12, padding: 12, border: `1px solid ${colors.border}`, borderRadius: 10 }}>
      <div style={{ fontSize: 12, fontWeight: 800 }}>Prepare this video from the business&apos;s website</div>
      <p style={{ margin: '4px 0 8px', fontSize: 10, color: colors.muted }}>
        Choose what the video should promote, review what was found for each part, and apply the ticked ones together. Everything is editable afterwards.
        Nothing here uses AI credits.
      </p>

      {(catalog.products.length > 0 || catalog.services.length > 0) && (
        <div data-testid="plan-picker" style={{ marginBottom: 8 }}>
          {([['products', 'Products', catalog.products], ['services', 'Services', catalog.services]] as const).map(([kind, title, list]) => list.length > 0 && (
            <fieldset key={kind} style={{ border: 0, padding: 0, margin: '0 0 6px' }}>
              <legend style={{ fontSize: 11, fontWeight: 700 }}>{title} to feature</legend>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {list.slice(0, 24).map((p) => {
                  const name = (p.name ?? '').trim()
                  const on = selection[kind].includes(name)
                  return (
                    <label key={name} data-testid={`pick-${kind}-${name}`} style={{ display: 'inline-flex', gap: 4, alignItems: 'center', fontSize: 11, border: `1px solid ${colors.border}`, borderRadius: 14, padding: '2px 8px', background: on ? 'rgba(0,200,255,.12)' : 'transparent' }}>
                      <input type="checkbox" checked={on} onChange={() => toggleName(kind, name)} />
                      {name}{p.price ? <span style={{ color: colors.muted }}> · {p.price}</span> : null}{p.availability === 'out_of_stock' ? <span style={{ color: colors.muted }}> · out of stock</span> : null}
                    </label>
                  )
                })}
              </div>
            </fieldset>
          ))}
        </div>
      )}

      {plan.length > 0 && (
        <p data-testid="plan-readiness" style={{ margin: '0 0 6px', fontSize: 10, color: colors.muted }}>
          {readiness.ready} of {readiness.ready + readiness.missing.length} parts can be filled from the website.
          {readiness.missing.length > 0 ? ` Missing: ${readiness.missing.slice(0, 4).join(', ')}.` : ''}
        </p>
      )}

      {groups.map(({ g, items }) => (
        <div key={g} data-group={g} style={{ borderTop: `1px solid ${colors.border}`, paddingTop: 6, marginTop: 6 }}>
          <div style={{ fontSize: 11, fontWeight: 800 }}>{GROUP_LABEL[g]}</div>
          <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
            {items.map((it) => {
              const eff = effective(it)
              const a = eff.assetId ? byAsset.get(eff.assetId) : undefined
              const can = applicable(it)
              return (
                <li key={it.id} data-item={it.id} data-status={it.status} style={{ display: 'flex', gap: 8, alignItems: 'flex-start', padding: '4px 0' }}>
                  <input type="checkbox" data-testid={`tick-${it.id}`} aria-label={`Apply ${it.label}`} disabled={!can} checked={isOn(it)} onChange={(e) => setTicked((p) => ({ ...p, [it.id]: e.target.checked }))} style={{ marginTop: 3 }} />
                  {a && (
                    <img src={a.editedDataUrl || a.previewUrl} alt={eff.proposed || it.label} style={{ width: 52, height: 38, objectFit: 'cover', borderRadius: 6, flexShrink: 0 }} />
                  )}
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 12 }}><strong>{it.label}</strong> <span style={{ fontSize: 10, color: colors.muted }}>{STATUS[it.status]}</span></div>
                    {eff.proposed && <div style={{ fontSize: 12, overflowWrap: 'anywhere' }}>{eff.proposed}{eff.sourceUrl && <> <a href={eff.sourceUrl} target="_blank" rel="noopener noreferrer" style={{ fontSize: 10, color: colors.cyan }}>source</a></>}</div>}
                    {it.id === 'brand.colors' && it.action.type === 'brandColors' && (
                      <div data-testid="brand-swatches" style={{ display: 'flex', gap: 4, alignItems: 'center', marginTop: 2 }}>
                        {[it.action.primary, it.action.accent].filter(Boolean).map((c) => <span key={c} title={c} style={{ width: 18, height: 18, borderRadius: 4, background: c, border: `1px solid ${colors.border}` }} />)}
                      </div>
                    )}
                    {it.current && <div style={{ fontSize: 11, color: colors.muted, overflowWrap: 'anywhere' }}>Now: {it.current}</div>}
                    <div style={{ fontSize: 10, color: colors.muted }}>{it.note ? `${it.note} ` : ''}{it.reason}</div>
                    {it.id === 'script.spokesperson' && it.alternatives.length > 0 && (
                      <div data-testid="spokesperson-candidates" style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginTop: 2 }}>
                        {it.alternatives.map((o) => {
                          const pa = o.assetId ? byAsset.get(o.assetId) : undefined
                          return pa ? (
                            <a key={o.assetId} href={o.sourceUrl} target="_blank" rel="noopener noreferrer" title={`${o.label} (opens the page it came from)`}>
                              <img src={pa.editedDataUrl || pa.previewUrl} alt={o.label} style={{ width: 40, height: 40, objectFit: 'cover', borderRadius: 6 }} />
                            </a>
                          ) : null
                        })}
                      </div>
                    )}
                    {it.id !== 'script.spokesperson' && it.alternatives.length > 0 && (
                      <label style={{ fontSize: 10, color: colors.muted }}>
                        Other options{' '}
                        <select data-testid={`alt-${it.id}`} value={alt[it.id] ?? -1} onChange={(e) => setAlt((p) => ({ ...p, [it.id]: Number(e.target.value) }))} style={{ fontSize: 10, maxWidth: 220 }}>
                          <option value={-1}>Suggested</option>
                          {it.alternatives.map((o, i) => <option key={i} value={i}>{o.label}</option>)}
                        </select>
                      </label>
                    )}
                    {a && onEditAsset && it.status !== 'nothing-found' && (
                      <button type="button" data-testid={`edit-${it.id}`} onClick={() => onEditAsset(a)}
                        style={{ marginTop: 2, marginRight: 6, border: `1px solid ${colors.border}`, borderRadius: 8, padding: '1px 8px', fontSize: 10, background: 'transparent', color: colors.cyan }}>
                        Edit image
                      </button>
                    )}
                    {it.action.type === 'copy' && (
                      <button type="button" data-testid={`copy-${it.id}`} onClick={() => { void navigator.clipboard?.writeText(it.action.type === 'copy' ? it.action.text : ''); setCopied(it.id) }}
                        style={{ marginTop: 2, border: `1px solid ${colors.border}`, borderRadius: 8, padding: '1px 8px', fontSize: 10, background: 'transparent', color: colors.cyan }}>
                        {copied === it.id ? 'Copied' : 'Copy'}
                      </button>
                    )}
                    {it.id === 'script.lines' && it.action.type === 'copy' && onUseAsScript && (
                      <button type="button" data-testid="use-as-script" onClick={() => { if (it.action.type === 'copy') onUseAsScript(it.action.text) }}
                        style={{ marginTop: 2, marginLeft: 6, border: `1px solid ${colors.border}`, borderRadius: 8, padding: '1px 8px', fontSize: 10, background: 'transparent', color: colors.cyan }}>
                        Use as spoken line
                      </button>
                    )}
                  </div>
                </li>
              )
            })}
          </ul>
        </div>
      ))}

      {plan.length > 0 && (
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginTop: 10 }}>
          <button type="button" data-testid="apply-plan" disabled={busy || chosen.length === 0} onClick={() => void apply()}
            style={{ border: `1px solid ${colors.cyan}`, borderRadius: 8, padding: '4px 12px', fontSize: 12, background: 'transparent', color: colors.cyan }}>
            {busy ? 'Applying…' : `Apply selected recommendations (${chosen.length})`}
          </button>
          {last && last.result.applied.length > 0 && (
            <button type="button" data-testid="undo-plan" onClick={() => { last.result.undo(); setLast(null) }}
              style={{ border: `1px solid ${colors.border}`, borderRadius: 8, padding: '4px 12px', fontSize: 12, background: 'transparent', color: colors.muted }}>
              Undo
            </button>
          )}
          {last && (
            <span data-testid="plan-result" role="status" style={{ fontSize: 11, color: colors.muted }}>
              {last.count} applied{last.result.failed.length > 0 ? `, ${last.result.failed.length} could not be applied (${last.result.failed.map((f) => f.message).slice(0, 2).join('; ')})` : ''}.
              {last.count > 0 ? ' Check the preview. You can edit anything or undo.' : ''}
            </span>
          )}
        </div>
      )}
    </section>
  )
}
