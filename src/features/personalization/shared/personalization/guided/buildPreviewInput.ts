/**
 * Builds the `PreviewInputProps` for the free, browser-only preview from the
 * personalization context.
 *
 * Kept as a standalone helper (rather than inline JSX) so the wizard's step 4,
 * the Advanced Editing overlay editor and the modal's overlay section all build
 * exactly the same input from the same data.
 */

import type {
  AssetLibrary,
  ClientProfile,
  PersonalizationAsset,
  PersonalizationSource,
} from '../types'
import type { ImageHints } from '../preview/imageStyle'
import { endCardExtraLine } from '../preview/ctaSuggestions'
import { cleanFieldText, displayPhone, displayWebsite } from '../preview/businessLayout'
import { imageRoleFromCategory } from '../preview/imagePresets'
import { getCachedSamples, sampleCacheKey } from '../preview/placement/frameSampler'
import type {
  PersonalizationPreviewSettings,
  PreviewInputProps,
  PreviewVideoRef,
} from '../preview/types'

export interface BuildPreviewInputContext {
  source: PersonalizationSource | null
  previewSettings: PersonalizationPreviewSettings
  previewVideo: PreviewVideoRef | null
  clientForm: Partial<ClientProfile>
  assets: AssetLibrary
}

function firstUrl(
  ...candidates: (string | undefined | null)[]
): string | null {
  for (const candidate of candidates) {
    if (typeof candidate === 'string' && candidate.trim().length > 0) {
      return candidate
    }
  }
  return null
}

export function buildPreviewInput(
  ctx: BuildPreviewInputContext,
): PreviewInputProps {
  const { source, previewSettings, previewVideo, clientForm, assets } = ctx

  const businessName = cleanFieldText(clientForm.businessName || clientForm.name || '')
  const website = clientForm.website || ''
  // The default call to action says the address the way a person reads it (no scheme, www or tracking parameters), and only for a real value.
  const shownSite = displayWebsite(website)
  const shownPhone = displayPhone(clientForm.phone)
  const callToAction =
    cleanFieldText(clientForm.callToAction) ||
    (shownSite ? `Visit ${shownSite}` : shownPhone ? `Call ${shownPhone}` : '')

  // What the assets themselves say about each image (the measured hints saved with the
  // settings take precedence). `isHeadshot` is set ONLY for an asset the discovery
  // explicitly identified as a person photo with a portrait-like shape; a photo that merely
  // contains a person is not a headshot.
  const assetHints: Record<string, ImageHints> = {}
  const addHint = (asset: PersonalizationAsset | null | undefined) => {
    if (!asset) return
    const url = firstUrl(asset.uploadedUrl, asset.url)
    if (!url) return
    const aspect = asset.width && asset.height ? asset.width / asset.height : undefined
    const hint: ImageHints = {}
    if (aspect && aspect > 0) hint.aspect = aspect
    if (asset.hasTransparency) hint.hasTransparency = true
    if (asset.sourceCategory === 'person' && aspect && aspect >= 0.7 && aspect <= 1.4) hint.isHeadshot = true
    // The explicit role: logo slot → logo; otherwise the discovery category. Never a filename or discovery order.
    if (asset.role === 'logo') hint.role = 'logo'
    else if (asset.sourceCategory) hint.role = imageRoleFromCategory(asset.sourceCategory)
    if (Object.keys(hint).length) assetHints[url] = hint
  }
  addHint(assets.primaryLogo)
  assets.products?.slice(0, 2).forEach(addHint)
  const imageHints: Record<string, ImageHints> = { ...assetHints }
  for (const [url, measured] of Object.entries(previewSettings.imageHints ?? {})) {
    imageHints[url] = { ...assetHints[url], ...measured }
  }

  // A transparent logo's padding-trimmed copy (made once in the browser) replaces the original URL here, so every
  // consumer — gallery, editor, preview and export — draws the same cropped logo.
  const originalLogoUrl = firstUrl(assets.primaryLogo?.uploadedUrl, assets.primaryLogo?.url)
  const logoUrl = (originalLogoUrl && imageHints[originalLogoUrl]?.trimmedUrl) || originalLogoUrl
  // The trimmed copy is a different URL, but it is the same pixels: carry the "light logo" measurement over to it so the
  // designs (which look hints up by the URL they draw) still know a white logo needs a dark tile.
  if (originalLogoUrl && logoUrl && logoUrl !== originalLogoUrl && imageHints[originalLogoUrl]?.lightLogo) {
    imageHints[logoUrl] = { ...imageHints[logoUrl], lightLogo: true }
  }

  // Step 2 auto-selects the source URL as the "preview video", so for a still image that URL arrives here as `previewVideo.url`
  // too. Fed to <Video> as footage the browser export fails (a JPEG cannot be decoded as video). Only a real video is `videoUrl`.
  const pickedVideoUrl = previewVideo?.url || (source?.mediaType === 'image' ? null : source?.sourceMedia) || null
  const videoUrl = source?.mediaType === 'image' && pickedVideoUrl === source.sourceMedia ? null : pickedVideoUrl
  // Measured on the cover crop of this frame shape (see useLayoutQuality), so read it the same way.
  const lumaSamples = source?.mediaType === 'image'
    ? null
    : getCachedSamples(sampleCacheKey(videoUrl, previewSettings.width, previewSettings.height))

  return {
    // remix-new-editor: a still-image source is the background picture, not a video: keep it
    // out of `videoUrl` (the composition renders <Img> only when videoUrl is empty) and use it
    // as the poster. An explicitly selected preview video still wins.
    videoUrl,
    ...(lumaSamples && lumaSamples.length ? { lumaSamples } : {}),
    posterUrl: previewVideo?.poster || source?.poster || (source?.mediaType === 'image' ? source?.sourceMedia : null) || null,
    isImageSource: source?.mediaType === 'image',
    audioUrl: previewSettings.audio?.url ?? previewVideo?.audioUrl ?? null,
    settings: Object.keys(imageHints).length ? { ...previewSettings, imageHints } : previewSettings,
    brand: {
      // The headline text itself lives on the layers; this is only the fallback
      // the composition uses when a text layer has no explicit text.
      businessName,
      // Prefer real copy over repeating the business name.
      headline: clientForm.ctaHeadline?.trim() || clientForm.productService?.trim() || businessName,
      offer: clientForm.offer || '',
      cta: callToAction,
      phone: clientForm.phone || '',
      website,
      ...(endCardExtraLine({ email: clientForm.email, instagram: clientForm.instagram, cta: callToAction })
        ? { contactExtra: endCardExtraLine({ email: clientForm.email, instagram: clientForm.instagram, cta: callToAction }) }
        : {}),
      logoUrl,
      productUrl: firstUrl(assets.products?.[0]?.uploadedUrl, assets.products?.[0]?.url),
      serviceUrl: firstUrl(
        assets.products?.[1]?.uploadedUrl,
        assets.products?.[1]?.url,
        assets.products?.[0]?.uploadedUrl,
        assets.products?.[0]?.url,
      ),
    },
  }
}
