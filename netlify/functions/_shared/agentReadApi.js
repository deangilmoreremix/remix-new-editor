// netlify/functions/_shared/agentReadApi.js
//
// The read-only listings the Postmill agent tools call (services/postmill/agent-tools/tools/library.ts): the asset library, Video Pages
// and Video Outreach campaigns. OpenHiggsBolt serves them as /api/assets/library, /api/landing-pages and /api/outreach/campaigns; this
// app has no such routes, so agent-read-api.js serves the same paths and the same JSON shapes from this app's own tables:
//
//   library    public.content_library   (the Content library: uploads and saved results; OHB's `user_assets` does not exist here)
//   pages      public.landing_pages     (Video Pages, the same table the Video Pages studio edits)
//   campaigns  public.published_videos  with project.kind = 'outreach' (how the Outreach studio stores a campaign; recipients are
//                                       never stored on a server here, only a count in project.campaign.contacts)
//
// Every query is filtered to the verified user (service role + an explicit owner filter, because the service role bypasses RLS).
// Nothing is written, nothing is paid for, nothing is published, and a stored URL that is not a public https URL is dropped.

import { checkUrl } from '../../../services/postmill/agent-tools/url-guard.ts';

export const KINDS = Object.freeze(['image', 'video', 'audio']);
export const DEFAULT_LIBRARY_LIMIT = 60;
export const MAX_LIBRARY_LIMIT = 200;
export const MAX_LIST = 200;

const q = (v) => encodeURIComponent(String(v));
const str = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

/** A stored URL only when it is a public https URL; otherwise null (the row stays, the link does not). */
export function publicUrlOrNull(v) {
  return typeof v === 'string' && v.trim() && checkUrl(v.trim()).ok ? v.trim() : null;
}

export function parseLibraryQuery(params = {}) {
  const kind = params.kind || null;
  if (kind && !KINDS.includes(kind)) return { error: { status: 400, body: { error: 'Unknown kind', code: 'BAD_KIND' } } };
  const limit = Math.min(Math.max(Number(params.limit) || DEFAULT_LIBRARY_LIMIT, 1), MAX_LIBRARY_LIMIT);
  return { kind, limit };
}

/** GET /api/assets/library -> { assets: [{ id, kind, source, name, url, created_at }] } (newest first). */
export async function listLibrary(rest, userId, { kind, limit }) {
  // 'pdf' rows are not media; the OHB library has only image, video and audio.
  const types = kind ? [kind] : KINDS;
  const rows = await rest(`content_library?select=id,type,source,filename,url,created_at&uploaded_by=eq.${q(userId)}&type=in.(${types.join(',')})&order=created_at.desc&limit=${limit}`);
  const assets = (rows || [])
    .filter(Boolean)
    .map((r) => ({ id: str(r.id, 80), kind: str(r.type, 20), source: r.source === 'saved' ? 'result' : 'upload', name: str(r.filename, 200), url: publicUrlOrNull(r.url), created_at: r.created_at || null }))
    .filter((a) => a.id && a.url);
  return { assets };
}

/** GET /api/landing-pages -> { pages: [{ id, title, video_url, poster_url, duration, published, view_count, created_at, updated_at }] }. No config, no source. */
export async function listPages(rest, userId) {
  const rows = await rest(`landing_pages?select=id,title,video_url,poster_url,duration,published,view_count,created_at,updated_at&clerk_user_id=eq.${q(userId)}&order=updated_at.desc&limit=${MAX_LIST}`);
  const pages = (rows || []).map((p) => ({
    id: str(p.id, 80), title: str(p.title, 200), video_url: publicUrlOrNull(p.video_url), poster_url: publicUrlOrNull(p.poster_url),
    duration: typeof p.duration === 'number' ? p.duration : null, published: p.published === true, view_count: num(p.view_count),
    created_at: p.created_at || null, updated_at: p.updated_at || null,
  })).filter((p) => p.id);
  return { pages };
}

/** GET /api/outreach/campaigns -> { campaigns: [{ id, name, video_url, subject, created_at, updated_at, recipient_count }] }. No recipient data, no body text. */
export async function listCampaigns(rest, userId) {
  const rows = await rest(`published_videos?select=id,title,created_at,updated_at,campaign:project->campaign&clerk_user_id=eq.${q(userId)}&project->>kind=eq.outreach&order=updated_at.desc&limit=${MAX_LIST}`);
  const campaigns = (rows || []).map((r) => ({
    id: str(r.id, 80),
    name: str(r.campaign?.name, 200) || str(r.title, 200),
    video_url: null, // the recording lives inside the campaign's timeline, not in a column
    subject: '', // the email text is written in the person's own email tool; it is not stored here
    created_at: r.created_at || null, updated_at: r.updated_at || null,
    recipient_count: num(r.campaign?.contacts),
  })).filter((c) => c.id);
  return { campaigns };
}
