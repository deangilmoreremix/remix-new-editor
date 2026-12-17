/** The YouTube video id from a publish result (watch / youtu.be / shorts URL, or an explicit id). Same rules as the host orchestrator. */
export function extractYouTubeVideoId(out: unknown): string | null {
  if (!out || typeof out !== 'object') return null
  const o = out as Record<string, unknown>
  if (typeof o.video_id === 'string' && o.video_id) return o.video_id
  const url = o.url || o.link || o.permalink
  if (typeof url !== 'string') return null
  try {
    const u = new URL(url)
    const v = u.searchParams.get('v')
    if (v) return v
    const m = u.pathname.match(/^\/(?:shorts\/|embed\/)?([A-Za-z0-9_-]{6,})$/)
    if (m && /youtu\.?be/.test(u.hostname)) return m[1]
  } catch {
    /* not a URL */
  }
  return null
}
