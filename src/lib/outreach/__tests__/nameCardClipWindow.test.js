// VO-09: the name card has its OWN base window (longest of the synthetic greeting and the longest eligible recorded clip), and each prospect's end
// trims it to exactly their own greeting or clip. timelineToComposition can only shorten a base window, so before this a 4 s clip next to a
// 1.5 s greeting got a 1.5 s card. Unit level, synthetic data.
import { describe, expect, it } from 'vitest';
import { defaultDraft, buildCampaignProject } from '../draft.js';
import { timelineToComposition } from '../../editor/remotion/timelineToComposition.js';
import { withClip } from '../nameClips.js';
import { greetingCoverTracks } from '../greetingCover.js';

const ann = { id: 'c1', firstName: 'Ann', company: 'Acme', email: 'a@x.example' };
const bo = { id: 'c2', firstName: 'Bo', company: 'Beta', email: 'b@x.example' };
const V = { c2: { url: 'https://store/b.mp3', duration: 1.5 } };
const secs = (l) => l.durationInFrames / 30;

function build({ clipFor = {}, videoSeconds = 20, fallback = 1.5, mode = 'cutaway', disclosure = false } = {}) {
  const d = defaultDraft();
  d.video = { url: 'https://store/rec.webm', duration: videoSeconds, hasAudio: true, type: 'both' };
  d.voice = { ...d.voice, mode: 'clone', cloneVoiceId: 'voice_abc123', consent: { at: '2026-11-15T00:00:00Z', userId: 'u1' }, fallbackUrl: 'https://store/g.mp3', fallbackDuration: fallback };
  d.cta = { enabled: true, label: 'Book', url: 'https://cal.com/me' };
  d.contacts = [ann, bo];
  d.greetingCover = { mode, cutaway: { asset: 'logo' }, nameCard: { on: true }, disclosure: { on: disclosure } };
  let clips = {};
  for (const [id, dur] of Object.entries(clipFor)) clips = withClip(clips, id === 'c1' ? ann : bo, { url: `https://store/name-${id}.webm`, duration: dur });
  d.nameClips = clips;
  return buildCampaignProject(d, { variants: V, nameSilenceUrl: 'https://store/silence.wav', now: 1000 });
}
const comp = (p, c) => timelineToComposition(p, { profile: { id: c.id, variables: { firstName: c.firstName, company: c.company, logoUrl: 'https://store/l.png' } } });
const layer = (c, id) => c.layers.find((l) => l.id === id);

describe('name card window with recorded clips', () => {
  it('a 4 s clip with a 1.5 s fallback greeting gets a 4 s card (it used to be capped at 1.5 s)', () => {
    const p = build({ clipFor: { c1: 4 } });
    expect(secs(layer(comp(p, ann), 'greeting-name-card'))).toBeCloseTo(4, 1);
  });

  it('mixed prospects: the clip prospect gets their clip length and no caption; the other keeps the synthetic window and the caption', () => {
    const p = build({ clipFor: { c1: 4 }, disclosure: true });
    const a = comp(p, ann); const b = comp(p, bo);
    expect(secs(layer(a, 'greeting-name-card'))).toBeCloseTo(4, 1);
    expect(layer(a, 'greeting-disclosure')).toBeUndefined();
    expect(secs(layer(b, 'greeting-name-card'))).toBeCloseTo(1.5, 1);
    expect(secs(layer(b, 'greeting-disclosure'))).toBeCloseTo(1.5, 1);
  });

  it('the cutaway cover window is unchanged (still the synthetic window, and hidden for the clip prospect)', () => {
    const p = build({ clipFor: { c1: 4 } });
    expect(layer(comp(p, ann), 'greeting-cutaway')).toBeUndefined();
    expect(secs(layer(comp(p, bo), 'greeting-cutaway'))).toBeCloseTo(1.5, 1);
  });

  it('an ineligible clip (does not fit in the recording) adds nothing to the card window', () => {
    const p = build({ clipFor: { c1: 4 }, videoSeconds: 4 }); // 4 s clip + 0.5 guard > 4 s recording
    expect(secs(layer(comp(p, ann), 'greeting-name-card'))).toBeLessThanOrEqual(1.8 + 0.05);
    expect(secs(layer(comp(p, ann), 'greeting-name-card'))).toBeGreaterThan(1);
  });

  it('no clips: the card is exactly the old synthetic window', () => {
    const p = build();
    expect(secs(layer(comp(p, bo), 'greeting-name-card'))).toBeCloseTo(1.5, 1);
  });

  it('never beyond the recording, and a card-only campaign still builds when the greeting window is under 0.5 s', () => {
    const t = greetingCoverTracks({ mode: 'none', nameCard: { on: true }, disclosure: { on: false } }, 10, { greetingSeconds: 0.2, videoSeconds: 10, contactIds: ['c1'], ownClips: { c1: 3 } });
    expect(t).toHaveLength(1);
    const card = t[0].items[0];
    expect(card.id).toBe('greeting-name-card');
    expect((card.width / 100) * 10).toBeCloseTo(3, 1);
    const capped = greetingCoverTracks({ mode: 'none', nameCard: { on: true } }, 10, { greetingSeconds: 2, videoSeconds: 2.5, contactIds: ['c1'], ownClips: { c1: 6 } });
    expect((capped[0].items[0].width / 100) * 10).toBeLessThanOrEqual(2.5 + 0.01);
    expect(greetingCoverTracks({ mode: 'cutaway', nameCard: { on: false } }, 10, { greetingSeconds: 0.2, videoSeconds: 10, ownClips: { c1: 3 } })).toEqual([]);
  });
});
