// Hand-offs from SmartSales AI's sales preparation (briefing + pitch) to the studios that make the personalized video and its pages.
//
//   video-script  -> the personalization modal's "Spoken personalization" line (SpokenPersonalizationPanel); the modal opens from the
//                    Personalize button of the Video / Image studios
//   page-copy     -> the Video Pages editor: the hero block's eyebrow / headline / sub-headline (LandingPagePickerModal)
//   image-text    -> the modal's headline / tagline / call-to-action wording, which personalized image templates, thumbnail layouts and the
//                    free Remotion designs all read (CopySuggestionsPanel)
//   thumbnail     -> Thumbnail Studio's prompt, through the existing cross-studio transport (src/shared/crossStudio.ts)
//   (teleprompter and Video Outreach's Script card are handled by teleprompterTransfer.ts / smartsalesHandoff.js)
//
// Each is ONE local slot (saving replaces, the receiving studio reads it and clears it once used), text only, length-capped, validated on
// read. Nothing here makes a request, repeats discovery, or contacts the business: the facts come from the briefing the discovery studios
// already saved. Provenance travels with the text: `provenance.discovered` lists what came from the business's own website/listing, and
// `provenance.assumed` what is only an industry-based guess; the receiving screens show both, so a guess never reads as a fact.
import type { PracticeBriefing } from './briefing';
import type { Pitch } from './pitch';
import { generatePitch } from './pitch';

export type HandoffKind = 'video-script' | 'page-copy' | 'image-text';
export const HANDOFF_KINDS: readonly HandoffKind[] = ['video-script', 'page-copy', 'image-text'];
export const HANDOFF_EVENT = 'smartsales:handoff';
const slotKey = (kind: HandoffKind) => `smartsales.handoff.${kind}.v1`;

/** The studios that receive each hand-off. These are real routes (checked against the studio routes in the tests). */
export const HANDOFF_TARGETS = {
  'video-script': { studioId: 'video', route: '/studio/video', label: 'Video Studio: Personalize, Spoken personalization' },
  'page-copy': { studioId: 'video-pages', route: '/studio/video-pages', label: 'Video Pages' },
  'image-text': { studioId: 'image', route: '/studio/image', label: 'Image Studio: Personalize, Suggest wording' },
  thumbnail: { studioId: 'thumbnail-studio', route: '/studio/thumbnail-studio', label: 'Thumbnail Studio' },
} as const;

export interface HandoffProvenance { discovered: string[]; assumed: string[] }
interface Base { v: 1; kind: HandoffKind; businessName: string; businessId?: string; industryId?: string; provenance: HandoffProvenance; at: string }
export interface VideoScriptHandoff extends Base { kind: 'video-script'; script: string }
export interface PageCopyHandoff extends Base { kind: 'page-copy'; eyebrow: string; headline: string; subhead: string; ctaLabel: string }
export interface ImageTextHandoff extends Base { kind: 'image-text'; headline: string; tagline: string; cta: string }
export type Handoff = VideoScriptHandoff | PageCopyHandoff | ImageTextHandoff;

// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u0008\u000b-\u001f\u007f]/g;
const clean = (v: unknown, max: number, multiline = false): string => {
  if (typeof v !== 'string') return '';
  const t = v.replace(CONTROL, ' ').replace(/\r\n/g, '\n');
  return (multiline ? t.replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n') : t.replace(/\s+/g, ' ')).trim().slice(0, max);
};
const strList = (v: unknown, n: number, max: number): string[] => (Array.isArray(v) ? v.map((x) => clean(x, max)).filter(Boolean).slice(0, n) : []);

const MAX_SCRIPT = 1200;

function base(kind: HandoffKind, briefing: PracticeBriefing, pitch: Pitch): Omit<Base, 'kind'> & { kind: HandoffKind } {
  return {
    v: 1, kind,
    businessName: clean(briefing.businessName, 160),
    ...(briefing.businessId ? { businessId: clean(briefing.businessId, 120) } : {}),
    ...((pitch.industryId || briefing.industryId) ? { industryId: clean(pitch.industryId || briefing.industryId, 60) } : {}),
    provenance: {
      discovered: briefing.facts.filter((f) => f.provenance === 'discovered').map((f) => f.text).slice(0, 12),
      assumed: [...briefing.facts.filter((f) => f.provenance !== 'discovered').map((f) => f.text), ...pitch.assumptions.map((a) => a.text)].slice(0, 12),
    },
    at: new Date().toISOString(),
  };
}

/** Pitch for a briefing (same inputs the briefing panel uses), so a hand-off always matches the pitch the customer is looking at. */
export const pitchFor = (briefing: PracticeBriefing): Pitch =>
  generatePitch({ businessName: briefing.businessName, industryId: briefing.industryId, category: briefing.category, facts: briefing.facts, videoTitle: briefing.videoTitle });

/**
 * The line spoken in the personalized video. It uses the personalization variables ({{first_name}}, {{business_name}}) instead of baking
 * the name in, so one script works for every prospect, and it contains no claim about the business: only the industry hook (worded as a
 * question) and the generic offer sentence.
 */
export function videoScriptFrom(briefing: PracticeBriefing, pitch: Pitch = pitchFor(briefing)): VideoScriptHandoff {
  const script = clean([
    'Hi {{first_name}}, I made this video for {{business_name}}.',
    pitch.hook,
    pitch.offer,
    'If it is useful, reply and we can look at it together.',
  ].filter(Boolean).join(' '), MAX_SCRIPT);
  return { ...base('video-script', briefing, pitch), kind: 'video-script', script };
}

/** Hero copy for a Video Pages page. `{{company|…}}` / `{{firstname|…}}` are the page's own personal-link tokens, with a fallback. */
export function pageCopyFrom(briefing: PracticeBriefing, pitch: Pitch = pitchFor(briefing)): PageCopyHandoff {
  const title = clean(briefing.videoTitle, 80);
  return {
    ...base('page-copy', briefing, pitch), kind: 'page-copy',
    eyebrow: 'A video made for {{company|you}}',
    headline: title ? `Hi {{firstname|there}}, ${title}` : 'Hi {{firstname|there}}, a short video made for {{company|your business}}',
    subhead: clean(pitch.offer || 'Two minutes that show how a personal video can bring you more customers.', 240),
    ctaLabel: 'Book a 20-minute call',
  };
}

/** Wording for image templates, thumbnails and Remotion designs: short, factual, no offer or price invented. */
export function imageTextFrom(briefing: PracticeBriefing, pitch: Pitch = pitchFor(briefing)): ImageTextHandoff {
  const name = clean(briefing.businessName, 80);
  return {
    ...base('image-text', briefing, pitch), kind: 'image-text',
    headline: clean(briefing.videoTitle || `A video for ${name}`, 80),
    tagline: clean(pitch.offer ? pitch.offer.replace(/\.$/, '') : `Made for ${name}`, 120),
    cta: 'Watch now',
  };
}

/** The Thumbnail Studio prompt, as the existing cross-studio payload (readHandoff('thumbnail-studio') applies it to the prompt box). */
export function thumbnailPromptFrom(briefing: PracticeBriefing, pitch: Pitch = pitchFor(briefing)): string {
  const t = imageTextFrom(briefing, pitch);
  return clean(`Thumbnail for a personalized sales video for ${briefing.businessName}${pitch.industryName ? ` (${pitch.industryName})` : ''}. Bold title text: "${t.headline}". Clean, trustworthy, designed for text overlay, clear focal point.`, 600);
}

// --- the slot -----------------------------------------------------------------------------------------------------------------------

const store = (): Storage | null => { try { return typeof localStorage === 'undefined' ? null : localStorage; } catch { return null; } };
const notify = () => { try { if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(HANDOFF_EVENT)); } catch { /* no window */ } };

export function sanitizeHandoff(kind: HandoffKind, raw: unknown): Handoff | null {
  const r = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : null;
  if (!r || r.v !== 1 || r.kind !== kind) return null;
  const businessName = clean(r.businessName, 160);
  if (!businessName) return null;
  const prov = (r.provenance && typeof r.provenance === 'object' ? r.provenance : {}) as Record<string, unknown>;
  const common = {
    v: 1 as const, businessName,
    ...(clean(r.businessId, 120) ? { businessId: clean(r.businessId, 120) } : {}),
    ...(clean(r.industryId, 60) ? { industryId: clean(r.industryId, 60) } : {}),
    provenance: { discovered: strList(prov.discovered, 12, 200), assumed: strList(prov.assumed, 12, 200) },
    at: clean(r.at, 40) || new Date(0).toISOString(),
  };
  if (kind === 'video-script') { const script = clean(r.script, MAX_SCRIPT); return script ? { ...common, kind, script } : null; }
  if (kind === 'page-copy') {
    const headline = clean(r.headline, 160);
    return headline ? { ...common, kind, eyebrow: clean(r.eyebrow, 80), headline, subhead: clean(r.subhead, 240), ctaLabel: clean(r.ctaLabel, 40) } : null;
  }
  const headline = clean(r.headline, 80);
  return headline ? { ...common, kind: 'image-text', headline, tagline: clean(r.tagline, 120), cta: clean(r.cta, 40) } : null;
}

export function saveSalesHandoff(h: Handoff): Handoff | null {
  const ok = sanitizeHandoff(h.kind, h);
  const s = store();
  if (!ok || !s) return null;
  try { s.setItem(slotKey(h.kind), JSON.stringify(ok)); notify(); return ok; } catch { return null; }
}

export function peekSalesHandoff<K extends HandoffKind>(kind: K): Extract<Handoff, { kind: K }> | null {
  const s = store();
  if (!s) return null;
  try { const raw = s.getItem(slotKey(kind)); return raw ? (sanitizeHandoff(kind, JSON.parse(raw)) as Extract<Handoff, { kind: K }> | null) : null; } catch { return null; }
}

export function clearSalesHandoff(kind: HandoffKind): void {
  try { store()?.removeItem(slotKey(kind)); notify(); } catch { /* ignore */ }
}

export function subscribeSalesHandoff(fn: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const onStorage = (e: StorageEvent) => { if (!e.key || e.key.startsWith('smartsales.handoff.')) fn(); };
  window.addEventListener(HANDOFF_EVENT, fn);
  window.addEventListener('storage', onStorage);
  return () => { window.removeEventListener(HANDOFF_EVENT, fn); window.removeEventListener('storage', onStorage); };
}

// --- receivers' pure helpers ---------------------------------------------------------------------------------------------------------

interface EditorItem { type?: string; props?: Record<string, unknown> }
interface EditorLike { content?: EditorItem[]; [k: string]: unknown }

/**
 * Writes the copy into the page's first block that has a headline (the hero). Copies the data (never mutates the template), leaves
 * every other block, the layout and the design alone, and reports what it changed so the editor can say so.
 */
export function applyPageCopyToEditor<T extends EditorLike | null | undefined>(data: T, copy: Pick<PageCopyHandoff, 'eyebrow' | 'headline' | 'subhead' | 'ctaLabel'>): { data: T; applied: string[] } {
  if (!data || !Array.isArray(data.content)) return { data, applied: [] };
  const at = data.content.findIndex((b) => b && typeof b.props?.headline === 'string');
  if (at === -1) return { data, applied: [] };
  const block = data.content[at];
  const props: Record<string, unknown> = { ...block.props };
  const applied: string[] = [];
  const put = (key: string, value: string, label: string) => { if (value && key in props) { props[key] = value; applied.push(label); } };
  put('eyebrow', copy.eyebrow, 'eyebrow');
  put('headline', copy.headline, 'headline');
  put('subhead', copy.subhead, 'sub-headline');
  const content = data.content.slice();
  content[at] = { ...block, props };
  return { data: { ...data, content } as T, applied };
}
