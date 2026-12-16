// src/lib/outreach/thumbnailTrack.js
//
// Thumbnail click tracking (checklist section 19). The picture in an email links to the prospect's page with a short `tv` tag naming
// the thumbnail design ("A", "B" or the look's name). When the page opens with that tag, the viewing session records one click for
// that design through record_thumbnail_click(). Only the tag, the contact id and the page's random session id are sent: no email
// address, no name, no fingerprint. When the viewer opted out (Do Not Track, Global Privacy Control, ?consent=off) the page has no
// session id, so nothing is sent. The email client may preload images, but a click here means the page was opened from the link.

const TAG = /^[A-Za-z0-9_-]{1,40}$/;
const SESSION = /^[A-Za-z0-9_-]{16,64}$/;

/** The design tag for one prospect's link: the look's name when there is one, else the A/B arm, else "default". */
export function thumbnailTag(link) {
  const slug = String(link?.thumbLook || '').toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
  if (TAG.test(slug)) return slug;
  const arm = String(link?.thumbVariant || '');
  return TAG.test(arm) ? arm : 'default';
}

/** Add the design tag to a page link (only the picture's link carries it; the text link stays clean). Returns the input when it is not a URL. */
export function tagThumbnailLink(href, tag) {
  if (!TAG.test(String(tag || ''))) return href;
  try {
    const u = new URL(href);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return href;
    u.searchParams.set('tv', tag);
    return u.toString();
  } catch { return href; }
}

/** The tag from a page address, or '' when absent or malformed. */
export function readThumbnailTag(search = globalThis.location?.search || '') {
  const v = new URLSearchParams(search).get('tv');
  return v && TAG.test(v) ? v : '';
}

/**
 * Record the click once per viewing session. Never throws and never blocks the page.
 * @returns {Promise<boolean>} true when a request was sent
 */
export async function recordThumbnailClick({ videoId, contactId = null, tag, sessionId }, { url, key, fetchImpl = globalThis.fetch?.bind(globalThis) } = {}) {
  if (!videoId || !TAG.test(String(tag || '')) || !SESSION.test(String(sessionId || '')) || !url || !key || !fetchImpl) return false;
  try {
    await fetchImpl(`${String(url).replace(/\/$/, '')}/rest/v1/rpc/record_thumbnail_click`, {
      method: 'POST',
      headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_video_id: String(videoId), p_contact_id: contactId ? String(contactId) : null, p_variant: tag, p_session: sessionId }),
      keepalive: true,
    });
    return true;
  } catch { return false; }
}
