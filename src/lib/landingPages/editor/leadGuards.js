/**
 * Spam and consent handling the List Builder form, its gate and EmailSignup share with the page's lead form: the off-screen honeypot box `website`
 * (not display:none, so scripts still fill it; hidden from people and screen readers) and the consent checkbox when the page has a consent notice.
 * The server enforces the same rules (a filled honeypot stores nothing; consent === false on a page with a notice is refused).
 */
import { leadErrorText } from '../leadErrors.js';

export const HONEYPOT_STYLE = { position: 'absolute', left: '-10000px', top: 'auto', width: 1, height: 1, overflow: 'hidden' };

/** Form keys that are guards, not answers. */
export const GUARD_KEYS = new Set(['website', 'pk-consent']);

/** The consent notice of a page ('' when there is none). */
export const consentNoticeOf = (page) => String(page?.consent?.notice ?? page?.config?.consent?.notice ?? '').trim();

/**
 * Adds the honeypot (and, with a notice, the consent checkbox) to a form built as DOM (the timeline's List Builder form).
 * @returns {{ honeypot: () => string, consent: () => boolean | undefined, check: () => string }} check() is '' or the message to show
 */
export function addLeadGuards(form, { notice = '' } = {}) {
  const doc = form.ownerDocument;
  const trap = doc.createElement('div');
  trap.setAttribute('aria-hidden', 'true');
  Object.assign(trap.style, { position: 'absolute', left: '-10000px', top: 'auto', width: '1px', height: '1px', overflow: 'hidden' });
  const box = doc.createElement('input');
  Object.assign(box, { type: 'text', name: 'website', tabIndex: -1, autocomplete: 'off', defaultValue: '' });
  trap.appendChild(box);
  let tick = null;
  const text = String(notice || '').trim();
  const submit = form.querySelector('button[type="submit"]');
  if (text) {
    const label = doc.createElement('label');
    label.className = 'pk-optin-consent';
    Object.assign(label.style, { display: 'flex', gap: '8px', alignItems: 'center', fontSize: '13px', margin: '8px 0', color: 'inherit' });
    tick = doc.createElement('input'); tick.type = 'checkbox'; tick.name = 'pk-consent'; tick.setAttribute('data-pk-consent', '');
    Object.assign(tick.style, { width: '20px', height: '20px', flex: '0 0 auto' });
    const span = doc.createElement('span'); span.textContent = text;
    label.append(tick, span);
    (submit?.parentNode || form).insertBefore(label, submit || null);
  }
  (submit?.parentNode || form).insertBefore(trap, submit || null);
  return {
    honeypot: () => box.value || '',
    consent: () => (tick ? tick.checked : undefined),
    check: () => (tick && !tick.checked ? leadErrorText({ code: 'CONSENT' }) : ''),
  };
}
