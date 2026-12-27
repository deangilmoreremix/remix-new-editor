/**
 * Scale-100 fixtures (QA only). Builds N FIXTURE business profiles (deterministic, invented businesses on `.example` hosts, pictures served
 * by the harness) and saves them with the app's own `saveClient` + `snapshotProfile` (the saved-profile code path), then reads them back with
 * `loadClients` and turns each into a Bulk Create row with the app's own `deriveVideoRoles` -> `summarizeBusinessPlan` -> `discoveryToRows`.
 * Nothing here was discovered from a real website: every value is a fixture.
 */
import { createClient, loadClients } from '../../src/features/personalization/shared/personalization/clientProfile'
import { snapshotProfile, restoreAssetRefs, assetsFromRefs, hostOf } from '../../src/features/personalization/shared/personalization/savedProfile'
import { summarizeBusinessPlan } from '../../src/features/personalization/shared/personalization/bulkPlans'
import { discoveryToRows, type DiscoveryRow } from '../../src/features/personalization/shared/personalization/bulkDiscoveryRows'
import { deriveVideoRoles } from '../../src/features/personalization/shared/personalization/roleSuggestions'
import type { BeamBusinessProfile } from '../../src/features/personalization/shared/personalization/beamProfileContent'

export interface FixtureBusiness { name: string; primary: string; accent: string; offer: string; cta: string; phone: string; site: string; slug: string; headline: string }

/** Fixture list as written by gen-assets.py (businesses.json). */
export function fixtureProfile(b: FixtureBusiness, origin: string): BeamBusinessProfile {
  const src = `https://${b.site}/`
  return {
    name: b.name, category: 'Local business (fixture)', website: src, address: null,
    phone: { value: b.phone, source_url: src } as never,
    products: [{ name: `${b.name} signature offer`, source_url: `${src}shop`, image_url: `${origin}/paid/assets/${b.slug}-product.jpg`, description: b.offer }],
    offers: [{ text: b.offer, source_url: `${src}offers` }],
    ctas: [{ url: `${src}contact`, text: b.cta, intent: 'contact', source_url: src }],
    selling_points: [{ text: b.headline, kind: 'headline', source_url: src }],
    about_source_url: src,
    brand: { primary_color: b.primary, accent_color: b.accent, palette: [b.primary, b.accent], logo_variants: [`${origin}/paid/assets/${b.slug}-logo.png`], headline: b.headline, slogan: b.headline },
  } as unknown as BeamBusinessProfile
}

export function saveFixtureClients(list: readonly FixtureBusiness[], origin: string): { saved: number } {
  for (const b of list) {
    const snap = snapshotProfile(fixtureProfile(b, origin), 'deep', `https://${b.site}/`, new Date(), [])
    createClient({ audience: 'customer', businessName: b.name, name: '', industry: 'Local business (fixture)', location: '', phone: b.phone, website: `https://${b.site}/`, offer: b.offer, callToAction: b.cta, brandColors: { primary: b.primary, accent: b.accent }, ...(snap ? { savedProfile: snap } : {}) })
  }
  return { saved: list.length }
}

/** The saved clients read back from storage, then planned and flattened to Bulk Create rows exactly as the discovery panel does. */
export function rowsFromSavedClients(): { clients: number; withSavedProfile: number; rows: DiscoveryRow[]; problems: Array<{ name: string; problems: string[] }> } {
  const clients = loadClients()
  const roles = deriveVideoRoles({ layers: [{ kind: 'logo' }, { kind: 'productImage' }, { kind: 'headline' }, { kind: 'offer' }, { kind: 'cta' }], showEndCard: true, hasVoiceover: false } as never)
  const plans = clients.flatMap((c) => {
    const sp = c.savedProfile
    if (!sp) return []
    const refs = restoreAssetRefs(sp, c.website)
    return [summarizeBusinessPlan({ name: c.businessName, website: c.website }, sp.profile, roles, new Date(), undefined, { candidates: [], assets: assetsFromRefs(refs, hostOf(c.website)) })]
  })
  return { clients: clients.length, withSavedProfile: plans.length, rows: discoveryToRows(plans), problems: plans.filter((p) => p.problems.length).map((p) => ({ name: p.name, problems: p.problems })) }
}
