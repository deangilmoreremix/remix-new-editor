/**
 * Editor-side helpers for the eight standard buttons (CTA_KIND_LIST in enhance/ctaKinds.js). Picking a kind fills the button text (an owner's own
 * wording is kept) and says what kind of destination is expected; both stay editable. The destination is checked with buildCta, the same
 * validator the server and the page use. A button with no kind is "Custom" and is never touched.
 */
import { CTA_KIND_LIST, buildCta } from '../enhance/ctaKinds.js';

export const kindById = (id) => CTA_KIND_LIST.find((k) => k.id === id) || null;

const PLACEHOLDER = { booking: 'https://calendly.com/your-name/intro', phone: '+1 555 123 4567', email: 'hello@yourbusiness.com', link: 'https://yourbusiness.com' };
export const kindPlaceholder = (id) => PLACEHOLDER[kindById(id)?.needs] || 'https://, mailto: or tel:';

/** Inline error for a destination typed for this kind: '' when it is fine, still empty, or the button is Custom. */
export function kindError(id, url) {
  const v = String(url ?? '').trim();
  if (!kindById(id) || !v) return '';
  const r = buildCta(id, { destination: v });
  return r.ok ? '' : r.error;
}

/** What changes when a kind is picked: the text (unless the owner wrote their own) and a destination only if the old one does not fit. "Custom" ('') changes nothing else. */
export function kindPatch(item, id) {
  const k = kindById(id);
  if (!k) return { ctaKind: '' };
  const label = String(item?.label ?? '').trim();
  const own = label && label !== 'Button' && !CTA_KIND_LIST.some((x) => x.label === label);
  const patch = { ctaKind: k.id, label: own ? item.label : k.label };
  if (item?.url && !buildCta(k.id, { destination: item.url }).ok && !/^#[A-Za-z]/.test(String(item.url))) patch.url = '';
  return patch;
}

/** The value to store when the owner types a destination: the cleaned link when valid (tel:, mailto:, https), else what they typed. */
export function storeDestination(id, typed) {
  if (!kindById(id)) return String(typed ?? '');
  const r = buildCta(id, { destination: typed });
  return r.ok ? r.url : String(typed ?? '');
}
