// The card's Source link. The address comes from the public feed: web pages only, and quoted so it stays an address.
import { escapeHtml, sanitizeUrl } from '../security.js';

export function sourceLink(url) {
  if (!sanitizeUrl(url)) return '';
  const href = escapeHtml(url).replace(/"/g, '&quot;');
  return `<a href="${href}" target="_blank" rel="noopener noreferrer" class="btn-secondary-modern" title="View source post">Source</a>`;
}
