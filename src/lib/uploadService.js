/**
 * Shared Upload Service
 *
 * Canonical upload path for image/video/audio/document files.
 * All studios should route uploads through this service instead of
 * calling `muapi.uploadFile` directly for media storage.
 *
 * Uploads go to Supabase Storage with user-scoped paths.
 * The returned URL can be passed to generation providers.
 */

import { supabase, isSupabaseConfigured, getSupabaseUrl, getSupabaseAnonKey, getClerkUserId, primeSupabaseIdentity, getClerkSessionToken } from './supabase.js';
import { describeUploadError } from './resultActions/storageUpload.js';
import { UPLOAD_LIMITS, UPLOAD_MIME_TYPES, UPLOAD_EXTENSIONS, categoryFromMimeType, isAllowedMimeType, isAllowedExtension } from './editor/uploadLimits.js';

// Progress/cancel contract for callers:
// - onProgress: (loaded, total) => void
// - signal: AbortSignal

export class UploadError extends Error {
  constructor(message, { code, status, stage, cause } = {}) {
    super(message);
    this.name = 'UploadError';
    this.code = code;
    this.status = status;
    this.stage = stage; // 'validation' | 'upload' | 'url'
    this.cause = cause;
  }
}

function normalizeExtension(name) {
  if (!name || typeof name !== 'string') return 'bin';
  if (name.includes('/') || name.includes('\\') || name.includes('..')) return 'bin';
  const parts = name.split('.');
  if (parts.length < 2) return 'bin';
  return parts.pop().replace(/[^a-zA-Z0-9]/g, '').toLowerCase() || 'bin';
}

// Storage path: `smartvideo/<identity>/<unique>_<name>.<ext>`.
// The shared `uploads` bucket only lets this app write under `smartvideo/<JWT sub or 'anonymous'>/`
// (the smartvideo_uploads_* policies). The identity therefore always comes from the signed-in Clerk session
// (or 'anonymous'), never from a caller-supplied id such as the per-MuAPI-key hash, which the policies would reject.
// (Writing `user_<id>/…` at the top level was rejected by storage for every signed-in user.)
export function buildObjectPath(file, identity = 'anonymous') {
  const ext = normalizeExtension(file.name);
  const base = String(file.name || 'file').replace(/\.[^./\\]+$/, '');   // drop the extension; it is added once below
  const safeBase = base.replace(/[^a-zA-Z0-9_.-]/g, '_').slice(0, 80) || 'file';
  const unique = `${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  const owner = identity && identity !== 'anonymous' ? String(identity).replace(/[^a-zA-Z0-9_-]/g, '_') : 'anonymous';
  return `smartvideo/${owner}/${unique}_${safeBase}.${ext}`;
}

export function resolveSupabaseBucket() {
  // Centralized bucket name for uploads. Keep this aligned with migrations.
  return 'uploads';
}

export function validateUploadFile(file, overrides) {
  const opts = { ...overrides };
  if (!file) throw new UploadError('No file selected.', { stage: 'validation', code: 'NO_FILE' });

  const declaredType = (file.type || '').toLowerCase();
  const inferredCategory = categoryFromMimeType(declaredType) || 'other';
  const category = opts.category || inferredCategory;

  const allowedMimes = UPLOAD_MIME_TYPES[category] || UPLOAD_MIME_TYPES.other;
  const allowedExts = UPLOAD_EXTENSIONS[category] || UPLOAD_EXTENSIONS.other;
  const maxSize = opts.maxSize ?? UPLOAD_LIMITS[category] ?? UPLOAD_LIMITS.other;

  const ext = normalizeExtension(file.name);
  if (!allowedExts.includes(ext)) {
    throw new UploadError(`Unsupported file extension: .${ext}`, { stage: 'validation', code: 'BAD_EXTENSION' });
  }

  if (declaredType && !isAllowedMimeType(declaredType, category)) {
    throw new UploadError(`Unsupported MIME type: ${declaredType}`, { stage: 'validation', code: 'BAD_MIME' });
  }

  if (!Number.isFinite(file.size) || file.size <= 0) {
    throw new UploadError('File is empty or corrupt.', { stage: 'validation', code: 'EMPTY_FILE' });
  }

  if (file.size > maxSize) {
    const maxMB = maxSize / (1024 * 1024);
    throw new UploadError(`File is too large. Max ${maxMB}MB for ${category} uploads.`, {
      stage: 'validation',
      code: 'TOO_LARGE',
      status: 413,
    });
  }

  return {
    category,
    maxSize,
    extension: ext,
    declaredType: declaredType || `application/${ext}`,
  };
}

export async function uploadFileToSupabase(file, options = {}) {
  // `userId` is accepted for older callers but no longer chooses the path (see buildObjectPath).
  const { signal, category, maxSize } = options;

  if (!isSupabaseConfigured()) {
    throw new UploadError('Upload service is not configured. Missing Supabase environment variables.', {
      stage: 'upload',
      code: 'MISCONFIGURED',
    });
  }

  const validation = validateUploadFile(file, { category, maxSize });

  // One deadline (and one cancel) for the whole upload, including the identity step: the token exchange has no
  // timeout of its own, and an abort during it must not let the storage request start afterwards.
  const timeoutMs = 120000;
  let timer;
  let onAbort = null;
  // Stop the deadline and drop the abort listener once this upload is settled, so a reused signal does not collect listeners.
  const release = () => { clearTimeout(timer); if (onAbort) signal.removeEventListener('abort', onAbort); onAbort = null; };
  const timeoutPromise = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new UploadError('Upload timed out.', { stage: 'upload', code: 'TIMEOUT' })), timeoutMs);
    if (signal) {
      const cancel = () => { release(); reject(new UploadError('Upload cancelled.', { stage: 'upload', code: 'CANCELLED' })); };
      if (signal.aborted) cancel(); else { onAbort = cancel; signal.addEventListener('abort', cancel, { once: true }); }
    }
  });
  timeoutPromise.catch(() => {});   // handled by the races below

  // The path owner must be the identity the request is really sent as (the policies compare it with the JWT `sub`):
  // the Clerk id only when its verified token is attached; signed out, or with the token exchange down, 'anonymous'.
  let token = null;
  try {
    token = await Promise.race([primeSupabaseIdentity(), timeoutPromise]);
  } catch (e) {
    if (e instanceof UploadError) { release(); throw e; }   // timed out or cancelled while waiting for the identity
    console.warn('[upload] identity prime failed; uploading as anonymous', e?.message || e);
  }
  if (signal?.aborted) { release(); throw new UploadError('Upload cancelled.', { stage: 'upload', code: 'CANCELLED' }); }
  if (!token && getClerkUserId()) console.warn('[upload] signed in but no verified storage token; uploading as anonymous');
  const objectPath = buildObjectPath(file, token ? getClerkUserId() || 'anonymous' : 'anonymous');
  const bucket = resolveSupabaseBucket();

  const uploadPromise = supabase.storage.from(bucket).upload(objectPath, file, {
    contentType: validation.declaredType,
    upsert: false,
  });

  let uploadResult;
  try {
    uploadResult = await Promise.race([uploadPromise, timeoutPromise]);
    release();
  } catch (err) {
    release();
    const cause = err instanceof UploadError ? err.cause : err;
    const mapped = new UploadError(err.message || 'Upload failed.', {
      stage: 'upload',
      code: err.code || 'UPLOAD_FAILED',
      status: err.status || (cause?.status || cause?.code),
      cause,
    });
    throw mapped;
  }
  // supabase-js reports a refused upload as `{ error }` instead of throwing: without this check every refused
  // upload looked like a success with a link to a file that does not exist.
  if (uploadResult?.error) {
    const err = uploadResult.error;
    throw new UploadError(describeUploadError(err), {
      stage: 'upload',
      code: 'UPLOAD_FAILED',
      status: Number(err.statusCode ?? err.status) || undefined,
      cause: err,
    });
  }

  const { data: urlData, error: urlError } = supabase.storage.from(bucket).getPublicUrl(objectPath);
  if (urlError || !urlData?.publicUrl) {
    throw new UploadError('Upload completed, but failed to retrieve file URL.', {
      stage: 'url',
      code: 'URL_MISSING',
      cause: urlError,
    });
  }

  return {
    url: urlData.publicUrl,
    path: objectPath,
    category: validation.category,
    size: file.size,
    mimeType: validation.declaredType,
    extension: validation.extension,
  };
}

/**
 * Convenience wrapper used by legacy callers that expect the old
 * `uploadFileToStorage(file)` signature.
 */
export async function uploadFileToStorage(file, options = {}) {
  return uploadFileToSupabase(file, options);
}

/**
 * Delete uploaded files from the `uploads` bucket. Returns { deleted, failed } (paths); never throws.
 *
 * A signed-in user's own files (`smartvideo/<clerk id>/…`) are deleted by the `storage-delete` Netlify function:
 * the browser cannot do it itself, because other apps' storage policies in this shared Supabase project cast the
 * token's `sub` to a uuid and a Clerk id makes every storage delete fail (see netlify/functions/storage-delete.js).
 * Anything else (signed-out files) goes through the storage client as before.
 */
export async function deleteUploadedFiles(paths, { fetchImpl = globalThis.fetch } = {}) {
  const list = [...new Set((Array.isArray(paths) ? paths : [paths]).filter((p) => typeof p === 'string' && p))];
  const userId = getClerkUserId();
  const own = userId ? list.filter((p) => p.startsWith(`smartvideo/${userId}/`)) : [];
  const other = list.filter((p) => !own.includes(p));
  const deleted = [];
  const failed = [];

  if (own.length) {
    try {
      const token = await getClerkSessionToken();
      if (!token) throw new Error('no session');
      const res = await fetchImpl(`${globalThis.location?.origin || ''}/.netlify/functions/storage-delete`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ paths: own }),
      });
      const out = await res.json().catch(() => ({}));
      const done = res.ok && Array.isArray(out.deleted) ? out.deleted : [];
      deleted.push(...done);
      failed.push(...own.filter((p) => !done.includes(p)));
    } catch {
      failed.push(...own);
    }
  }

  if (other.length) {
    try {
      const { error } = await supabase.storage.from(resolveSupabaseBucket()).remove(other);
      if (error) failed.push(...other); else deleted.push(...other);
    } catch {
      failed.push(...other);
    }
  }

  if (failed.length) console.error('[uploadService] could not delete', failed.length, 'stored file(s)');
  return { deleted, failed };
}
