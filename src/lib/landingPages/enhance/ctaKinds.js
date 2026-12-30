/**
 * The eight buttons a business page asks for (Task 06): one table, one validator. A button is a label and a destination the owner typed;
 * nothing is invented. Destinations go through the same checks the page renders with (safeUrl / ctaHref / isCalendarUrl):
 * https (or http) links without credentials, tel: from a real-looking number, mailto: from a valid address, a booking link on https.
 * A prospect's page never changes the destination (variants.js changes words only).
 */
import { ctaHref, isCalendarUrl, cleanPhone, safeUrl } from '../templates.js';

export const CTA_KIND_LIST = Object.freeze([
  { id: 'book', label: 'Book a call', needs: 'booking' },
  { id: 'consult', label: 'Request a consultation', needs: 'link' },
  { id: 'quote', label: 'Get a quote', needs: 'link' },
  { id: 'contact', label: 'Contact us', needs: 'link' },
  { id: 'website', label: 'Visit website', needs: 'link' },
  { id: 'offer', label: 'View offer', needs: 'link' },
  { id: 'call', label: 'Call business', needs: 'phone' },
  { id: 'email', label: 'Send email', needs: 'email' },
]);
const BY_ID = Object.fromEntries(CTA_KIND_LIST.map((k) => [k.id, k]));
const EMAIL = /^[^\s@<>"',;:()[\]\\]{1,64}@[A-Za-z0-9.-]{1,190}\.[A-Za-z]{2,}$/;
const ANCHOR = /^#[A-Za-z][A-Za-z0-9_-]{0,40}$/;

/**
 * @param {string} kind one of CTA_KIND_LIST ids
 * @param {{label?:string, destination?:string}} input the owner's own words and destination (label falls back to the kind's name)
 * @returns {{ok:true, label:string, url:string, kind:string, external:boolean}|{ok:false, error:string}}
 */
export function buildCta(kind, { label = '', destination = '' } = {}) {
  const k = BY_ID[kind];
  if (!k) return { ok: false, error: 'Choose one of the button types.' };
  const text = String(label ?? '').replace(/\s+/g, ' ').trim().slice(0, 60) || k.label;
  const d = String(destination ?? '').trim();
  if (!d) return { ok: false, error: `Add where “${text}” should go.` };
  let url = '';
  if (k.needs === 'phone') { const n = cleanPhone(d.replace(/^tel:/i, '')); url = n ? `tel:${n}` : ''; if (!url) return { ok: false, error: 'That does not look like a phone number.' }; }
  else if (k.needs === 'email') {
    const addr = d.replace(/^mailto:/i, '').split('?')[0].trim();
    if (!EMAIL.test(addr)) return { ok: false, error: 'That does not look like an email address.' };
    url = `mailto:${addr}`;
  } else if (k.needs === 'booking') {
    url = isCalendarUrl(d) ? d : ctaHref('calendar', d);   // Calendly, Cal.com, Google appointment pages, or any other https booking page
    if (!url) return { ok: false, error: 'Use an https booking link (Calendly, Cal.com, Google Calendar or your own booking page).' };
  } else {
    url = ANCHOR.test(d) ? d : /^(tel:|mailto:)/i.test(d) ? '' : safeUrl(d);   // a link on this page, or a web link
    if (!url) return { ok: false, error: 'Use a web link (https://…) or a section on this page (#contact).' };
  }
  return { ok: true, label: text, url, kind, external: /^https?:/i.test(url) };
}
