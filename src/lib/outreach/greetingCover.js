// src/lib/outreach/greetingCover.js
//
// VO-09: a name card and an optional cover for the presenter's mouth while the personalised greeting plays.
//
// The greeting is a synthetic voice (Kokoro or the paid voice) laid over the recording. A spoken name that does not match the presenter's mouth
// is easy to notice, so this covers the mouth instead of faking lip movement. NO lip-sync, no face or mouth pixels are changed, nothing is
// generated. Everything here is ordinary timeline clips on the published campaign (the same mechanism as scenes.js), so the preview, the
// export and the Video Page hand-off draw the same thing from the same data:
//   - name card: the editor's lower third (overlay-lower-third) with {{firstname}} (and {{company}}), shown only while the greeting plays.
//     The clip says `requires: ['firstname']`: a prospect with no first name does not get a card (a name is never invented).
//   - freeze: a still of the presenter (a frame of the recording, taken at the start) is held over the camera for the greeting window.
//   - cutaway: a plain plate and the prospect's own approved picture (logo / product / service / location, the same {{tokens}} the Pictures
//     card uses). A prospect without that picture sees the plate. The Kokoro voiceover plays over it.
//   - disclosure: a small caption ("AI-personalized greeting"), off by default, from the editor's text overlay.
// The recording itself is never touched. Default is "none": a campaign that does not choose anything is built exactly as before.
import { SCENE_KINDS } from './scenes.js';
import { newOverlay, overlayClip } from './editTools.js';
import { LOWER_THIRD_TEMPLATES } from '../editor/addons/lowerThirds.js';

export const COVER_MODES = Object.freeze([
  ['none', 'Nothing (the presenter keeps talking on screen)'],
  ['freeze', 'Hold a still of the presenter'],
  ['cutaway', 'Show their picture (logo, product…)'],
]);
/** The approved pictures a cutaway can show: the prospect's own value for the token, picked on the research card. */
export const CUTAWAY_ASSETS = Object.freeze([
  { key: 'logo', token: 'logoUrl', label: 'Their logo' },
  ...SCENE_KINDS.filter((k) => ['product', 'service', 'location'].includes(k.key)).map((k) => ({ key: k.key, token: k.token, label: { product: 'Their product picture', service: 'Their service picture', location: 'Their location picture' }[k.key] })),
]);
/** Where the name card sits (% of the frame, as the editor's lower third). Top right is left free for the player's own labels. */
export const CARD_SPOTS = Object.freeze({ bl: { label: 'Bottom left', left: 3, top: 60 }, tl: { label: 'Top left', left: 3, top: 6 }, bc: { label: 'Bottom centre', left: 28, top: 60 } });
export const CARD_TEMPLATES = Object.freeze(LOWER_THIRD_TEMPLATES.map(([id, label]) => ({ id, label })));
export const DISCLOSURE_TEXT = 'AI-personalized greeting';
export const COVER_NOTE = 'Covers the presenter while the personalised greeting plays, so no lip-sync is needed. The greeting is a synthetic voice. The picture cover shows a dark card with the prospect\u2019s approved picture (no name); the name appears only if you switch on the Name card. Nothing here changes your mouth or face.';

const PLATE = `data:image/svg+xml;base64,${typeof btoa === 'function' ? btoa('<svg xmlns="http://www.w3.org/2000/svg" width="16" height="9"><rect width="16" height="9" fill="#0b0c10"/></svg>') : 'PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIxNiIgaGVpZ2h0PSI5Ij48cmVjdCB3aWR0aD0iMTYiIGhlaWdodD0iOSIgZmlsbD0iIzBiMGMxMCIvPjwvc3ZnPg=='}`;
const round = (n) => Math.round(n * 1000) / 1000;

export const defaultGreetingCover = () => ({
  nameCard: { on: false, company: false, template: 'classic-bar', position: 'bl' },
  mode: 'none',
  cutaway: { asset: 'logo' },
  drift: false,
  disclosure: { on: false },
  // Filled in by the studio when the campaign is made (greetingCoverRun.js): the still of the presenter and where their first words start.
  still: null,
  introEnd: null,
});

/** Any saved or typed value -> a safe setting (unknown keys dropped, bad values replaced by the defaults). */
export function normalizeGreetingCover(c) {
  const d = defaultGreetingCover(); const o = c && typeof c === 'object' ? c : {};
  const url = (v) => (typeof v === 'string' && /^(https?:\/\/|blob:|data:image\/|\/[^/])/i.test(v.trim()) ? v.trim() : '');
  const still = o.still && typeof o.still === 'object' && url(o.still.url) ? { url: url(o.still.url), src: String(o.still.src || ''), at: Math.max(0, Number(o.still.at) || 0) } : null;
  const intro = Number(o.introEnd);
  return {
    nameCard: {
      on: !!o.nameCard?.on, company: !!o.nameCard?.company,
      template: CARD_TEMPLATES.some((t) => t.id === o.nameCard?.template) ? o.nameCard.template : d.nameCard.template,
      position: CARD_SPOTS[o.nameCard?.position] ? o.nameCard.position : d.nameCard.position,
    },
    mode: COVER_MODES.some(([m]) => m === o.mode) ? o.mode : d.mode,
    cutaway: { asset: CUTAWAY_ASSETS.some((a) => a.key === o.cutaway?.asset) ? o.cutaway.asset : d.cutaway.asset },
    drift: !!o.drift,
    disclosure: { on: !!o.disclosure?.on },
    still, introEnd: Number.isFinite(intro) && intro > 0 ? round(intro) : null,
  };
}

export const greetingCoverActive = (c) => { const n = normalizeGreetingCover(c); return n.nameCard.on || n.mode !== 'none' || n.disclosure.on; };
const cutawayAsset = (c) => CUTAWAY_ASSETS.find((a) => a.key === c.cutaway.asset) || CUTAWAY_ASSETS[0];

/** The picture tokens each prospect's link has to carry for the cutaway (the card's {{firstname}} and {{company}} are always carried). */
export function greetingCoverTokens(c) {
  const n = normalizeGreetingCover(c);
  return n.mode === 'cutaway' ? [cutawayAsset(n).token] : [];
}

/**
 * The seconds the cover and the card last: the greeting's real duration (the campaign's longest by default, one prospect's own when given),
 * never past the recording, and never past the start of the presenter's own first words when that is known (`introEnd`): the cover must
 * not hide what they say. `start` is where the greeting begins on the timeline (the voiceover track's start; 0 today), so the window is
 * measured from there. 0 when there is nothing to cover.
 */
export function coverWindow(c, { greetingSeconds = 0, videoSeconds = 0, start = 0 } = {}) {
  const n = normalizeGreetingCover(c);
  const s = Math.max(0, Number(start) || 0);
  const g = Number(greetingSeconds) || 0; const v = Number(videoSeconds) || 0;
  const end = Math.min(g, v ? v - s : g, n.introEnd ? n.introEnd - s : Infinity);
  return end >= 0.5 ? round(end) : 0;
}

/**
 * Each prospect's own end of the cover and card (seconds on the timeline): { [contactId]: end }. Built from the prospect's own voiceover
 * duration. A listed prospect with no voiceover of their own hears the campaign's fallback greeting, so they get that recording's measured
 * length (`fallbackSeconds`); with no measured length they are left out and keep the campaign-wide end. An end at or before `start` hides the
 * clips for that prospect (their greeting is too short to cover).
 */
export function coverEndsByContact(c, variants, { videoSeconds = 0, start = 0, fallbackSeconds = 0, contactIds = [] } = {}) {
  const out = {};
  const put = (id, d) => { out[id] = round((Number(start) || 0) + coverWindow(c, { greetingSeconds: d, videoSeconds, start })); };
  for (const [id, v] of Object.entries(variants || {})) { const d = Number(v?.duration); if (d > 0) put(id, d); }
  const f = Number(fallbackSeconds);
  if (f > 0) for (const id of contactIds || []) if (!(String(id) in out)) put(String(id), f);
  return out;
}

/** Why the cover cannot do what was chosen (shown to the customer), or null. */
export function coverProblem(c, { synced = false, website = false, personal = true, greetingSeconds = 0, videoSeconds = 0 } = {}) {
  const n = normalizeGreetingCover(c);
  if (!greetingCoverActive(n)) return null;
  if (!personal) return 'The greeting does not say a name, so there is nothing to cover.';
  if (synced && n.mode !== 'none') return 'Lip-sync is on, so the mouth is already matched: the cover is not used.';
  if (n.mode === 'freeze' && website) return 'A held still of the presenter needs the recording to fill the frame. With a website background, use the picture cutaway instead.';
  if (n.mode === 'freeze' && !n.still) return 'The still of the presenter is made when you generate the videos.';
  if (n.mode !== 'none' && n.introEnd && n.introEnd < (Number(greetingSeconds) || 0) - 0.15) return `You start talking after ${n.introEnd.toFixed(1)}s, but the longest greeting runs ${Number(greetingSeconds).toFixed(1)}s: the cover stops when you start. Leave a longer pause or shorten the greeting.`;
  if (coverWindow(n, { greetingSeconds, videoSeconds }) === 0) return 'The greeting is too short to cover.';
  return null;
}

/**
 * VO-09 integration (A + B): a prospect whose own recorded name clip plays (nameClips.js) hears the presenter's real voice, not the synthetic
 * greeting. They get NO cover and NO "AI-personalized" caption (both are hidden for them: their end is the start). The name card is a
 * deliberate choice: it still follows its own toggle (it is not tied to the synthetic voice) and lasts as long as their clip.
 * `ownClips` is { [contactId]: clipSeconds }.
 */
export function ownClipEnds(ownClips, { start = 0 } = {}) {
  const cover = {}; const card = {};
  for (const [id, d] of Object.entries(ownClips || {})) {
    const sec = Number(d) || 0;
    cover[id] = round(Number(start) || 0);
    card[id] = round((Number(start) || 0) + (sec >= 0.5 ? sec : 0));
  }
  return { cover, card };
}

const pctClip = (c, T, ends = null) => {
  const { start, end, ...rest } = c;
  return { ...rest, left: (start / T) * 100, width: ((Math.min(end, T) - start) / T) * 100, ...(ends && Object.keys(ends).length ? { endByContact: ends } : {}) };
};

/**
 * The extra tracks for a video `T` seconds long. Same shape as scenes.sceneTracks: clips with left/width in % of T.
 * @param o { greetingSeconds (the longest), videoSeconds, personal (the greeting says a name), synced (paid lip-sync is on), website (website background),
 *   greetingStart (where the greeting audio starts on the timeline: the voiceover track's start), variants ({ [contactId]: { duration } }: each prospect's own greeting), fallbackSeconds + contactIds (the fallback greeting's measured length, heard by a listed prospect with no greeting of their own) }
 *   ownClips: { [contactId]: seconds } of prospects whose own recorded clip plays (see ownClipEnds).
 *   The clips end at the campaign-wide window; each prospect that has a measured greeting gets its own shorter end (`endByContact`, read by timelineToComposition).
 */
export function greetingCoverTracks(c, T, { greetingSeconds = 0, videoSeconds = 0, personal = true, synced = false, website = false, greetingStart = 0, variants = null, fallbackSeconds = 0, contactIds = [], ownClips = null } = {}) {
  const n = normalizeGreetingCover(c); const len = Number(T) > 0 ? Number(T) : 0;
  if (!len || !personal || !greetingCoverActive(n)) return [];
  const at = Math.max(0, Number(greetingStart) || 0);
  const end = Math.min(at + coverWindow(n, { greetingSeconds, videoSeconds, start: at }), len);
  // The cover and the caption belong to the synthetic greeting (`end`). The name card has its OWN base window: the longer of that and the longest
  // recorded clip that plays (ownClips holds only clips that fit, see nameClips.usableClips), never past the recording. Each prospect's own end
  // then trims the card to exactly their greeting or clip (timelineToComposition can only shorten a base window, never extend it).
  const synOk = end - at >= 0.5;
  const longestOwn = Math.max(0, ...Object.values(ownClips || {}).map((d) => Number(d) || 0).filter((d) => d >= 0.5));
  const room = Math.min(len, Number(videoSeconds) > 0 ? Number(videoSeconds) : len);
  const cardEnd = Math.min(Math.max(synOk ? end : at, at + longestOwn), room);
  const cardOk = n.nameCard.on && cardEnd - at >= 0.5;
  if (!synOk && !cardOk) return [];
  const ends = coverEndsByContact(n, variants, { videoSeconds, start: at, fallbackSeconds, contactIds });
  const own = ownClipEnds(ownClips, { start: at });
  const pct = (clip) => pctClip(clip, len, { ...ends, ...own.cover });
  const cardEnds = {};
  for (const id of [...(contactIds || []).map(String), ...Object.keys(ends)]) cardEnds[id] = Math.min(ends[id] ?? (synOk ? end : at), cardEnd);
  for (const [id, e] of Object.entries(own.card)) cardEnds[id] = Math.min(e, cardEnd);
  const pctCard = (clip) => pctClip(clip, len, cardEnds);
  const tracks = [];
  const cover = synOk && !synced && n.mode !== 'none' && !(n.mode === 'freeze' && (website || !n.still));
  if (cover && n.mode === 'freeze') {
    tracks.push({ id: 'track-greeting-freeze', type: 'video', name: 'Greeting cover (held still)', muted: true, solo: false, items: [pct({
      id: 'greeting-freeze', start: at, end, type: 'image', src: n.still.url, fit: 'cover', fadeIn: 0.15, fadeOut: 0.25,
      // A held picture that does not move at all can look like a freeze-up: an optional, very slow push in keeps it alive.
      ...(n.drift ? { keyframes: { scale: [{ t: 0, v: 1, easing: 'linear' }, { t: end - at, v: 1.03, easing: 'linear' }] } } : {}),
    })] });
  }
  if (cover && n.mode === 'cutaway') {
    const asset = cutawayAsset(n);
    tracks.push({ id: 'track-greeting-cutaway', type: 'video', name: 'Greeting cover (their picture)', muted: true, solo: false, items: [
      // `aboveCamera`: with a website background the presenter is the Multi-Cam bubble, which is drawn above every other picture; these two are drawn
      // above it, so the bubble is covered for the whole window. The plate is opaque from its first frame to its last (no fade) so the bubble never
      // shows through a fade; only the picture on top of it fades.
      pct({ id: 'greeting-cutaway-plate', start: at, end, type: 'image', src: PLATE, fit: 'cover', aboveCamera: true }),
      pct({ id: 'greeting-cutaway', start: at, end, type: 'image', src: `{{${asset.token}}}`, fit: 'contain', transform: { x: 0, y: 0, scale: 0.8, rotation: 0 }, fadeIn: 0.15, fadeOut: 0.25, aboveCamera: true }),
    ] });
  }
  const over = [];
  if (cardOk) {
    const spot = CARD_SPOTS[n.nameCard.position];
    // 1000x250 strap: its height is 4/9 of its width in a 16:9 frame (it keeps its own ratio).
    const clip = overlayClip(newOverlay('lower', { id: 'greeting-name-card', start: at, end: cardEnd, text: '{{firstname}}', title: n.nameCard.company ? '{{d company ""}}' : '', template: n.nameCard.template, left: spot.left, top: spot.top, width: 40, height: 17.8 }));
    over.push(pctCard({ ...clip, requires: ['firstname'] }));
  }
  if (synOk && n.disclosure.on) {
    const clip = overlayClip(newOverlay('text', { id: 'greeting-disclosure', start: at, end, text: DISCLOSURE_TEXT, size: 2.6, background: true, left: 3, top: 90, width: 30, height: 6 }));
    over.push(pct(clip));
  }
  if (over.length) tracks.push({ id: 'track-greeting-card', type: 'video', name: 'Name card', muted: false, solo: false, items: over });
  return tracks;
}
