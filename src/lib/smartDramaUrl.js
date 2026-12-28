// The standalone SmartDrama app (VITE_SMARTDRAMA_URL, a public https address on a subdomain of this site so the Clerk
// session carries). Empty or not https: '' and SmartDrama stays the built-in page.
export function smartDramaUrl(page) {
  if (page !== 'microdrama' && page !== 'microdrama-studio') return '';
  try {
    const u = new URL(import.meta.env.VITE_SMARTDRAMA_URL || '');
    return u.protocol === 'https:' ? u.href : '';
  } catch {
    return '';
  }
}
