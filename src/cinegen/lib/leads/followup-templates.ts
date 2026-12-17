// [remix] Retarget "Create follow-up" from the template video library: pick the library clips that fit the viewers' interest and
// lay them out as the follow-up's picture (the original footage is replaced). Deterministic keyword matching, no AI and no network.
//   - A clip scores by how the interest's words appear in its title (3), subcategory / group / category / topics (2) and tags (1).
//   - Commercial interests (pricing, offer, call to action, product) also favour "Products & Brands" / "Commercial" clips (+2).
//   - The library has no pricing or offer clips, so each commercial type also favours the footage closest to it (TYPE_AFFINITY): product
//     reveals, luxury, tech and brand films (+2 by subcategory) and launch / promo / ad wording in the title (+1 each, up to +2).
//   - A clip needs a score of 2 to count; clips with a visible logo or watermark are skipped unless asked for.
//   - The best few (3) are placed one after another, each cut to at most 6 seconds. No match at all means the caller keeps its own cut.
import type { Asset } from '@cinegen/types/project';
import type { Timeline } from '@cinegen/types/timeline';
import { clipEndTime } from '@cinegen/types/timeline';
import { trimClip } from '@cinegen/lib/editor/timeline-operations';
import { templateVideoAsset, placeTemplateVideo } from '@cinegen/components/edit/template-video-placement';
import { templateVideos } from '../../../data/templateVideoLibrary.js';

export type LibraryClip = {
  id: string; title: string; videoSrc: string; posterSrc: string | null; duration: number | null; aspectRatio: string;
  category?: string; subcategory?: string; group?: string; topics?: string[]; tags?: string[]; sourceTitle?: string;
  orientation?: 'landscape' | 'portrait' | 'square'; branding?: 'none' | 'logo';
};
export interface MatchOptions { library?: LibraryClip[]; limit?: number; allowBranded?: boolean; orientation?: 'landscape' | 'portrait' | 'square' }

export const MAX_TEMPLATE_CLIPS = 3;
/** How many ranked candidates the clip chooser offers (the picks plus alternates). */
export const CANDIDATE_LIMIT = 12;
export const MAX_CLIP_SECONDS = 6;
const MIN_SCORE = 2;
const COMMERCIAL_TYPES = new Set(['pricing', 'offer', 'cta', 'product']);
/** Closest stand-ins for interests the library has no clips for: the subcategories and title words of product and brand ads. */
const TYPE_AFFINITY: Record<string, { subcategories: Set<string>; titleWords: RegExp }> = {
  pricing: { subcategories: new Set(['product reveals', 'luxury goods', 'tech & gadgets', 'brand films']), titleWords: /\b(launch|promo|ad|reveal|showcase|campaign|premium|luxury)\b/g },
  offer: { subcategories: new Set(['product reveals', 'brand films', 'tech & gadgets', 'food & beverage']), titleWords: /\b(launch|promo|ad|campaign|reveal|sale|drop)\b/g },
  cta: { subcategories: new Set(['brand films', 'product reveals', 'tech & gadgets']), titleWords: /\b(launch|promo|ad|campaign|reveal|spot)\b/g },
  product: { subcategories: new Set(['product reveals', 'luxury goods', 'tech & gadgets', 'brand films']), titleWords: /\b(launch|reveal|showcase|ad|promo|film)\b/g },
};
const STOP = new Set(['the', 'and', 'for', 'with', 'your', 'our', 'how', 'what', 'get', 'free', 'you', 'from', 'that', 'this', 'are', 'has', 'new']);

const norm = (s: unknown) => String(s ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
const tokens = (s: unknown): string[] => norm(s).split(/[^a-z0-9]+/).filter((w) => w.length > 2 && !STOP.has(w));
const interestLabel = (i: unknown): unknown => (i && typeof i === 'object' ? (i as { label?: unknown }).label : i);
const interestType = (i: unknown): string => (i && typeof i === 'object' ? norm((i as { type?: unknown }).type) : '');

/** The type (pricing, offer, ...) of the interest, from the brief or, failing that, from the saved mapping that carries its label. */
export function interestTypeOf(brief: { interest?: unknown; interestType?: unknown }, interestMap: unknown): string {
  const direct = norm(brief.interestType);
  if (direct) return direct;
  const wanted = norm(brief.interest);
  if (!wanted || !Array.isArray(interestMap)) return '';
  const hit = (interestMap as Array<{ interest?: unknown }>).find((s) => s && norm(interestLabel(s.interest)) === wanted);
  return hit ? interestType(hit.interest) : '';
}

/** Library clips for the brief's interest, best first, up to opts.limit (default CANDIDATE_LIMIT). Empty when nothing matches well enough. */
export function rankTemplateClips(brief: { interest?: unknown; interestType?: unknown }, interestMap: unknown, opts: MatchOptions = {}): LibraryClip[] {
  const words = [...new Set(tokens(brief.interest))];
  const type = interestTypeOf(brief, interestMap);
  const commercial = COMMERCIAL_TYPES.has(type);
  if (!words.length && !commercial) return [];
  const library = opts.library ?? (templateVideos as unknown as LibraryClip[]);
  const scored: Array<{ clip: LibraryClip; score: number; gap: number }> = [];
  for (const clip of library) {
    if (!clip || !clip.videoSrc || (clip.branding === 'logo' && !opts.allowBranded)) continue;
    const title = new Set(tokens(`${clip.title} ${clip.sourceTitle ?? ''}`));
    const kind = new Set(tokens(`${clip.subcategory ?? ''} ${clip.group ?? ''} ${clip.category ?? ''} ${(clip.topics ?? []).join(' ')}`));
    const tags = new Set(tokens((clip.tags ?? []).join(' ')));
    let score = 0;
    for (const w of words) score += title.has(w) ? 3 : kind.has(w) ? 2 : tags.has(w) ? 1 : 0;
    if (commercial && (clip.group === 'Products & Brands' || clip.category === 'Commercial')) score += 2;
    const affinity = TYPE_AFFINITY[type];
    if (affinity) {
      if (affinity.subcategories.has(norm(clip.subcategory))) score += 2;
      score += Math.min(2, (norm(`${clip.title} ${clip.sourceTitle ?? ''}`).match(affinity.titleWords) ?? []).length);
    }
    if (score < MIN_SCORE) continue;
    if (opts.orientation && clip.orientation === opts.orientation) score += 1;
    scored.push({ clip, score, gap: Math.abs((clip.duration ?? MAX_CLIP_SECONDS) - MAX_CLIP_SECONDS) });
  }
  scored.sort((a, b) => b.score - a.score || a.gap - b.gap || (a.clip.id < b.clip.id ? -1 : 1));
  return scored.slice(0, Math.max(1, opts.limit ?? CANDIDATE_LIMIT)).map((s) => s.clip);
}

/** The few library clips the follow-up uses by default: the best MAX_TEMPLATE_CLIPS of the ranking. */
export function matchTemplateClips(brief: { interest?: unknown; interestType?: unknown }, interestMap: unknown, opts: MatchOptions = {}): LibraryClip[] {
  return rankTemplateClips(brief, interestMap, { ...opts, limit: opts.limit ?? MAX_TEMPLATE_CLIPS });
}

/** The library clips with these ids, in the order given (unknown and repeated ids dropped), at most MAX_TEMPLATE_CLIPS. */
export function libraryClipsByIds(ids: readonly string[], library: LibraryClip[] = templateVideos as unknown as LibraryClip[]): LibraryClip[] {
  const byId = new Map<string, LibraryClip>();
  for (const c of library.filter(Boolean)) if (!byId.has(c.id)) byId.set(c.id, c);
  const out: LibraryClip[] = [];
  for (const id of ids) {
    const c = byId.get(id);
    if (c && c.videoSrc && !out.includes(c)) out.push(c);
    if (out.length >= MAX_TEMPLATE_CLIPS) break;
  }
  return out;
}

/**
 * The follow-up picture: the timeline emptied of its footage (its tracks stay), then each library clip placed one after another and cut to
 * MAX_CLIP_SECONDS. Markers, transitions and the in/out range belonged to the old footage and are dropped. Returns the new assets to add to the project.
 */
export function buildTemplateTimeline(tl: Timeline, clips: LibraryClip[]): { timeline: Timeline; assets: Asset[] } {
  // Mute/solo/hidden belonged to the old footage: a muted V1 or a soloed, now empty track would hide the new picture.
  const tracks = tl.tracks.map((t) => ({ ...t, muted: false, solo: false, visible: true }));
  let timeline: Timeline = { ...tl, tracks, clips: [], transitions: [], markers: [], duration: 0, range: undefined };
  const assets: Asset[] = [];
  let cursor = 0;
  for (const clip of clips) {
    const asset = templateVideoAsset(clip);
    const placed = placeTemplateVideo(timeline, asset, cursor);
    const video = placed.clips.find((c) => c.assetId === asset.id && placed.tracks.find((t) => t.id === c.trackId)?.kind === 'video');
    if (!video) continue;
    const length = asset.duration ?? MAX_CLIP_SECONDS;
    timeline = length > MAX_CLIP_SECONDS ? trimClip(placed, video.id, 0, length - MAX_CLIP_SECONDS) : placed;
    const end = timeline.clips.find((c) => c.id === video.id);
    cursor = end ? clipEndTime(end) : cursor + Math.min(length, MAX_CLIP_SECONDS);
    assets.push(asset);
  }
  return { timeline, assets };
}
