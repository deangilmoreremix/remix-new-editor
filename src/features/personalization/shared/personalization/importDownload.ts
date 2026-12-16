/**
 * Downloads website images that cannot be linked by their web address (the site blocks other sites from
 * reading them, which the in-browser video renderer needs) so they can be kept as the app's own copy.
 *
 * Signed-in users go through the personalization route (20 URLs per request). A visitor without a session,
 * or one the signed-in route refuses (401/403), goes through the public, rate-limited route, which takes at
 * most 5 URLs per request. The wording of every error is what the import step showed before this lived in
 * its own module.
 */

/** `route` is the download route that served the image: only the signed-in route's images may be stored. */
export type DownloadedImage = { ok?: boolean; url?: string; dataUrl?: string; route?: string }

/** A failed outcome still carries the results of the batches that finished before the failure. */
export type ImportDownloadOutcome =
  | { ok: true; results: DownloadedImage[] }
  | { ok: false; error: string; results: DownloadedImage[] }

export const SIGNED_IN_DOWNLOAD_ROUTE = '/api/personalization/download-image'
export const PUBLIC_DOWNLOAD_ROUTE = '/api/demo/download-image'
export const SIGNED_IN_BATCH_SIZE = 20
export const PUBLIC_BATCH_SIZE = 5

export async function downloadImagesForImport(
  urls: string[],
  options: { anonymous?: boolean } = {},
): Promise<ImportDownloadOutcome> {
  const results: DownloadedImage[] = []
  let route = options.anonymous ? PUBLIC_DOWNLOAD_ROUTE : SIGNED_IN_DOWNLOAD_ROUTE
  let start = 0

  while (start < urls.length) {
    const size = route === PUBLIC_DOWNLOAD_ROUTE ? PUBLIC_BATCH_SIZE : SIGNED_IN_BATCH_SIZE
    const batch = urls.slice(start, start + size)

    let res: Response
    try {
      res = await fetch(route, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ urls: batch }),
        credentials: 'same-origin',
      })
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'Failed to reach download service', results }
    }

    // A visitor with no session is refused by the signed-in route: use the public one from here on, and
    // send this batch again at the public route's smaller batch size.
    if (route === SIGNED_IN_DOWNLOAD_ROUTE && (res.status === 401 || res.status === 403)) {
      route = PUBLIC_DOWNLOAD_ROUTE
      continue
    }

    if (!res.ok) {
      const data: Record<string, unknown> = await res.json().catch(() => ({}))
      if (res.status === 401) return { ok: false, error: 'Authentication required. Please sign in to continue.', results }
      if (res.status === 403) return { ok: false, error: 'You do not have access to this feature. Contact your administrator.', results }
      return { ok: false, error: typeof data?.error === 'string' ? data.error : `Download failed (HTTP ${res.status})`, results }
    }

    // A 200 whose body is not JSON must come back as an error, not as a rejection that leaves the import stuck.
    const data = await res.json().catch(() => null)
    if (!data) return { ok: false, error: 'Download service returned an unreadable response', results }
    if (Array.isArray(data.results)) results.push(...data.results.map((r: DownloadedImage) => ({ ...r, route })))
    start += batch.length
  }

  return { ok: true, results }
}
