// VO-09 repair D: the presenter's camera bubble must not show over the greeting cutaway. With a website (or any) background the camera is the
// 2nd Multi-Cam track, which applyMultiCam draws above every other picture; the cutaway is marked `aboveCamera` so it is drawn above it, for the
// whole window of each prospect, and the bubble is back afterwards. Preview, export and the published player all read timelineToComposition, so
// these assertions on its layer list are the same ones all three draw. Unit level, synthetic data only (no pixels are rendered here).
import { describe, expect, it } from 'vitest';
import { defaultDraft, buildCampaignProject } from '../draft.js';
import { timelineToComposition } from '../../editor/remotion/timelineToComposition.js';
import { applyMultiCam } from '../../editor/multiCam.js';
import { withClip } from '../nameClips.js';

const SILENCE = 'https://store/silence.wav';
const ann = { id: 'c1', firstName: 'Ann', company: 'Acme', email: 'a@x.example' };
const bo = { id: 'c2', firstName: 'Bo', company: 'Beta', email: 'b@x.example' };
const V = { c1: { url: 'https://store/a.mp3', duration: 2.4 }, c2: { url: 'https://store/b.mp3', duration: 1.8 } };

function campaign({ website = false, mode = 'cutaway', nameCard = false, clips = false, asset = 'logo' } = {}) {
  const d = defaultDraft();
  d.video = { url: 'https://store/rec.webm', duration: 20, hasAudio: true, type: 'both' };
  d.voice = { ...d.voice, mode: 'clone', cloneVoiceId: 'voice_abc123', consent: { at: '2026-11-15T00:00:00Z', userId: 'u1' }, fallbackUrl: 'https://store/g.mp3', fallbackDuration: 1.8 };
  d.cta = { enabled: true, label: 'Book', url: 'https://cal.com/me' };
  d.contacts = [ann, bo];
  if (website) d.background = { ...d.background, mode: 'image', image: 'https://store/bg.jpg' };
  d.greetingCover = { mode, cutaway: { asset }, nameCard: { on: nameCard }, ...(mode === 'freeze' ? { still: { url: 'https://store/still.jpg', src: 'https://store/rec.webm', at: 0.5 } } : {}) };
  if (clips) d.nameClips = withClip({}, ann, { url: 'https://store/name-c1.webm', duration: 2.2 });
  return d;
}
const build = (d) => buildCampaignProject(d, { variants: V, nameSilenceUrl: SILENCE, now: 1000 });
const prof = (c, vars = {}) => ({ id: c.id, variables: { firstName: c.firstName, company: c.company, ...vars } });
const comp = (p, c, vars) => timelineToComposition(p, { profile: prof(c, vars) });
const idx = (cmp, id) => cmp.layers.findIndex((l) => l.id === id);
const camId = (p) => p.tracks.find((t) => t.id.startsWith('track-cam-')).items.find((i) => i.id.startsWith('outreach-video-')).id;
const sec = (l) => l.durationInFrames / 30;
const LOGO = { logoUrl: 'https://store/logo-ann.png' };

describe('website background: the camera bubble is covered for the whole cutaway window', () => {
  const p = build(campaign({ website: true }));
  const c = comp(p, ann, LOGO);

  it('the camera is the second Multi-Cam track and is drawn above the background, as before', () => {
    expect(p.multiCam.secondTrackId).toMatch(/^track-cam-/);
    const cam = c.layers.find((l) => l.camera === 'second');
    expect(cam).toBeTruthy();
    expect(cam.box).toBeTruthy(); // the bubble
  });

  it('the cutaway plate and picture are drawn ABOVE the camera layer (they hide the bubble)', () => {
    const cam = idx(c, camId(p));
    expect(cam).toBeGreaterThan(-1);
    expect(idx(c, 'greeting-cutaway-plate')).toBeGreaterThan(cam);
    expect(idx(c, 'greeting-cutaway')).toBeGreaterThan(idx(c, 'greeting-cutaway-plate'));
  });

  it('the plate is opaque from its first to its last frame (no fade the bubble could show through); only the picture fades', () => {
    const plate = c.layers.find((l) => l.id === 'greeting-cutaway-plate');
    const pic = c.layers.find((l) => l.id === 'greeting-cutaway');
    expect(plate.fadeIn).toBeUndefined(); expect(plate.fadeOut).toBeUndefined();
    expect(pic.fadeIn).toBeGreaterThan(0);
    expect(plate.from).toBe(0);
    expect(sec(plate)).toBeCloseTo(2.4, 1); // Ann's own greeting length
  });

  it('the window of each prospect is their own greeting; the camera layer spans the whole video, so it is back as soon as the cover ends', () => {
    const cam = c.layers.find((l) => l.id === camId(p));
    expect(cam.from).toBe(0);
    expect(sec(cam)).toBeCloseTo(20, 1);
    const bobPlate = comp(p, bo).layers.find((l) => l.id === 'greeting-cutaway-plate');
    expect(sec(bobPlate)).toBeCloseTo(1.8, 1);
    expect(bobPlate.from + bobPlate.durationInFrames).toBeLessThan(cam.from + cam.durationInFrames);
  });

  it('a prospect WITHOUT an approved picture still has the opaque plate over the bubble (no picture clip is drawn)', () => {
    const noPic = comp(p, bo); // no logoUrl in their profile
    expect(noPic.layers.find((l) => l.id === 'greeting-cutaway')).toBeUndefined();
    expect(idx(noPic, 'greeting-cutaway-plate')).toBeGreaterThan(idx(noPic, camId(p)));
  });

  it('the name card (an overlay) stays above the cover, on or off; the cover does not depend on it', () => {
    const withCard = build(campaign({ website: true, nameCard: true }));
    const cc = comp(withCard, ann, LOGO);
    expect(idx(cc, 'greeting-name-card')).toBeGreaterThan(idx(cc, 'greeting-cutaway'));
    expect(idx(cc, 'greeting-cutaway-plate')).toBeGreaterThan(idx(cc, camId(withCard)));
    const noCard = comp(p, ann, LOGO);
    expect(idx(noCard, 'greeting-name-card')).toBe(-1);
    expect(idx(noCard, 'greeting-cutaway-plate')).toBeGreaterThan(idx(noCard, camId(p)));
  });

  it('a prospect whose own recorded clip plays gets no cutaway at all: their own clip is what the camera shows', () => {
    const q = build(campaign({ website: true, clips: true }));
    const cc = comp(q, ann, LOGO);
    expect(cc.layers.find((l) => l.id === 'greeting-cutaway-plate')).toBeUndefined();
    const other = comp(q, bo);
    expect(idx(other, 'greeting-cutaway-plate')).toBeGreaterThan(other.layers.findIndex((l) => l.camera === 'second'));
  });

  it('REGRESSION: without the marker the camera would be drawn above the cutaway (the review finding)', () => {
    const layers = [
      { id: 'bg', kind: 'image', trackId: 'bg' }, { id: 'cam', kind: 'video', trackId: 'cam' }, { id: 'plate', kind: 'image', trackId: 'cover' },
    ];
    const tracks = [{ id: 'bg', type: 'video' }, { id: 'cam', type: 'video' }, { id: 'cover', type: 'video' }];
    const mc = { mode: 'pip', mainTrackId: 'bg', secondTrackId: 'cam' };
    expect(applyMultiCam(layers, tracks, mc).map((l) => l.id)).toEqual(['bg', 'plate', 'cam']);
    expect(applyMultiCam(layers.map((l) => (l.id === 'plate' ? { ...l, aboveCamera: true } : l)), tracks, mc).map((l) => l.id)).toEqual(['bg', 'cam', 'plate']);
  });
});

describe('camera-only (no background) and screen+camera recordings', () => {
  // The shared recording is ONE video (camera only, or the recorder's screen+camera picture with the camera bubble burned into it), so the
  // cover is a full-frame picture above that single layer: everything in the recording, bubble included, is covered.
  for (const mode of ['cutaway', 'freeze']) {
    it(`${mode}: the cover is drawn above the recording for the greeting window and ends before the recording does`, () => {
      const p = build(campaign({ mode }));
      expect(p.multiCam).toBeUndefined();
      const c = comp(p, ann, LOGO);
      const rec = c.layers.find((l) => l.id === `outreach-video-${p.tracks[0].items[0].id.split('outreach-video-')[1]}`);
      expect(rec).toBeTruthy();
      const coverId = mode === 'cutaway' ? 'greeting-cutaway-plate' : 'greeting-freeze';
      expect(idx(c, coverId)).toBeGreaterThan(idx(c, rec.id));
      const cover = c.layers.find((l) => l.id === coverId);
      expect(cover.from).toBe(0);
      expect(cover.from + cover.durationInFrames).toBeLessThan(rec.from + rec.durationInFrames);
    });
  }

  it('name card on and off does not change the cover', () => {
    for (const nameCard of [true, false]) {
      const p = build(campaign({ nameCard }));
      const c = comp(p, ann, LOGO);
      expect(idx(c, 'greeting-cutaway-plate')).toBeGreaterThan(-1);
      expect(idx(c, 'greeting-name-card') > -1).toBe(nameCard);
    }
  });

  it('the camera layer is untouched when no cover is chosen (nothing changes unless the customer chooses)', () => {
    const p = build(campaign({ website: true, mode: 'none' }));
    const c = comp(p, ann);
    expect(c.layers.map((l) => l.id).some((id) => id.startsWith('greeting-cutaway'))).toBe(false);
    expect(c.layers[c.layers.length - 1].camera).toBe('second');
  });
});

describe('cutaway ordering with pictures added after the cover (prospect pictures, closing scene)', () => {
  const scenes = { opening: { on: true, seconds: 1 }, closing: { on: true, seconds: 2 }, product: { on: true, start: 8, seconds: 3, mode: 'full' } };
  const withScenes = () => { const d = campaign({ website: true, nameCard: true }); d.scenes = scenes; return d; };

  it('website + cutaway + scenes: camera below the cover, the scenes (added after the cover) stay above it, name card above everything', () => {
    const p = build(withScenes());
    const c = comp(p, ann, { ...LOGO, firstFrameUrl: 'https://store/f.png', lastFrameUrl: 'https://store/l.png', productImageUrl: 'https://store/p.png' });
    const cam = idx(c, camId(p)); const plate = idx(c, 'greeting-cutaway-plate'); const pic = idx(c, 'greeting-cutaway');
    expect(plate).toBeGreaterThan(cam); expect(pic).toBeGreaterThan(plate);
    for (const sid of ['scene-opening', 'scene-closing', 'scene-product']) {
      expect(idx(c, sid)).toBeGreaterThan(pic);
    }
    expect(idx(c, 'scene-closing')).toBeGreaterThan(-1);
    expect(idx(c, 'greeting-name-card')).toBeGreaterThan(pic);
  });

  it('applyMultiCam: media before the cover stays under the camera, media after the cover stays above it, in any number', () => {
    const tracks = ['bg', 'cam', 'pre1', 'pre2', 'cover', 'post1', 'post2'].map((id) => ({ id, type: 'video' }));
    const L = (id, extra = {}) => ({ id, kind: 'image', trackId: id, ...extra });
    const layers = [L('bg'), L('cam', { kind: 'video' }), L('pre1'), L('pre2'), L('plate', { trackId: 'cover', aboveCamera: true }), L('pic', { trackId: 'cover', aboveCamera: true }), L('post1'), L('post2')];
    const mc = { mode: 'pip', mainTrackId: 'bg', secondTrackId: 'cam' };
    expect(applyMultiCam(layers, tracks, mc).map((l) => l.id)).toEqual(['bg', 'pre1', 'pre2', 'cam', 'plate', 'pic', 'post1', 'post2']);
  });

  it('no cover: the order is exactly the old one (camera above every media layer)', () => {
    const tracks = ['bg', 'cam', 's1'].map((id) => ({ id, type: 'video' }));
    const layers = [{ id: 'bg', kind: 'image', trackId: 'bg' }, { id: 'cam', kind: 'video', trackId: 'cam' }, { id: 's1', kind: 'image', trackId: 's1' }];
    expect(applyMultiCam(layers, tracks, { mode: 'pip', mainTrackId: 'bg', secondTrackId: 'cam' }).map((l) => l.id)).toEqual(['bg', 's1', 'cam']);
  });

  it('a cover with scenes and the name card OFF and the caption ON keeps the caption above the cutaway', () => {
    const d = withScenes(); d.greetingCover = { ...d.greetingCover, nameCard: { on: false }, disclosure: { on: true } };
    const p = build(d); const c = comp(p, ann, LOGO);
    expect(idx(c, 'greeting-disclosure')).toBeGreaterThan(idx(c, 'greeting-cutaway'));
    expect(idx(c, 'greeting-cutaway-plate')).toBeGreaterThan(idx(c, camId(p)));
  });
});
