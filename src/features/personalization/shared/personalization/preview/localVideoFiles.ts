import type { PreviewInputProps } from './types'

/**
 * Picture-in-picture clips chosen from the customer's computer are `blob:` object URLs that live only in this browser tab.
 * An object URL that was revoked, or that was made by another page (a reloaded or restored project), cannot be read any more, and the
 * web renderer then waits for the clip until its timeout and fails with a message about frame extraction.
 *
 * This keeps the chosen File next to its URL for the life of the tab, so an export can
 *   1. use the URL as it is while it still works,
 *   2. make a short-lived URL from the kept File when it does not (and revoke it when the export is over), or
 *   3. say plainly which clip is gone, before anything is rendered.
 * Nothing is uploaded and nothing is stored beyond the tab.
 */

const files = new Map<string, File>()

export const isBlobUrl = (src: string | undefined | null): src is string => typeof src === 'string' && /^blob:/i.test(src)

/** Called when a clip is chosen: returns the object URL for it and remembers the File. */
export function registerLocalVideo(file: File): string {
  const url = URL.createObjectURL(file)
  files.set(url, file)
  return url
}

/** Frees every remembered object URL (the editor was closed). */
export function releaseLocalVideos(): number {
  let n = 0
  for (const url of files.keys()) { try { URL.revokeObjectURL(url) } catch { /* already gone */ } n += 1 }
  files.clear()
  return n
}

export function localVideoCount(): number { return files.size }

/** True when the blob URL can still be read. Never throws. */
export async function blobUrlIsLive(url: string): Promise<boolean> {
  try {
    const r = await fetch(url)
    const ok = r.ok
    try { await r.body?.cancel() } catch { /* ignore */ }
    return ok
  } catch { return false }
}

export interface PreparedLocalVideos {
  props: PreviewInputProps
  /** Names of clips that cannot be read and cannot be recovered (the export must not start). */
  missing: string[]
  /** Revokes the short-lived URLs made for this export. Safe to call more than once. */
  cleanup: () => void
}

/** Checks every `blob:` extra video before an export. Layers without a blob address are untouched, and so is a project without layers. */
export async function prepareLocalVideoLayers(props: PreviewInputProps): Promise<PreparedLocalVideos> {
  const layers = props.settings?.videoLayers
  const none: PreparedLocalVideos = { props, missing: [], cleanup: () => {} }
  if (!layers || !layers.some((l) => isBlobUrl(l.src))) return none
  const minted: string[] = []
  const missing: string[] = []
  const next = await Promise.all(layers.map(async (l) => {
    if (!isBlobUrl(l.src) || !l.visible) return l
    if (await blobUrlIsLive(l.src)) return l
    const kept = files.get(l.src)
    if (!kept) { missing.push(l.name); return l }
    const url = URL.createObjectURL(kept)
    minted.push(url)
    return { ...l, src: url }
  }))
  let done = false
  const cleanup = () => { if (done) return; done = true; for (const u of minted) { try { URL.revokeObjectURL(u) } catch { /* ignore */ } } }
  if (!minted.length) return { props, missing, cleanup }
  return { props: { ...props, settings: { ...props.settings, videoLayers: next } }, missing, cleanup }
}

export function missingLocalVideoMessage(names: string[]): string {
  const list = names.map((n) => `"${n}"`).join(', ')
  return `The extra video ${list} is no longer available in this browser tab (it was chosen from your computer before a reload). Choose the file again in "Extra video", or remove it, then export.`
}
