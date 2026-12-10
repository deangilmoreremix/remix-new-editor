import { absoluteHttps } from './emailHtml'

/** A QR picture (PNG data URL) for a personalized landing page link. Made in the browser; the link is checked first. */
export async function makeQrDataUrl(link: string, size = 480): Promise<string | null> {
  const url = absoluteHttps(link || '')
  if (!url) return null
  // @ts-expect-error qrcode ships no types
  const QRCode = (await import('qrcode')).default
  return QRCode.toDataURL(url, { width: size, margin: 1, errorCorrectionLevel: 'M', color: { dark: '#000000', light: '#ffffff' } })
}
