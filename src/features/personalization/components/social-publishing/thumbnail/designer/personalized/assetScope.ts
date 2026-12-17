/**
 * Whose picture is it? Every logo, screenshot or photo placed in a design belongs to one business. A design for Smile Co.
 * must never carry the logo found for Nair Dental, so each placed picture remembers the business it was placed for and a
 * picture that belongs to a different business is held back from the design (and from every export) until the person
 * removes it or says it is the same business.
 *
 * A business is named by its website's domain, or, when there is no website yet, by its name. Pictures that are not about
 * the prospect at all (the person making the video, and the sender's own logo) are shared and never held back.
 */

export type OwnedSlot = string

/** The slots that describe the sender, not the prospect: they follow the person making the video from contact to contact. */
export const SHARED_SLOTS: ReadonlySet<string> = new Set(['presenterUrl', 'senderLogoUrl'])

export const hostOfSite = (website: string): string => {
  const text = (website || '').trim()
  if (!text || /\s/.test(text)) return ''
  try {
    const host = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `https://${text}`).hostname.toLowerCase().replace(/^www\./, '')
    return host.includes('.') ? host : ''
  } catch { return '' }
}

const slug = (name: string) => (name || '').toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]+/gu, ' ').trim().replace(/\s+/g, '-').slice(0, 60)

/** `site:nairdental.com`, or `name:nair-dental` when there is no website, or '' when nothing is known yet. */
export function businessScope(input: { website?: string; businessName?: string }): string {
  const host = hostOfSite(input.website ?? '')
  if (host) return `site:${host}`
  const name = slug(input.businessName ?? '')
  return name ? `name:${name}` : ''
}

/**
 * Whether two scopes name the same business. A website being typed ("nairdental.co" on the way to "nairdental.com") is
 * still the same business, so a scope that starts with the other counts as the same. An empty scope matches anything:
 * nothing is known about it yet.
 */
export function sameBusiness(a: string, b: string): boolean {
  if (!a || !b) return true
  if (a === b) return true
  const [kindA, restA = ''] = a.split(/:(.*)/s)
  const [kindB, restB = ''] = b.split(/:(.*)/s)
  if (kindA !== kindB) {
    // A name and a website cannot be compared; compare the name with the domain's first label.
    const name = kindA === 'name' ? restA : restB
    const host = kindA === 'site' ? restA : restB
    const label = host.split('.')[0].replace(/-/g, '')
    const flat = name.replace(/-/g, '')
    return !!flat && !!label && (flat === label || flat.startsWith(label) || label.startsWith(flat))
  }
  const [short, long] = restA.length <= restB.length ? [restA, restB] : [restB, restA]
  return short.length >= 4 && long.startsWith(short)
}

/** The business-bound slots whose picture was placed for another business than `current`. */
export function foreignSlots(owners: Record<string, string>, current: string): string[] {
  if (!current) return []
  return Object.entries(owners).filter(([slot, owner]) => !SHARED_SLOTS.has(slot) && !!owner && !sameBusiness(owner, current)).map(([slot]) => slot)
}

/** `site:nairdental.com` -> `nairdental.com`, `name:nair-dental` -> `Nair Dental`. For messages only. */
export function scopeLabel(scope: string): string {
  if (scope.startsWith('site:')) return scope.slice(5)
  if (scope.startsWith('name:')) return scope.slice(5).split('-').map((w) => (w ? w[0].toUpperCase() + w.slice(1) : w)).join(' ')
  return scope
}
