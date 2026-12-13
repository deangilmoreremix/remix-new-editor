/**
 * The twelve things a business website can be searched for, as the person sees them, and what each one means for the
 * discovery worker: which kinds of image to keep and which parts of the business profile to build.
 * `profileSections` names must match ALLOWED_PROFILE_SECTIONS in services/scrapling-worker/schemas.py.
 */
export interface ContentCategory {
  id: string
  label: string
  /** Image categories (same names as DiscoveredAssetCategory) this choice keeps. */
  assets: readonly string[]
  /** Parts of the business profile this choice builds. */
  profileSections: readonly string[]
}

export const CONTENT_CATEGORIES: readonly ContentCategory[] = [
  { id: 'logos', label: 'Logos & branding', assets: ['logo', 'brand'], profileSections: ['brand'] },
  { id: 'products', label: 'Product images', assets: ['product'], profileSections: ['products'] },
  { id: 'services', label: 'Service images', assets: ['service', 'completed_work'], profileSections: ['services'] },
  { id: 'people', label: 'People & team', assets: ['team', 'person'], profileSections: [] },
  { id: 'locations', label: 'Locations & interiors', assets: ['storefront', 'office', 'branded_vehicle'], profileSections: ['locations'] },
  { id: 'videos', label: 'Website videos', assets: [], profileSections: ['videos'] },
  { id: 'offers', label: 'Offers & promotions', assets: [], profileSections: ['offers'] },
  { id: 'testimonials', label: 'Testimonials', assets: [], profileSections: ['testimonials'] },
  { id: 'info', label: 'Business information', assets: [], profileSections: ['info'] },
  { id: 'contact', label: 'Contact & social links', assets: [], profileSections: ['contact'] },
  { id: 'messaging', label: 'Headlines & messaging', assets: [], profileSections: ['messaging'] },
  { id: 'ctas', label: 'Calls to action', assets: [], profileSections: ['ctas'] },
]

export interface DiscoverySelection {
  /** Image categories to keep; empty = all. */
  categories: string[]
  /** Business-profile parts to build; empty = all. */
  profileSections: string[]
  /** False when only facts were chosen (offers, hours, ...), so no images are sent back. */
  includeAssets: boolean
}

/** Turns the chosen checklist ids into what the worker is asked for. No choice (or only unknown ids) means everything. */
export function resolveContentSelection(ids: readonly string[]): DiscoverySelection {
  const chosen = CONTENT_CATEGORIES.filter((c) => ids.includes(c.id))
  if (chosen.length === 0) return { categories: [], profileSections: [], includeAssets: true }
  const unique = (xs: string[]) => [...new Set(xs)]
  const categories = unique(chosen.flatMap((c) => [...c.assets]))
  return {
    categories,
    profileSections: unique(chosen.flatMap((c) => [...c.profileSections])),
    includeAssets: categories.length > 0,
  }
}

/** What a checklist choice reads, in the form a saved profile records it. Nothing is narrowed when the choice is "everything". */
export function scopeOfSelection(ids: readonly string[]): { sections: string[]; categories: string[] } {
  const sel = resolveContentSelection(ids)
  return { sections: sel.profileSections, categories: sel.categories }
}

/** Short summary under the checklist: "3 of 12 selected" / "Everything". */
export function selectionSummary(ids: readonly string[]): string {
  const n = CONTENT_CATEGORIES.filter((c) => ids.includes(c.id)).length
  return n === 0 ? `All ${CONTENT_CATEGORIES.length} content types` : `${n} of ${CONTENT_CATEGORIES.length} selected`
}
