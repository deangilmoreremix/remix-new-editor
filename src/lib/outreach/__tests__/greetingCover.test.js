// VO-09: name card and greeting cover (no lip-sync). Unit level: the clips, their timing, the skip rules and the studio-side preparation.
import { describe, expect, it, beforeEach, vi } from 'vitest';
import {
  defaultGreetingCover, normalizeGreetingCover, greetingCoverActive, greetingCoverTokens, coverWindow, coverProblem, greetingCoverTracks, COVER_NOTE, DISCLOSURE_TEXT,
} from '../../../lib/outreach/greetingCover.js';
import { prepareGreetingCover } from '../../../lib/outreach/greetingCoverRun.js';
import { missingRequired } from '../../../lib/editor/addons/requiredValues.js';
import { timelineToComposition } from '../../../lib/editor/remotion/timelineToComposition.js';
import { defaultDraft, buildCampaignProject, campaignLinks, registerVariableSource } from '../../../lib/outreach/draft.js';
import { preparePublishProject } from '../../../lib/editor/publish/publishClient.js';
import { personalLink } from '../../../lib/editor/personalize/perContact.js';

const ready = (cover) => {
  const d = defaultDraft();
  d.video = { url: 'https://store/rec.webm', duration: 20, hasAudio: true, type: 'both' };
  d.voice = { ...d.voice, mode: 'clone', cloneVoiceId: 'voice_abc123', consent: { at: '2026-11-15T00:00:00Z', userId: 'u1' }, fallbackUrl: 'https://store/g.mp3', fallbackDuration: 1.8 };
  d.cta = { enabled: true, label: 'Book', url: 'https://cal.com/me' };
  d.contacts = [{ id: 'c1', firstName: 'Ann', lastName: '', email: 'ann@acme.example', company: 'Acme', website: 'https://acme.example' }, { id: 'c2', firstName: '', lastName: '', email: 'x@stay.example', company: '', website: '' }];
  if (cover) d.greetingCover = cover;
  return d;
};
const ids = (p) => p.tracks.map((t) => t.id);
const track = (p, id) => p.tracks.find((t) => t.id === id);

describe('settings', () => {
  it('default is nothing: no card, no cover, no caption', () => {
    const c = defaultGreetingCover();
    expect(greetingCoverActive(c)).toBe(false);
    expect(c.mode).toBe('none'); expect(c.nameCard.on).toBe(false); expect(c.disclosure.on).toBe(false);
    expect(greetingCoverTracks(c, 20, { greetingSeconds: 2, videoSeconds: 20 })).toEqual([]);
    expect(greetingCoverTokens(c)).toEqual([]);
  });
  it('replaces bad saved values and drops unknown keys', () => {
    const n = normalizeGreetingCover({ mode: 'lipsync', nameCard: { on: 1, template: 'nope', position: 'x' }, cutaway: { asset: 'face' }, still: { url: 'javascript:alert(1)' }, introEnd: -3, junk: 1 });
    expect(n.mode).toBe('none'); expect(n.nameCard.template).toBe('classic-bar'); expect(n.nameCard.position).toBe('bl'); expect(n.cutaway.asset).toBe('logo');
    expect(n.still).toBe(null); expect(n.introEnd).toBe(null); expect(n.junk).toBeUndefined(); expect(n.nameCard.on).toBe(true);
  });
  it('says what it does, and does not claim lip-sync', () => {
    expect(COVER_NOTE).toBe('Covers the presenter while the personalised greeting plays, so no lip-sync is needed. The greeting is a synthetic voice. The picture cover shows a dark card with the prospect\u2019s approved picture (no name); the name appears only if you switch on the Name card. Nothing here changes your mouth or face.');
    expect(DISCLOSURE_TEXT).toBe('AI-personalized greeting');
  });
});

describe('the window is the real greeting length', () => {
  it('is the longest voiceover, never past the recording or the presenter\'s first words', () => {
    expect(coverWindow({}, { greetingSeconds: 2.4, videoSeconds: 20 })).toBe(2.4);
    expect(coverWindow({}, { greetingSeconds: 30, videoSeconds: 10 })).toBe(10);
    expect(coverWindow({ introEnd: 1.6 }, { greetingSeconds: 2.4, videoSeconds: 20 })).toBe(1.6);
    expect(coverWindow({ introEnd: 0.01 }, { greetingSeconds: 2.4, videoSeconds: 20 })).toBe(0);
    expect(coverWindow({}, { greetingSeconds: 0.3, videoSeconds: 20 })).toBe(0);
  });
  it('is taken from the per-prospect voiceovers when the campaign is built', () => {
    const d = ready({ nameCard: { on: true } });
    const p = buildCampaignProject(d, { variants: { c1: { url: 'https://store/a.mp3', duration: 2.6 }, c2: { url: 'https://store/b.mp3', duration: 1.4 } } });
    const clip = track(p, 'track-greeting-card').items[0];
    expect(clip.left).toBe(0);
    expect((clip.width / 100) * p.timelineSeconds).toBeCloseTo(2.6, 2);
    expect(p.tracks.find((t) => t.id.startsWith('track-voiceover')).items[0].end).toBe(2.6); // card ends where the voiceover track ends
  });
});

describe('name card', () => {
  it('is the editor\'s lower third with the first name, only for a prospect who has one', () => {
    const p = buildCampaignProject(ready({ nameCard: { on: true, company: true, template: 'classic-bar', position: 'tl' } }), {});
    const clip = track(p, 'track-greeting-card').items[0];
    expect(clip.type).toBe('overlay-lower-third');
    expect(clip.addon.name).toBe('{{firstname}}'); expect(clip.addon.title).toBe('{{d company ""}}');
    expect(clip.addon.geometry).toMatchObject({ left: 3, top: 6 });
    expect(clip.requires).toEqual(['firstname']);
  });
  it('a contact with no first name gets no card in the composition (a name is never invented); one with a name does', () => {
    const p = buildCampaignProject(ready({ nameCard: { on: true } }), {});
    const withName = timelineToComposition(p, { profile: { id: 'c1', variables: { firstName: 'Ann' } } });
    const noName = timelineToComposition(p, { profile: { id: 'c2', variables: { firstName: '' } } });
    const cards = (m) => m.layers.filter((l) => l.kind === 'overlay' && l.type === 'overlay-lower-third');
    expect(cards(withName)).toHaveLength(1); expect(cards(withName)[0].options.name).toBe('Ann');
    expect(cards(noName)).toHaveLength(0);
    // the same frames for preview and export: both read the one composition model
    expect(cards(withName)[0].from).toBe(0); expect(cards(withName)[0].durationInFrames).toBe(Math.round(1.8 * 30));
  });
  it('missingRequired: needs a profile (the editor preview keeps the chip) and a usable value', () => {
    const clip = { requires: ['firstname'] };
    expect(missingRequired(clip, null)).toBe(false);
    expect(missingRequired({}, { variables: {} })).toBe(false);
    expect(missingRequired(clip, { variables: {} })).toBe(true);
    expect(missingRequired(clip, { variables: { firstName: '  ' } })).toBe(true);
    expect(missingRequired(clip, { variables: { firstName: 'Ann' } })).toBe(false);
  });
  it('no card on a "same audio" campaign (no greeting, no name)', () => {
    const d = ready({ nameCard: { on: true }, mode: 'freeze' }); d.kind = 'same';
    expect(ids(buildCampaignProject(d, {})).some((i) => /greeting/.test(i))).toBe(false);
  });
});

describe('cover', () => {
  const still = { url: 'https://store/still.jpg', src: 'https://store/rec.webm', at: 0.1 };
  it('freeze: the still of the presenter is held over the camera for the greeting, with a soft edge', () => {
    const p = buildCampaignProject(ready({ mode: 'freeze', still }), {});
    const clip = track(p, 'track-greeting-freeze').items[0];
    expect(clip).toMatchObject({ type: 'image', src: still.url, left: 0, fadeIn: 0.15, fadeOut: 0.25 });
    expect((clip.width / 100) * p.timelineSeconds).toBeCloseTo(1.8, 2);
    expect(clip.keyframes).toBeUndefined();
    expect(ids(p).indexOf('track-greeting-freeze')).toBeGreaterThan(ids(p).indexOf('track-video-' + p.tracks[0].id.split('-').pop()));
  });
  it('freeze: an optional very slow push-in keeps it from looking like a freeze-up', () => {
    const clip = track(buildCampaignProject(ready({ mode: 'freeze', still, drift: true }), {}), 'track-greeting-freeze').items[0];
    expect(clip.keyframes.scale[1].v).toBeLessThanOrEqual(1.03);
  });
  it('freeze without its still, or over a website background, adds nothing (and says why)', () => {
    expect(ids(buildCampaignProject(ready({ mode: 'freeze' }), {})).some((i) => /freeze/.test(i))).toBe(false);
    const site = ready({ mode: 'freeze', still }); site.background = { ...site.background, mode: 'image', image: 'https://store/bg.jpg' };
    expect(coverProblem(site.greetingCover, { website: true, greetingSeconds: 1.8, videoSeconds: 20 })).toMatch(/website background/);
    expect(coverProblem({ mode: 'freeze' }, { greetingSeconds: 1.8, videoSeconds: 20 })).toMatch(/still of the presenter/);
  });
  it('cutaway: a plate and the prospect\'s own approved picture; the voiceover track is untouched', () => {
    const d = ready({ mode: 'cutaway', cutaway: { asset: 'product' } });
    const p = buildCampaignProject(d, {});
    const [plate, pic] = track(p, 'track-greeting-cutaway').items;
    expect(plate.src).toMatch(/^data:image\/svg\+xml;base64,/); expect(pic.src).toBe('{{productImageUrl}}'); expect(pic.fit).toBe('contain');
    expect(p.tracks.some((t) => t.type === 'audio' && t.items[0].role === 'voiceover')).toBe(true);
    // each prospect's link carries only the picture they have; the other gets the plate
    registerVariableSource(null);
    const links = campaignLinks(d, 'https://x.example/watch/1', personalLink, {});
    expect(greetingCoverTokens(d.greetingCover)).toEqual(['productImageUrl']);
    expect(links).toHaveLength(2);
    const m = timelineToComposition(p, { profile: { id: 'c2', variables: {} } });
    expect(m.layers.filter((l) => l.kind === 'image' && l.id === 'greeting-cutaway')).toHaveLength(0); // no picture: no clip...
    expect(m.layers.filter((l) => l.kind === 'image' && l.id === 'greeting-cutaway-plate')).toHaveLength(1); // ...but the plate still covers the mouth
    const m2 = timelineToComposition(p, { profile: { id: 'c1', variables: { productImageUrl: 'https://acme.example/p.png' } } });
    expect(m2.layers.find((l) => l.id === 'greeting-cutaway').src).toBe('https://acme.example/p.png');
  });
  it('lip-sync on: the mouth already matches, so the cover is not added (the card still is)', () => {
    const d = ready({ mode: 'freeze', still, nameCard: { on: true } });
    const p = buildCampaignProject(d, { lipsync: { introUrl: 'https://store/intro.mp4', clips: { c1: 'https://store/c1.mp4' }, seconds: 2 } });
    expect(ids(p)).not.toContain('track-greeting-freeze'); expect(ids(p)).toContain('track-greeting-card');
    expect(coverProblem({ mode: 'freeze', still }, { synced: true, greetingSeconds: 2, videoSeconds: 20 })).toMatch(/Lip-sync is on/);
  });
  it('stops when the presenter starts talking, and warns', () => {
    const d = { mode: 'cutaway', introEnd: 1.2 };
    expect(coverProblem(d, { greetingSeconds: 2.4, videoSeconds: 20 })).toMatch(/stops when you start/);
    const t = greetingCoverTracks(d, 20, { greetingSeconds: 2.4, videoSeconds: 20 });
    expect((t[0].items[0].width / 100) * 20).toBeCloseTo(1.2, 2);
  });
});

describe('Video Page hand-off', () => {
  it('the published project keeps the card, the cover and the skip rule, and the plate is not mistaken for a local file', () => {
    const d = ready({ nameCard: { on: true, company: true }, mode: 'cutaway', disclosure: { on: true } });
    const pub = preparePublishProject(buildCampaignProject(d, {}));
    const card = pub.tracks.find((t) => t.id === 'track-greeting-card').items;
    expect(card.map((i) => i.id)).toEqual(['greeting-name-card', 'greeting-disclosure']);
    expect(card[0].requires).toEqual(['firstname']);
    expect(pub.tracks.find((t) => t.id === 'track-greeting-cutaway').items.map((i) => i.id)).toEqual(['greeting-cutaway-plate', 'greeting-cutaway']);
    const f = preparePublishProject(buildCampaignProject(ready({ mode: 'freeze', drift: true, still: { url: 'https://store/still.jpg', src: 'https://store/rec.webm' } }), {}));
    expect(f.tracks.find((t) => t.id === 'track-greeting-freeze').items[0].keyframes.scale).toHaveLength(2);
  });
});

describe('disclosure caption', () => {
  it('is off by default and, when on, is the editor\'s plain text overlay for the greeting window', () => {
    expect(ids(buildCampaignProject(ready({ nameCard: { on: true } }), {})) ).not.toContain('track-greeting-freeze');
    const items = track(buildCampaignProject(ready({ nameCard: { on: true } }), {}), 'track-greeting-card').items;
    expect(items.some((i) => i.type === 'overlay-text')).toBe(false);
    const on = track(buildCampaignProject(ready({ disclosure: { on: true } }), {}), 'track-greeting-card').items[0];
    expect(on.type).toBe('overlay-text'); expect(on.addon.text).toBe('AI-personalized greeting'); expect(on.requires).toBeUndefined();
  });
});

describe('nothing chosen: the campaign is built exactly as before', () => {
  beforeEach(() => registerVariableSource(null));
  it('same tracks with no setting, the default setting, or "none"', () => {
    const base = buildCampaignProject(ready(), { now: 1 });
    expect(buildCampaignProject(ready(defaultGreetingCover()), { now: 1 })).toEqual(base);
    expect(buildCampaignProject(ready({ mode: 'none' }), { now: 1 })).toEqual(base);
    expect(base.tracks.some((t) => /greeting-(card|freeze|cutaway)/.test(t.id))).toBe(false);
  });
});

describe('preparation in the studio (still and first words)', () => {
  const deps = (over = {}) => ({ detectSilences: vi.fn(async () => [{ start: 0, end: 2.2 }]), speechStart: (s) => (s[0]?.start <= 0.15 ? s[0].end : 0), grabFrames: vi.fn(async () => [{ toBlob: (cb) => cb(new Blob(['j'], { type: 'image/jpeg' })) }]), ...over });
  it('does nothing when nothing is chosen', async () => {
    const d = ready(); const up = vi.fn(); const dp = deps();
    const out = await prepareGreetingCover({ draft: d, upload: up, deps: dp });
    expect(up).not.toHaveBeenCalled(); expect(dp.grabFrames).not.toHaveBeenCalled(); expect(out.mode).toBe('none');
  });
  it('makes the still once, uploads it, measures the first words, and reuses the still for the same recording', async () => {
    const d = ready({ mode: 'freeze' }); const up = vi.fn(async () => 'https://store/still.jpg'); const dp = deps();
    const out = await prepareGreetingCover({ draft: d, upload: up, deps: dp });
    expect(up).toHaveBeenCalledTimes(1); expect(out.still).toMatchObject({ url: 'https://store/still.jpg', src: 'https://store/rec.webm' }); expect(out.introEnd).toBe(2.2);
    d.greetingCover = out;
    await prepareGreetingCover({ draft: d, upload: up, deps: dp });
    expect(up).toHaveBeenCalledTimes(1);
    d.video = { ...d.video, url: 'https://store/other.webm' };
    await prepareGreetingCover({ draft: d, upload: up, deps: dp });
    expect(up).toHaveBeenCalledTimes(2);
  });
  it('a presenter who talks straight away leaves no pause to cover; no audio just leaves the window at the greeting length', async () => {
    const d = ready({ mode: 'cutaway' });
    expect((await prepareGreetingCover({ draft: d, upload: vi.fn(), deps: deps({ detectSilences: async () => [] }) })).introEnd).toBe(0.01);
    expect((await prepareGreetingCover({ draft: d, upload: vi.fn(), deps: deps({ detectSilences: async () => { throw new Error('no audio'); } }) })).introEnd).toBe(null);
  });
  it('a still that cannot be saved is an error, not a video with the mouth uncovered', async () => {
    await expect(prepareGreetingCover({ draft: ready({ mode: 'freeze' }), upload: async () => 'blob:abc', deps: deps() })).rejects.toThrow(/could not be saved/);
  });
});
