// Durable media for scheduled posts.
//
// A scheduled post may go out days from now, but the links we normally hold do not live that long: Muapi's upload links
// last one hour and a generated thumbnail is a data:/blob: URL that exists only in this browser tab. So when a post is
// SCHEDULED the video / thumbnail is saved once into private storage (through a one-time upload link the server issues for a
// path under the customer's own id), and the worker signs a fresh link at the moment the post is due.
//
// Nothing here uploads anything unless there is something to publish: an empty media link throws before any request.
// Media that already lives at a public link in our own storage is referenced, not copied.
import { supabase, getSupabaseUrl } from './supabase.js';
import { callScheduleFunction } from './socialSchedule.js';

export const MEDIA_BUCKET = 'scheduled-media';
export const MAX_VIDEO_BYTES = 500 * 1024 * 1024;
export const MAX_THUMBNAIL_BYTES = 2 * 1024 * 1024;
const VIDEO_TYPES = ['video/mp4', 'video/quicktime', 'video/webm'];
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

/** A public link in this project's own storage: it does not expire, so it is referenced instead of copied. */
export function isDurableUrl(url) {
  try {
    const u = new URL(url);
    const own = new URL(getSupabaseUrl());
    return u.protocol === 'https:' && u.host === own.host && u.pathname.startsWith('/storage/v1/object/public/');
  } catch {
    return false;
  }
}

async function readBlob(url, what) {
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error(String(res.status));
    return await res.blob();
  } catch {
    throw new Error(
      what === 'thumbnail'
        ? 'The thumbnail could not be read, so it cannot be saved for the scheduled post. Generate it again, or remove it.'
        : 'This video link cannot be saved for later (the site does not allow it). Upload the video file, or use Publish now.',
    );
  }
}

/** Upload one file through a one-time link; resolves to the stored path. */
export async function uploadScheduledFile(blob, kind) {
  const contentType = (blob.type || '').toLowerCase();
  const allowed = kind === 'thumbnail' || kind === 'image' ? IMAGE_TYPES : VIDEO_TYPES;
  if (!allowed.includes(contentType)) {
    throw new Error(kind === 'thumbnail' || kind === 'image' ? 'Use a JPEG, PNG or WebP image.' : 'Use an MP4, MOV or WebM video.');
  }
  const max = kind === 'thumbnail' ? MAX_THUMBNAIL_BYTES : MAX_VIDEO_BYTES;
  if (!blob.size || blob.size > max) {
    throw new Error(kind === 'thumbnail' ? 'Thumbnails must be under 2 MB.' : 'Files must be under 500 MB.');
  }
  const { path, token } = await callScheduleFunction({ action: 'prepare_upload', kind, content_type: contentType, size: blob.size });
  const { error } = await supabase.storage.from(MEDIA_BUCKET).uploadToSignedUrl(path, token, blob, { contentType });
  if (error) throw new Error('The file could not be uploaded. Check your connection and try again.');
  return path;
}

/**
 * Make the post's video and thumbnail survive until it is due.
 * Returns { mediaUrl, mediaPath, thumbnailUrl, thumbnailPath } to pass to createScheduledPost.
 */
export async function prepareScheduledMedia({ mediaUrl, mediaType = 'video', thumbnailSource = null }) {
  if (!mediaUrl) throw new Error('Choose a video to publish before scheduling.'); // before any request or upload
  const out = { mediaUrl: null, mediaPath: null, thumbnailUrl: null, thumbnailPath: null };

  if (isDurableUrl(mediaUrl)) {
    out.mediaUrl = mediaUrl;
  } else {
    const blob = await readBlob(mediaUrl, 'media');
    out.mediaPath = await uploadScheduledFile(blob, mediaType === 'image' ? 'image' : 'video');
  }

  if (thumbnailSource) {
    if (isDurableUrl(thumbnailSource)) {
      out.thumbnailUrl = thumbnailSource;
    } else {
      // Compress to JPEG/PNG under 2 MB (what YouTube accepts), then save it. Never silently dropped.
      const { prepareThumbnailFile } = await import('../features/personalization/lib/thumbnailUpload');
      const file = await prepareThumbnailFile(thumbnailSource);
      out.thumbnailPath = await uploadScheduledFile(file, 'thumbnail');
    }
  }
  return out;
}
