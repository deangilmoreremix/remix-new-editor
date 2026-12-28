/**
 * Adapter for the upstream `PromoTemplate` template (repo 3).
 *
 * Upstream: `src/templates/PromoTemplate/PromoTemplate.tsx`
 * (remotion-video-templates, MIT — © 2026 Alejandro Brito).
 *
 * The upstream is a complete product promo: an "Introducing" hook card with
 * the product name and tagline, feature scenes (a numbered callout beside a
 * Ken-Burns-panned screenshot) that slide in from the right, and a dark CTA
 * card that fades in. Scene changes use the upstream's own
 * `@remotion/transitions` (slide and fade).
 *
 * Brand mapping:
 *  - product name ← business name; tagline ← headline;
 *  - ONE feature scene: title ← offer (falling back to the headline),
 *    description ← website and phone number;
 *  - CTA pill ← call to action; `accentColor` ← brand primary;
 *  - the screenshot ← the customer's product image (`media.product`), then
 *    their service image (`media.service`). The upstream read demo SVGs from
 *    `public/` through `staticFile()` (deviation D4); without brand media the
 *    copy's new `screenshotPlaceholder` slot gets a brand-coloured app-window
 *    mock-up drawn in plain DOM, so there is never a broken `<img>`.
 *
 * The scene backgrounds are the upstream's light editorial palette (white /
 * zinc-50 / ink) — hard-coded upstream; the brand colour drives the eyebrow,
 * the rule, the feature badge and the CTA pill.
 *
 * FIXED DURATION: HOOK + n x FEATURE + CTA − (n + 1) x TRANSITION with one
 * feature is 70 + 90 + 80 − 40 = `BRITO_PROMO_FRAMES` (200 frames). It is a
 * `full-scene` intro: the layer ends there and reveals the customer's video.
 *
 * FORMAT: the upstream's type is fixed px (170 px product name, a 42 %
 * callout column with 90 px padding) laid out for 1920x1080. On narrow frames
 * (width / height < 1.2: 9:16, 4:5, 1:1) the copy of the upstream (D5) stacks
 * the callout above the screenshot and shrinks and wraps the hook and CTA
 * type; the adapter then allows the product name two lines of the smaller
 * size. Wider frames are laid out exactly as before.
 */

import React from 'react'
import { PromoTemplate } from '../../_upstream/brito-promo/PromoTemplate'
import {
  pickColor,
  slotText,
  slotValue,
  truncateText,
  type DesignAdapterProps,
} from '../shared'
import { BritoDesignStage, BritoScreenshotPlaceholder, britoFitChars } from './britoShared'

export const BRITO_PROMO_ID = 'brito-promo'

/** 70 (hook) + 90 (one feature) + 80 (CTA) − 2 x 20 (transitions). */
export const BRITO_PROMO_FRAMES = 70 + 90 + 80 - 2 * 20

function mediaUrl(value: string | null | undefined): string {
  return typeof value === 'string' ? value.trim() : ''
}

export const BritoPromoDesign: React.FC<DesignAdapterProps> = (props) => {
  const narrow = props.width / props.height < 1.2
  const w = props.width * 0.9
  // The name is shown at 170 px (hook) and 120 px (CTA); the hook is the tighter fit.
  const productName = truncateText(
    slotValue(props, 'productName'),
    narrow ? 2 * britoFitChars(w - 120, 120, 14, 0.62) : britoFitChars(w, 170, 24, 0.62),
  )
  const tagline = truncateText(slotText(props, 'tagline'), britoFitChars(narrow ? w - 120 : w, narrow ? 44 : 52, 60, 0.55) * (narrow ? 2 : 1))
  const featureTitle = truncateText(
    slotValue(props, 'featureTitle') || slotText(props, 'tagline'),
    40,
  )
  const featureDescription = truncateText(
    [slotValue(props, 'website'), slotValue(props, 'phone')].filter(Boolean).join(' · '),
    90,
  )
  const cta = truncateText(slotValue(props, 'cta'), britoFitChars(w - 120, narrow ? 40 : 46, 36, 0.6) * (narrow ? 2 : 1))

  const primary = pickColor([props.colors?.primary, props.colors?.accent], '#2563EB')
  const accent = pickColor([props.colors?.accent, props.colors?.primary], '#0EA5E9')
  const screenshot = mediaUrl(props.media?.product) || mediaUrl(props.media?.service)

  return (
    <BritoDesignStage designId={BRITO_PROMO_ID} props={props} overlay={false}>
      <PromoTemplate
        productName={productName}
        tagline={tagline}
        features={[{ title: featureTitle, description: featureDescription }]}
        screenshots={[screenshot]}
        cta={cta}
        accentColor={primary}
        screenshotPlaceholder={<BritoScreenshotPlaceholder primary={primary} accent={accent} />}
      />
    </BritoDesignStage>
  )
}

export default BritoPromoDesign
