/**
 * Server-side page helpers for remix (service-role client `db`, Clerk user id for owner calls). Adapted from OpenHiggsBolt's
 * server/pages.js to remix's table shape: the schedule lives in the go_live_at / expires_at columns (not config.publish),
 * and the owner column is clerk_user_id. Public reads only ever see PUBLISHED pages and never the saved business profile.
 */
import { PAGE_ID_RE } from '../ids.js';
import { storableVariant, MAX_STORED_FIELDS_BYTES } from '../enhance/variants.js';
import { sanitizeSavedProfile } from '../enhance/savedProfile.js';
import { sanitizeConfig } from '../templates.js';
import { HttpError } from './errors.js';
import { withPrivateData } from './privateData.js';

export const OWNER_COLUMNS = 'id, title, video_url, poster_url, duration, source, config, published, view_count, created_at, updated_at, go_live_at, expires_at';
export const PUBLIC_COLUMNS = 'id, title, video_url, poster_url, duration, config, published, updated_at, go_live_at, expires_at';

export const validPageId = (id) => typeof id === 'string' && PAGE_ID_RE.test(id);
const bad = (code, message) => new HttpError(400, code, message);
const notFound = () => new HttpError(404, 'NOT_FOUND', 'Page not found');

/** The public side may not hold the owner's private research: the saved business profile and imported-asset list are removed. */
export function publicRow(row) {
  if (!row || typeof row !== 'object' || !row.config || typeof row.config !== 'object') return row;
  const { businessProfile: _p, imports: _i, ...config } = row.config;
  void _p; void _i;
  return { ...row, config };
}

export async function getOwnedPage(db, userId, id) {
  if (!validPageId(id) || !userId) throw notFound();
  const { data, error } = await db.from('landing_pages').select(OWNER_COLUMNS).eq('id', id).eq('clerk_user_id', userId).maybeSingle();
  if (error) throw new HttpError(500, 'DB_ERROR', 'Could not load the page');
  if (!data) throw notFound();
  return withPrivateData(db, userId, data);
}

/** Is the page open to an ordinary visitor at `now`? published AND past go_live_at AND before expires_at. */
export function isLiveNow(page, now = Date.now()) {
  if (!page || page.published !== true) return false;
  if (page.config?.publish?.visibility === 'private') return false; // private: only the owner (in the editor) sees it, no public events or leads
  if (page.go_live_at && Date.parse(page.go_live_at) > now) return false;
  if (page.expires_at && Date.parse(page.expires_at) <= now) return false;
  return true;
}

/** A published page (public columns, profile stripped) or null. Scheduled / ended pages are returned; check isLiveNow for access. */
export async function getPublishedPage(db, id) {
  if (!validPageId(id)) return null;
  const { data, error } = await db.from('landing_pages').select(PUBLIC_COLUMNS).eq('id', id).eq('published', true).maybeSingle();
  return !error && data ? publicRow(data) : null;
}

/** Public writes (events, leads) only for a page that is live right now: private, scheduled or ended pages collect nothing. */
export async function pageAcceptsVisitors(db, pageId, now = Date.now()) {
  let page;
  try { page = await getPublishedPage(db, pageId); } catch { return true; } // a lookup failure is the recording call's to report
  return isLiveNow(page, now);
}

const VARIANT_MESSAGES = {
  BAD_VARIANT: 'That personal page is not in a form that can be saved',
  VARIANT_EMPTY: 'That personal page has nothing usable to save',
  VARIANT_TOO_LARGE: 'That personal page has too much content to save',
};
export function withStorableVariant(raw, profileRevision) {
  const r = storableVariant(raw, profileRevision);
  if (r.error) throw bad(r.error, VARIANT_MESSAGES[r.error]);
  return { variant: r.variant, ...(r.profileRevision ? { profileRevision: r.profileRevision } : {}) };
}
export function fitFields(fields) {
  if (JSON.stringify(fields).length > MAX_STORED_FIELDS_BYTES) throw bad('VARIANT_TOO_LARGE', VARIANT_MESSAGES.VARIANT_TOO_LARGE);
  return fields;
}

/**
 * The config an owner save should store (VP business-profile persistence + ownership isolation). remix's sanitizeConfig does
 * not know the saved business profile, so it is carried here: kept when a save does not mention it (an older tab), removed
 * only by an explicit null, and its revision never goes down. profileRevision only goes up.
 */
export function prepareOwnerConfig(currentConfig, patchConfig) {
  const next = sanitizeConfig(patchConfig);
  const cur = currentConfig && typeof currentConfig === 'object' ? currentConfig : {};
  const prior = Math.max(Number(cur.profileRevision) || 0, Number(cur.businessProfile?.revision) || 0);
  const explicit = !!patchConfig && typeof patchConfig === 'object' && 'businessProfile' in patchConfig;
  const kept = explicit ? sanitizeSavedProfile(patchConfig.businessProfile, { minRevision: Number(cur.businessProfile?.revision) || 0 }) : sanitizeSavedProfile(cur.businessProfile);
  const out = { ...next };
  // The function's bundle may not know every page design; sanitizeConfig then resets the id to the default. The id is only a name the
  // browser looks up (an unknown one already falls back to the default there), so keep a well-formed design id the owner chose.
  const asked = patchConfig && typeof patchConfig === 'object' ? patchConfig.template : null;
  if (typeof asked === 'string' && asked !== out.template && asked.length <= 60 && /^(site|editable)(-[a-z0-9]+)+$/.test(asked)) out.template = asked;
  const rev = Math.max(prior, Number(patchConfig?.profileRevision) || 0);
  if (rev) out.profileRevision = rev;
  if (kept) out.businessProfile = kept; else delete out.businessProfile;
  if (out.businessProfile && Number(out.businessProfile.revision) > (out.profileRevision || 0)) out.profileRevision = out.businessProfile.revision;
  return out;
}
