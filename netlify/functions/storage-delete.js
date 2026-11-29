// netlify/functions/storage-delete.js
//
// Deletes a signed-in user's own uploaded files from the `uploads` bucket.
//
// Why this runs on the server: the browser cannot delete them itself. This Supabase project is shared, and many
// storage policies from other apps call `auth.uid()`, which casts the token's `sub` to a uuid. Postgres evaluates
// those calls while *planning* any read, update or delete on storage.objects, so a Clerk id (`user_…`) makes every
// such request fail with "invalid input syntax for type uuid" before any bucket check applies. (Uploads are not
// affected: inserts are not planned that way.) Rewriting those apps' policies is out of scope, so deletes go here.
//
// Safety: the Clerk session is verified (withClerkAuth), and a path is deleted only when it lies inside the caller's
// own folder, `smartvideo/<verified Clerk user id>/`, which is the same rule as the bucket's `smartvideo_uploads_delete`
// policy. Request: POST { paths: string[] } (at most 100). Response: { deleted: string[], refused: string[] }.
//
// Required environment (Netlify): SUPABASE_URL (or VITE_SUPABASE_URL), SUPABASE_SERVICE_ROLE_KEY, plus the Clerk
// settings used by _shared/clerkAuth.js.

import { withClerkAuth } from './_shared/clerkAuth.js';
import { supabaseConfig } from './_shared/supabaseRest.js';

export const BUCKET = 'uploads';
export const MAX_PATHS = 100;

const json = (statusCode, body) => ({ statusCode, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

/** Pure: is `path` a file inside `smartvideo/<userId>/` (no traversal, no folder itself)? */
export function ownsPath(path, userId) {
  if (typeof path !== 'string' || !userId || typeof userId !== 'string') return false;
  if (path.length > 1024 || /[\\\0]/.test(path)) return false;
  const parts = path.split('/');
  if (parts.length < 3 || parts[0] !== 'smartvideo' || parts[1] !== userId) return false;
  return parts.slice(2).every((p) => p !== '' && p !== '.' && p !== '..');
}

export async function handle(event, { env = process.env, fetchImpl = fetch } = {}) {
  if (event?.httpMethod !== 'POST') return json(405, { error: 'Use POST' });
  const userId = event?.auth?.userId;
  if (!userId) return json(401, { error: 'Invalid or expired session' });

  let body;
  try { body = JSON.parse(event.body || '{}'); } catch { return json(400, { error: 'Send JSON: { "paths": [...] }' }); }
  const paths = Array.isArray(body?.paths) ? [...new Set(body.paths)] : null;
  if (!paths || paths.length === 0) return json(400, { error: 'No files given' });
  if (paths.length > MAX_PATHS) return json(400, { error: `At most ${MAX_PATHS} files at a time` });

  const mine = paths.filter((p) => ownsPath(p, userId));
  const refused = paths.filter((p) => !mine.includes(p));
  if (mine.length === 0) return json(403, { error: 'Those files are not yours', deleted: [], refused });

  const cfg = supabaseConfig(env);
  if (!cfg.url || !cfg.key) {
    console.error('[storage-delete] SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY not configured');
    return json(503, { error: 'File deletion is not configured' });
  }

  const res = await fetchImpl(`${cfg.url}/storage/v1/object/${BUCKET}`, {
    method: 'DELETE',
    headers: { apikey: cfg.key, Authorization: `Bearer ${cfg.key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ prefixes: mine }),
  });
  if (!res.ok) {
    console.error('[storage-delete] storage refused the delete, HTTP', res.status);
    return json(502, { error: 'Storage could not delete the files. Try again.' });
  }
  let removed = [];
  try { removed = (await res.json()).map((o) => o?.name).filter(Boolean); } catch { removed = []; }
  // A path already gone counts as deleted: the caller's goal (the file is not reachable) holds.
  return json(200, { deleted: mine, removed, refused });
}

export const handler = withClerkAuth((event) => handle(event));
