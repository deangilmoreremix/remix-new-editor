// [remix] The Personalize window for the new editor: opened on the project's video, seeded with (and reporting back) the overlays
// it shares with the timeline. Same bridge as the classic editor (src/lib/personalization/layerOverlayBridge.js): one overlay model.
import type { OverlayClip } from '@cinegen/types/workspace';
import type { Asset } from '@cinegen/types/project';
import type { Timeline } from '@cinegen/types/timeline';
import { createOverlay } from '@cinegen/lib/overlays/overlays';
import { notifyHyperframes } from '@cinegen/lib/hyperframes/notify';
// @ts-expect-error plain JS bridge shared with the classic editor
import { BRIDGE_SOURCE, layersToTimelineOverlays, timelineOverlaysToLayers, countKeptInModal } from '../../../lib/personalization/layerOverlayBridge.js';

export interface SavedLayers { layers: unknown[]; settings: Record<string, unknown> }
interface PlanItem { type: OverlayClip['type']; name: string; startSec: number; endSec: number; addon: Record<string, unknown>; layerId: string }
interface Bridge { source: string; layerId: string }

export const isBridged = (o: OverlayClip) => (o.bridge as Bridge | undefined)?.source === BRIDGE_SOURCE;

const key = (projectId: string) => `remix.cinegen.personalize.${projectId}`;
export function loadSaved(projectId: string): SavedLayers | null {
  try { const v = JSON.parse(localStorage.getItem(key(projectId)) || 'null'); return v && Array.isArray(v.layers) ? v : null; } catch { return null; }
}
export function saveSaved(projectId: string, value: SavedLayers) {
  try { localStorage.setItem(key(projectId), JSON.stringify(value)); } catch { /* storage unavailable */ }
}

/** The layers to open the window on: the last layers it produced, with the edits made to their overlays here applied. undefined = its own defaults. */
export function initialLayers(overlays: OverlayClip[], saved: SavedLayers | null): unknown[] | undefined {
  if (!saved?.layers?.length) return undefined;
  const items = overlays.filter(isBridged).map((o) => ({ source: (o.bridge as Bridge).source, layerId: (o.bridge as Bridge).layerId, startSec: o.start, endSec: o.end, addon: o.addon }));
  return timelineOverlaysToLayers(items, saved.layers, saved.settings);
}

/** The overlays for a layer list: `timelineSeconds` is the video's length (a layer that ran to the end of the window's short preview runs to the end of the video). */
export function overlaysFromLayers(layers: unknown[], settings: Record<string, unknown>, timelineSeconds: number): OverlayClip[] {
  const compSec = Number(settings.durationInFrames || 0) / Number(settings.fps || 30);
  const plan = layersToTimelineOverlays(layers, settings) as PlanItem[];
  return plan.map((item) => {
    const end = compSec && item.endSec >= compSec - 1e-6 ? timelineSeconds : Math.min(timelineSeconds, item.endSec);
    const base = createOverlay(item.type, item.startSec, timelineSeconds);
    return { ...base, start: item.startSec, end, name: item.name, addon: { ...(base.addon as object), ...item.addon }, bridge: { source: BRIDGE_SOURCE, layerId: item.layerId } };
  });
}

export const keptInWindow = (layers: unknown[]): number => countKeptInModal(layers) as number;

/** The first base video's address, when the window can load it (it only shows its guided editor when it has a video). */
export function firstVideoUrl(timeline: Timeline | undefined, assets: Asset[]): string {
  if (!timeline) return '';
  const videoTracks = new Set(timeline.tracks.filter((t) => t.kind === 'video').map((t) => t.id));
  const clips = timeline.clips.filter((c) => videoTracks.has(c.trackId)).sort((a, b) => a.startTime - b.startTime);
  for (const clip of clips) {
    const asset = assets.find((a) => a.id === clip.assetId && a.type === 'video');
    if (asset && /^(https?:|blob:|data:video\/)/i.test(asset.url)) return asset.url;
  }
  return '';
}

interface OpenArgs {
  getState: () => { assets: Asset[]; overlays?: OverlayClip[]; timeline?: Timeline };
  dispatch: (a: { type: 'ADD_OVERLAY'; overlay: OverlayClip } | { type: 'REMOVE_OVERLAY'; overlayId: string }) => void;
  projectId: string;
  title?: string;
  openTo?: string;
}

/** The editor's own toast (the same window event the cloud-sync notices use). */
const notify = (message: string) => notifyHyperframes({ id: 'personalize-overlays', title: 'Personalize', message });

type Ctx = Pick<OpenArgs, 'getState' | 'dispatch' | 'projectId'>;

/** Replace the overlays made from the window's layers with the ones for `layers` (the window's own edits, or a recommended placement). */
export function applyLayers({ getState, dispatch, projectId }: Ctx, layers: unknown[], settings: Record<string, unknown>) {
  const s = getState();
  const seconds = Math.max(1, s.timeline?.duration || 10);
  const made = overlaysFromLayers(layers, settings, seconds);
  (s.overlays ?? []).filter(isBridged).forEach((o) => dispatch({ type: 'REMOVE_OVERLAY', overlayId: o.id }));
  made.forEach((overlay) => dispatch({ type: 'ADD_OVERLAY', overlay }));
  saveSaved(projectId, { layers, settings });
  const kept = keptInWindow(layers);
  notify(`Updated ${made.length} overlay${made.length === 1 ? '' : 's'} from Personalize${kept ? `. ${kept} end-card layer${kept === 1 ? ' stays' : 's stay'} in the Personalize window and ${kept === 1 ? 'is' : 'are'} not in this timeline's export` : ''}`);
}

/** Move the overlays made in the Personalize window to the layout engine's recommended placement for the previewed contact. */
export async function applyRecommended(ctx: Ctx, profile: Record<string, unknown> | null): Promise<string> {
  const saved = loadSaved(ctx.projectId);
  const layers = initialLayers(ctx.getState().overlays ?? [], saved);
  if (!profile) return 'Pick a contact first';
  if (!layers?.length || !saved) return 'Only overlays made in the Personalize window can be moved automatically';
  // @ts-expect-error plain JS
  const { applyRecommendedPlacement } = await import('../../../lib/personalization/layoutCheck.js');
  const { layers: next, moved } = applyRecommendedPlacement({ layers, settings: saved.settings, profile });
  if (!moved) return 'Nothing to move: the engine has no better placement';
  applyLayers(ctx, next, saved.settings);
  return `Moved ${moved} overlay${moved === 1 ? '' : 's'} to the recommended placement`;
}

export async function openPersonalizeWindow({ getState, dispatch, projectId, title, openTo }: OpenArgs) {
  const { openPersonalization } = await import('../../../features/personalization/mount.jsx');
  const s0 = getState();
  const mediaUrl = firstVideoUrl(s0.timeline, s0.assets);
  return openPersonalization({
    studioId: 'timeline', studioName: 'Timeline Editor', appId: 'ai-video-agent',
    ...(mediaUrl ? { mediaUrl, mediaType: 'video', title: title || 'Timeline Editor project' } : {}),
    ...(openTo ? { openTo } : {}),
    initialLayers: initialLayers(s0.overlays ?? [], loadSaved(projectId)),
    onLayersChange: ({ layers, settings }: { layers: unknown[]; settings: Record<string, unknown> }) => applyLayers({ getState, dispatch, projectId }, layers, settings),
    onComplete: () => {},
  });
}
