/**
 * "After the form is sent" for landing pages: keep the thank-you message (default), add a button with a link, or go to
 * another page. One setting per page, so every design gets it. Links must be http(s), mailto or tel (a redirect: http(s) only).
 */
import { safeUrl, isCalendarUrl } from './templates.js';

export const AFTER_SUBMIT_OPTIONS = [
  ['message', 'Show the thank-you message'],
  ['button', 'Show a button with a link'],
  ['redirect', 'Go to another page'],
];
/**
 * VP-074 lead magnet delivery, for editable pages only (the older page templates keep the three choices above): after a form is sent
 * the visitor can get the file you promised (a download button), a booking button for the call, or be scrolled to a section.
 * Nothing is sent by email; the button is a plain link to a file or calendar you host.
 */
export const EDITOR_AFTER_OPTIONS = [
  ...AFTER_SUBMIT_OPTIONS,
  ['download', 'Show a download button (a file you share, https link)'],
  ['calendar', 'Show a booking button (calendar link)'],
  ['scroll', 'Scroll to a section of this page'],
];
export const EDITOR_AFTER_ACTIONS = Object.freeze(EDITOR_AFTER_OPTIONS.map(([v]) => v));
const ANCHOR = /^#[A-Za-z][A-Za-z0-9_-]{0,40}$/;
const textOr = (v, d) => String(v ?? '').trim().slice(0, 40) || d;

/** Time the thank-you stays visible before a redirect, so people see that it worked. */
export const REDIRECT_DELAY_MS = 1800;

const MESSAGE_ONLY = Object.freeze({ action: 'message', url: '', buttonText: '' });

/** @param {object} settings { afterSubmitAction, afterSubmitUrl, afterSubmitButtonText } (unsanitized is fine) */
export function resolveAfterSubmit(settings) {
  const s = settings && typeof settings === 'object' ? settings : {};
  const kind = s.afterSubmitAction;
  if (kind === 'scroll') { const a = String(s.afterSubmitUrl ?? '').trim(); return ANCHOR.test(a) ? { action: 'scroll', url: a, buttonText: '' } : MESSAGE_ONLY; }
  if (kind === 'download') { const u = safeUrl(s.afterSubmitUrl); return /^https:\/\//i.test(u) ? { action: 'button', url: u, buttonText: textOr(s.afterSubmitButtonText, 'Download'), download: true } : MESSAGE_ONLY; }
  if (kind === 'calendar') { const u = String(s.afterSubmitUrl ?? '').trim(); return isCalendarUrl(u) ? { action: 'button', url: u, buttonText: textOr(s.afterSubmitButtonText, 'Book a time'), calendar: true } : MESSAGE_ONLY; }
  const action = kind === 'button' || kind === 'redirect' ? kind : 'message';
  const url = safeUrl(s.afterSubmitUrl);
  if (action === 'message' || !url) return MESSAGE_ONLY;
  if (action === 'redirect' && !/^https?:\/\//i.test(url)) return MESSAGE_ONLY;
  return { action, url, buttonText: String(s.afterSubmitButtonText ?? '').trim().slice(0, 40) || 'Continue' };
}

/** Navigate to `url` after the delay; returns a cancel function. */
export function scheduleRedirect(url, { navigate = (u) => globalThis.location?.assign(u), schedule = setTimeout, cancel = clearTimeout, delay = REDIRECT_DELAY_MS } = {}) {
  const id = schedule(() => navigate(url), delay);
  return () => cancel(id);
}

/** Opens in a new tab for web links; mailto:/tel: stay in place. */
export const linkTarget = (url) => (/^https?:\/\//i.test(url) ? { target: '_blank', rel: 'noopener noreferrer' } : {});
