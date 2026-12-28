'use client'
/**
 * The right-hand side of the modern "What we found" card: one row of tabs, and only the tabs that have something
 * in them. Photos opens first. Every fact is one row (the value, "Found on host · page", a quiet Use button) in
 * the same words the panel used before, so nothing about what is applied or when has changed — only how it reads.
 */
import { useMemo, useState, type ReactNode } from 'react'
import { C, badgeStyle } from './tokens'
import { FoundEmpty, FoundGroup, FoundRow } from './FoundRows'
import { isWebsiteVideoUrl, websiteVideoName } from '../websiteVideo'
import { displayHost } from '../displayUrl'
import { applicableInfo, businessOverview, type InfoChoice } from '../businessOverview'
import { describeProfileHours, fontLook, isExpired, offerTerms, type ApplicableFact, type BeamBusinessProfile } from '../beamProfileContent'
import { isSeasonalOffer, videoIdeas } from '../videoIdeas'
import type { IdentityCheck } from '../businessIdentity'
import { readBrandStyle } from '../brandStyle'
import { originalOf, type EditKind, type ProfileEdit } from '../profileEdits'
import { usePlanSelection } from '../planUiStore'
import { COMPLETENESS_LABEL, evaluateCompleteness } from '../discoveryCompleteness'
import { exportFileName, profileToCsv, profileToJson } from '../profileExport'
import type { ProfileDiff } from '../savedProfile'
import type { DiscoveredAsset } from '../types'

export type FoundTabId = 'photos' | 'overview' | 'offers' | 'brand' | 'contact' | 'reviews'
const LABEL: Record<FoundTabId, string> = { photos: 'Photos', overview: 'Overview', offers: 'Services & offers', brand: 'Brand', contact: 'Contact & hours', reviews: 'Reviews & questions' }

interface Props {
  profile: BeamBusinessProfile | null
  /** The photo grid, already built by the step (it owns the selection and background-removal state). */
  photos: ReactNode
  photoCount: number
  /** Absent for visitors who are not signed in: they see photos only. */
  onApply?: (item: ApplicableFact) => void
  client?: { businessName?: string; phone?: string; email?: string; website?: string; location?: string; brandDescription?: string }
  onApplyClient?: (patch: Record<string, string>) => void
  /** Puts the colors found on the website straight on the video (primary first, then accent). */
  onApplyColors?: (colors: { primary?: string; accent?: string }) => void
  /** Makes a video the website publishes the video of this project. Only called when the person presses its button. */
  onUseVideo?: (url: string) => Promise<void>
  /** Lets the footer say plainly what was not published on the pages we read. */
  assets?: readonly DiscoveredAsset[]
  /** When this business was saved before, and what changed since. */
  saved?: { savedAt: string; stale: boolean; changes: ProfileDiff[] } | null
  discovering?: boolean
  /** Keep the Photos tab even at zero, so removed photos can still be restored. */
  photosTabAlways?: boolean
  /** Which tab opens first; defaults to photos when there are photos, otherwise the first tab with content. */
  initialTab?: FoundTabId
  /** Whether the website is the business that was picked (searched record vs what the site states). */
  identity?: IdentityCheck | null
  /** Lets the customer correct a found fact by hand; the correction wins over the website's wording. */
  onEdit?: (edit: ProfileEdit) => void
}

const swatch = (hex: string) => (
  <span key={hex} title={hex} style={{ display: 'inline-block', width: 22, height: 22, borderRadius: 7, background: hex, border: `1px solid ${C.borderStrong}`, marginRight: 6 }} />
)
const isHex = (v: unknown): v is string => typeof v === 'string' && /^#[0-9a-f]{3,8}$/i.test(v.trim())

function download(name: string, mime: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: `${mime};charset=utf-8` }))
  const a = document.createElement('a')
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

const AVAILABILITY_NOTE: Record<string, string> = { in_stock: 'in stock', out_of_stock: 'out of stock', preorder: 'pre-order', limited: 'limited stock' }

// What each selling-point kind means, in plain words.
const KIND_NOTE: Record<string, string> = { specialty: 'specialty', service_area: 'area they serve', ownership: 'ownership', credential: 'credential', experience: 'experience', award: 'award', guarantee: 'guarantee' }

export function FoundContentTabs({ onEdit, identity, profile, photos, photoCount, onApply, client, onApplyClient, onApplyColors, onUseVideo, assets, saved, discovering, photosTabAlways, initialTab }: Props) {
  const [picked, setPicked] = usePlanSelection()
  const [used, setUsed] = useState<Set<string>>(new Set())
  const [videoState, setVideoState] = useState<Record<string, 'loading' | 'done' | string>>({})
  const [showExpired, setShowExpired] = useState(false)
  const facts = Boolean(profile && onApply)

  const offers = useMemo(() => (profile?.offers ?? []).filter((o) => showExpired || !isExpired(o.valid_until)), [profile, showExpired])
  const hiddenOffers = (profile?.offers ?? []).length - offers.length
  const info = useMemo<InfoChoice[]>(() => applicableInfo({ profile, client }), [profile, client])
  const hours = describeProfileHours(profile?.opening_hours)
  const brand = profile?.brand ?? null
  const palette = [brand?.primary_color, brand?.secondary_color, brand?.accent_color, ...(brand?.palette ?? []), brand?.background_color].filter(isHex)
  const styleReading = useMemo(() => readBrandStyle(profile), [profile])
  const colorsUnique = palette.filter((c, i) => palette.findIndex((x) => x.toLowerCase() === c.toLowerCase()) === i)
  const siteVideos = onUseVideo ? (profile?.videos ?? []).filter(isWebsiteVideoUrl).filter((u, i, all) => all.indexOf(u) === i).slice(0, 6) : []

  const overviewSections = useMemo(() => (facts ? businessOverview({ profile, assets: assets ?? [], client }) : []), [facts, profile, assets, client])
  const overviewCount = overviewSections.filter((s) => s.id === 'identity' || s.id === 'brand' || s.id === 'assets').reduce((n, s) => n + s.rows.length, 0)
  const counts: Record<FoundTabId, number> = {
    photos: photoCount,
    overview: overviewCount,
    offers: facts && profile
      ? (profile.products ?? []).length + (profile.services ?? []).length + (profile.offers ?? []).length + (profile.selling_points ?? []).length + (profile.ctas ?? []).length
      : 0,
    brand: facts ? colorsUnique.length + [brand?.heading_font, brand?.body_font, brand?.headline, brand?.slogan, brand?.tagline, brand?.messaging, brand?.tone_of_voice].filter(Boolean).length + siteVideos.length : 0,
    contact: facts && profile ? info.length + (profile.locations ?? []).length + hours.length + (profile.people ?? []).length + (profile.history ?? []).length + (profile.about_text ? 1 : 0) : 0,
    reviews: facts && profile ? (profile.testimonials ?? []).length + (profile.faqs ?? []).length + (profile.events ?? []).length + (profile.rating_summary ? 1 : 0) : 0,
  }
  const tabs = (Object.keys(LABEL) as FoundTabId[]).filter((id) => counts[id] > 0 || (id === 'photos' && photosTabAlways))
  const [chosen, setChosen] = useState<FoundTabId | null>(initialTab ?? null)
  // The Overview is a summary, so it never steals the opening tab from the content it summarizes.
  const active: FoundTabId | null = chosen && tabs.includes(chosen) ? chosen : tabs.includes('photos') ? 'photos' : tabs.find((t) => t !== 'overview') ?? tabs[0] ?? null
  const completeness = useMemo(() => (assets && profile && onApply ? evaluateCompleteness({ profile, assets }) : []), [assets, profile, onApply])
  const missing = completeness.filter((c) => c.status !== 'discovered' && c.status !== 'partial')
  if (!active) {
    return <FoundEmpty>{discovering ? 'Looking through the website…' : 'Nothing has been found yet. Try Find Business Assets again, or add your own in Advanced Editing.'}</FoundEmpty>
  }

  const markUsed = (key: string) => setUsed((p) => new Set(p).add(key))
  // Only details that would not replace what the form already has; a replacement always needs its own press.
  const openInfo = info.filter((c) => !used.has(c.key) && !c.conflict)
  const useAllInfo = () => {
    if (!onApplyClient || openInfo.length === 0) return
    onApplyClient(Object.assign({}, ...openInfo.map((c) => c.patch)))
    setUsed((p) => new Set([...p, ...openInfo.map((c) => c.key)]))
  }
  const useAllRow = onApplyClient && openInfo.length > 1 ? (
    <li style={{ padding: '10px 0' }}>
      <button type="button" data-testid="overview-apply" onClick={useAllInfo} style={{ border: `1px solid ${C.cyanBorder}`, borderRadius: 9, padding: '4px 12px', minHeight: 30, fontSize: 12, fontWeight: 700, background: 'transparent', color: C.cyan, cursor: 'pointer' }}>
        Use all that do not replace anything ({openInfo.length})
      </button>
    </li>
  ) : null
  const useFact = (key: string, item: ApplicableFact) => { onApply?.(item); markUsed(key) }
  const use = (key: string, label: string, item: ApplicableFact) => ({
    label: 'Use', doneLabel: 'Used', done: used.has(key), ariaLabel: `Use: ${label}`, onClick: () => useFact(key, item),
  })
  /** The inline "Edit" for one row, when the step lets the customer correct facts. `row` carries the website's wording if it was edited before. */
  const editFor = (kind: EditKind, row: { edited?: boolean; edited_from?: string }, text: string, label: string) => (onEdit && text
    ? { value: text, label, edited: Boolean(row.edited), onSave: (v: string) => onEdit({ kind, original: originalOf(row, text), value: v }) }
    : undefined)
  /** A description, slogan or headline the customer already corrected: keep pointing the next edit at the website's wording. */
  const fromOriginal = (original: string | undefined) => (original ? { edited: true, edited_from: original } : {})
  const feature = (kind: 'products' | 'services', name: string) => {
    const cur = picked[kind]
    setPicked({ ...picked, [kind]: cur.includes(name) ? cur.filter((n) => n !== name) : [...cur, name] })
  }
  const featureAction = (kind: 'products' | 'services', name: string) => ({
    label: 'Feature in video', doneLabel: 'Featured', done: picked[kind].includes(name), ariaLabel: `Feature ${name}`, onClick: () => feature(kind, name),
  })

  return (
    <div data-testid="found-content-tabs">
      {identity && identity.verdict !== 'unknown' && (
        <p data-testid="identity-check" data-verdict={identity.verdict} role={identity.verdict === 'mismatch' ? 'alert' : 'status'}
          style={{ margin: '0 0 8px', fontSize: 12, color: identity.verdict === 'mismatch' ? C.danger : C.muted }}>
          {identity.summary}
        </p>
      )}
      <div role="tablist" aria-label="What we found" style={{ display: 'flex', gap: 4, overflowX: 'auto', borderBottom: `1px solid ${C.border}` }}>
        {tabs.map((id) => {
          const on = id === active
          return (
            <button
              key={id}
              type="button"
              role="tab"
              id={`found-tab-${id}`}
              aria-selected={on}
              aria-controls={`found-panel-${id}`}
              onClick={() => setChosen(id)}
              style={{
                background: 'transparent', border: 0, borderBottom: `2px solid ${on ? C.cyan : 'transparent'}`, marginBottom: -1,
                padding: '10px 12px', color: on ? C.text : C.muted, fontSize: 13, fontWeight: on ? 800 : 600, cursor: 'pointer', whiteSpace: 'nowrap',
              }}
            >
              {LABEL[id]}{id !== 'overview' && <>{' '}<span style={{ ...badgeStyle(on ? 'cyan' : 'muted'), marginLeft: 4 }}>{counts[id]}</span></>}
            </button>
          )
        })}
      </div>

      <div role="tabpanel" data-testid={facts ? 'business-profile-panel' : undefined} id={`found-panel-${active}`} aria-labelledby={`found-tab-${active}`} style={{ paddingTop: 6 }}>
        {active === 'photos' && photos}

        {active === 'overview' && profile && onApply && (
          <div data-testid="business-overview" aria-label="Business overview">
            {overviewSections.filter((sec) => sec.id === 'identity' || sec.id === 'brand' || sec.id === 'assets').map((sec) => (
              <FoundGroup key={sec.id} title={sec.title}>
                {sec.rows.length === 0
                  ? <li style={{ color: C.muted2, fontSize: 12, padding: '8px 0' }}>{sec.empty}</li>
                  : sec.rows.map((r, i) => <FoundRow key={i} value={`${r.label}: ${r.value}`} sourceUrl={r.sourceUrl} />)}
              </FoundGroup>
            ))}
            {info.length > 0 && onApplyClient && (
              <FoundGroup title="Business details" count={info.length}>
                {info.map((c) => (
                  <FoundRow key={c.key} value={`${c.label}: ${c.value.length > 120 ? `${c.value.slice(0, 117)}…` : c.value}`} note={c.conflict ? `replaces “${c.current}”` : undefined} sourceUrl={c.sourceUrl}
                    actions={[{ label: 'Use', doneLabel: 'Used', done: used.has(c.key), ariaLabel: `Use ${c.label}`, onClick: () => { onApplyClient(c.patch); markUsed(c.key) } }]} />
                ))}
                {useAllRow}
              </FoundGroup>
            )}
            {overviewSections.filter((sec) => sec.id === 'readiness').map((sec) => (
              <FoundGroup key={sec.id} title={sec.title}>
                {sec.rows.map((r, i) => (
                  <FoundRow key={i} value={<><strong>{r.label}:</strong> {r.value}</>} />
                ))}
              </FoundGroup>
            ))}
            {completeness.length > 0 && (
              <section data-testid="overview-completeness" style={{ marginTop: 18 }}>
                <FoundGroup title="What we looked for">
                  {completeness.map((c) => (
                    <FoundRow key={c.id} value={<><strong>{c.label}</strong>: {COMPLETENESS_LABEL[c.status]}{c.count > 0 ? ` (${c.count})` : ''}</>} note={c.note} />
                  ))}
                </FoundGroup>
              </section>
            )}
          </div>
        )}

        {active === 'offers' && profile && onApply && (
          <>
            {videoIdeas(profile).length > 0 && (
              <FoundGroup title="Video ideas (suggestions)">
                {videoIdeas(profile).map((v) => <FoundRow key={v.id} value={v.title} note={v.needs ? `${v.because} ${v.needs}.` : v.because} sourceUrl={v.sourceUrl} />)}
              </FoundGroup>
            )}
            {(profile.products ?? []).length > 0 && (
              <FoundGroup title="Products" count={(profile.products ?? []).length}>
                {(profile.products ?? []).slice(0, 12).map((p, i) => (
                  <FoundRow key={`p${i}`} edit={editFor('product', p, p.name ?? '', 'product name')} value={`${p.name}${p.price ? ` — ${p.price}` : ''}`} note={[p.price ? 'price as published' : '', p.availability ? AVAILABILITY_NOTE[p.availability] : '', (p.variants ?? []).length > 1 ? `${(p.variants ?? []).length} options` : '', p.featured ? 'featured on their site' : '', ...(p.features ?? []).slice(0, 3), ...(p.benefits ?? []).slice(0, 3), p.purchase_url ? 'buy link found' : '', (p.video_urls ?? []).length ? 'demo video on its page' : ''].filter(Boolean).join(' · ') || undefined} sourceUrl={p.source_url}
                    actions={[featureAction('products', (p.name ?? '').trim()), use(`p${i}`, p.name ?? 'product', { kind: 'product', fact: p })]} />
                ))}
              </FoundGroup>
            )}
            {(profile.services ?? []).length > 0 && (
              <FoundGroup title="Services" count={(profile.services ?? []).length}>
                {(profile.services ?? []).slice(0, 12).map((s, i) => (
                  <FoundRow key={`s${i}`} edit={editFor('service', s, s.name ?? '', 'service name')} value={s.name ?? ''} note={[s.category ?? '', s.price ? 'price as published' : '', s.featured ? 'featured on their site' : '', ...(s.features ?? []).slice(0, 2), ...(s.benefits ?? []).slice(0, 3), s.booking_url ? 'booking link found' : '', (s.video_urls ?? []).length ? 'demo video on its page' : ''].filter(Boolean).join(' · ') || undefined} sourceUrl={s.source_url}
                    actions={[featureAction('services', (s.name ?? '').trim()), use(`s${i}`, s.name ?? 'service', { kind: 'product', fact: s })]} />
                ))}
              </FoundGroup>
            )}
            {(profile.offers ?? []).length > 0 && (
              <FoundGroup title="Offers" count={offers.length}>
                {offers.slice(0, 8).map((o, i) => (
                  <FoundRow key={`o${i}`} edit={editFor('offer', o, o.text, 'offer')} value={o.text} sourceUrl={o.source_url}
                    note={`${offerTerms(o) ? `${offerTerms(o)}; ` : ''}${o.season ? `${o.season}; ` : isSeasonalOffer(o.text) ? 'seasonal; ' : ''}${o.valid_until ? (isExpired(o.valid_until) ? `expired ${o.valid_until}` : `until ${o.valid_until}`) : 'validity unknown — confirm'}`}
                    actions={[use(`o${i}`, o.text, { kind: 'offer', fact: o })]} />
                ))}
                {hiddenOffers > 0 && (
                  <li style={{ padding: '8px 0' }}>
                    <button type="button" onClick={() => setShowExpired((v) => !v)} style={{ fontSize: 12, color: C.cyan, background: 'none', border: 0, cursor: 'pointer', padding: 0 }}>
                      {showExpired ? 'Hide' : `Show ${hiddenOffers}`} expired
                    </button>
                  </li>
                )}
              </FoundGroup>
            )}
            {(profile.selling_points ?? []).length > 0 && (
              <FoundGroup title="Why choose them" count={(profile.selling_points ?? []).length}>
                {(profile.selling_points ?? []).slice(0, 8).map((w, i) => (
                  <FoundRow key={`w${i}`} edit={editFor('selling_point', w, w.text, 'selling point')} value={w.text} note={`${KIND_NOTE[w.kind] ?? w.kind}; stated by the business`} sourceUrl={w.source_url} actions={[use(`w${i}`, w.text, { kind: 'selling_point', fact: w })]} />
                ))}
              </FoundGroup>
            )}
            {(profile.ctas ?? []).length > 0 && (
              <FoundGroup title="Calls to action" count={(profile.ctas ?? []).length}>
                {(profile.ctas ?? []).slice(0, 8).map((c, i) => (
                  <FoundRow key={`c${i}`} edit={editFor('cta', c, c.text, 'call to action')} value={`${c.text} → ${displayHost(c.url)}`} note={c.detail && c.detail !== c.intent ? `${c.detail} link` : c.intent} sourceUrl={c.source_url} actions={[use(`c${i}`, c.text, { kind: 'cta', fact: c })]} />
                ))}
              </FoundGroup>
            )}
          </>
        )}

        {active === 'brand' && profile && onApply && brand && (
          <>
            {colorsUnique.length > 0 && (
              <FoundGroup title="Colors">
                <li style={{ padding: '10px 0', display: 'flex', alignItems: 'center', flexWrap: 'wrap' }}>
                  {colorsUnique.slice(0, 8).map(swatch)}
                  <span style={{ color: C.muted2, fontSize: 11, marginLeft: 6 }}>{brand?.background_color && isHex(brand.background_color) ? `Their page background is ${brand.background_color}. ` : ''}Applied together in Personalize → Prepare this video</span>
                  {onApplyColors && (
                    <button type="button" data-testid="use-site-colors" aria-label="Use these colors"
                      onClick={() => { onApplyColors({ primary: colorsUnique[0], ...(colorsUnique[1] ? { accent: colorsUnique[1] } : {}) }); markUsed('colors') }}
                      style={{ marginLeft: 10, padding: '4px 10px', borderRadius: 8, border: `1px solid ${C.borderStrong}`, background: 'transparent', color: C.text, fontSize: 12, cursor: 'pointer' }}>
                      {used.has('colors') ? 'Colors used' : 'Use these colors'}
                    </button>
                  )}
                </li>
              </FoundGroup>
            )}
            {siteVideos.length > 0 && (
              <FoundGroup title="Videos on the website">
                {siteVideos.map((u) => {
                  const st = videoState[u]
                  return (
                    <FoundRow key={u} value={websiteVideoName(u)} sourceUrl={u}
                      note={st === 'loading' ? 'Downloading in this browser…' : st && st !== 'done' ? st : 'Nothing is downloaded until you press the button.'}
                      actions={[{
                        label: 'Use as my video', doneLabel: 'In use', done: st === 'done', ariaLabel: `Use video: ${websiteVideoName(u)}`, testId: 'use-site-video',
                        onClick: () => {
                          if (st === 'loading') return
                          setVideoState((p) => ({ ...p, [u]: 'loading' }))
                          void onUseVideo!(u).then(
                            () => setVideoState((p) => ({ ...p, [u]: 'done' })),
                            (e) => setVideoState((p) => ({ ...p, [u]: e instanceof Error ? e.message : 'The video could not be added.' })),
                          )
                        },
                      }]} />
                  )
                })}
              </FoundGroup>
            )}
            {(brand.heading_font || brand.body_font) && (
              <FoundGroup title="Fonts">
                {brand.heading_font && <FoundRow value={`Headings: ${[brand.heading_font, fontLook(brand.heading_weight, brand.heading_style)].filter(Boolean).join(' ')}`} note="the video uses the closest bundled font" />}
                {brand.body_font && <FoundRow value={`Text: ${[brand.body_font, fontLook(brand.body_weight, brand.body_style)].filter(Boolean).join(' ')}`} note="the video uses the closest bundled font" />}
              </FoundGroup>
            )}
            {(brand.headline || brand.slogan || brand.tagline || brand.messaging) && (
              <FoundGroup title="Wording">
                {brand.headline && <FoundRow edit={editFor('headline', fromOriginal(profile.edited_originals?.headline), brand.headline, 'headline')} value={brand.headline} note="headline" sourceUrl={profile.about_source_url ?? undefined} actions={[use('headline', brand.headline, { kind: 'headline', text: brand.headline })]} />}
                {brand.slogan && <FoundRow edit={editFor('slogan', fromOriginal(profile.edited_originals?.slogan), brand.slogan, 'slogan')} value={brand.slogan} note="slogan" sourceUrl={profile.about_source_url ?? undefined} actions={[use('slogan', brand.slogan, { kind: 'slogan', text: brand.slogan })]} />}
                {brand.tagline && brand.tagline !== brand.slogan && <FoundRow value={brand.tagline} note="tagline" sourceUrl={profile.about_source_url ?? undefined} />}
                {brand.messaging && <FoundRow value={brand.messaging} note="how the site describes itself" sourceUrl={profile.about_source_url ?? undefined} />}
              </FoundGroup>
            )}
            {styleReading && (
              <FoundGroup title="Their look (our reading)">
                <FoundRow value={styleReading.summary} note="read from their colours and fonts, not stated by the site" />
                {styleReading.points.map((pt) => <FoundRow key={pt.label} value={`${pt.label}: ${pt.value}`} note={pt.because} />)}
                {styleReading.suggestions.map((t) => <FoundRow key={t} value={t} note="suggestion; nothing is changed for you" />)}
              </FoundGroup>
            )}
            {brand.tone_of_voice && (
              <FoundGroup title="Tone">
                <FoundRow value={brand.tone_of_voice} note="our guess from the wording, not something the site states" />
              </FoundGroup>
            )}
          </>
        )}

        {active === 'contact' && profile && onApply && (
          <>
            {info.length > 0 && (
              <FoundGroup title="Business details" count={info.length}>
                {info.map((c) => (
                  <FoundRow key={c.key} value={`${c.label}: ${c.value}`} note={c.conflict ? `replaces “${c.current}”` : undefined} sourceUrl={c.sourceUrl}
                    actions={onApplyClient ? [{ label: 'Use', doneLabel: 'Used', done: used.has(c.key), ariaLabel: `Use ${c.label}`, testId: `info-${c.key}`, onClick: () => { onApplyClient(c.patch); markUsed(c.key) } }] : []} />
                ))}
                {useAllRow}
              </FoundGroup>
            )}
            {(profile.people ?? []).length > 0 && (
              <FoundGroup title="People they publish" count={(profile.people ?? []).length}>
                {(profile.people ?? []).slice(0, 12).map((p, i) => (
                  <FoundRow key={`pe${i}`} value={p.name} note={[p.role, p.image_url ? 'photo on the page' : '', 'shown for reference; a person is only placed in a video with their consent'].filter(Boolean).join(' · ')} sourceUrl={p.source_url} />
                ))}
              </FoundGroup>
            )}
            {(profile.history ?? []).length > 0 && (
              <FoundGroup title="Their story" count={(profile.history ?? []).length}>
                {(profile.history ?? []).slice(0, 6).map((h, i) => <FoundRow key={`hi${i}`} value={h.text} note="their own words" sourceUrl={h.source_url} />)}
              </FoundGroup>
            )}
            {(profile.locations ?? []).length > 0 && (
              <FoundGroup title="Locations" count={(profile.locations ?? []).length}>
                {(profile.locations ?? []).slice(0, 10).map((l, i) => (
                  <FoundRow key={`l${i}`} value={[l.name, l.address].filter(Boolean).join(' — ')} sourceUrl={l.source_url}
                    note={(profile.locations ?? []).length > 1 ? 'pick the branch this video is for' : undefined}
                    actions={[use(`l${i}`, l.name ?? l.address ?? 'location', { kind: 'location', fact: l })]} />
                ))}
              </FoundGroup>
            )}
            {hours.length > 0 && (
              <FoundGroup title="Opening hours">
                <FoundRow value={hours.join(' · ')} note="from the website — check they match the map listing" />
              </FoundGroup>
            )}
            {profile.about_text && profile.about_source_url && (
              <FoundGroup title="About">
                <FoundRow edit={editFor('about', fromOriginal(profile.edited_originals?.about), profile.about_text ?? '', 'description')} value={profile.about_text} sourceUrl={profile.about_source_url} actions={[{ label: 'Use as description', doneLabel: 'Used as description', done: used.has('about'), ariaLabel: 'Use as description', onClick: () => useFact('about', { kind: 'about', text: profile.about_text ?? '' }) }]} />
              </FoundGroup>
            )}
          </>
        )}

        {active === 'reviews' && profile && onApply && (
          <>
            {profile.rating_summary && (
              <p data-testid="rating-summary" style={{ margin: '14px 0 0', color: C.text, fontSize: 13 }}>
                The site publishes an average rating of <strong>{profile.rating_summary.value}{profile.rating_summary.best ? ` out of ${profile.rating_summary.best}` : ''}</strong>
                {profile.rating_summary.count ? ` from ${profile.rating_summary.count} reviews` : ''}
                <span style={{ color: C.muted2, fontSize: 11 }}> · Found on {displayHost(profile.rating_summary.source_url)} · quote it only as the site states it</span>
              </p>
            )}
            {(profile.testimonials ?? []).length > 0 && (
              <FoundGroup title="Customer quotes" count={(profile.testimonials ?? []).length}>
                {(profile.testimonials ?? []).slice(0, 5).map((t, i) => (
                  <FoundRow key={`t${i}`} value={`“${t.text}”${t.author ? ` — ${t.author}` : ''}`} sourceUrl={t.source_url}
                    note={`${t.kind === 'review' ? `published review${typeof t.rating === 'number' ? `, rated ${t.rating}` : ''}; ` : ''}get permission before using a quote in a video`} />
                ))}
              </FoundGroup>
            )}
            {(profile.faqs ?? []).length > 0 && (
              <FoundGroup title="Questions they answer" count={(profile.faqs ?? []).length}>
                {(profile.faqs ?? []).slice(0, 6).map((f, i) => (
                  <FoundRow key={`q${i}`} edit={onEdit ? { value: f.answer, label: `answer to: ${f.question}`, edited: Boolean(f.edited), onSave: (v: string) => onEdit({ kind: 'faq_answer', original: f.question, value: v }) } : undefined} value={f.question} note={f.answer.length > 120 ? `${f.answer.slice(0, 120)}…` : f.answer} sourceUrl={f.source_url} />
                ))}
              </FoundGroup>
            )}
            {(profile.events ?? []).length > 0 && (
              <FoundGroup title="Published events" count={(profile.events ?? []).length}>
                {(profile.events ?? []).slice(0, 6).map((e, i) => (
                  <FoundRow key={`e${i}`} value={e.name} note={[e.start_date, e.location].filter(Boolean).join(' · ') || 'date not stated'} sourceUrl={e.source_url} />
                ))}
              </FoundGroup>
            )}
          </>
        )}
        {counts[active] === 0 && active !== 'photos' && <FoundEmpty>Nothing published here on the pages we looked at.</FoundEmpty>}
      </div>

      {profile && onApply && (
        <footer style={{ marginTop: 18, paddingTop: 12, borderTop: `1px solid ${C.border}`, display: 'flex', flexDirection: 'column', gap: 8 }}>
          {saved && (
            <p data-testid="saved-profile-note" style={{ margin: 0, color: C.muted, fontSize: 12 }}>
              Saved {new Date(saved.savedAt).toLocaleDateString()}{saved.stale ? ' — over a week old, run Deep discovery to refresh before relying on prices and offers.' : '.'}
              {saved.changes.length > 0 && ` Changed since: ${saved.changes.map((c) => `${c.section.replace('_', ' ')} (+${c.added} −${c.removed})`).join(', ')}. Save the business to keep the new version.`}
            </p>
          )}
          {missing.length > 0 && (
            <p data-testid="discovery-completeness" style={{ margin: 0, color: C.muted2, fontSize: 12, lineHeight: 1.55 }}>
              Not found: {missing.map((c) => `${c.label} (${COMPLETENESS_LABEL[c.status].toLowerCase()})`).join(', ')}. That is fine: your video is personalized from what was found. The Overview tab lists everything we looked for.
            </p>
          )}
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', color: C.muted2, fontSize: 12 }}>
            <span>Facts are quoted from the business&apos;s own pages. Check offers, prices and quotes before they appear in a video.</span>
            {(['csv', 'json'] as const).map((ext) => (
              <button key={ext} type="button" data-testid={`profile-export-${ext}`} aria-label={`Download profile as ${ext.toUpperCase()}`}
                onClick={() => download(exportFileName(profile.name, ext), ext === 'csv' ? 'text/csv' : 'application/json', ext === 'csv' ? profileToCsv(profile) : profileToJson(profile))}
                style={{ background: 'none', border: 0, padding: 0, color: C.cyan, fontSize: 12, cursor: 'pointer', textDecoration: 'underline', textUnderlineOffset: 2 }}>
                Download {ext.toUpperCase()}
              </button>
            ))}
          </div>
        </footer>
      )}
    </div>
  )
}
