// [remix] "Create follow-up" in Retarget, for a CineGen video: the follow-up becomes a real CineGen project (a copy of the
// original timeline with its media), linked to the original (parent_project_id + the brief) and opened in the timeline editor.
// The copy is then edited to follow the brief (followup-brief.ts). The classic editor keeps its own flow (the Personalizer handoff in retarget/followup.js).
import { createAvailableProject, loadAvailableProject, saveAvailableProject } from '@cinegen/lib/cloud/projects';
import { clipToRow, timelineFromRows, transitionToRow } from '@cinegen/lib/db-converters';
import { linkedProjectId } from './project-link';
import { applyBriefToTimeline } from './followup-brief';
import type { OverlayClip } from '@cinegen/types/workspace';
import type { Timeline } from '@cinegen/types/timeline';
import { OPEN_PROJECT_EVENT } from './overview-deps';
// @ts-expect-error plain JS project store (Supabase timeline_projects)
import { createFollowupProject } from '../../../lib/editor/projectLibrary/projectStore.js';

interface OriginalRow { id: string; name?: string; settings?: Record<string, unknown> | null }
interface FollowupBrief { interest?: string | null; [key: string]: unknown }
interface SavedProject { project: Record<string, unknown>; timelines?: Array<Record<string, unknown>>; exports?: unknown[]; overlays?: unknown[]; workflow?: { overlays?: unknown[]; [key: string]: unknown } & Record<string, unknown> }

/** The editor's SQLite save keeps timelines as database rows (snake_case clips, markers as a JSON string, overlays under workflow); the JSON-file save keeps the in-memory shape. */
const isRowShaped = (t: Record<string, unknown>): boolean => typeof t.markers === 'string' || (Array.isArray(t.clips) && t.clips.length > 0 && typeof (t.clips[0] as Record<string, unknown>)?.start_time === 'number');

/** Back to the row shape persistWorkspace writes, keeping every other field of the original row. */
function timelineToRow(row: Record<string, unknown>, tl: Timeline): Record<string, unknown> {
  return {
    ...row,
    duration: tl.duration,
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

/** Make the copy say what the brief says: only the sections mapped to the interest, a call-to-action card, the brief as a marker. */
function applyBrief(state: SavedProject, timelineId: string, original: OriginalRow, followup: FollowupBrief): void {
  const list = state.timelines ?? [];
  const at = list.findIndex((t) => t.id === timelineId);
  if (at < 0 || !Array.isArray(list[at].clips)) return;
  const row = list[at];
  const rows = isRowShaped(row);
  const overlays = (rows ? state.workflow?.overlays : state.overlays) as OverlayClip[] | undefined;
  const tl = rows
    ? timelineFromRows(row, (row.tracks ?? []) as Record<string, unknown>[], row.clips as Array<Record<string, unknown>>, (row.transitions ?? []) as Record<string, unknown>[])
    : (row as unknown as Timeline);
  const done = applyBriefToTimeline(tl, Array.isArray(overlays) ? overlays : [], followup, original.settings?.interestMap, { ownsOverlays: list.length === 1 });
  list[at] = rows ? timelineToRow(row, done.timeline) : (done.timeline as unknown as Record<string, unknown>);
  if (rows) state.workflow = { ...(state.workflow ?? {}), overlays: done.overlays };
  else state.overlays = done.overlays;
}

/** The CineGen project and timeline a published row was mirrored from (set when it was published or opened in Analytics). */
export function cinegenSource(original: OriginalRow): { cinegenProjectId: string; timelineId: string } | null {
  const s = original.settings ?? {};
  const cinegenProjectId = typeof s.cinegenProjectId === 'string' ? s.cinegenProjectId : '';
  const timelineId = typeof s.timelineId === 'string' ? s.timelineId : '';
  return cinegenProjectId && timelineId ? { cinegenProjectId, timelineId } : null;
}

/** A video made elsewhere (settings.source = 'external') has no timeline to copy: its follow-up starts from the video itself as one clip. */
async function openExternalFollowup({ client, original, followup }: { client: unknown; original: OriginalRow & { data?: { timelineSeconds?: number; tracks?: Array<{ items?: Array<{ src?: string }> }> } }; followup: FollowupBrief }): Promise<{ id: string }> {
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
  applyBrief(state, timeline.id, original, followup);
  await saveAvailableProject(newId, state, true);
  // From here on it is an ordinary CineGen video: it publishes, links and shows analytics like any other.
  const rowId = await linkedProjectId(newId, timeline.id);
  await createFollowupProject(client, original.id, followup, { id: rowId, settings: { source: 'cinegen', cinegenProjectId: newId, timelineId: timeline.id } });
  window.dispatchEvent(new CustomEvent(OPEN_PROJECT_EVENT, { detail: { id: newId } }));
  return { id: newId };
}

export async function openCinegenFollowup({ client, original, followup }: { client: unknown; original: OriginalRow; followup: FollowupBrief }): Promise<{ id: string }> {
  const source = cinegenSource(original);
  if (!source && original.settings?.source === 'external') return openExternalFollowup({ client, original, followup });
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
  applyBrief(copy, source.timelineId, original, followup);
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
