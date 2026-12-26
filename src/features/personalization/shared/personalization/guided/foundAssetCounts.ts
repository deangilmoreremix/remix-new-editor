/**
 * What "Ready for your video" says about the logo and photos in Simple step 1.
 *
 * A finished discovery places its best logo and photos straight into the business's asset library (auto-import) and takes them out of the
 * "discovered" list, so counting only the discovered list said "No logo found yet" right after a logo had been found and was already
 * in the video. The count is therefore the discovered assets still waiting for review PLUS what is already in the library, PLUS the logo the website
 * research found (the found-business card shows that one), each logo counted once by its address.
 */
import type { AssetLibrary, DiscoveredAsset, PersonalizationAsset } from '../types'

export interface FoundAssetCounts {
  logos: number
  photos: number
  /** Where the first logo comes from (for the card), or null. */
  logoSource: 'discovered' | 'library' | 'research' | null
}

const urlOf = (a: PersonalizationAsset | null | undefined): string => (a?.uploadedUrl || a?.url || '').trim()

export function foundAssetCounts(input: {
  discovered: readonly DiscoveredAsset[]
  library: Pick<AssetLibrary, 'logos' | 'primaryLogo' | 'products' | 'brandReferences'> | null | undefined
  researchLogoUrl?: string
}): FoundAssetCounts {
  const live = input.discovered.filter((a) => !a.rejected)
  const discoveredLogos = live.filter((a) => a.category === 'logo')
  const logoUrls = new Set<string>()
  for (const a of discoveredLogos) logoUrls.add((a.previewUrl || a.sourceUrl || a.id).trim())
  const lib = input.library
  const libLogos = [...(lib?.logos ?? []), ...(lib?.primaryLogo ? [lib.primaryLogo] : [])]
  let fromLibrary = 0
  for (const a of libLogos) {
    const u = urlOf(a) || a.id
    if (!logoUrls.has(u)) { logoUrls.add(u); fromLibrary += 1 }
  }
  let logos = logoUrls.size
  let logoSource: FoundAssetCounts['logoSource'] = discoveredLogos.length ? 'discovered' : fromLibrary ? 'library' : null
  const research = (input.researchLogoUrl ?? '').trim()
  if (logos === 0 && research) { logos = 1; logoSource = 'research' }
  const photos = live.filter((a) => a.category !== 'logo').length + (lib?.products?.length ?? 0) + (lib?.brandReferences?.length ?? 0)
  return { logos, photos, logoSource }
}
