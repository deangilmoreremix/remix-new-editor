/**
 * Custom link names (VP-105), server side. The `landing_pages.slug` column (migration 20261227000000_landing_page_slugs)
 * holds the CLAIMED name; `config.publish.slug` is only what the owner typed. The database's unique index on lower(slug)
 * is what makes a claim atomic, so two owners can never end up with the same link.
 *
 * Until that migration is applied the column does not exist. Every helper here lets the caller degrade: the name stays in
 * `config.publish.slug` (saved, not served) and the public page keeps working by id. Nothing here may turn a missing
 * column into a 500.
 */
import { validateSlug } from '../enhance/publishing.js';
import { HttpError } from './errors.js';

export const SLUG_TAKEN_MESSAGE = 'That link name is already taken. Try another one.';

// ---- is the column there? remembered for a minute so a missing column costs one failed query, not one per request
const RECHECK_MS = 60_000;
let missingSince = 0;
export const slugColumnKnownMissing = (now = Date.now()) => missingSince > 0 && now - missingSince < RECHECK_MS;
export const markSlugColumnMissing = (now = Date.now()) => { missingSince = now; };
export const markSlugColumnPresent = () => { missingSince = 0; };
/** For tests. */
export const resetSlugColumnState = () => { missingSince = 0; };

/** Postgres 42703 (undefined_column), PostgREST PGRST204 / PGRST200-ish "could not find the 'slug' column", or a plain message. */
export function isMissingSlugColumn(error) {
  if (!error) return false;
  const text = `${error.message || ''} ${error.details || ''} ${error.hint || ''}`;
  if (!/slug/i.test(text)) return false;
  return error.code === '42703' || error.code === 'PGRST204' || /column .*slug.* does not exist|could not find the 'slug' column|no such column.*slug/i.test(text);
}

/** Unique violation on the slug index (Postgres 23505). The only unique index an UPDATE of a page can trip. */
export const isSlugConflict = (error) => !!error && (error.code === '23505' || /duplicate key value|unique constraint/i.test(error.message || ''));

/** The lowercase, valid slug the owner saved in config.publish ('' when none or invalid). */
export function slugOfConfig(config) {
  const raw = config?.publish?.slug;
  const v = validateSlug(raw);
  return v.ok ? v.slug : '';
}

/** Throws 400 when the owner typed a name that is not allowed (bad characters, reserved word, wrong length). Empty is fine. */
export function assertSlugAllowed(rawSlug) {
  if (rawSlug === undefined || rawSlug === null || String(rawSlug).trim() === '') return '';
  const v = validateSlug(rawSlug);
  if (!v.ok) throw new HttpError(400, v.error === 'That name is reserved' ? 'SLUG_RESERVED' : 'BAD_SLUG', v.error);
  return v.slug;
}

/** What to look up when /p/<key> is not a page id: the lowercase slug, or '' when the key cannot be one. */
export function slugKey(key) {
  const v = validateSlug(key);
  return v.ok ? v.slug : '';
}

/**
 * The link name the database has CLAIMED for a page the caller owns ('' when none, or when the migration is not applied: the
 * column is missing and this fails soft, like every other slug read). The owner routes add it to the page they return as `slug`.
 */
export async function readClaimedSlug(db, userId, id) {
  if (slugColumnKnownMissing()) return '';
  const { data, error } = await db.from('landing_pages').select('slug').eq('id', id).eq('clerk_user_id', userId).maybeSingle();
  if (error) { if (isMissingSlugColumn(error)) markSlugColumnMissing(); return ''; }
  markSlugColumnPresent();
  const v = validateSlug(data?.slug);
  return v.ok ? v.slug : '';
}

/** The page row with `slug` set to the claimed name; unchanged (no `slug` key) when nothing is claimed. */
export const withClaimedSlug = (page, slug) => (slug ? { ...page, slug } : page);
