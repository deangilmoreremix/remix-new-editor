'use client'
/**
 * Review panel for the business profile found by Deep / Complete discovery.
 * Every fact shows its source page; nothing is applied until the user clicks.
 * Offers that have expired are hidden by default; facts without a stated end
 * date are marked "validity unknown" so they are confirmed, not assumed.
 */
import { isSeasonalOffer, videoIdeas } from './videoIdeas'
import { useMemo, useState } from 'react'
import { originalOf, type EditKind, type ProfileEdit } from './profileEdits'
import type { ProfileDiff } from './savedProfile'
import { COMPLETENESS_LABEL, evaluateCompleteness } from './discoveryCompleteness'
import type { DiscoveredAsset } from './types'
import { exportFileName, profileToCsv, profileToJson } from './profileExport'
import { BusinessOverview } from './BusinessOverview'
import { usePlanSelection } from './planUiStore'
import {
  describeProfileHours,
  isExpired,
  type ApplicableFact,
  type BeamBusinessProfile,
  type Sourcing,
} from './beamProfileContent'

interface Props {
  profile: BeamBusinessProfile | null
  /** Item 24: when this profile was saved on the client, and (after a refresh) what changed since. */
  saved?: { savedAt: string; stale: boolean; changes: ProfileDiff[] } | null
  onApply: (item: ApplicableFact) => void
  /** When given, the panel also says what was found per kind of content and why anything is missing. */
  assets?: readonly DiscoveredAsset[]
  /** Current business form values, so the overview can say what applying would replace. */
  client?: { businessName?: string; phone?: string; email?: string; website?: string; location?: string; brandDescription?: string }
  /** Business details, refresh and save, shown in the overview when given. */
  onApplyClient?: (patch: Record<string, string>) => void
  onRefresh?: () => void
  onSave?: () => void
  /** Correct a found fact by hand (Advanced Editing). */
  onEdit?: (edit: ProfileEdit) => void
  /** Colour tokens come from the modal so this panel matches its styling. */
  colors: { cyan: string; muted: string; border: string; text?: string }
}

const host = (url: string): string => { try { return new URL(url).hostname.replace(/^www\./, '') } catch { return url } }

function Source({ s, color }: { s: Sourcing; color: string }) {
  return (
    <a href={s.source_url} target="_blank" rel="noopener noreferrer" style={{ color, fontSize: 10 }} title={`Found on ${s.source_url}`}>
      {host(s.source_url)}
    </a>
  )
}

function download(name: string, mime: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: `${mime};charset=utf-8` }))
  const a = document.createElement('a')
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function BusinessProfilePanel({ profile, saved, onApply, assets, client, onApplyClient, onRefresh, onSave, onEdit, colors }: Props) {
  const [showExpired, setShowExpired] = useState(false)
  const [applied, setApplied] = useState<Set<string>>(new Set())
  /** Which row is being corrected by hand, and the text typed so far (kept here: rows are rebuilt every render). */
  const [editingId, setEditingId] = useState<string | null>(null)
  const [draft, setDraft] = useState('')
  const [picked, setPicked] = usePlanSelection()
  const offers = useMemo(() => (profile?.offers ?? []).filter((o) => showExpired || !isExpired(o.valid_until)), [profile, showExpired])
  const completeness = useMemo(() => (assets && profile ? evaluateCompleteness({ profile, assets }) : []), [assets, profile])
  if (!profile) return null

  const hidden = (profile.offers ?? []).length - offers.length
  const hours = describeProfileHours(profile.opening_hours)
  const apply = (key: string, item: ApplicableFact) => { onApply(item); setApplied((prev) => new Set(prev).add(key)) }
  const feature = (kind: 'products' | 'services', name: string) => {
    const cur = picked[kind]
    setPicked({ ...picked, [kind]: cur.includes(name) ? cur.filter((n) => n !== name) : [...cur, name] })
  }
  const Row = ({ id, label, src, item, note, pick, edit }: { id: string; label: string; src: Sourcing; item?: ApplicableFact; note?: string; pick?: { kind: 'products' | 'services'; name: string }; edit?: { kind: EditKind; text: string } }) => {
    const featured = Boolean(pick && picked[pick.kind].includes(pick.name))
    const small = { border: `1px solid ${colors.border}`, borderRadius: 8, padding: '2px 10px', fontSize: 11, background: 'transparent', flexShrink: 0 } as const
    return (
      <li style={{ display: 'flex', gap: 8, alignItems: 'baseline', justifyContent: 'space-between', padding: '4px 0' }}>
        <span style={{ fontSize: 12, minWidth: 0, overflowWrap: 'anywhere' }}>
          {editingId === id && edit ? (
            <span style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
              <input autoFocus aria-label={`Edit ${edit.kind.replace('_', ' ')}`} data-testid="profile-edit-input" value={draft} onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') { onEdit?.({ kind: edit.kind, original: originalOf(src, edit.text), value: draft }); setEditingId(null) } if (e.key === 'Escape') setEditingId(null) }}
                style={{ fontSize: 12, minWidth: 200, padding: '2px 6px', borderRadius: 6, border: `1px solid ${colors.border}`, background: 'transparent', color: 'inherit' }} />
              <button type="button" data-testid="profile-edit-save" onClick={() => { onEdit?.({ kind: edit.kind, original: originalOf(src, edit.text), value: draft }); setEditingId(null) }} style={{ ...small, color: colors.cyan }}>Save</button>
              <button type="button" onClick={() => setEditingId(null)} style={{ ...small, color: colors.muted }}>Cancel</button>
            </span>
          ) : <>{label}{src.edited ? <em style={{ color: colors.cyan, fontSize: 10 }}> (edited by you)</em> : null}</>} {note && <em style={{ color: colors.muted, fontSize: 10 }}>({note})</em>} <Source s={src} color={colors.cyan} />
        </span>
        <span style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
          {onEdit && edit && edit.text && editingId !== id && (
            <button type="button" data-testid="profile-edit" aria-label={`Edit: ${label}`} onClick={() => { setDraft(edit.text); setEditingId(id) }} style={{ ...small, color: colors.muted }}>Edit</button>
          )}
          {pick && pick.name && (
            <button type="button" onClick={() => feature(pick.kind, pick.name)} aria-label={`Feature ${pick.name}`} aria-pressed={featured}
              style={{ ...small, color: featured ? colors.muted : colors.cyan }}>
              {featured ? 'Featured' : 'Feature in video'}
            </button>
          )}
          {item && (
            <button type="button" onClick={() => apply(id, item)} aria-label={`Use: ${label}`} style={{ ...small, color: applied.has(id) ? colors.muted : colors.cyan }}>
              {applied.has(id) ? 'Used' : 'Use'}
            </button>
          )}
        </span>
      </li>
    )
  }
  const Section = ({ title, count, children }: { title: string; count: number; children: React.ReactNode }) =>
    count === 0 ? null : (
      <section style={{ marginTop: 10 }}>
        <h4 style={{ fontSize: 11, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '.04em', color: colors.muted }}>{title} ({count})</h4>
        <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>{children}</ul>
      </section>
    )

  return (
    <div data-testid="business-profile-panel" style={{ marginTop: 12, padding: 12, border: `1px solid ${colors.border}`, borderRadius: 10 }}>
      <div style={{ fontSize: 12, fontWeight: 800 }}>Found on the website — review before using</div>
      <p style={{ margin: '4px 0 0', fontSize: 10, color: colors.muted }}>
        Facts are quoted from the business&apos;s own pages. Check offers, prices and quotes before they appear in a video.
      </p>
      <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
        {(['csv', 'json'] as const).map((ext) => (
          <button key={ext} type="button" data-testid={`profile-export-${ext}`} aria-label={`Download profile as ${ext.toUpperCase()}`}
            onClick={() => download(exportFileName(profile.name, ext), ext === 'csv' ? 'text/csv' : 'application/json', ext === 'csv' ? profileToCsv(profile) : profileToJson(profile))}
            style={{ border: `1px solid ${colors.border}`, borderRadius: 8, padding: '2px 10px', fontSize: 10, background: 'transparent', color: colors.muted }}>
            Download {ext.toUpperCase()}
          </button>
        ))}
        {onRefresh && <button type="button" data-testid="overview-refresh" onClick={onRefresh} style={{ border: `1px solid ${colors.border}`, borderRadius: 8, padding: '2px 10px', fontSize: 10, background: 'transparent', color: colors.cyan }}>Refresh from the website</button>}
        {onSave && <button type="button" data-testid="overview-save" onClick={onSave} style={{ border: `1px solid ${colors.border}`, borderRadius: 8, padding: '2px 10px', fontSize: 10, background: 'transparent', color: colors.cyan }}>Save business</button>}
      </div>
      {saved && (
        <p data-testid="saved-profile-note" style={{ margin: '4px 0 0', fontSize: 10, color: colors.muted }}>
          Saved {new Date(saved.savedAt).toLocaleDateString()}{saved.stale ? ' — over a week old, run Deep discovery to refresh before relying on prices and offers.' : '.'}
          {saved.changes.length > 0 && ` Changed since: ${saved.changes.map((c) => `${c.section.replace('_', ' ')} (+${c.added} −${c.removed})`).join(', ')}. Save the client to keep the new version.`}
        </p>
      )}
      <BusinessOverview profile={profile} assets={assets} client={client} onApplyClient={onApplyClient} colors={colors} />
      {completeness.length > 0 && (
        <section data-testid="discovery-completeness" style={{ marginTop: 10 }}>
          <h4 style={{ fontSize: 11, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '.04em', color: colors.muted }}>What was found</h4>
          <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
            {completeness.map((c) => (
              <li key={c.id} style={{ fontSize: 11, padding: '2px 0' }} title={c.note}>
                <strong>{c.label}</strong>: {COMPLETENESS_LABEL[c.status]}{c.count > 0 ? ` (${c.count})` : ''} <span style={{ color: colors.muted, fontSize: 10 }}>{c.note}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {videoIdeas(profile).length > 0 && (
        <section data-testid="video-ideas" style={{ marginTop: 10 }}>
          <h4 style={{ fontSize: 11, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '.04em', color: colors.muted }}>Video ideas (suggestions)</h4>
          <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
            {videoIdeas(profile).map((v) => <li key={v.id} style={{ fontSize: 12, padding: '2px 0' }}><strong>{v.title}</strong> <span style={{ fontSize: 10, color: colors.muted }}>{v.because}</span></li>)}
          </ul>
        </section>
      )}
      <Section title="Products" count={(profile.products ?? []).length}>
        {(profile.products ?? []).slice(0, 12).map((p, i) => (
          <Row key={`p${i}`} id={`p${i}`} edit={{ kind: 'product', text: p.name ?? '' }} label={`${p.name}${p.price ? ` — ${p.price}` : ''}`} src={p}
            item={{ kind: 'product', fact: p }} note={p.price ? 'price as published' : undefined} pick={{ kind: 'products', name: (p.name ?? '').trim() }} />
        ))}
      </Section>
      <Section title="Services" count={(profile.services ?? []).length}>
        {(profile.services ?? []).slice(0, 12).map((p, i) => (
          <Row key={`s${i}`} id={`s${i}`} edit={{ kind: 'service', text: p.name ?? '' }} label={p.name ?? ''} src={p} item={{ kind: 'product', fact: p }} pick={{ kind: 'services', name: (p.name ?? '').trim() }} />
        ))}
      </Section>
      <Section title="Offers" count={offers.length}>
        {offers.slice(0, 8).map((o, i) => (
          <Row key={`o${i}`} id={`o${i}`} edit={{ kind: 'offer', text: o.text }} label={o.text} src={o} item={{ kind: 'offer', fact: o }}
            note={`${isSeasonalOffer(o.text) ? 'seasonal; ' : ''}${o.valid_until ? (isExpired(o.valid_until) ? `expired ${o.valid_until}` : `until ${o.valid_until}`) : 'validity unknown — confirm'}`} />
        ))}
        {hidden > 0 && (
          <li><button type="button" onClick={() => setShowExpired((v) => !v)} style={{ fontSize: 10, color: colors.cyan, background: 'none', border: 0 }}>
            {showExpired ? 'Hide' : `Show ${hidden}`} expired
          </button></li>
        )}
      </Section>
      <Section title="Why choose them" count={(profile.selling_points ?? []).length}>
        {(profile.selling_points ?? []).slice(0, 8).map((p, i) => (
          <Row key={`w${i}`} id={`w${i}`} edit={{ kind: 'selling_point', text: p.text }} label={p.text} src={p} item={{ kind: 'selling_point', fact: p }} note={`${p.kind}; stated by the business`} />
        ))}
      </Section>
      <Section title="Questions they answer" count={(profile.faqs ?? []).length}>
        {(profile.faqs ?? []).slice(0, 6).map((f, i) => (
          <Row key={`q${i}`} id={`q${i}`} label={f.question} src={f} note={f.answer.length > 120 ? `${f.answer.slice(0, 120)}…` : f.answer} />
        ))}
      </Section>
      <Section title="Published events" count={(profile.events ?? []).length}>
        {(profile.events ?? []).slice(0, 6).map((e, i) => (
          <Row key={`e${i}`} id={`e${i}`} label={e.name} src={e} note={[e.start_date, e.location].filter(Boolean).join(' · ') || 'date not stated'} />
        ))}
      </Section>
      <Section title="Calls to action" count={(profile.ctas ?? []).length}>
        {(profile.ctas ?? []).slice(0, 8).map((c, i) => (
          <Row key={`c${i}`} id={`c${i}`} edit={{ kind: 'cta', text: c.text }} label={`${c.text} → ${host(c.url)}`} src={c} item={{ kind: 'cta', fact: c }} note={c.intent} />
        ))}
      </Section>
      <Section title="Customer quotes" count={(profile.testimonials ?? []).length}>
        {(profile.testimonials ?? []).slice(0, 5).map((t, i) => (
          <Row key={`t${i}`} id={`t${i}`} label={`“${t.text}”${t.author ? ` — ${t.author}` : ''}`} src={t} note={`${t.kind === 'review' ? `published review${typeof t.rating === 'number' ? `, rated ${t.rating}` : ''}; ` : ''}get permission before using a customer's words`} />
        ))}
      </Section>
      {profile.rating_summary && (
        <p data-testid="rating-summary" style={{ margin: '6px 0 0', fontSize: 11 }}>
          The site publishes an average rating of <strong>{profile.rating_summary.value}{profile.rating_summary.best ? ` out of ${profile.rating_summary.best}` : ''}</strong>
          {profile.rating_summary.count ? ` from ${profile.rating_summary.count} reviews` : ''} <Source s={profile.rating_summary} color={colors.cyan} />. Quote it only as the site states it.
        </p>
      )}
      <Section title="Locations" count={(profile.locations ?? []).length}>
        {(profile.locations ?? []).slice(0, 10).map((l, i) => (
          <Row key={`l${i}`} id={`l${i}`} label={[l.name, l.address].filter(Boolean).join(' — ')} src={l} item={{ kind: 'location', fact: l }} note={(profile.locations ?? []).length > 1 ? 'pick the branch this video is for' : undefined} />
        ))}
      </Section>
      {hours.length > 0 && (
        <section style={{ marginTop: 10 }}>
          <h4 style={{ fontSize: 11, fontWeight: 800, textTransform: 'uppercase', color: colors.muted }}>Opening hours (from the website — check they match the map listing)</h4>
          <div style={{ fontSize: 12 }}>{hours.join(' · ')}</div>
        </section>
      )}
      {profile.about_text && profile.about_source_url && (
        <section style={{ marginTop: 10 }}>
          <h4 style={{ fontSize: 11, fontWeight: 800, textTransform: 'uppercase', color: colors.muted }}>About</h4>
          <p style={{ fontSize: 12, margin: '2px 0' }}>{profile.about_text}</p>
          <button type="button" onClick={() => apply('about', { kind: 'about', text: profile.about_text ?? '' })} style={{ fontSize: 11, color: colors.cyan, background: 'none', border: 0 }}>
            {applied.has('about') ? 'Used as description' : 'Use as description'}
          </button>{' '}
          <Source s={{ source_url: profile.about_source_url }} color={colors.cyan} />
        </section>
      )}
    </div>
  )
}
