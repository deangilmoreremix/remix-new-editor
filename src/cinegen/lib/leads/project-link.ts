// [remix] Links a CineGen project to the Supabase `timeline_projects` row that the Analytics, Audience, Retarget and
// Notifications views are built on. CineGen keeps its own storage untouched; a lightweight row with the SAME id is
// written only when the project is published (or when an already-published project opens Analytics), so every
// published video can be tied to its project without changing how CineGen saves.
export interface LinkInput {
  projectId: string;
  name: string;
  /** The publish-state built from the timeline (classic shape). */
  built: { timelineSeconds?: number; [k: string]: unknown };
  aspect?: string | null;
  /** The CineGen project and timeline this row belongs to, so the overview can open the right project. */
  cinegenProjectId?: string;
  timelineId?: string;
  /** Where the row came from: 'cinegen' (published from this editor, the default) or 'external' (an existing published video turned on for Retarget). */
  source?: 'cinegen' | 'external';
}

// minimal structural type of the supabase-js client used here (query builder is chainable)
type Client = { from: (t: string) => any }; // eslint-disable-line @typescript-eslint/no-explicit-any

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isLinkableProjectId = (id: unknown): id is string => typeof id === 'string' && UUID.test(id);

/**
 * The Supabase row id for one published timeline. A CineGen project can hold several timelines and each is published
 * separately, so every (project, timeline) pair gets its own deterministic uuid. That keeps each video's data, saved
 * interest mapping and analytics apart, and can never collide with a classic-editor row.
 */
export async function linkedProjectId(projectId: string, timelineId: string): Promise<string> {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`cinegen:${projectId}:${timelineId}`))).slice(0, 16);
  bytes[6] = (bytes[6] & 0x0f) | 0x50; bytes[8] = (bytes[8] & 0x3f) | 0x80; // RFC 4122 version 5 layout
  const h = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20, 32)}`;
}

/** The row id for a published video that has no CineGen timeline (turned on for Retarget from its published copy). */
export async function externalProjectId(videoId: string): Promise<string> {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`external:${videoId}`))).slice(0, 16);
  bytes[6] = (bytes[6] & 0x0f) | 0x50; bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const h = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20, 32)}`;
}

/** "Roof promo — Timeline 1": the CineGen project's name plus the published timeline, so cards are recognisable. */
const projectNames = new Map<string, string>(); // memoised: publishing and opening Analytics should not re-list every project
export async function rowName(cinegenProjectId: string, timelineTitle: string): Promise<string> {
  let project = projectNames.get(cinegenProjectId) || '';
  if (!project) {
    try {
      const { listAvailableProjects } = await import('@cinegen/lib/cloud/projects');
      project = (await listAvailableProjects()).find((p: { id: string; name?: string }) => p.id === cinegenProjectId)?.name || '';
      if (project) projectNames.set(cinegenProjectId, project);
    } catch { /* name lookup is cosmetic */ }
  }
  const t = (timelineTitle || '').trim();
  return project && t && t !== project ? `${project} — ${t}` : (project || t || 'Untitled video');
}

/** The owner's saved Retarget mapping for this project, so republishing keeps it. */
export async function readInterestMap(client: Client, projectId: string): Promise<unknown[] | null> {
  if (!isLinkableProjectId(projectId)) return null;
  const { data, error } = await client.from('timeline_projects').select('settings').eq('id', projectId).maybeSingle();
  if (error) throw new Error(error.message || 'Could not read the saved audience mapping');
  const m = data?.settings?.interestMap;
  return Array.isArray(m) ? m : null;
}

/**
 * Create or refresh the mirror row. Existing rows keep their `settings` (the owner's interest map lives there),
 * so only name, data, duration and aspect are updated.
 */
export async function ensureProjectRow(client: Client, input: LinkInput): Promise<void> {
  const { projectId, name, built, aspect, cinegenProjectId, timelineId, source = 'cinegen' } = input;
  if (!isLinkableProjectId(projectId)) throw new Error('This project cannot be linked yet');
  const fields = {
    name: (name || 'Untitled project').slice(0, 200),
    data: built,
    duration_s: Number.isFinite(built.timelineSeconds) ? built.timelineSeconds : null,
    aspect_ratio: aspect || '16:9',
  };
  const { data: existing, error: readErr } = await client.from('timeline_projects').select('id, settings').eq('id', projectId).maybeSingle();
  if (readErr) throw new Error(readErr.message || 'Could not read the project');
  // Never take over a row this feature did not create.
  if (existing && existing.settings?.source !== source) throw new Error('This project id belongs to another project');
  // settings are merged, never replaced: the owner's saved audience mapping lives there.
  const settings = { ...(existing?.settings || {}), source, ...(cinegenProjectId ? { cinegenProjectId } : {}), ...(timelineId ? { timelineId } : {}) };
  const res = existing
    ? await client.from('timeline_projects').update({ ...fields, settings }).eq('id', projectId)
    : await client.from('timeline_projects').insert({ id: projectId, ...fields, settings });
  if (res.error) throw new Error(res.error.message || 'Could not save the project');
}

/** Point an already-published video at its project (older CineGen publications had no link). */
export async function linkVideoToProject(client: Client, videoId: string, projectId: string): Promise<void> {
  const { error } = await client.from('published_videos').update({ project_id: projectId }).eq('id', videoId);
  if (error) throw new Error(error.message || 'Could not link the video to its project');
}

/** Videos the owner published that are not tied to a project row yet (so Analytics / Retarget / Alerts cannot see them). */
export async function listUnlinkedVideos(client: Client, ownerId: string): Promise<{ id: string; title: string; published: boolean }[]> {
  const { data, error } = await client.from('published_videos').select('id, title, published').eq('clerk_user_id', ownerId).is('project_id', null).order('updated_at', { ascending: false }).limit(50);
  if (error) throw new Error(error.message || 'Could not list your published videos');
  return data || [];
}

/**
 * Videos that are still published (their public link works) but whose project was deleted, so no card shows them and the
 * owner has no other way to take them offline. A project row that is missing or soft-deleted counts as gone.
 */
export async function listOrphanedPublished(client: Client, ownerId: string): Promise<{ items: { id: string; title: string }[]; capped: boolean }> {
  // The limit applies after the orphan check, not before: page through the owner's published videos so an old orphan is
  // not hidden behind 100 newer videos whose projects are fine. Capped so one account can never trigger endless reads;
  // when the cap is reached with videos still unchecked, say so (capped) instead of silently showing a partial list.
  const PAGE = 100;
  const MAX_PAGES = 10;
  const candidates = () => client.from('published_videos').select('id, title, project_id').eq('clerk_user_id', ownerId).eq('published', true).not('project_id', 'is', null).order('updated_at', { ascending: false }).order('id', { ascending: true });
  const orphans = new Map<string, { id: string; title: string }>(); // keyed by id: an unstable page boundary can repeat a row
  let capped = false;
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const { data, error } = await candidates().range(page * PAGE, page * PAGE + PAGE - 1);
    if (error) throw new Error(error.message || 'Could not list your published videos');
    const rows = (data || []) as { id: string; title: string | null; project_id: string }[];
    if (rows.length) {
      const live = await client.from('timeline_projects').select('id').in('id', [...new Set(rows.map((r) => r.project_id))]).is('deleted_at', null);
      if (live.error) throw new Error(live.error.message || 'Could not check your projects');
      const alive = new Set(((live.data || []) as { id: string }[]).map((r) => r.id));
      for (const r of rows) if (!alive.has(r.project_id)) orphans.set(r.id, { id: r.id, title: r.title || 'Untitled video' });
    }
    if (rows.length < PAGE) break;
    if (page === MAX_PAGES - 1) {
      // Every page was full: only call it capped if one more video really exists past the last page (exactly 1,000 is not).
      const probe = await candidates().range(MAX_PAGES * PAGE, MAX_PAGES * PAGE);
      if (probe.error) throw new Error(probe.error.message || 'Could not list your published videos');
      capped = (probe.data || []).length > 0;
    }
  }
  return { items: [...orphans.values()], capped };
}

/**
 * Take an orphaned video offline, but only if its project is still gone. The list was read earlier: if support restored the
 * project since, the video is no longer an orphan and must stay live, so say so instead of taking it offline.
 */
export async function unpublishOrphanedVideo(client: Client, videoId: string): Promise<void> {
  const { data: video, error } = await client.from('published_videos').select('id, project_id').eq('id', videoId).maybeSingle();
  if (error) throw new Error(error.message || 'Could not read the video');
  if (!video) return; // already gone
  // A video with no project link is the other kind (listed under "Videos without Retarget"): live on purpose, not an orphan.
  if (!video.project_id) throw new Error('This video is not linked to a deleted project, so it was left published.');
  const live = await client.from('timeline_projects').select('id').eq('id', video.project_id).is('deleted_at', null).maybeSingle();
  if (live.error) throw new Error(live.error.message || 'Could not check the project');
  if (live.data) throw new Error('This video\'s project was restored, so it was left published.');
  await unpublishVideo(client, videoId);
}

/** Take one published video offline: its public link stops working. */
export async function unpublishVideo(client: Client, videoId: string): Promise<void> {
  const { error } = await client.from('published_videos').update({ published: false }).eq('id', videoId);
  if (error) throw new Error(error.message || 'Could not unpublish the video');
}

/**
 * Turn Retarget on for a video that is already published: build its project row from the published copy, then point the
 * video at it. Safe to repeat (the row id comes from the video id). Resolves to the row id.
 */
export async function enableRetargetForVideo(client: Client, videoId: string): Promise<string> {
  const { data: video, error } = await client.from('published_videos').select('id, title, project, project_id').eq('id', videoId).maybeSingle();
  if (error) throw new Error(error.message || 'Could not read the video');
  if (!video) throw new Error('This video was not found');
  if (video.project_id) return video.project_id as string;
  const project = (video.project || {}) as { timelineSeconds?: number; aspect?: string };
  const rowId = await externalProjectId(videoId);
  await ensureProjectRow(client, { projectId: rowId, name: video.title || 'Untitled video', built: project, aspect: project.aspect ?? null, source: 'external' });
  await linkVideoToProject(client, videoId, rowId);
  return rowId;
}

/**
 * Before publishing from CineGen: make sure this timeline's project row exists and carry the owner's saved audience mapping into
 * `built`, so Retarget works for the published video and a republish never drops the mapping. Resolves to the row id to pass to
 * publishVideo, or null when the row could not be written (publishing itself must not fail because of that).
 * Throws only when the saved mapping cannot be read, so a version that silently loses it is never published.
 */
export async function ensureLinkedRow(client: Client, input: { projectId: string; timelineId: string; title: string; built: { timelineSeconds?: number; interestMap?: unknown; [k: string]: unknown }; aspect?: string | null }): Promise<string | null> {
  const rowId = await linkedProjectId(input.projectId, input.timelineId);
  const map = await readInterestMap(client, rowId).catch((e: Error) => { throw new Error(`Could not read your saved audience mapping — try publishing again (${e.message || 'unknown error'})`); });
  if (map) input.built.interestMap = map;
  try {
    await ensureProjectRow(client, { projectId: rowId, name: await rowName(input.projectId, input.title), built: input.built, aspect: input.aspect, cinegenProjectId: input.projectId, timelineId: input.timelineId });
    return rowId;
  } catch { return null; }
}
