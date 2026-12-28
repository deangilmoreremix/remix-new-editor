/**
 * A stable key for a video's CONTENT, so the same video analysed for another recipient or language is found again.
 * Hashes the size plus three 1 MB slices (start, middle, end): cheap for large files and different for different videos.
 */
const SLICE = 1024 * 1024

export async function sourceKeyOf(blob: Blob): Promise<string> {
  const size = blob.size
  const at = (from: number) => blob.slice(Math.max(0, from), Math.max(0, from) + SLICE).arrayBuffer()
  const parts = await Promise.all([at(0), at(Math.floor(size / 2) - SLICE / 2), at(size - SLICE)])
  const head = new TextEncoder().encode(`sv1:${size}:`)
  const all = new Uint8Array(head.length + parts.reduce((n, p) => n + p.byteLength, 0))
  all.set(head, 0)
  let o = head.length
  for (const p of parts) { all.set(new Uint8Array(p), o); o += p.byteLength }
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', all))
  return `sv1-${size}-${[...digest.slice(0, 16)].map((b) => b.toString(16).padStart(2, '0')).join('')}`
}
