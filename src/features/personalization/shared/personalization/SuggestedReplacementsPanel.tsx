'use client'
/**
 * "Suggested for your video": best-fit discovered assets per slot, plus cited
 * text options. Everything is a suggestion — one click per item, using the
 * modal's existing asset assignment and client-form updates. No AI, no credits.
 */
import { useMemo, useState } from 'react'
import { introOutroData, recommendAssets, suggestText, type SuggestedSection, type TextSuggestion } from './profileSuggestions'
import type { BeamBusinessProfile } from './beamProfileContent'
import type { DiscoveredAsset } from './types'
import { usePlanSelection, withFeaturedItem } from './planUiStore'

const SLOT_LABEL: Record<SuggestedSection, string> = {
  logo: 'Logo', products: 'Products and services', brand: 'Background and brand photos',
  firstFrame: 'Opening scene', lastFrame: 'Closing scene', ctaGraphic: 'Call-to-action graphic',
}
const FIELD: Record<TextSuggestion['field'], 'ctaHeadline' | 'callToAction' | 'offer'> = {
  headline: 'ctaHeadline', callToAction: 'callToAction', offer: 'offer',
}
const FIELD_LABEL: Record<TextSuggestion['field'], string> = { headline: 'Headline', callToAction: 'Call to action', offer: 'Offer' }

interface Props {
  assets: DiscoveredAsset[]
  profile: BeamBusinessProfile | null
  client: { businessName?: string; location?: string; productService?: string }
  onUseAsset: (assetId: string, section: SuggestedSection) => void
  onUseText: (field: 'ctaHeadline' | 'callToAction' | 'offer', text: string) => void
  colors: { cyan: string; muted: string; border: string }
}

export function SuggestedReplacementsPanel({ assets, profile, client: formClient, onUseAsset, onUseText, colors }: Props) {
  const [used, setUsed] = useState<Set<string>>(new Set())
  // What the customer featured wins over the form's (often auto-filled) product/service list.
  const [featured] = usePlanSelection()
  const client = useMemo(() => withFeaturedItem(formClient, featured), [formClient, featured])
  const recs = useMemo(() => recommendAssets(assets, { productService: client.productService, perSection: 2 }), [assets, client.productService])
  const texts = useMemo(() => suggestText(profile, client), [profile, client])
  const intro = useMemo(() => introOutroData(assets, profile), [assets, profile])
  const byId = useMemo(() => new Map(assets.map((a) => [a.id, a])), [assets])
  if (recs.length === 0 && texts.length === 0) return null

  const mark = (k: string) => setUsed((p) => new Set(p).add(k))
  const btn = (k: string, label: string, onClick: () => void) => (
    <button type="button" aria-label={label} onClick={() => { onClick(); mark(k) }}
      style={{ border: `1px solid ${colors.border}`, borderRadius: 8, padding: '2px 10px', fontSize: 11, background: 'transparent', color: used.has(k) ? colors.muted : colors.cyan, flexShrink: 0 }}>
      {used.has(k) ? 'Used' : 'Use'}
    </button>
  )
  const sections = Array.from(new Set(recs.map((r) => r.section)))

  return (
    <div data-testid="suggested-replacements" style={{ marginTop: 12, padding: 12, border: `1px solid ${colors.border}`, borderRadius: 10 }}>
      <div style={{ fontSize: 12, fontWeight: 800 }}>Suggested for your video</div>
      <p style={{ margin: '4px 0 0', fontSize: 10, color: colors.muted }}>
        Matched from what was found on the website. Nothing changes until you click Use. People are never suggested automatically.
      </p>
      {sections.map((section) => (
        <section key={section} style={{ marginTop: 10 }}>
          <h4 style={{ fontSize: 11, fontWeight: 800, textTransform: 'uppercase', color: colors.muted }}>{SLOT_LABEL[section]}</h4>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            {recs.filter((r) => r.section === section).map((r) => {
              const a = byId.get(r.assetId)
              if (!a) return null
              const key = `${section}:${r.assetId}`
              return (
                <figure key={key} style={{ margin: 0, width: 120 }}>
                  <img src={a.editedDataUrl || a.previewUrl} alt={a.relatedName || a.altText || SLOT_LABEL[section]} style={{ width: 120, height: 80, objectFit: 'cover', borderRadius: 8 }} />
                  <figcaption style={{ fontSize: 10, color: colors.muted }}>{r.reasons.slice(0, 2).join(' · ')}</figcaption>
                  {btn(key, `Use this for ${SLOT_LABEL[section]}`, () => onUseAsset(r.assetId, section))}
                </figure>
              )
            })}
          </div>
        </section>
      ))}
      {texts.length > 0 && (
        <section style={{ marginTop: 10 }}>
          <h4 style={{ fontSize: 11, fontWeight: 800, textTransform: 'uppercase', color: colors.muted }}>Words</h4>
          <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
            {texts.slice(0, 8).map((t, i) => (
              <li key={i} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, padding: '3px 0' }}>
                <span style={{ fontSize: 12, overflowWrap: 'anywhere' }}>
                  <strong style={{ fontSize: 10, color: colors.muted }}>{FIELD_LABEL[t.field]}</strong> {t.text}{' '}
                  <em style={{ fontSize: 10, color: colors.muted }}>({t.origin === 'extracted' ? 'their own words' : 'drafted from their facts'})</em>
                </span>
                {btn(`t${i}`, `Use as ${FIELD_LABEL[t.field]}: ${t.text}`, () => onUseText(FIELD[t.field], t.text))}
              </li>
            ))}
          </ul>
        </section>
      )}
      {(intro.logoAssetId || intro.lines.length > 0) && (
        <p style={{ fontSize: 10, color: colors.muted, marginTop: 8 }}>
          Ready for intro and end screen: {[intro.logoAssetId ? 'logo' : '', ...intro.lines].filter(Boolean).join(' · ')}
        </p>
      )}
    </div>
  )
}
