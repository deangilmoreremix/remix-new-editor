/**
 * The web renderer's AAC encoder (`@mediabunny/aac-encoder`, a third-party dependency of `@remotion/web-renderer`) starts its encoder worker from
 * a `blob:` URL that holds the whole worker script (it embeds a wasm build) and never revokes it. One such URL stays alive for the life of the
 * page after EVERY render with sound, so a 100-video batch pins 100 copies. This wraps a render, notes the JavaScript blob URLs created while
 * it runs and revokes them once it has settled (the worker already has its script by then). Nothing else is touched: only `text/javascript`
 * blobs created inside the wrapped call are revoked, and the original `URL.createObjectURL` is always put back.
 */
export async function withWorkerBlobCleanup<T>(run: () => Promise<T>, urlApi: Pick<typeof URL, 'createObjectURL' | 'revokeObjectURL'> = URL): Promise<T> {
  const original = urlApi.createObjectURL
  const made: string[] = []
  urlApi.createObjectURL = function patched(this: unknown, obj: Blob | MediaSource): string {
    const url = original.call(urlApi, obj)
    if (typeof Blob !== 'undefined' && obj instanceof Blob && /javascript/i.test(obj.type)) made.push(url)
    return url
  } as typeof URL.createObjectURL
  try {
    return await run()
  } finally {
    urlApi.createObjectURL = original
    // Let the worker constructor that is already running read its script before the URL goes away.
    setTimeout(() => { for (const url of made) { try { urlApi.revokeObjectURL(url) } catch { /* already gone */ } } }, 1500)
  }
}
