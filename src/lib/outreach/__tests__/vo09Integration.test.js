// @vitest-environment jsdom
// VO-09 integration (A name card + greeting cover, B record the name yourself, C greeting-vs-mouth check) merged into one flow.
// Synthetic data only: no real face, no real voice. The browser proof is in docs/video-outreach/evidence/vo-09-integration.md.
import { describe, expect, it, vi } from 'vitest';
import { defaultDraft, buildCampaignProject } from '../../../lib/outreach/draft.js';
import { preparePublishProject } from '../../../lib/editor/publish/publishClient.js';
import { timelineToComposition } from '../../../lib/editor/remotion/timelineToComposition.js';
import { withClip, queueRows, usableClips } from '../../../lib/outreach/nameClips.js';
import { draftGreetings } from '../../../lib/outreach/mouthGreetings.js';
import { bestStillTime } from '../../../lib/outreach/greetingCoverRun.js';
import { fakeVision, fakeGrabber } from './_vo09Fakes.js';
import { scanMouthWindow } from '../../../lib/recorder/mouthScan.js';
import { createEyeCheck } from '../../../components/outreach/EyeContactReport.js';
import { buildAdviceOptions, speechEnvelope } from '../../../lib/outreach/mouthCheck.js';
import { createGreetingCoverPanel } from '../../../components/outreach/GreetingCoverPanel.js';
import { createNameClipPanel } from '../../../components/outreach/NameClipPanel.js';

const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
const button = (label) => { const b = el('button', '', label); b.type = 'button'; return b; };
const SILENCE = 'https://store/silence.wav';
const ann = { id: 'c1', firstName: 'Ann', company: 'Acme', email: 'a@x.example' };
const bo = { id: 'c2', firstName: 'Bo', company: 'Beta', email: 'b@x.example' };
const noName = { id: 'c3', firstName: '', email: 'c@x.example' };
const V = { c2: { url: 'https://store/b.mp3', duration: 2.4 }, c3: { url: 'https://store/c.mp3', duration: 1.6 } }; // c1 is not voiced: their clip plays
const STILL = { url: 'https://store/still.jpg', src: 'https://store/rec.webm', at: 0.6 };

function campaign(over = {}) {
  const d = defaultDraft();
  d.video = { url: 'https://store/rec.webm', duration: 20, hasAudio: true, type: 'both' };
  d.voice = { ...d.voice, mode: 'clone', cloneVoiceId: 'voice_abc123', consent: { at: '2026-11-15T00:00:00Z', userId: 'u1' }, fallbackUrl: 'https://store/g.mp3', fallbackDuration: 1.8 };
  d.cta = { enabled: true, label: 'Book', url: 'https://cal.com/me' };
  d.contacts = [ann, bo, noName];
  d.greetingCover = { nameCard: { on: true }, mode: 'freeze', disclosure: { on: true }, still: STILL };
  d.nameClips = withClip({}, ann, { url: 'https://store/name-c1.webm', duration: 2.2 });
  Object.assign(d, over);
  return d;
}
const build = (d, o = {}) => buildCampaignProject(d, { variants: V, nameSilenceUrl: SILENCE, now: 1000, ...o });
const layer = (project, id, profile) => timelineToComposition(project, { profile }).layers.find((l) => l.id === id);
const prof = (c) => ({ id: c.id, variables: { firstName: c.firstName, company: c.company } });
const secs = (l) => l.durationInFrames / 30;

describe('a. a prospect with their own recorded clip (B) versus the cover and card (A)', () => {
  const p = build(campaign());
  it('gets NO held still and NO "AI-personalized" caption: the voice is real', () => {
    expect(layer(p, 'greeting-freeze', prof(ann))).toBeUndefined();
    expect(layer(p, 'greeting-disclosure', prof(ann))).toBeUndefined();
  });
  it('still gets the name card (deliberate: it follows its own toggle), for as long as their clip plays', () => {
    expect(secs(layer(p, 'greeting-name-card', prof(ann)))).toBeCloseTo(2.2, 1);
  });
  it('the card goes when the card is off, with the clip prospect still without cover', () => {
    const q = build(campaign({ greetingCover: { nameCard: { on: false }, mode: 'freeze', disclosure: { on: true }, still: STILL } }));
    expect(layer(q, 'greeting-name-card', prof(ann))).toBeUndefined();
    expect(layer(q, 'greeting-freeze', prof(ann))).toBeUndefined();
  });
  it('an ordinary prospect has card, held still and caption for exactly their own greeting length', () => {
    expect(secs(layer(p, 'greeting-freeze', prof(bo)))).toBeCloseTo(2.4, 1);
    expect(secs(layer(p, 'greeting-name-card', prof(bo)))).toBeCloseTo(2.4, 1);
    expect(layer(p, 'greeting-disclosure', prof(bo))).toBeTruthy();
  });
  it('a prospect with no first name has no card (and no invented name)', () => {
    expect(layer(p, 'greeting-name-card', prof(noName))).toBeUndefined();
  });
  it('without the fix a clip prospect would have been covered by the fallback window: the only reason they are not is the clip ends', () => {
    const cover = p.tracks.find((t) => t.id === 'track-greeting-freeze').items[0];
    expect(cover.endByContact.c1).toBe(0); // their end is the start: nothing is drawn
  });
  it('a greeting under 0.5 s gets no cover or card from A on its own', () => {
    const d = campaign({ nameClips: {} }); d.contacts[2] = { ...noName, firstName: 'Cy' };
    const q = build(d, { variants: { ...V, c3: { url: 'https://store/c.mp3', duration: 0.1 } } });
    expect(layer(q, 'greeting-freeze', prof({ id: 'c3', firstName: 'Cy' }))).toBeUndefined();
    expect(layer(q, 'greeting-name-card', prof({ id: 'c3', firstName: 'Cy' }))).toBeUndefined();
  });
  it('the clip prospect hears their clip, not the AI greeting (silent entry), and sees their clip first', () => {
    const voice = p.tracks.find((t) => t.id.startsWith('track-voiceover')).items[0];
    expect(voice.tts.variants.c1).toMatchObject({ url: SILENCE, duration: 0.1, nameClip: true });
    const vids = timelineToComposition(p, { profile: prof(ann) }).layers.filter((l) => l.kind === 'video').sort((a, b) => a.from - b.from);
    expect(vids[0].src).toBe('https://store/name-c1.webm');
  });
});

describe('b. lip-sync on: the cover steps aside, the card stays, name clips are refused; nothing contradicts', () => {
  const lip = { introUrl: 'https://store/intro.mp4', seconds: 2, clips: { c1: 'https://store/l1.mp4', c2: 'https://store/l2.mp4' } };
  it('with a synced intro: no held still or caption, card stays, no clip slot', () => {
    const d = campaign(); d.voice = { ...d.voice, lipsync: true };
    const p = build(d, { lipsync: lip });
    expect(p.tracks.some((t) => t.id === 'track-greeting-freeze')).toBe(false);
    expect(layer(p, 'greeting-name-card', prof(bo))).toBeTruthy();
    expect(JSON.stringify(p)).not.toMatch(/name-clip|outreach-name-/);
    expect(layer(p, 'greeting-name-card', prof(ann))).toBeTruthy(); // card follows its toggle for everyone with a name
  });
  it('lip-sync switched on but no intro made yet: still no cover and no clip slot (the panels say the same)', () => {
    const d = campaign(); d.voice = { ...d.voice, lipsync: true };
    const p = build(d);
    expect(p.tracks.some((t) => t.id === 'track-greeting-freeze')).toBe(false);
    expect(JSON.stringify(p)).not.toMatch(/name-clip|outreach-name-/);
  });
  it('the panels say so', () => {
    const d = campaign(); d.voice = { ...d.voice, lipsync: true };
    const ui = { el, button, toggle: (on, fn) => { const b = button('t'); b.setAttribute('role', 'switch'); b.onclick = () => fn(!on); return b; } };
    const cover = createGreetingCoverPanel({ getDraft: () => d, persist() {}, rerender() {}, ui }).render();
    expect(cover.textContent).toMatch(/Lip-sync is on, so the mouth is already matched: the cover is not used/);
    const clips = createNameClipPanel({ getDraft: () => d, persist() {}, rerender() {}, ui: { el, button }, openRecorder: vi.fn(), upload: vi.fn() }).render();
    expect(clips.textContent).toMatch(/while lip-sync is on, name clips are not used/);
  });
});

describe('c. the mouth check: clip prospects are not checked', () => {
  it('draftGreetings leaves them out and counts them as skipped (not ok, not risky, not under the fallback)', () => {
    const d = campaign({ voiceCache: {} });
    const lookup = (draft, line) => ({ 'Hi Bo': { url: 'https://store/b.mp3', duration: 2.4 } }[line] || null);
    const out = draftGreetings(d, { contactProfile: (c) => c, resolve: (t, c) => (c.firstName ? `Hi ${c.firstName}` : null), lookup });
    expect(out.skipped).toBe(1);
    expect(out.groups.flatMap((g) => g.ids)).toEqual(['c2', 'c3']); // Ann (c1) is in no group; c3 (no name) hears the fallback
    expect(out.total).toBe(3);
  });
  it('with lip-sync on nothing is skipped (clips are not used)', () => {
    const d = campaign(); d.voice = { ...d.voice, lipsync: true };
    expect(draftGreetings(d, { contactProfile: (c) => c, resolve: () => null, lookup: () => null }).skipped).toBe(0);
  });
  it('the summary says how many were not checked, and an all-clips campaign says why nothing was compared', async () => {
    document.body.innerHTML = '';
    const SR = 8000;
    const audio = speechEnvelope(Float32Array.from({ length: 3 * SR }, (_, i) => (Math.floor((i / SR) * 8) % 2 === 0 ? 0.3 : 0.01)), SR);
    const still = Array.from({ length: 30 }, (_, i) => ({ t: (i + 0.5) / 10, mouth: { jawOpen: 0.01, mouthClose: 0, mouthFunnel: 0, mouthPucker: 0 } }));
    const set = (skipped, groups) => ({ groups, distinct: groups.length, total: groups.reduce((n, g) => n + g.ids.length, 0) + skipped, unchecked: 0, skipped, notChecked: 0, capped: false });
    let current = set(2, [{ url: 'g.wav', seconds: 3, ids: ['c2', 'c3'], names: ['Bo', 'Cy'] }]);
    const rerender = () => document.body.replaceChildren(ec.render());
    const ec = createEyeCheck({ el, button, getUrl: () => 'blob:a', getDuration: () => 30, scan: vi.fn(), ask: vi.fn(async () => true), rerender, seek: () => true, storage: { getItem: () => '1', setItem() {} },
      mouth: { getGreeting: () => null, hasGreetings: () => true, getGreetings: async () => current, getVideoSeconds: () => 30, scan: async () => ({ frames: still }), loadGreeting: async () => audio } });
    rerender();
    document.querySelector('[data-mouth-check-run]').click();
    await vi.waitFor(() => expect(ec.mouth.state()?.state).toBe('done'));
    const t = document.querySelector('[data-outreach-mouth-check]').textContent;
    expect(document.querySelector('[data-mouth-summary]').textContent).toMatch(/Looks fine for all/);
    expect(document.querySelector('[data-mouth-summary]').textContent).toMatch(/2 more prospects were not checked \(their own recorded name clip plays\)/);
    expect(t).toMatch(/2 prospects were not checked: a name clip you recorded plays for each/);
    // every prospect has a clip: nothing to compare, said plainly
    current = set(2, []);
    document.querySelector('[data-mouth-check-run]').click();
    await vi.waitFor(() => expect(ec.mouth.state()?.state).toBe('error'));
    expect(ec.mouth.state().message).toMatch(/all 2 prospects with a recorded name clip hear your own voice/);
  });
});

describe('d. one face-model consent for the still scan (A), the mouth scan (C) and the eye check; the model is released each time', () => {
  it('asks once in a session; the second scan on the same storage does not ask; each holds the one shared face task and releases it', async () => {
    const mem = {}; const storage = { getItem: (k) => mem[k] ?? null, setItem: (k, v) => { mem[k] = String(v); } };
    const vision = fakeVision({ read: () => [] }); const g = fakeGrabber();
    const ask = vi.fn(async () => true);
    await bestStillTime('u', { duration: 10, ask, storage, deps: { vision, grabber: g.grabber } });
    expect(ask).toHaveBeenCalledTimes(1);
    expect(mem['outreach-vision-consent:face']).toBe('1'); // the key the eye-contact check already uses
    // the mouth section reads the same key
    document.body.innerHTML = '';
    const SR = 8000;
    const audio = speechEnvelope(Float32Array.from({ length: 3 * SR }, () => 0.1), SR);
    const rerender = () => document.body.replaceChildren(ec.render());
    const ec = createEyeCheck({ el, button, getUrl: () => 'blob:a', getDuration: () => 30, scan: vi.fn(), ask, rerender, seek: () => true, storage,
      mouth: { getGreeting: () => ({ url: 'g.wav', seconds: 3 }), getVideoSeconds: () => 30, scan: (u, o) => scanMouthWindow(u, { ...o, vision, grabber: g.grabber }), loadGreeting: async () => audio } });
    rerender();
    document.querySelector('[data-mouth-check-run]').click();
    await vi.waitFor(() => expect(ec.mouth.state()?.state).toBe('done'));
    expect(ask).toHaveBeenCalledTimes(1); // no second prompt
    expect(vision.hold).toHaveBeenCalledTimes(2); expect(vision.hold.mock.calls.every((c) => c[0] === 'face' && c[1] === 'IMAGE')).toBe(true); // one task kind, never a second instance
    expect(vision.release).toHaveBeenCalledTimes(2); expect(g.close).toHaveBeenCalledTimes(2);
    // and the still scan after the mouth scan does not ask either
    await bestStillTime('u', { duration: 10, ask, storage, deps: { vision, grabber: g.grabber } });
    expect(ask).toHaveBeenCalledTimes(1); expect(vision.release).toHaveBeenCalledTimes(3);
  });
});

describe('e. one deterministic track order; preview, export and the Video Page get the same project', () => {
  const extra = (T) => [{ id: 'track-extra', type: 'video', name: 'Personal text', muted: false, solo: false, items: [{ id: 'x1', type: 'text', left: 0, width: (2 / T) * 100 }] }];
  it('base tracks, name-clip splice (inside the camera track), join, cover, name card, personal additions', () => {
    const d = campaign({ nameJoin: 'fade' });
    const p = build(d, { extraTracks: extra });
    expect(p.tracks.map((t) => t.id)).toEqual([
      expect.stringMatching(/^track-video-/), expect.stringMatching(/^track-voiceover-/), expect.stringMatching(/^track-name-join-/),
      'track-greeting-freeze', 'track-greeting-card', 'track-extra',
    ]);
    expect(JSON.stringify(build(d, { extraTracks: extra }))).toBe(JSON.stringify(p)); // same input, same project, byte for byte
  });
  it('the camera track carries the clip slot then the body; the project the Video Page publishes keeps order and every cover and clip detail', () => {
    const p = build(campaign(), { extraTracks: extra });
    const pub = preparePublishProject(p, { title: p.title });
    expect(pub.tracks.map((t) => t.id)).toEqual(p.tracks.map((t) => t.id));
    const camera = pub.tracks[0].items.map((i) => i.id);
    expect(camera).toEqual([expect.stringMatching(/^outreach-name-/), expect.stringMatching(/^outreach-video-/)]);
    const cover = pub.tracks.find((t) => t.id === 'track-greeting-freeze').items[0];
    expect(cover.endByContact).toEqual({ c1: 0, c2: 2.4, c3: 1.6 });
    // the composition for each prospect, from the published project, equals the one from the built project (preview, exporter and player all read it)
    for (const c of [ann, bo, noName]) {
      const a = timelineToComposition(p, { profile: prof(c) }); const b = timelineToComposition(pub, { profile: prof(c) });
      expect(b.layers.map((l) => [l.id, l.from, l.durationInFrames])).toEqual(a.layers.map((l) => [l.id, l.from, l.durationInFrames]));
    }
  });
});

describe('f. one Generate covers the clips and the cover; what says "not in the video yet"', () => {
  it('a new clip is not in the video until the next publish; the cover settings are in step with the same build', () => {
    const d = campaign({ nameClipsPublished: {} });
    d.campaign = { id: 'cmp1' };
    expect(queueRows(d).find((r) => r.contactId === 'c1').inVideo).toBe(false);
    const built = build(d); // what Generate builds: the clip AND the cover from the one draft
    expect(built.tracks.some((t) => t.id === 'track-greeting-freeze')).toBe(true);
    expect(JSON.stringify(built)).toMatch(/outreach-name-/);
    d.nameClipsPublished = Object.fromEntries(Object.entries(usableClips(d)).map(([id, c]) => [id, c.url])); // what generateCampaign records after publishing
    expect(queueRows(d).find((r) => r.contactId === 'c1').inVideo).toBe(true);
  });
  it('only the clip changed: the campaign stays, the clip says publish again; only the cover changed: the campaign is reset so Generate runs again', () => {
    const d = campaign({ nameClipsPublished: {} }); d.campaign = { id: 'cmp1' };
    d.nameClipsPublished = { c1: usableClips(d).c1.url };
    d.nameClips = withClip(d.nameClips, ann, { url: 'https://store/name-c1-b.webm', duration: 2.0 });
    expect(queueRows(d)[0].inVideo).toBe(false); expect(d.campaign.id).toBe('cmp1');
    d.nameClipsPublished = { c1: usableClips(d).c1.url };
    expect(queueRows(d)[0].inVideo).toBe(true);
    const ui = { el, toggle: (on, fn) => { const b = button('t'); b.onclick = () => fn(!on); return b; } };
    const panel = createGreetingCoverPanel({ getDraft: () => d, persist() {}, rerender() {}, ui });
    panel.enableNameCard(); // already on: nothing changes
    expect(d.campaign).toEqual({ id: 'cmp1' });
    panel.chooseCover(); // freeze already: nothing changes
    expect(d.campaign).toEqual({ id: 'cmp1' });
    d.greetingCover = { ...d.greetingCover, nameCard: { on: false } };
    panel.enableNameCard();
    expect(d.campaign).toBe(null);
    expect(queueRows(d)[0].inVideo).toBe(true); // the clip itself is still the published one
  });
});

describe('advice buttons: the panels\' public actions', () => {
  const ui = { el, toggle: (on, fn) => { const b = button('t'); b.onclick = () => fn(!on); return b; } };
  it('name card on; cover = hold a still, or their picture on a website background', () => {
    const d = campaign({ greetingCover: undefined });
    const panel = createGreetingCoverPanel({ getDraft: () => d, persist: vi.fn(), rerender: vi.fn(), ui });
    panel.enableNameCard();
    expect(d.greetingCover.nameCard.on).toBe(true);
    expect(panel.chooseCover()).toBe('freeze'); expect(d.greetingCover.mode).toBe('freeze');
    d.background = { ...d.background, mode: 'website' };
    const web = createGreetingCoverPanel({ getDraft: () => d, persist: vi.fn(), rerender: vi.fn(), ui });
    expect(web.chooseCover()).toBe('cutaway'); expect(d.greetingCover.mode).toBe('cutaway');
  });
  it('rerecord: marks the affected prospects in the queue', () => {
    const d = campaign();
    let root; const rerender = () => { root = panel.render(); };
    const panel = createNameClipPanel({ getDraft: () => d, persist() {}, rerender, ui: { el, button }, openRecorder: vi.fn(), upload: vi.fn() });
    panel.highlight(['c2']); 
    expect([...root.querySelectorAll('[data-name-clip-affected]')].map((n) => n.getAttribute('data-name-clip-row'))).toEqual(['c2']);
    panel.highlight([]);
    expect(root.querySelectorAll('[data-name-clip-affected]')).toHaveLength(0);
  });
  it('the paid lip-sync never gets a handler through the contract', () => {
    const f = vi.fn();
    expect(Object.keys(buildAdviceOptions({ 'name-card': f, cover: f, 'rerecord-name': f, 'paid-lipsync': f })).sort()).toEqual(['cover', 'name-card', 'rerecord-name']);
  });
});
