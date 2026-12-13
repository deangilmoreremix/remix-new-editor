/**
 * Which link can a landing page use for the finished video? A page is opened by other people, so it needs an
 * https link: the video's own link when it has one, else the copy uploaded to the Asset Library.
 * A blob: link only works in this browser tab, so it never counts.
 */
const isHttps = (u: unknown): u is string => typeof u === 'string' && /^https:\/\//i.test(u) && u.length <= 2048

export function landingPageVideo(resultUrl?: string | null, uploadedUrl?: string | null): string | null {
  if (isHttps(resultUrl)) return resultUrl
  if (isHttps(uploadedUrl)) return uploadedUrl
  return null
}
