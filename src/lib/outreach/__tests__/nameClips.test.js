// VO-09 gap B: "record the name yourself". Pure logic and the way a clip is placed in the published project. No camera is used here
// (the headless browser run with a fake camera is in docs/video-outreach/evidence/vo-09-name-rerecord.md).
import { describe, it, expect } from 'vitest';
import {
  approvedFirstName, nameLine, nameKeyFor, normalizeNameClips, clipState, queueRows, queueSummary, nextToRecord, judgeTake, withClip, withFailure, withNote,
  withoutClip, usableClips, hasUsableClip, slotSeconds, slotWarning, spliceNameClips, silentWav, measureTake, probeVideoSeconds, NAME_CLIP_MAX_SECONDS,
} from '../../../lib/outreach/nameClips.js';
import { defaultDraft, loadDraft, saveDraft, buildCampaignProject } from '../../../lib/outreach/draft.js';
import { timelineToComposition } from '../../../lib/editor/remotion/timelineToComposition.js';

const U = (n) => `https://files.test/name-${n}.webm`;
const jane = { id: 'c1', firstName: 'Jane', lastName: 'Roe', email: 'jane@acme.test', company: 'Acme' };
const omar = { id: 'c2', firstName: 'Omar', email: 'omar@beta.test', company: 'Beta' };
const noName = { id: 'c3', firstName: '', lastName: 'Smith', email: 'ssmith@gamma.test', company: 'Gamma' };

function draftWith(contacts, over = {}) {
  const d = defaultDraft();
  Object.assign(d, { video: { url: 'https://files.test/main.mp4', duration: 30 }, greeting: 'Hi {{firstname}}', fallbacks: { firstname: 'there', company: 'your company' },
    header: 'Hello', message: 'm', cta: { enabled: false }, contacts, ...over });
  d.voice.mode = 'local'; d.voice.fallbackUrl = 'https://files.test/hi-there.wav'; d.voice.fallbackDuration = 1.6;
  return d;
}
const keep = (d, c, n = 2.4, extra = {}) => { d.nameClips = withClip(d.nameClips, c, { url: U(c.id), duration: n, ...extra }); return d; };

describe('names and the line to read', () => {
  it('uses only the first name on the record, never a guess from the email or company', () => {
    expect(approvedFirstName(jane)).toBe('Jane');
    expect(approvedFirstName(noName)).toBe('');
    expect(approvedFirstName({ firstName: '   ' , email: 'bob@x.test' })).toBe('');
    expect(approvedFirstName({ firstName: '123' })).toBe('');
    expect(nameLine(jane)).toBe('Hi Jane,');
    expect(nameLine(noName)).toBe('');
    expect(nameLine({ firstName: '  Zoë   Anne ' })).toBe('Hi Zoë Anne,');
  });
  it('the key ties a clip to the prospect id and the spelling of the name', () => {
    expect(nameKeyFor(jane)).toBe('c1|jane');
    expect(nameKeyFor({ ...jane, firstName: ' JANE ' })).toBe(nameKeyFor(jane));
    expect(nameKeyFor({ ...jane, firstName: 'Janet' })).not.toBe(nameKeyFor(jane));
    expect(nameKeyFor({ ...jane, id: 'c9' })).not.toBe(nameKeyFor(jane));
    expect(nameKeyFor(noName)).toBe('');
  });
});

describe('states and the queue', () => {
  it('goes not recorded, recorded, stale when the name changes, recorded again', () => {
    const d = draftWith([jane, omar, noName]);
    expect(queueRows(d).map((r) => r.state)).toEqual(['missing', 'missing', 'no-name']);
    keep(d, jane);
    expect(clipState(d, jane)).toBe('recorded');
    const renamed = { ...jane, firstName: 'Janet' };
    expect(clipState({ ...d, contacts: [renamed, omar, noName] }, renamed)).toBe('stale');
    d.contacts = [renamed, omar, noName];
    const row = queueRows(d)[0];
    expect(row.state).toBe('stale');
    expect(row.url).toBe('');
    expect(row.outcome).toMatch(/not used/);
    expect(row.recordedFor).toBe('Jane');
    keep(d, renamed);
    expect(clipState(d, renamed)).toBe('recorded');
  });
  it('a clip recorded for one prospect is never read for another', () => {
    const d = draftWith([jane, { ...omar, id: 'c1' }]); // the same id with another name
    keep(d, jane);
    expect(clipState(d, d.contacts[1])).toBe('stale');
    expect(usableClips(d)).toEqual({ c1: expect.objectContaining({ url: U('c1') }) });
    d.contacts = [{ ...omar, id: 'c1' }];
    expect(usableClips(d)).toEqual({});
    expect(hasUsableClip(d, d.contacts[0])).toBe(false);
  });
  it('shows failed and keeps an older good clip when a newer take fails to save', () => {
    const d = draftWith([jane, omar]);
    d.nameClips = withFailure(d.nameClips, omar, 'Upload failed');
    expect(clipState(d, omar)).toBe('failed');
    expect(queueRows(d)[1].error).toBe('Upload failed');
    keep(d, jane);
    d.nameClips = withFailure(d.nameClips, jane, 'Upload failed');
    expect(clipState(d, jane)).toBe('recorded'); // the old clip still plays; the failure is shown next to it
    expect(d.nameClips.c1.failed).toBe('Upload failed');
  });
  it('summarises and finds the next prospect to record, wrapping round and skipping those without a name', () => {
    const d = draftWith([jane, omar, noName, { id: 'c4', firstName: 'Lena' }]);
    keep(d, omar);
    const rows = queueRows(d);
    expect(queueSummary(rows)).toMatchObject({ total: 4, recorded: 1, missing: 2, skipped: 1, toRecord: 2 });
    expect(nextToRecord(rows, '').contactId).toBe('c1');
    expect(nextToRecord(rows, 'c1').contactId).toBe('c4');
    expect(nextToRecord(rows, 'c4').contactId).toBe('c1');
    keep(d, jane); keep(d, d.contacts[3]);
    expect(nextToRecord(queueRows(d), 'c1')).toBeNull();
  });
  it('keeps a pronunciation note without a clip, and removing a clip keeps the note', () => {
    const d = draftWith([jane]);
    d.nameClips = withNote(d.nameClips, jane, '  Roe: "row"  ');
    expect(queueRows(d)[0]).toMatchObject({ state: 'missing', note: 'Roe: "row"' });
    keep(d, jane);
    expect(d.nameClips.c1.note).toBe('Roe: "row"');
    d.nameClips = withoutClip(d.nameClips, jane);
    expect(d.nameClips.c1).toEqual({ note: 'Roe: "row"' });
    d.nameClips = withNote(d.nameClips, jane, '');
    expect(d.nameClips.c1).toBeUndefined();
  });
  it('a saved draft keeps its clips, drops anything that is not an https clip, and survives a reload', () => {
    const store = new Map();
    const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
    const d = draftWith([jane, omar]);
    keep(d, jane);
    d.nameClips.c2 = { url: 'blob:http://x/abc', duration: 2 };
    d.nameClips['bad id!'] = { url: U('x'), duration: 2 };
    saveDraft(d, storage);
    const back = loadDraft(storage);
    expect(Object.keys(back.nameClips)).toEqual(['c1']);
    expect(clipState(back, jane)).toBe('recorded');
    expect(normalizeNameClips({ c: { url: 'http://insecure/x.webm', duration: 2 } })).toEqual({});
    expect(defaultDraft().nameClips).toEqual({});
  });
});

describe('checking a take', () => {
  it('refuses a take that is too long, too short, without sound or silent', () => {
    expect(judgeTake({ duration: NAME_CLIP_MAX_SECONDS + 0.1 })).toMatchObject({ ok: false, blocker: expect.stringMatching(/at most 8 s/) });
    expect(judgeTake({ duration: 0.2 }).ok).toBe(false);
    expect(judgeTake({ duration: 2, hasAudio: false }).blocker).toMatch(/no sound/);
    expect(judgeTake({ duration: 2, peakDb: -70 }).blocker).toMatch(/silent/);
  });
  it('warns, without refusing, about a long or quiet take', () => {
    expect(judgeTake({ duration: 6 })).toMatchObject({ ok: true, warnings: [expect.stringMatching(/long/)] });
    expect(judgeTake({ duration: 2, peakDb: -30 }).warnings[0]).toMatch(/quiet/);
    expect(judgeTake({ duration: 2, peakDb: -3, loudnessDb: -40 }).warnings[0]).toMatch(/Even out my voice/);
    expect(judgeTake({ duration: 2, peakDb: -3, loudnessDb: -18 })).toEqual({ ok: true, blocker: '', warnings: [] });
    expect(judgeTake({ duration: 2 })).toEqual({ ok: true, blocker: '', warnings: [] }); // sound could not be measured: not a reason to refuse
  });
  it('measures a take with the sound check and says nothing when the browser cannot decode it', async () => {
    const tone = new Float32Array(16000).map((_, i) => 0.4 * Math.sin(i / 8));
    const m = await measureTake(new Blob(['x']), { decode: async () => ({ samples: tone, sampleRate: 16000 }) });
    expect(m.peakDb).toBeGreaterThan(-12);
    expect(await measureTake(new Blob(['x']), { decode: async () => { throw new Error('no'); } })).toBeNull();
    expect(await measureTake(new Blob(['x']), { decode: async () => null })).toBeNull();
    expect(m.seconds).toBeCloseTo(1, 5);
  });
  it('makes a valid silent WAV', async () => {
    const b = silentWav(0.1, 8000);
    const bytes = new Uint8Array(await new Promise((res) => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsArrayBuffer(b); }));
    expect(String.fromCharCode(...bytes.slice(0, 4))).toBe('RIFF');
    expect(String.fromCharCode(...bytes.slice(8, 12))).toBe('WAVE');
    expect(bytes.length).toBe(44 + 800 * 2);
    expect(bytes.slice(44).every((x) => x === 0)).toBe(true);
  });
});

describe('the clip slot', () => {
  it('is the longest clip rounded up to a tenth, and absent when the recording is too short', () => {
    expect(slotSeconds({ a: { duration: 2.41 }, b: { duration: 3.02 } }, 30)).toBe(3.1);
    expect(slotSeconds({ a: { duration: 2.4 } }, 2.6)).toBe(0);
    expect(slotSeconds({}, 30)).toBe(0);
  });
  it('warns when words you say sit inside the slot, and not when the opening pause is long enough', () => {
    expect(slotWarning(3, 1)).toMatch(/first 2\.0 s of what you say is replaced/);
    expect(slotWarning(3, 2.9)).toBeNull();
    expect(slotWarning(3, undefined)).toBeNull();
  });
});

describe('the published project', () => {
  const build = (d, extra = {}) => buildCampaignProject(d, { variants: { c2: { url: 'https://files.test/g-omar.wav', duration: 1.4, text: 'Hi Omar', name: 'Omar' } }, nameSilenceUrl: 'https://files.test/silence.wav', now: 1000, ...extra });
  const camOf = (p) => p.tracks.find((t) => t.name === 'Main Video').items;

  it('is unchanged when no prospect has a clip', () => {
    const d = draftWith([jane, omar]);
    const p = build(d);
    expect(camOf(p)).toHaveLength(1);
    expect(JSON.stringify(p)).not.toMatch(/name-clip|outreach-name-/);
  });

  it('puts each prospect\'s clip in a slot ahead of the shared body, with the body shifted by the slot', () => {
    const d = keep(keep(draftWith([jane, omar]), jane, 2.4), omar, 3.02);
    const p = build(d);
    const [slot, body] = camOf(p);
    expect(slot.aiPerContact.variants).toEqual({ c1: { url: U('c1') }, c2: { url: U('c2') } });
    const T = p.timelineSeconds;
    expect(slot.left).toBe(0);
    expect((slot.width / 100) * T).toBeCloseTo(3.1, 5);
    expect(body.trimIn).toBeCloseTo(3.1, 5);
    expect(body.left).toBeCloseTo(slot.width, 5);
    expect(slot.width + body.width).toBeCloseTo(100 * (30 / T), 5); // the whole recording is still there, nothing added or lost
    expect(slot.src).toBe(body.src);
  });

  it('plays the right clip for the right prospect, and the recording for a prospect without one (same composition the player and the exporter use)', () => {
    const d = keep(draftWith([jane, omar]), jane, 2.4);
    const p = build(d);
    const at = (profile) => timelineToComposition(p, { profile });
    const videoOf = (m) => m.layers.filter((l) => l.kind === 'video').sort((a, b) => a.from - b.from);
    const forJane = videoOf(at({ id: 'c1' }));
    const forOmar = videoOf(at({ id: 'c2' }));
    expect(forJane.map((l) => l.src)).toEqual([U('c1'), 'https://files.test/main.mp4']);
    expect(forOmar.map((l) => l.src)).toEqual(['https://files.test/main.mp4', 'https://files.test/main.mp4']);
    // The join is at the same frame for everybody, so the two videos have the same length.
    expect(forJane[1].from).toBe(forOmar[1].from);
    expect(forJane[1].trimBefore).toBe(forOmar[1].trimBefore);
    expect(at({ id: 'c1' }).durationInFrames).toBe(at({ id: 'c2' }).durationInFrames);
    // The clip plays with its own sound; the AI greeting is silent for Jane and still plays for Omar.
    expect(forJane[0].volume).toBe(1);
    const greet = (m) => m.audio.map((a) => a.src);
    expect(greet(at({ id: 'c1' }))).toEqual(['https://files.test/silence.wav']);
    expect(greet(at({ id: 'c2' }))).toEqual(['https://files.test/g-omar.wav']);
    expect(greet(at({ id: 'c3' }))).toEqual(['https://files.test/hi-there.wav']); // anyone else: the fallback greeting
  });

  it('never uses a stale clip: the prospect hears their AI greeting and sees the shared recording', () => {
    const d = keep(draftWith([jane, omar]), jane);
    d.contacts = [{ ...jane, firstName: 'Janet' }, omar];
    const p = build(d);
    expect(camOf(p)).toHaveLength(1);
    expect(JSON.stringify(p)).not.toContain(U('c1'));
  });

  it('leaves the AI greeting alone if the silent entry is missing, rather than layering it over the clip', () => {
    const d = keep(draftWith([jane]), jane);
    const p = build(d, { nameSilenceUrl: '' });
    expect(camOf(p)).toHaveLength(1);
    const r = spliceNameClips(build(draftWith([jane])).tracks, d, { id: 'x', videoSeconds: 30, T: 30 });
    expect(r.applied).toEqual([]);
  });

  it('is not combined with lip-sync (the two are alternatives)', () => {
    const d = keep(draftWith([jane]), jane);
    d.voice.lipsync = true;
    expect(camOf(build(d))).toHaveLength(1);
    const synced = build(keep(draftWith([jane]), jane), { lipsync: { introUrl: 'https://files.test/intro.mp4', seconds: 3, clips: { c1: 'https://files.test/ls.mp4' } } });
    expect(camOf(synced).map((i) => i.aiPerContact?.kind)).toEqual([undefined, undefined]);
  });

  it('works for a "same audio" campaign (no greeting track) and for a recording too short for the clips', () => {
    const d = keep(draftWith([jane]), jane);
    d.kind = 'same';
    const p = build(d, { variants: {} });
    expect(p.tracks.find((t) => t.name === 'Voiceover')).toBeUndefined();
    expect(camOf(p)).toHaveLength(2);
    const short = keep(draftWith([jane], { video: { url: 'https://files.test/main.mp4', duration: 2 } }), jane, 2.4);
    expect(camOf(build(short))).toHaveLength(1);
  });

  it('can join with the editor\'s own fade, centred where the clip ends (a straight cut by default)', () => {
    const d = keep(draftWith([jane]), jane, 3);
    expect(build(d).tracks.some((t) => t.id.startsWith('track-name-join'))).toBe(false);
    d.nameJoin = 'fade';
    const p = build(d);
    const join = p.tracks.find((t) => t.id.startsWith('track-name-join')).items[0];
    expect(join).toMatchObject({ type: 'overlay-video-transition', addon: { transition: 'fade' } });
    expect(((join.left + join.width / 2) / 100) * p.timelineSeconds).toBeCloseTo(3, 5);
    expect(() => timelineToComposition(p, { profile: { id: 'c1' } })).not.toThrow();
  });

  it('works with a website background (clips go on the camera track, not the website)', () => {
    const d = keep(draftWith([jane]), jane);
    d.background = { ...d.background, mode: 'image', image: 'https://files.test/bg.png' };
    const p = build(d);
    const cam = p.tracks.find((t) => t.name === 'Camera');
    expect(cam.items).toHaveLength(2);
    expect(cam.items[0].aiPerContact.variants.c1.url).toBe(U('c1'));
  });

  it('does not change the input draft or tracks', () => {
    const d = keep(draftWith([jane]), jane);
    const before = JSON.stringify(d);
    build(d);
    expect(JSON.stringify(d)).toBe(before);
  });
});

describe('durations', () => {
  it('are rounded up to a tenth, never down, so a clip is not cut short', () => {
    const d = keep(draftWith([jane]), jane, 3.02);
    expect(d.nameClips.c1.duration).toBe(3.1);
    expect(slotSeconds(usableClips(d), 30)).toBe(3.1);
    expect(keep(draftWith([jane]), jane, 0.7).nameClips.c1.duration).toBe(0.7);
  });
});

describe('probeVideoSeconds', () => {
  const fakeDoc = (make) => ({ createElement: () => make() });
  const urls = { createObjectURL: () => 'blob:x', revokeObjectURL: () => {} };
  it('reads a length the file has, and seeks to the end for a recording that has none yet', async () => {
    const known = { removeAttribute() {}, load() {}, set src(_) { setTimeout(() => { this.duration = 3.07; this.onloadedmetadata(); }); } };
    expect(await probeVideoSeconds(new Blob(['x']), { doc: fakeDoc(() => known), urls })).toBe(3.07);
    const open = { removeAttribute() {}, load() {}, duration: Infinity, currentTime: 0, set src(_) { setTimeout(() => this.onloadedmetadata()); },
      set seek(_) {} };
    Object.defineProperty(open, 'currentTime', { get() { return this._t || 0; }, set(v) { this._t = v; setTimeout(() => { this.duration = 2.64; this.ondurationchange(); }); } });
    expect(await probeVideoSeconds(new Blob(['x']), { doc: fakeDoc(() => open), urls })).toBe(2.64);
  });
  it('gives null (not an error) when the file cannot be read or takes too long', async () => {
    const bad = { removeAttribute() {}, load() {}, set src(_) { setTimeout(() => this.onerror()); } };
    expect(await probeVideoSeconds(new Blob(['x']), { doc: fakeDoc(() => bad), urls })).toBeNull();
    expect(await probeVideoSeconds(new Blob(['x']), { doc: fakeDoc(() => { throw new Error('no dom'); }), urls })).toBeNull();
    const slow = { removeAttribute() {}, load() {}, set src(_) {} };
    expect(await probeVideoSeconds(new Blob(['x']), { doc: fakeDoc(() => slow), urls, timeoutMs: 20 })).toBeNull();
  });
});
