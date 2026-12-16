// [remix] "Create follow-up" in Retarget, for a CineGen video: the follow-up becomes a real CineGen project (a copy of the
// original timeline with its media), linked to the original (parent_project_id + the brief) and opened in the timeline editor.
// The copy is then edited to follow the brief (followup-brief.ts). The classic editor keeps its own flow (the Personalizer handoff in retarget/followup.js).
import { createAvailableProject, loadAvailableProject, peekAvailableProject, saveAvailableProject } from '@cinegen/lib/cloud/projects';
import { assetToRow, clipToRow, timelineFromRows, trackToRow, transitionToRow } from '@cinegen/lib/db-converters';
import { linkedProjectId } from './project-link';
import { applyBriefToTimeline } from './followup-brief';
import { buildTemplateTimeline, libraryClipsByIds, matchTemplateClips } from './followup-templates';
import type { OverlayClip } from '@cinegen/types/workspace';
import type { Timeline } from '@cinegen/types/timeline';
import { OPEN_PROJECT_EVENT } from './overview-deps';
// @ts-expect-error plain JS project store (Supabase timeline_projects)
import { createFollowupProject } from '../../../lib/editor/projectLibrary/projectStore.js';

interface OriginalRow { id: string; name?: string; settings?: Record<string, unknown> | null }
interface FollowupBrief { interest?: string | null; interestType?: string | null; [key: string]: unknown }
interface SavedProject { project: Record<string, unknown>; timelines?: Array<Record<string, unknown>>; exports?: unknown[]; overlays?: unknown[]; workflow?: { overlays?: unknown[]; [key: string]: unknown } & Record<string, unknown> }

/** The editor's SQLite save keeps timelines as database rows (snake_case clips, markers as a JSON string, overlays under workflow); the JSON-file save keeps the in-memory shape. The first clip decides; an empty timeline falls back to the markers. */
const isRowShaped = (t: Record<string, unknown>): boolean => {
  const first = Array.isArray(t.clips) ? (t.clips[0] as Record<string, unknown> | undefined) : undefined;
  return first && typeof first === 'object' ? 'start_time' in first : typeof t.markers === 'string';
};

/** Back to the row shape persistWorkspace writes, keeping every other field of the original row (and its track rows; a track the follow-up added gets a new one). */
function timelineToRow(row: Record<string, unknown>, tl: Timeline): Record<string, unknown> {
  const known = new Map(((row.tracks ?? []) as Array<Record<string, unknown>>).map((t) => [String(t.id), t]));
  return {
    ...row,
    duration: tl.duration,
    // Keep the saved track row but take the playback flags from the rebuilt timeline (the follow-up resets mute/solo/hidden).
    tracks: tl.tracks.map((t, i) => {
      const saved = known.get(t.id);
      return saved ? { ...saved, muted: t.muted ? 1 : 0, solo: t.solo ? 1 : 0, visible: t.visible ? 1 : 0 } : trackToRow(t, tl.id, i);
    }),
    clips: tl.clips.map((clip) => ({
      ...clipToRow(clip, tl.id),
      created_at: '',
      keyframes: (clip.keyframes ?? []).map((kf) => ({ id: '', clip_id: clip.id, time: kf.time, property: kf.property, value: kf.value })),
    })),
    transitions: tl.transitions.map((tr) => transitionToRow(tr, tl.id)),
    markers: JSON.stringify(tl.markers ?? []),
    master_volume: tl.masterVolume ?? null,
    range_in: tl.range?.in ?? null,
    range_out: tl.range?.out ?? null,
  };
}

/**
 * Make the copy say what the brief says. The picture is the template library clips that fit the interest (the original footage is replaced);
 * when nothing in the library fits, the sections the owner mapped to the interest are kept instead. Either way: a call-to-action card
 * for the brief's purpose and the brief as a marker at 0:00.
 */
function applyBrief(state: SavedProject, timelineId: string, original: OriginalRow, followup: FollowupBrief, clipIds?: string[]): void {
  const list = state.timelines ?? [];
  const at = list.findIndex((t) => t.id === timelineId);
  if (at < 0 || !Array.isArray(list[at].clips)) return;
  const row = list[at];
  const rows = isRowShaped(row);
  const found = (rows ? state.workflow?.overlays : state.overlays) as OverlayClip[] | undefined;
  let overlays: OverlayClip[] = Array.isArray(found) ? found : [];
  let tl = rows
    ? timelineFromRows(row, (row.tracks ?? []) as Record<string, unknown>[], row.clips as Array<Record<string, unknown>>, (row.transitions ?? []) as Record<string, unknown>[])
    : (row as unknown as Timeline);
  const ownsOverlays = list.length === 1;
  const interestMap = original.settings?.interestMap;
  let mapForTrim = interestMap;
  // clipIds (the owner's choice in the clip chooser): exactly those library clips in that order; an empty list means "use my own footage" (the mapped sections).
  const hasTracks = Array.isArray(tl.tracks) && tl.tracks.length;
  // A non-empty list that resolves to nothing (every id stale or unknown) falls back to the automatic pick.
  const resolved = Array.isArray(clipIds) ? libraryClipsByIds(clipIds) : null;
  const chosen = resolved && (resolved.length || !clipIds?.length) ? resolved : null;
  const picks = !hasTracks ? [] : chosen ?? matchTemplateClips(followup, interestMap, { orientation: aspectOrientation(tl.aspect ?? '16:9') });
  if (picks.length) {
    const built = buildTemplateTimeline(tl, picks);
    if (built.assets.length) {
      tl = built.timeline;
      mapForTrim = []; // nothing of the original is left to cut
      // Text and graphics belonged to the old footage; the registration wall (list-builder) covers the whole video, so it stays. With other timelines the overlays are shared, so they all stay.
      if (ownsOverlays) overlays = overlays.filter((o) => o.type === 'list-builder');
      const projectId = String(state.project?.id ?? '');
      const add = rows ? built.assets.map((a) => assetToRow(a, projectId)) : built.assets;
      const assets = (state as SavedProject & { assets?: unknown[] }).assets;
      (state as SavedProject & { assets?: unknown[] }).assets = [...(Array.isArray(assets) ? assets : []), ...add];
    }
  }
  const done = applyBriefToTimeline(tl, overlays, followup, mapForTrim, { ownsOverlays });
  list[at] = rows ? timelineToRow(row, done.timeline) : (done.timeline as unknown as Record<string, unknown>);
  if (rows) state.workflow = { ...(state.workflow ?? {}), overlays: done.overlays };
  else state.overlays = done.overlays;
}

const aspectOrientation = (aspect: string): 'landscape' | 'portrait' | 'square' => {
  const [w, h] = aspect.split(':').map(Number);
  return w > 0 && h > 0 ? (Math.abs(w / h - 1) < 0.12 ? 'square' : w > h ? 'landscape' : 'portrait') : 'landscape';
};

/** The CineGen project and timeline a published row was mirrored from (set when it was published or opened in Analytics). */
export function cinegenSource(original: OriginalRow): { cinegenProjectId: string; timelineId: string } | null {
  const s = original.settings ?? {};
  const cinegenProjectId = typeof s.cinegenProjectId === 'string' ? s.cinegenProjectId : '';
  const timelineId = typeof s.timelineId === 'string' ? s.timelineId : '';
  return cinegenProjectId && timelineId ? { cinegenProjectId, timelineId } : null;
}

/** A video made elsewhere (settings.source = 'external') has no timeline to copy: its follow-up starts from the video itself as one clip. */
async function openExternalFollowup({ client, original, followup, clipIds }: { client: unknown; original: OriginalRow & { data?: { timelineSeconds?: number; tracks?: Array<{ items?: Array<{ src?: string }> }> } }; followup: FollowupBrief; clipIds?: string[] }): Promise<{ id: string }> {
  const src = original.data?.tracks?.find((t) => t.items?.length)?.items?.[0]?.src;
  const duration = Number(original.data?.timelineSeconds) || 0;
  if (!src || !duration) throw new Error('This video has no media to build a follow-up from.');
  const topic = String(followup.interest || 'follow-up').slice(0, 60);
  const name = `${original.name || 'Video'}: ${topic} follow-up`.slice(0, 120);
  const created = await createAvailableProject(name);
  const newId = created.project.id;
  const state = JSON.parse(JSON.stringify(await loadAvailableProject<SavedProject & { assets?: unknown[] }>(newId, true))) as SavedProject & { assets?: unknown[] };
  const timeline = (state.timelines ?? [])[0] as { id: string; duration?: number; clips?: unknown[]; tracks?: Array<{ id: string; kind: string }> } | undefined;
  const track = timeline?.tracks?.find((t) => t.kind === 'video');
  if (!timeline || !track) throw new Error('Could not set up the follow-up project.');
  const now = new Date().toISOString();
  const assetId = `asset-${newId}`;
  state.assets = [...(state.assets ?? []), { id: assetId, name: original.name || 'Original video', type: 'video', url: src, duration, createdAt: now }];
  timeline.clips = [{ id: `clip-${newId}`, assetId, trackId: track.id, name: original.name || 'Original video', startTime: 0, duration, trimStart: 0, trimEnd: 0, speed: 1, opacity: 1, volume: 1, flipH: false, flipV: false, keyframes: [] }];
  timeline.duration = duration;
  applyBrief(state, timeline.id, original, followup, clipIds);
  await saveAvailableProject(newId, state, true);
  // From here on it is an ordinary CineGen video: it publishes, links and shows analytics like any other.
  const rowId = await linkedProjectId(newId, timeline.id);
  await createFollowupProject(client, original.id, followup, { id: rowId, settings: { source: 'cinegen', cinegenProjectId: newId, timelineId: timeline.id } });
  window.dispatchEvent(new CustomEvent(OPEN_PROJECT_EVENT, { detail: { id: newId } }));
  return { id: newId };
}

/** The shape (landscape, portrait or square) of the timeline a follow-up is copied from, so the clip chooser ranks for the same picture the automatic pick uses. Undefined when it cannot be read. */
export async function sourceOrientation(original: OriginalRow): Promise<'landscape' | 'portrait' | 'square' | undefined> {
  const source = cinegenSource(original);
  if (!source) return undefined;
  const saved = await peekAvailableProject<SavedProject>(source.cinegenProjectId, true); // read-only: the project may be the one open in the workspace
  const row = (saved.timelines ?? []).find((t) => t.id === source.timelineId) as { aspect?: unknown } | undefined;
  return typeof row?.aspect === 'string' ? aspectOrientation(row.aspect) : undefined;
}

/** clipIds is optional: the library clips chosen in the clip chooser, in order (an empty list keeps the owner's own footage); absent means the automatic pick. */
export async function openCinegenFollowup({ client, original, followup, clipIds }: { client: unknown; original: OriginalRow; followup: FollowupBrief; clipIds?: string[] }): Promise<{ id: string }> {
  const source = cinegenSource(original);
  if (!source && original.settings?.source === 'external') return openExternalFollowup({ client, original, followup, clipIds });
  if (!source) throw new Error('This video was not made in the CineGen editor, so its follow-up cannot be opened here.');
  const topic = String(followup.interest || 'follow-up').slice(0, 60);

  const saved = JSON.parse(JSON.stringify(await loadAvailableProject<SavedProject>(source.cinegenProjectId, true))) as SavedProject;
  const name = `${String(saved.project?.name || original.name || 'Video')}: ${topic} follow-up`.slice(0, 120);
  const created = await createAvailableProject(name);
  const newId = created.project.id;

  // The copy keeps the timelines, tracks, clips, overlays and media references; only the project identity changes.
  const now = new Date().toISOString();
  const copy: SavedProject = {
    ...saved,
    project: { ...saved.project, id: newId, name, created_at: now, updated_at: now },
    timelines: (saved.timelines ?? []).map((t) => ({ ...t, project_id: newId })),
    exports: [], // nothing rendered or published yet
  };
  applyBrief(copy, source.timelineId, original, followup, clipIds);
  await saveAvailableProject(newId, copy, true);

  // The follow-up's own record is the new project's row, so its analytics, mapping and "Original vs follow-ups" line up.
  const rowId = await linkedProjectId(newId, source.timelineId);
  await createFollowupProject(client, original.id, followup, {
    id: rowId,
    settings: { ...(original.settings ?? {}), cinegenProjectId: newId, timelineId: source.timelineId },
  });

  window.dispatchEvent(new CustomEvent(OPEN_PROJECT_EVENT, { detail: { id: newId } }));
  return { id: newId };
}
