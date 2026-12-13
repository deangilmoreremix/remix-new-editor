// [remix] Retarget "Create follow-up": turn the brief (interest, suggested message, call to action) into edits on the copied project.
//   1. keep only the sections of the video the owner mapped to that interest (clips are cut at the section edges, gaps are closed up),
//   2. add a call-to-action end card for the brief's purpose (book, quote, offer...),
//   3. leave a marker at 0:00 holding the brief, so the editor can read what the follow-up is meant to say.
// Pure functions over the saved project state; nothing here talks to the network.
import type { OverlayClip } from '@cinegen/types/workspace';
import type { Clip, Timeline, TimelineMarker } from '@cinegen/types/timeline';
import { createOverlay } from '@cinegen/lib/overlays/overlays';

export interface FollowupBrief { interest?: string | null; interestType?: string | null; suggestedMessage?: string | null; ctaPurpose?: string | null; [key: string]: unknown }
export interface Range { start: number; end: number }
export interface MappedSection { start?: unknown; end?: unknown; interest?: unknown }

const norm = (s: unknown) => String(s ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
/** A saved mapping stores the interest as { type, label } (retarget/tabsData.js); a bare string is accepted too. */
const interestLabel = (i: unknown): unknown => (i && typeof i === 'object' ? (i as { label?: unknown }).label : i);
const CTA_CARD_PREFIX = 'Follow-up call to action';
const BRIEF_MARKER_PREFIX = 'brief-';
const MIN_KEPT_SECONDS = 1;
const MIN_PIECE_SECONDS = 0.05;
const CTA_SECONDS = 5;

/** The button wording for each purpose the recommendations use (retarget/recommendations.js). */
const CTA_LABELS: Record<string, string> = {
  book_assessment: 'Book an assessment',
  view_examples: 'See examples',
  request_quote: 'Request a quote',
  claim_offer: 'Claim the offer',
  contact: 'Get in touch',
  learn_more: 'Learn more',
};
export const ctaLabelFor = (purpose: unknown): string | null => CTA_LABELS[String(purpose ?? '')] ?? null;

/** Time ranges (seconds) of the sections mapped to this interest, sorted and merged. Empty when none match. */
export function rangesForInterest(interestMap: unknown, interest: unknown, duration: number): Range[] {
  const wanted = norm(interest);
  if (!wanted || !Array.isArray(interestMap)) return [];
  const raw = (interestMap as MappedSection[])
    .filter((s) => s && norm(interestLabel(s.interest)) === wanted)
    .map((s) => ({ start: Math.max(0, Number(s.start)), end: Math.min(duration > 0 ? duration : Infinity, Number(s.end)) }))
    .filter((r) => Number.isFinite(r.start) && Number.isFinite(r.end) && r.end > r.start)
    .sort((a, b) => a.start - b.start);
  const merged: Range[] = [];
  for (const r of raw) {
    const last = merged[merged.length - 1];
    if (last && r.start <= last.end) last.end = Math.max(last.end, r.end);
    else merged.push({ ...r });
  }
  return merged;
}

const finite = (...n: unknown[]) => n.every((x) => typeof x === 'number' && Number.isFinite(x));
const orDefault = (v: unknown, d: number) => (v === undefined || v === null ? d : v);
/** A missing speed or trim is its default (1, 0), as everywhere else in the editor; only a present-but-broken value makes a clip unusable. */
const clipIsSound = (c: Clip | null | undefined): c is Clip =>
  !!c && finite(c.startTime, c.duration, orDefault(c.speed, 1), orDefault(c.trimStart, 0), orDefault(c.trimEnd, 0)) && (orDefault(c.speed, 1) as number) > 0;
const withDefaults = (c: Clip): Clip => ({ ...c, speed: orDefault(c.speed, 1) as number, trimStart: orDefault(c.trimStart, 0) as number, trimEnd: orDefault(c.trimEnd, 0) as number });
const CLIP_TIMED_FIELDS = ['anim', 'zoom', 'speedCurve'] as const;

/** Clip-relative or absolute-time data that no longer lines up once a clip is cut or moved: dropped rather than left to play at the wrong moment. */
function clearTimedData(p: Clip): Clip {
  // fadeIn/fadeOut would repeat at every piece boundary; transform keys and the tracked path are clip-relative seconds.
  const out: Clip = { ...p, captions: undefined, fadeIn: undefined, fadeOut: undefined };
  if (out.transform) out.transform = { ...out.transform, keys: undefined, path: undefined } as typeof out.transform;
  for (const k of CLIP_TIMED_FIELDS) (out as unknown as Record<string, unknown>)[k] = undefined;
  if (out.fx) out.fx = out.fx.map((f) => ({ ...f, keys: undefined }));
  return out;
}

const effective = (c: Clip) => (c.duration - c.trimStart - c.trimEnd) / (c.speed || 1);

/** Where a timeline moment lands once everything outside `ranges` is removed. */
function compactor(ranges: Range[]) {
  const offsets: number[] = [];
  let sum = 0;
  for (const r of ranges) { offsets.push(sum); sum += r.end - r.start; }
  return {
    total: sum,
    /** first kept moment at or after t, compacted */
    forward: (t: number) => {
      for (let i = 0; i < ranges.length; i++) { if (t <= ranges[i].end) return offsets[i] + Math.max(0, t - ranges[i].start); }
      return sum;
    },
    /** last kept moment at or before t, compacted */
    backward: (t: number) => {
      for (let i = ranges.length - 1; i >= 0; i--) { if (t >= ranges[i].start) return offsets[i] + Math.min(t, ranges[i].end) - ranges[i].start; }
      return 0;
    },
    offsets,
  };
}

/** Cut every clip down to `ranges` and close the gaps. Clips are cut by trimming (speed respected); the media is never touched. */
export function trimTimelineToRanges(tl: Timeline, overlays: OverlayClip[], ranges: Range[], remapOverlays = true): { timeline: Timeline; overlays: OverlayClip[] } {
  const map = compactor(ranges);
  const pieces: Clip[] = [];
  const overlayList = Array.isArray(overlays) ? overlays : [];
  for (const c of tl.clips.map(withDefaults)) {
    const cStart = c.startTime;
    const cEnd = c.startTime + effective(c);
    const speed = c.speed || 1;
    const hits: Array<{ r: Range; i: number }> = [];
    ranges.forEach((r, i) => { if (Math.min(cEnd, r.end) - Math.max(cStart, r.start) >= MIN_PIECE_SECONDS) hits.push({ r, i }); });
    hits.forEach(({ r, i }, n) => {
      const from = Math.max(cStart, r.start);
      const to = Math.min(cEnd, r.end);
      const cutLeft = from - cStart;
      const cutRight = cEnd - to;
      const whole = cutLeft === 0 && cutRight === 0;
      const startTime = map.offsets[i] + (from - r.start);
      const piece: Clip = {
        ...c,
        id: hits.length === 1 ? c.id : `${c.id}-p${n + 1}`,
        startTime,
        trimStart: c.trimStart + cutLeft * speed,
        trimEnd: c.trimEnd + cutRight * speed,
        ...(whole ? {} : { keyframes: (c.keyframes ?? []).map((k) => ({ ...k, time: k.time - cutLeft })).filter((k) => k.time >= -1e-6 && k.time <= to - from + 1e-6) }),
        ...(hits.length === 1 ? {} : { linkedClipIds: undefined }),
      };
      // Captions are in absolute timeline time, the rest is relative to the clip's first frame: both break when a clip is cut or moved.
      pieces.push(whole && startTime === c.startTime ? piece : clearTimedData(piece));
    });
  }
  const ids = new Set(pieces.map((p) => p.id));
  for (const p of pieces) if (p.linkedClipIds) p.linkedClipIds = p.linkedClipIds.filter((x) => ids.has(x));
  const timeline: Timeline = {
    ...tl,
    clips: pieces,
    duration: map.total,
    transitions: (tl.transitions ?? []).filter((t) => ids.has(t.clipAId) && (!t.clipBId || ids.has(t.clipBId))),
    markers: (tl.markers ?? []).filter((m) => ranges.some((r) => m.time >= r.start && m.time <= r.end)).map((m) => ({ ...m, time: map.forward(m.time) })),
    range: { in: null, out: null },
  };
  const moved = !remapOverlays ? overlayList : overlayList.flatMap((o) => {
    if (o.type === 'list-builder') return [o]; // the registration gate takes no video time
    const start = map.forward(o.start);
    const end = map.backward(o.end);
    return end - start >= 0.3 ? [{ ...o, start, end }] : [];
  });
  return { timeline, overlays: moved };
}

/** Closing card: the call-to-action wording over a dark panel for the last seconds, built from ordinary editable overlays. */
export function createCtaCard(label: string, timelineSeconds: number): OverlayClip[] {
  const dur = Math.min(CTA_SECONDS, Math.max(2, timelineSeconds));
  const start = Math.max(0, timelineSeconds - dur);
  const end = Math.max(start + 0.5, timelineSeconds);
  const bg = createOverlay('overlay-background', start, timelineSeconds);
  const head = createOverlay('overlay-text', start, timelineSeconds);
  const fit = (o: OverlayClip, name: string, addon: Record<string, unknown>): OverlayClip => ({ ...o, name, start, end, addon: { ...((o.addon as Record<string, unknown>) ?? {}), ...addon } });
  return [
    fit(bg, `${CTA_CARD_PREFIX} background`, { background: '#07090d', styles: 'background: linear-gradient(160deg, #07090d 0%, #10202a 60%, #0b3440 100%);', opacity: 100 }),
    fit(head, CTA_CARD_PREFIX, {
      text: label, geometry: { left: 10, top: 36, width: 80, height: 28 }, position: 'custom', alignment: 'center', fontSize: 9, fontColor: '#FFFFFF',
      fontDecorations: { bold: true, italics: false, responsive: true }, rotation: 0, opacity: 100,
    }),
  ];
}

export interface BriefResult { timeline: Timeline; overlays: OverlayClip[]; trimmed: boolean; ctaAdded: boolean }
export interface BriefOptions { /** false when the project has other timelines: overlays are shared by all of them, so they are left alone and no card is added */ ownsOverlays?: boolean }

/** Apply the brief to one timeline of a copied project. Never throws: a brief or a saved project it cannot use just gets the plain copy. */
export function applyBriefToTimeline(tl: Timeline, overlays: OverlayClip[], brief: FollowupBrief, interestMap: unknown, opts: BriefOptions = {}): BriefResult {
  const ownsOverlays = opts.ownsOverlays !== false;
  const plain: BriefResult = { timeline: tl, overlays, trimmed: false, ctaAdded: false };
  try {
    if (!Array.isArray(tl.clips) || !tl.clips.every(clipIsSound) || !finite(tl.duration)) return plain;
    let timeline = tl;
    // A follow-up made from a follow-up already carries the earlier card and marker: replace them, never stack them.
    let out = ownsOverlays && Array.isArray(overlays) ? overlays.filter((o) => !String(o.name ?? '').startsWith(CTA_CARD_PREFIX)) : overlays;
    timeline = { ...timeline, markers: (timeline.markers ?? []).filter((m) => !String(m.id).startsWith(BRIEF_MARKER_PREFIX)) };
    let trimmed = false;
    const ranges = rangesForInterest(interestMap, brief.interest, tl.duration);
    const kept = ranges.reduce((s, r) => s + r.end - r.start, 0);
    if (ranges.length && kept >= MIN_KEPT_SECONDS) {
      ({ timeline, overlays: out } = trimTimelineToRanges(timeline, out, ranges, ownsOverlays));
      trimmed = true;
    }
    let ctaAdded = false;
    const label = ctaLabelFor(brief.ctaPurpose);
    if (ownsOverlays && label && timeline.duration > 0) { out = [...out, ...createCtaCard(label, timeline.duration)]; ctaAdded = true; }
    const note = [brief.interest && `Follow-up: ${brief.interest}`, brief.suggestedMessage].filter(Boolean).join(' - ');
    if (note) {
      const marker: TimelineMarker = { id: `${BRIEF_MARKER_PREFIX}${Date.now().toString(36)}`, time: 0, color: '#22d3ee', label: String(note).slice(0, 300) };
      timeline = { ...timeline, markers: [marker, ...(timeline.markers ?? [])] };
    }
    return { timeline, overlays: out, trimmed, ctaAdded };
  } catch {
    return plain;
  }
}
