// [remix] The Personalization features for the new editor: the same shared core the classic editor uses (src/lib/personalization/*),
// fed through one adapter from CineGen's project state. Plain functions: the panel and the assistant call these.
import type { Asset } from '@cinegen/types/project';
import type { OverlayClip } from '@cinegen/types/workspace';
import { clipEffectiveDuration, type Timeline } from '@cinegen/types/timeline';
import { notifyHyperframes } from '@cinegen/lib/hyperframes/notify';
// @ts-expect-error plain JS contact store
import * as contactStore from '../../../lib/contactStore.js';
// @ts-expect-error plain JS
import { listContactProfiles, contactName } from '../../../lib/editor/personalize/perContact.js';
// @ts-expect-error plain JS
import { updatePersonalizationAsset, addPersonalizationAsset, createPersonalizationAsset } from '../../../lib/personalization/personalizationProfile.js';
// @ts-expect-error plain JS
import { listTimelineImageAssets, imageTokenOf } from '../../../lib/personalization/timelineAssets.js';
// @ts-expect-error plain JS
import { cutoutAsset, buildRevertPatch } from '../../../lib/personalization/backgroundCutout.js';
// @ts-expect-error plain JS
import { writeAssetToStudioLibrary } from '../../../lib/personalization/studioLibrarySync.js';
// @ts-expect-error plain JS
import { planPrepareImages, prepareImages } from '../../../lib/personalization/prepareImages.js';
// @ts-expect-error plain JS
import { summarizeBatch } from '../../../lib/personalization/batchExport.js';
// @ts-expect-error plain JS
import { buildReadiness } from '../../../lib/personalization/readiness.js';
// @ts-expect-error plain JS
import { browserImageProbe, findBrokenImages } from '../../../lib/personalization/imageReadiness.js';
// @ts-expect-error plain JS
import * as layoutCheck from '../../../lib/personalization/layoutCheck.js';

export interface ProjectLike { assets: Asset[]; overlays?: OverlayClip[]; timeline?: Timeline }
type Profile = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export const toast = (message: string) => notifyHyperframes({ id: 'personalize-panel', title: 'Personalize', message });

/** CineGen's project in the shape the shared checks read (tracks of clips with start/end seconds). */
export function classicState(p: ProjectLike) {
  const tl = p.timeline;
  const videoTracks = new Set((tl?.tracks ?? []).filter((t) => t.kind === 'video').map((t) => t.id));
  const videos = (tl?.clips ?? []).filter((c) => videoTracks.has(c.trackId)).map((c) => {
    const asset = p.assets.find((a) => a.id === c.assetId);
    const start = c.startTime;
    return { id: c.id, type: asset?.type === 'image' ? 'image' : 'video', src: asset?.url ?? '', start, end: start + clipEffectiveDuration(c), trimIn: c.trimStart };
  });
  const overlays = (p.overlays ?? []).map((o) => ({ ...o, start: o.start, end: o.end }));
  return { timelineSeconds: Math.max(1, tl?.duration || 10), tracks: [{ type: 'video', items: videos }, { type: 'Text', items: overlays }] };
}

export const contacts = (): Profile[] => listContactProfiles(contactStore);
export const nameOf = (p: Profile): string => contactName(p);
export const activeProfile = (): Profile | null => contactStore.getActiveProfile?.() ?? null;

/** The image tokens (logoUrl, productImageUrl…) the project's Personalized Images use. */
export function projectImageKeys(p: ProjectLike): string[] {
  return [...new Set((p.overlays ?? []).filter((o) => o.type === 'overlay-personalized-image').map((o) => imageTokenOf((o.addon as { src?: string } | undefined)?.src)).filter(Boolean))] as string[];
}

export const imagesOf = (profile: Profile | null): Array<{ id: string; name: string; role?: string; roleLabel: string; src: string; saved: boolean; transparent?: boolean; hasOriginal?: boolean }> =>
  profile ? (listTimelineImageAssets(profile) as never[]) : [];

// ── Images: background removal ────────────────────────────────────────────

function saveContactAsset(profile: Profile, assetId: string, updater: (a: Profile) => Profile) {
  const next = updatePersonalizationAsset(profile, assetId, updater);
  const saved = contactStore.saveProfile(next);
  // The Personalize window keeps its own copy of the client's images: write the edit there too, so it shows it and the next sync keeps it.
  try {
    const asset = (Object.values(saved?.personalization?.assets || {}).flat() as Profile[]).find((a) => a && typeof a === 'object' && a.id === assetId);
    if (asset) writeAssetToStudioLibrary(profile.id, assetId, asset);
  } catch { /* the editor's copy is still saved */ }
  window.dispatchEvent(new CustomEvent('remix:contact-changed', { detail: { contactId: profile.id } }));
  return saved;
}

const busy = new Set<string>();
export const isCutoutBusy = (assetId: string) => busy.has(assetId);

export async function removeImageBackground(profileId: string, assetId: string): Promise<{ ok: boolean; error?: string; uploaded?: boolean }> {
  const profile = contactStore.getProfile(profileId) as Profile | null;
  const full = profile && (Object.values(profile.personalization?.assets || {}).flat() as Profile[]).find((a) => a?.id === assetId);
  if (!profile || !full) return { ok: false, error: 'No such saved image for this contact' };
  if (busy.has(assetId)) return { ok: false, error: 'Already working on that image' };
  busy.add(assetId);
  toast('Removing background… the first time downloads a ~192 MB model');
  try {
    const { patch, uploaded } = await cutoutAsset(full, { clientId: profile.id });
    saveContactAsset(contactStore.getProfile(profile.id) || profile, assetId, () => patch);
    toast(uploaded ? 'Background removed' : 'Background removed (kept on this device only: could not upload it)');
    return { ok: true, uploaded };
  } catch (err) {
    const error = String((err as Error)?.message || err);
    toast(`Background removal failed: ${error}`);
    return { ok: false, error };
  } finally {
    busy.delete(assetId);
  }
}

export function useOriginalImage(profileId: string, assetId: string) {
  const profile = contactStore.getProfile(profileId) as Profile | null;
  if (profile) saveContactAsset(profile, assetId, (a) => buildRevertPatch(a));
}

const ROLES: Record<string, string> = { logo: 'logo', product: 'product_reference', presenter: 'presenter_identity' };
/** Add an image to a contact from a web address or data URL (never a local file path). */
export function setContactImage(profileId: string, kind: string, url: string, name?: string) {
  const role = ROLES[kind];
  if (!role) throw new Error(`kind must be one of: ${Object.keys(ROLES).join(', ')}`);
  if (!/^(https:\/\/|data:image\/)/i.test(url)) throw new Error('The image must be an https:// address or a data:image URL');
  const profile = contactStore.getProfile(profileId) as Profile | null;
  if (!profile) throw new Error('No such contact');
  const asset = createPersonalizationAsset({ role, name: name || `${kind[0].toUpperCase()}${kind.slice(1)}`, url, sourceType: 'MANUAL_UPLOAD', isPrimary: true });
  contactStore.saveProfile(addPersonalizationAsset(profile, asset));
  window.dispatchEvent(new CustomEvent('remix:contact-changed', { detail: { contactId: profileId } }));
  return asset.id as string;
}

// ── Prepare all contacts' images ──────────────────────────────────────────

export const prepareInfo = (p: ProjectLike) => {
  const keys = projectImageKeys(p);
  return { hasKeys: keys.length > 0, items: planPrepareImages(contacts(), keys, { contactName }).items as Array<{ name: string; profileId: string }> };
};

let preparing: AbortController | null = null;
export const isPreparing = () => !!preparing;
export const cancelPrepare = () => preparing?.abort();

export async function prepareAll(p: ProjectLike, onProgress: (pct: number, message: string) => void) {
  if (preparing) return null;
  const { items } = prepareInfo(p);
  if (!items.length) { toast('Every contact image this video uses is already prepared'); return null; }
  const abort = (preparing = new AbortController());
  try {
    const outcome = await prepareImages({
      items, signal: abort.signal,
      cutout: (asset: Profile, item: { profileId: string }) => cutoutAsset(asset, { clientId: item.profileId, signal: abort.signal }),
      save: (profile: Profile, assetId: string, patch: Profile) => saveContactAsset(contactStore.getProfile(profile.id) || profile, assetId, () => patch),
      onProgress: (overall: number, info: { index: number; total: number; item: { name: string } }) => onProgress(Math.round(overall * 100), `${Math.min(info.index + 1, info.total)} of ${info.total} · ${info.item.name}`),
    });
    toast(summarizeBatch(outcome, { noun: 'image', verb: 'Prepared' }));
    return outcome;
  } catch (err) {
    toast(`Preparing images failed: ${(err as Error)?.message || err}`);
    return null;
  } finally {
    preparing = null;
  }
}

// ── Layout check, readability and "Ready to export?" ─────────────────────

let frames: { sig: string; samples: unknown[]; state: 'not-measured' | 'measured' | 'unavailable' } = { sig: '', samples: [], state: 'not-measured' };
const frameSig = (p: ProjectLike) => JSON.stringify(layoutCheck.videoSampleRequests(classicState(p)).map((r: { clipId: string; src: string; start: number; end: number; trimIn: number }) => [r.clipId, r.src, r.start, r.end, r.trimIn]));

export function layoutReport(p: ProjectLike) {
  const { overlays, notMeasured } = layoutCheck.overlaysFromTimeline(classicState(p), { profile: activeProfile() });
  if (!overlays.length) return { hasLayers: false as const, message: 'There are no text or image overlays on the timeline to check.' };
  const fresh = frames.sig === frameSig(p);
  const report = layoutCheck.checkOverlays({ overlays, notMeasured, samples: fresh ? frames.samples : [], frames: fresh ? frames.state : 'not-measured' });
  return { hasLayers: true as const, report, measured: fresh && frames.state === 'measured' };
}

export async function measureReadability(p: ProjectLike) {
  try {
    const r = await layoutCheck.measureTimelineFrames(classicState(p));
    if (!r.clips) { frames = { ...frames, state: 'not-measured' }; toast('There is no video clip on the timeline to measure the text against'); return; }
    frames = { sig: frameSig(p), samples: r.samples, state: r.samples.length ? 'measured' : 'unavailable' };
    if (!r.samples.length) toast('The video could not be read in this browser, so readability could not be measured');
    else if (r.failed) toast(`${r.failed} video clip${r.failed === 1 ? '' : 's'} could not be read, so text over ${r.failed === 1 ? 'it was' : 'them were'} not measured`);
  } catch (err) {
    toast(`Could not measure readability: ${(err as Error)?.message || err}`);
  }
}

let brokenImages: unknown[] | undefined;
export async function checkImagesLoad(p: ProjectLike) {
  brokenImages = await findBrokenImages(classicState(p), contacts(), { probe: browserImageProbe() });
}

export function readiness(p: ProjectLike) {
  const keys = projectImageKeys(p);
  const lc = layoutReport(p);
  return buildReadiness({ project: classicState(p), contacts: contacts(), keys, layoutReport: lc.hasLayers ? lc.report : undefined, broken: brokenImages, preparable: planPrepareImages(contacts(), keys, { contactName }).items.length });
}
