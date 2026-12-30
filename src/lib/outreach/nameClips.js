// src/lib/outreach/nameClips.js
//
// VO-09 gap B: "record the name yourself". Instead of a synthetic voice saying "Hi {name},", the presenter records a short clip of
// themselves saying it, once per prospect, in their own voice and on camera. Each clip is stored with the prospect it was recorded for
// and is played in place of the opening seconds of the shared recording, at the greeting position, for that prospect only.
//
// Plain data and pure functions (the recorder, the upload and the screen are in components/outreach/NameClipPanel.js). Nothing here
// changes a picture: the clip is the presenter's own footage, cut in whole. No lip-sync of any kind is involved.
//
//   draft.nameClips[contactId] = { url, duration, hasAudio, nameKey, name, recordedAt, loudnessDb?, warnings?, failed?, note? }
//   a clip belongs to ONE prospect and ONE spelling of the name (nameKey = prospect id + normalised first name): when the name changes
//   the clip is "stale" and is never played; the prospect hears the AI greeting for the new name until the clip is recorded again.
//
// How a clip is played (spliceNameClips): the shared recording's first `slot` seconds become a clip slot. A prospect with a clip sees and hears
// their clip there; a prospect without one sees and hears those same opening seconds of the recording and the campaign's own greeting
// (exactly what they get without this feature). The body of the recording starts after the slot for everyone.

export const NAME_CLIP_MAX_SECONDS = 8;
export const NAME_CLIP_MIN_SECONDS = 0.5;
export const NAME_CLIP_LONG_SECONDS = 5; // above this: a warning (a name greeting should be a couple of seconds)
const SILENT_PEAK_DB = -50;
const QUIET_PEAK_DB = -24;
const NOTE_LIMIT = 200;
const SLOT_END_GUARD = 0.5; // the shared recording keeps at least this much after the slot

const clean = (s) => String(s ?? '').normalize('NFC').replace(/\s+/g, ' ').trim();
const r1 = (n) => Math.round(n * 10) / 10;
const ceil1 = (n) => Math.ceil(n * 10 - 1e-6) / 10; // up to a tenth, so a clip is never cut short by rounding
const okHttps = (u) => typeof u === 'string' && /^https:\/\/[^\s]+$/i.test(u);

/** The first name exactly as it is on the prospect's record, or '' when there is none. Nothing is guessed from an email address or a company. */
export function approvedFirstName(contact) {
  const n = clean(contact?.firstName).slice(0, 60);
  return /\p{L}/u.test(n) ? n : '';
}

/** What the presenter reads: "Hi Jane,". '' for a prospect without a first name. */
export function nameLine(contact) {
  const n = approvedFirstName(contact);
  return n ? `Hi ${n},` : '';
}

/** Identity of a clip: the prospect and the spelling of the name it was recorded for. */
export const nameKeyFor = (contact) => (approvedFirstName(contact) ? `${String(contact?.id ?? '')}|${approvedFirstName(contact).toLowerCase()}` : '');

/** A saved map, cleaned: only https clips with a real length survive; notes are plain text. */
export function normalizeNameClips(map) {
  const out = {};
  if (!map || typeof map !== 'object') return out;
  for (const [id, v] of Object.entries(map)) {
    if (!v || typeof v !== 'object' || !/^[\w-]{1,64}$/.test(id)) continue;
    const e = {};
    const note = clean(v.note).slice(0, NOTE_LIMIT);
    if (note) e.note = note;
    if (okHttps(v.url) && Number(v.duration) > 0) {
      Object.assign(e, {
        url: v.url, duration: ceil1(Number(v.duration)), hasAudio: v.hasAudio !== false, nameKey: String(v.nameKey || '').slice(0, 140),
        name: clean(v.name).slice(0, 60), recordedAt: String(v.recordedAt || '').slice(0, 40),
        ...(Number.isFinite(Number(v.loudnessDb)) ? { loudnessDb: r1(Number(v.loudnessDb)) } : {}),
        ...(Array.isArray(v.warnings) && v.warnings.length ? { warnings: v.warnings.map((w) => String(w).slice(0, 200)).slice(0, 4) } : {}),
      });
    } else if (v.failed) e.failed = String(v.failed).slice(0, 240);
    if (Object.keys(e).length) out[id] = e;
  }
  return out;
}

export const STATES = Object.freeze({
  'no-name': 'No first name: skipped',
  missing: 'Not recorded',
  recorded: 'Recorded',
  failed: 'Failed',
  stale: 'Name changed: record again',
});

/**
 * One prospect's state. 'recorded' only while the clip's key still matches the name now on the record.
 * @returns {'no-name'|'missing'|'recorded'|'failed'|'stale'}
 */
export function clipState(draft, contact) {
  if (!approvedFirstName(contact)) return 'no-name';
  const e = draft?.nameClips?.[String(contact.id)];
  if (!e?.url) return e?.failed ? 'failed' : 'missing';
  return e.nameKey === nameKeyFor(contact) && okHttps(e.url) ? 'recorded' : 'stale';
}

/** The queue: one row per prospect, in the campaign's order. A row without a first name stays in the list (it is shown as skipped, never guessed). */
export function queueRows(draft) {
  const clips = draft?.nameClips || {};
  const published = draft?.nameClipsPublished || {};
  const v = sharedVideoSeconds(draft);
  const pending = new Map(pendingClipChanges(draft).map((p) => [p.contactId, p.kind]));
  return (draft?.contacts || []).map((c) => {
    const state = clipState(draft, c);
    const e = clips[String(c.id)] || {};
    const cid = String(c.id);
    const fit = state === 'recorded' ? clipEligibility(draft, c, v) : null;
    const eligible = !!fit?.eligible;
    const inVideo = eligible && published[cid] === e.url;
    const change = pending.get(cid) || '';
    // A clip that is in the PUBLISHED video but is no longer wanted (removed, replaced by a clip that cannot play, name changed) keeps playing there until republication.
    const stillPublished = !!published[cid] && !inVideo;
    return {
      contactId: cid, name: approvedFirstName(c) || [c.firstName, c.lastName].filter(Boolean).join(' ') || c.email || 'Prospect',
      line: nameLine(c), state, label: STATES[state], note: e.note || '', duration: e.duration || 0, url: state === 'recorded' ? e.url : '',
      warnings: state === 'recorded' ? e.warnings || [] : [], error: state === 'failed' ? e.failed : '',
      recordedFor: state === 'stale' ? e.name || '' : '', inVideo, eligible, ineligibleReason: state === 'recorded' && !eligible ? fit.reason : '', ineligibleCode: state === 'recorded' && !eligible ? fit.code : '',
      pendingChange: change, publishedUrl: published[cid] || '',
      // What this prospect gets in the published video, said in plain words.
      outcome: state === 'recorded' && !eligible ? `${fit.reason} It is not used: ${approvedFirstName(c)} hears the AI greeting. Record a shorter clip, replace your shared recording with a longer one, or keep the AI greeting.${stillPublished ? ' The published video still plays your earlier clip until you publish again.' : ''}`
        : state === 'recorded' ? (inVideo ? 'Your clip plays at the start of their video.' : change === 'replaced' ? 'The published video still plays your earlier clip. The new clip plays once you publish again.' : 'Your clip will play at the start of their video once you publish again.')
          : change === 'removed' ? `The published video still plays your earlier clip for them. They hear the AI greeting once you publish again.`
            : state === 'no-name' ? 'No first name on the record: they get the shared video and its greeting.'
              : state === 'stale' ? `The clip was recorded for "${e.name || 'another name'}" and is not used. They hear the AI greeting until you record it again.`
                : 'They hear the campaign\u2019s greeting (the AI voice) until a clip is recorded.',
    };
  });
}

/** Counts for the header of the queue. */
export function queueSummary(rows) {
  const n = (s) => rows.filter((r) => r.state === s).length;
  return { total: rows.length, recorded: n('recorded'), ineligible: rows.filter((r) => r.state === 'recorded' && !r.eligible).length, pending: rows.filter((r) => r.pendingChange).length, missing: n('missing'), failed: n('failed'), stale: n('stale'), skipped: n('no-name'), toRecord: n('missing') + n('failed') + n('stale') };
}

/** The next prospect after `afterId` that still needs a clip (not recorded, failed or stale), wrapping round; null when all are done. */
export function nextToRecord(rows, afterId = '') {
  const open = (r) => r.state === 'missing' || r.state === 'failed' || r.state === 'stale' || (r.state === 'recorded' && !r.eligible); // a clip that cannot play needs recording again
  const i = rows.findIndex((r) => r.contactId === String(afterId));
  const order = i < 0 ? rows : [...rows.slice(i + 1), ...rows.slice(0, i)];
  return order.find(open) || null;
}

/**
 * Judge a finished take before it is kept.
 * @param {{ duration:number, hasAudio?:boolean, peakDb?:number|null, loudnessDb?:number|null }} take  peakDb/loudnessDb null when the sound could not be measured
 * @returns {{ ok:boolean, blocker:string, warnings:string[] }}  a blocker means "do not keep this take"
 */
export function judgeTake({ duration, hasAudio = true, peakDb = null, loudnessDb = null } = {}) {
  const d = Number(duration) || 0;
  const warnings = [];
  let blocker = '';
  if (d > NAME_CLIP_MAX_SECONDS) blocker = `This take is ${r1(d)} s. A name clip can be at most ${NAME_CLIP_MAX_SECONDS} s: trim it in the recorder or record just the greeting again.`;
  else if (d < NAME_CLIP_MIN_SECONDS) blocker = 'This take is too short to hold a name. Record it again.';
  else if (!hasAudio) blocker = 'This take has no sound. Check your microphone and record it again.';
  else if (Number.isFinite(peakDb) && peakDb < SILENT_PEAK_DB) blocker = 'This take is silent. Check your microphone and record it again.';
  if (!blocker) {
    if (d > NAME_CLIP_LONG_SECONDS) warnings.push(`${r1(d)} s is long for "Hi name,": a shorter clip feels more natural.`);
    if (Number.isFinite(peakDb) && peakDb < QUIET_PEAK_DB) warnings.push('The sound is quiet. Move closer to the microphone, or turn on "Even out my voice" in the recorder\u2019s audio settings, and record it again.');
    else if (Number.isFinite(loudnessDb) && loudnessDb < -30) warnings.push('The voice is quieter than the rest of your video will be. Turn on "Even out my voice" in the recorder\u2019s audio settings to match the level.');
  }
  return { ok: !blocker, blocker, warnings };
}

/** The draft's name clips after a take was kept for `contact` (a new object; nothing else changes). */
export function withClip(clips, contact, { url, duration, hasAudio = true, loudnessDb, warnings = [], now = new Date().toISOString() }) {
  const id = String(contact.id);
  const prev = (clips || {})[id] || {};
  return { ...(clips || {}), [id]: {
    ...(prev.note ? { note: prev.note } : {}),
    url, duration: ceil1(Number(duration) || 0), hasAudio: !!hasAudio, nameKey: nameKeyFor(contact), name: approvedFirstName(contact), recordedAt: now,
    ...(Number.isFinite(loudnessDb) ? { loudnessDb: r1(loudnessDb) } : {}), ...(warnings.length ? { warnings } : {}),
  } };
}

/** A failed save (upload or storage) is remembered with its reason; the old clip, if any, is dropped only by a successful new one. */
export function withFailure(clips, contact, reason) {
  const id = String(contact.id);
  const prev = (clips || {})[id] || {};
  const keep = prev.url ? prev : (prev.note ? { note: prev.note } : {});
  return { ...(clips || {}), [id]: { ...keep, failed: String(reason || 'The clip could not be saved.').slice(0, 240) } };
}

export function withNote(clips, contact, note) {
  const id = String(contact.id);
  const prev = { ...((clips || {})[id] || {}) };
  const text = clean(note).slice(0, NOTE_LIMIT);
  if (text) prev.note = text; else delete prev.note;
  const next = { ...(clips || {}) };
  if (Object.keys(prev).length) next[id] = prev; else delete next[id];
  return next;
}

/** Remove one prospect's clip (their note stays). */
export function withoutClip(clips, contact) {
  const id = String(contact.id);
  const prev = (clips || {})[id];
  if (!prev) return clips || {};
  const next = { ...clips };
  if (prev.note) next[id] = { note: prev.note }; else delete next[id];
  return next;
}

/** The campaign's shared recording length in seconds, exactly as the campaign project measures it (whole seconds, at least 1). */
export const sharedVideoSeconds = (draft) => Math.max(1, Math.round(Number(draft?.video?.duration) || 30));

/** Recorded for this prospect and this spelling of their name (state 'recorded'), whether or not the clip fits the shared recording. { [contactId]: { url, duration, name } } */
export function recordedClips(draft) {
  const out = {};
  for (const c of draft?.contacts || []) {
    if (clipState(draft, c) !== 'recorded') continue;
    const e = draft.nameClips[String(c.id)];
    out[String(c.id)] = { url: e.url, duration: e.duration, name: approvedFirstName(c) };
  }
  return out;
}

/**
 * THE eligibility rule for a recorded name clip. One function, used by voiceover generation, the video splice, the campaign preview, export, publication
 * and the greeting cover, so they can never disagree. A recorded clip is eligible when it is at most NAME_CLIP_MAX_SECONDS long and fits in front of the
 * shared recording with SLOT_END_GUARD seconds to spare (the same test spliceNameClips applies). Not while paid lip-sync is on (the two are alternatives).
 * @returns {{ eligible:boolean, code:''|'too-long-for-recording'|'over-cap'|'lipsync', reason:string, needs:number }}  needs = the recording length the clip needs
 */
export function clipEligibility(draft, contact, videoSeconds = sharedVideoSeconds(draft)) {
  const e = recordedClips(draft)[String(contact?.id)];
  if (!e) return { eligible: false, code: '', reason: '', needs: 0 };
  if (draft?.voice?.lipsync) return { eligible: false, code: 'lipsync', reason: 'Lip-sync is on, so name clips are not used.', needs: 0 };
  const d = ceil1(Number(e.duration) || 0);
  if (d > NAME_CLIP_MAX_SECONDS) return { eligible: false, code: 'over-cap', reason: `The clip is ${d.toFixed(1)} s; a name clip can be at most ${NAME_CLIP_MAX_SECONDS} s.`, needs: 0 };
  const needs = d + SLOT_END_GUARD;
  if (needs > Number(videoSeconds) + 1e-9) {
    return { eligible: false, code: 'too-long-for-recording', needs,
      reason: `The clip is ${d.toFixed(1)} s but your shared recording is only ${Number(videoSeconds).toFixed(0)} s (the recording needs to be at least ${needs.toFixed(1)} s to hold it).` };
  }
  return { eligible: true, code: '', reason: '', needs };
}

/** The clips that WILL play: recorded, current and eligible (clipEligibility). { [contactId]: { url, duration, name } } */
export function usableClips(draft, v = sharedVideoSeconds(draft)) {
  const out = {};
  const rec = recordedClips(draft);
  for (const c of draft?.contacts || []) {
    if (rec[String(c.id)] && clipEligibility(draft, c, v).eligible) out[String(c.id)] = rec[String(c.id)];
  }
  return out;
}

/** Recorded clips that cannot play, with why: [{ contactId, name, duration, code, reason, needs }]. Their prospects keep the AI greeting (they ARE voiced). */
export function ineligibleClips(draft) {
  const rec = recordedClips(draft);
  const v = sharedVideoSeconds(draft);
  return (draft?.contacts || []).filter((c) => rec[String(c.id)]).map((c) => ({ contactId: String(c.id), name: rec[String(c.id)].name, duration: rec[String(c.id)].duration, ...clipEligibility(draft, c, v) }))
    .filter((x) => !x.eligible && x.code !== 'lipsync');
}

/** Contacts whose clip stands in for the AI greeting: they do not need their greeting voiced. An ineligible clip does NOT count: that prospect is voiced as usual. */
export const hasUsableClip = (draft, contact) => !!usableClips(draft)[String(contact?.id)];

/**
 * What changed since the campaign was last published (nameClipsPublished = { [contactId]: url } of the clips that went out).
 * 'added' (a clip now plays that did not), 'replaced' (another clip plays), 'removed' (a published clip no longer plays: removed, stale or no longer eligible).
 * @returns {{ contactId:string, kind:'added'|'replaced'|'removed' }[]}
 */
export function pendingClipChanges(draft) {
  const pub = draft?.nameClipsPublished || {};
  const now = usableClips(draft);
  const out = [];
  for (const id of new Set([...Object.keys(pub), ...Object.keys(now)])) {
    if (pub[id] && !now[id]) out.push({ contactId: id, kind: 'removed' });
    else if (pub[id] && now[id].url !== pub[id]) out.push({ contactId: id, kind: 'replaced' });
    else if (!pub[id] && now[id]) out.push({ contactId: id, kind: 'added' });
  }
  return out;
}

/** The length of the clip slot: the longest clip, rounded up to a tenth. 0 when the recording is too short to give a slot. */
export function slotSeconds(clips, videoSeconds) {
  const longest = Math.max(0, ...Object.values(clips || {}).map((c) => Number(c.duration) || 0));
  if (!longest) return 0;
  const s = ceil1(longest);
  return s + SLOT_END_GUARD <= (Number(videoSeconds) || 0) ? s : 0;
}

/** A warning when the recording's opening pause is shorter than the slot: words said inside the slot are replaced by the clip. null when it fits. */
export function slotWarning(slot, speechStart) {
  if (!(slot > 0) || !Number.isFinite(speechStart) || !(speechStart >= 0) || slot <= speechStart + 0.15) return null;
  return `Your recording starts speaking at ${speechStart.toFixed(1)} s, but the longest name clip is ${slot.toFixed(1)} s: for prospects with a clip, the first ${(slot - speechStart).toFixed(1)} s of what you say is replaced by the clip. Leave a longer pause at the start of your recording, or record shorter clips.`;
}

/**
 * Put each prospect's clip at the greeting position of the campaign project (called by buildCampaignProject; pure, input not changed).
 *
 * The recording's first `slot` seconds become a clip slot: an item with the same recording behind it (what a prospect with no clip sees and
 * hears) that carries every prospect's own clip in aiPerContact.variants (the per-contact video the published player and the exporter
 * already read). The rest of the recording follows, unchanged, from `slot` on. Greeting voice: a prospect with a clip gets a silent
 * entry in the greeting voiceover's variants so the AI greeting does not play over their own voice.
 *
 * @param {object[]} tracks  the campaign's tracks
 * @param {object} draft
 * @param {{ id:string, videoSeconds:number, T:number, silenceUrl?:string, skip?:boolean, join?:'cut'|'fade' }} o
 * @returns {{ tracks:object[], slot:number, applied:string[], skipped:string, join:string }}
 */
export function spliceNameClips(tracks, draft, { id, videoSeconds, T, silenceUrl = '', skip = false, join = 'cut' } = {}) {
  const none = (why) => ({ tracks, slot: 0, applied: [], skipped: why, join: 'cut' });
  const clips = usableClips(draft, videoSeconds);
  const ids = Object.keys(clips);
  if (!Object.keys(recordedClips(draft)).length) return none('');
  if (skip || draft?.voice?.lipsync) return none('Name clips are not used together with lip-sync.');
  if (!ids.length) return none('No recorded clip fits your recording: those prospects keep the AI greeting.');
  const slot = slotSeconds(clips, videoSeconds);
  if (!slot) return none('The recording is too short for the name clips.');
  const recId = `outreach-video-${id}`;
  const cam = tracks.find((t) => (t.items || []).some((i) => i.id === recId));
  if (!cam) return none('The recording could not be found in the project.');
  const rec = cam.items.find((i) => i.id === recId);
  // A greeting voiceover that plays for everyone needs a silent entry for the prospects who have a clip.
  const voice = tracks.find((t) => t.id === `track-voiceover-${id}`);
  if (voice && !silenceUrl) return none('The silent greeting was not saved, so the AI greeting would play over your clip.');
  const pct = (s) => (s / T) * 100;
  const intro = {
    id: `outreach-name-${id}`, name: 'Name clip (recorded)', type: 'video', src: rec.src, trimIn: Number(rec.trimIn) || 0,
    left: rec.left, width: pct(slot),
    aiPerContact: { kind: 'name-clip', variants: Object.fromEntries(ids.map((cid) => [cid, { url: clips[cid].url }])) },
  };
  const body = { ...rec, trimIn: (Number(rec.trimIn) || 0) + slot, left: rec.left + pct(slot), width: Math.max(0, rec.width - pct(slot)) };
  const out = tracks.map((t) => {
    if (t === cam) return { ...t, items: t.items.flatMap((i) => (i === rec ? [intro, body] : [i])) };
    if (t === voice) {
      return { ...t, items: t.items.map((i) => (i.type === 'audio' && i.tts ? { ...i, tts: { ...i.tts, variants: { ...(i.tts.variants || {}),
        ...Object.fromEntries(ids.map((cid) => [cid, { url: silenceUrl, duration: 0.1, text: '', name: clips[cid].name, nameClip: true }])) } } } : i)) };
    }
    return t;
  });
  // Optional soft join where the clip ends (the editor's own transition clip, centred on the join). Off by default: a hard cut.
  if (join === 'fade') {
    out.push({ id: `track-name-join-${id}`, type: 'video', name: 'Name clip join', muted: true, solo: false,
      items: [{ id: `name-join-${id}`, type: 'overlay-video-transition', addon: { transition: 'fade' }, left: pct(Math.max(0, slot - 0.25)), width: pct(0.5) }] });
  }
  return { tracks: out, slot, applied: ids, skipped: '', join };
}

// ---------------------------------------------------------------- browser: measuring a take, silence

/** A silent mono 16-bit WAV (the greeting voiceover entry of a prospect whose own clip plays). */
export function silentWav(seconds = 0.1, sampleRate = 8000) {
  const n = Math.max(1, Math.round(seconds * sampleRate));
  const buf = new ArrayBuffer(44 + n * 2);
  const v = new DataView(buf);
  const str = (o, s) => { for (let i = 0; i < s.length; i += 1) v.setUint8(o + i, s.charCodeAt(i)); };
  str(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); str(8, 'WAVE'); str(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, sampleRate, true); v.setUint32(28, sampleRate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); str(36, 'data'); v.setUint32(40, n * 2, true);
  return new Blob([buf], { type: 'audio/wav' });
}

/**
 * The loudness of a take, measured on the decoded sound (the same measurement as the recording's sound check). null when this browser cannot decode it.
 * @returns {Promise<{ peakDb:number, loudnessDb:number, seconds:number }|null>}  seconds = the length of the decoded sound
 */
export async function measureTake(blob, { decode, analyze } = {}) {
  try {
    const samples = decode ? await decode(blob) : await decodeMono(blob);
    if (!samples?.samples?.length) return null;
    const a = (analyze || (await import('./audioQuality.js')).analyzeAudio)(samples.samples, samples.sampleRate);
    return a ? { peakDb: a.peakDb, loudnessDb: a.loudnessDb, seconds: samples.samples.length / samples.sampleRate } : null;
  } catch { return null; }
}

async function decodeMono(blob) {
  const Ctx = globalThis.OfflineAudioContext || globalThis.webkitOfflineAudioContext;
  if (!Ctx) return null;
  const ctx = new Ctx(1, 1, 24000);
  const audio = await ctx.decodeAudioData(await blob.arrayBuffer());
  const { mixToMono } = await import('./voiceSample.js');
  return { samples: mixToMono(audio), sampleRate: audio.sampleRate };
}

/**
 * The real length of a take. The recorder reports whole seconds of recording time, but the file can be longer (up to a second), and a clip that is
 * played for less than its real length would be cut off. Reads the file's own length (a recorded WebM has none until the end is sought). null if unknown.
 */
export function probeVideoSeconds(blob, { doc = globalThis.document, urls = globalThis.URL, timeoutMs = 8000 } = {}) {
  return new Promise((resolve) => {
    let url = '';
    let done = false;
    let v = null;
    const end = (n) => { if (done) return; done = true; clearTimeout(timer); try { v?.removeAttribute('src'); v?.load(); if (url) urls.revokeObjectURL(url); } catch { /* gone */ } resolve(Number.isFinite(n) && n > 0 ? n : null); };
    const timer = setTimeout(() => end(null), timeoutMs);
    try {
      v = doc.createElement('video');
      v.preload = 'metadata'; v.muted = true;
      url = urls.createObjectURL(blob);
      v.onloadedmetadata = () => { if (Number.isFinite(v.duration)) end(v.duration); else v.currentTime = 1e9; };
      v.ondurationchange = () => { if (Number.isFinite(v.duration) && v.currentTime > 0) end(v.duration); };
      v.onerror = () => end(null);
      v.src = url;
    } catch { end(null); }
  });
}
