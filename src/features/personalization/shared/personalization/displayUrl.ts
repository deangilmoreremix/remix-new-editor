/**
 * A website address as a person wants to read it: the host and a short path, with no tracking
 * parameters (gclid, gad_source, utm_*) and no "www." The full address stays available as a tooltip.
 */
export function displayUrl(url: string | null | undefined, maxPath = 24): string {
  const raw = (url ?? '').trim()
  if (!raw) return ''
  try {
    const u = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`)
    const host = u.hostname.replace(/^www\./i, '')
    const path = u.pathname.replace(/\/+$/, '')
    if (!path) return host
    const short = path.length > maxPath ? `${path.slice(0, maxPath - 1)}…` : path
    return `${host}${short}`
  } catch {
    return raw.replace(/^https?:\/\//i, '').replace(/^www\./i, '').split(/[?#]/)[0].replace(/\/+$/, '')
  }
}

/** Just the host, for "Found on <host>" lines. */
export function displayHost(url: string | null | undefined): string {
  const full = displayUrl(url, 0)
  return full.split('/')[0]
}
