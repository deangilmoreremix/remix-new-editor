// Retarget follow-up from the template library: which clips fit an interest, and how they are laid out (real timeline operations).
import { describe, it, expect } from 'vitest';
import type { Timeline, Track } from '@cinegen/types/timeline';
import { clipEffectiveDuration } from '@cinegen/types/timeline';
import { buildTemplateTimeline, matchTemplateClips, rankTemplateClips, libraryClipsByIds, CANDIDATE_LIMIT, interestTypeOf, MAX_CLIP_SECONDS, type LibraryClip } from '@cinegen/lib/leads/followup-templates';

const clip = (id: string, over: Partial<LibraryClip> = {}): LibraryClip => ({
  id, title: id, videoSrc: `/cdn/${id}.webm`, posterSrc: null, duration: 8, aspectRatio: '16:9', category: 'Action', subcategory: 'Chases', group: 'Chases & Stunts', topics: [], tags: [], branding: 'none', orientation: 'landscape', ...over,
});
const track = (id: string, kind: 'video' | 'audio'): Track => ({ id, name: id, kind, color: '#fff', muted: false, solo: false, locked: false, visible: true, volume: 1 });
const timeline = (): Timeline => ({ id: 't', name: 'T', tracks: [track('v1', 'video'), track('a1', 'audio')], clips: [{ id: 'old' } as never], duration: 40, transitions: [{ id: 'tr' } as never], markers: [{ id: 'm', time: 3, color: '#fff', label: 'old' }], range: { in: 2, out: 9 } });

describe('matchTemplateClips', () => {
  const lib = [
    clip('sushi-title', { title: 'Sushi Chef Closeup', group: 'Food & Drink', category: 'Commercial', subcategory: 'Food' }),
    clip('sushi-tag', { title: 'Plate Reveal', tags: ['sushi'] }),
    clip('sushi-logo', { title: 'Sushi Bar Opening', branding: 'logo' }),
    clip('car', { title: 'Night Drive', group: 'Cars & Vehicles' }),
  ];
  it('ranks a title match above a tag match and skips clips with a logo', () => {
    const out = matchTemplateClips({ interest: 'Sushi' }, [], { library: lib });
    expect(out.map((c) => c.id)).toEqual(['sushi-title']); // the tag-only match scores 1, under the bar of 2; the logo clip is skipped
  });
  it('can include branded clips when asked', () => {
    expect(matchTemplateClips({ interest: 'Sushi' }, [], { library: lib, allowBranded: true }).map((c) => c.id)).toEqual(['sushi-logo', 'sushi-title']);
  });
  it('favours Products & Brands and Commercial clips for a pricing interest, read from the saved mapping', () => {
    const library = [clip('shop', { group: 'Products & Brands', category: 'Commercial' }), clip('chase')];
    const map = [{ interest: { type: 'pricing', label: 'Pricing' } }];
    expect(interestTypeOf({ interest: 'pricing' }, map)).toBe('pricing');
    expect(matchTemplateClips({ interest: 'Pricing' }, map, { library }).map((c) => c.id)).toEqual(['shop']);
  });
  it('puts product reveals, luxury, tech and ads ahead of other commercial footage for a pricing interest', () => {
    const commercial = { category: 'Commercial', group: 'Products & Brands' };
    const library = [
      clip('drink', { ...commercial, title: 'Strawberry Drink Transformation', subcategory: 'Food & Beverage', group: 'Food & Drink' }),
      clip('car', { ...commercial, title: 'Night Highway Drive', subcategory: 'Automotive & Mobility', group: 'Cars & Vehicles' }),
      clip('earbuds', { ...commercial, title: 'Wireless Earbuds Launch Ad', subcategory: 'Tech & Gadgets' }),
      clip('chair', { ...commercial, title: 'Minimal Oak Chair Film', subcategory: 'Product Reveals' }),
      clip('watch', { ...commercial, title: 'Luxury Watch Promo', subcategory: 'Luxury Goods' }),
    ];
    const map = [{ interest: { type: 'pricing', label: 'Pricing' } }];
    const ids = rankTemplateClips({ interest: 'Pricing' }, map, { library }).map((c) => c.id);
    expect(ids.slice(0, 3)).toEqual(['earbuds', 'watch', 'chair']); // both wording matches score the same (the tie goes to the id); a plain reveal follows
    expect(ids.slice(3).sort()).toEqual(['car', 'drink']);
  });
  it('treats an offer interest differently from pricing: food and beverage ads count, luxury does not', () => {
    const commercial = { category: 'Commercial', group: 'Products & Brands' };
    const library = [clip('luxe', { ...commercial, title: 'Gold Bag', subcategory: 'Luxury Goods' }), clip('cafe', { ...commercial, title: 'Cafe Promo', subcategory: 'Food & Beverage' })];
    const offer = [{ interest: { type: 'offer', label: 'Free quote' } }];
    expect(rankTemplateClips({ interest: 'Free quote' }, offer, { library }).map((c) => c.id)[0]).toBe('cafe');
    const pricing = [{ interest: { type: 'pricing', label: 'Pricing' } }];
    expect(rankTemplateClips({ interest: 'Pricing' }, pricing, { library }).map((c) => c.id)[0]).toBe('luxe');
  });
  it('does not boost a topic interest, so a service interest still ranks by its own words', () => {
    const library = [clip('ad', { category: 'Commercial', subcategory: 'Product Reveals', title: 'Phone Launch Ad' }), clip('sushi', { title: 'Sushi Chef Closeup' })];
    expect(rankTemplateClips({ interest: 'Sushi' }, [{ interest: { type: 'service', label: 'Sushi' } }], { library }).map((c) => c.id)).toEqual(['sushi']);
  });
  it('finds nothing for an interest the library does not cover, so the caller keeps its own cut', () => {
    expect(matchTemplateClips({ interest: 'Zqxv' }, [{ interest: { type: 'topic', label: 'Zqxv' } }], { library: lib })).toEqual([]);
    expect(matchTemplateClips({ interest: '' }, [], { library: lib })).toEqual([]);
  });
  it('returns at most three, best first, and is stable between runs', () => {
    const many = Array.from({ length: 6 }, (_, i) => clip(`c${i}`, { title: 'Sushi', duration: 6 + i }));
    const a = matchTemplateClips({ interest: 'Sushi' }, [], { library: many }).map((c) => c.id);
    expect(a).toHaveLength(3);
    expect(a).toEqual(matchTemplateClips({ interest: 'Sushi' }, [], { library: many }).map((c) => c.id));
  });
});

describe('buildTemplateTimeline', () => {
  it('lays the clips one after another, each cut to six seconds, with their audio, and drops the old footage, markers, transitions and range', () => {
    const { timeline: tl, assets } = buildTemplateTimeline(timeline(), [clip('a', { duration: 10 }), clip('b', { duration: 4 })]);
    const video = tl.clips.filter((c) => tl.tracks.find((t) => t.id === c.trackId)?.kind === 'video').sort((x, y) => x.startTime - y.startTime);
    expect(tl.clips.some((c) => c.id === 'old')).toBe(false);
    expect(video.map((c) => c.startTime)).toEqual([0, MAX_CLIP_SECONDS]);
    expect(video.map((c) => clipEffectiveDuration(c))).toEqual([MAX_CLIP_SECONDS, 4]);
    expect(tl.clips.filter((c) => tl.tracks.find((t) => t.id === c.trackId)?.kind === 'audio')).toHaveLength(2);
    expect(tl.duration).toBe(10);
    expect(tl.markers).toEqual([]);
    expect(tl.transitions).toEqual([]);
    expect(tl.range).toBeUndefined();
    expect(assets.map((a) => a.name)).toEqual(['a', 'b']);
    expect(assets[0].metadata).toMatchObject({ source: 'template-videos', templateId: 'a' });
  });

  it('resets mute, solo and hidden flags left over from the old footage so the new picture plays', () => {
    const tl = timeline();
    tl.tracks = [{ ...track('v1', 'video'), muted: true, visible: false }, { ...track('a1', 'audio'), solo: true }];
    const { timeline: out } = buildTemplateTimeline(tl, [clip('a', { duration: 4 })]);
    for (const t of out.tracks) expect({ muted: t.muted, solo: t.solo, visible: t.visible }).toEqual({ muted: false, solo: false, visible: true });
  });
});

describe('rankTemplateClips (the clip chooser\'s candidates)', () => {
  const many = [
    ...Array.from({ length: 15 }, (_, i) => clip(`s${String(i).padStart(2, '0')}`, { title: 'Sushi', duration: 6 + (i % 4) })),
    clip('s-logo', { title: 'Sushi Bar', branding: 'logo' }),
  ];
  it('returns more than three, up to the candidate limit, in the same order as matchTemplateClips', () => {
    const ranked = rankTemplateClips({ interest: 'Sushi' }, [], { library: many });
    expect(ranked).toHaveLength(CANDIDATE_LIMIT);
    expect(ranked.map((c) => c.id).slice(0, 3)).toEqual(['s00', 's04', 's08']); // equal scores: the longer clips first, then library order
    expect(ranked.map((c) => c.id).slice(0, 3)).toEqual(matchTemplateClips({ interest: 'Sushi' }, [], { library: many }).map((c) => c.id));
    expect(rankTemplateClips({ interest: 'Sushi' }, [], { library: many, limit: 5 })).toHaveLength(5);
  });
  it('leaves out logo clips unless allowBranded, and then they can rank first', () => {
    expect(rankTemplateClips({ interest: 'Sushi' }, [], { library: many }).some((c) => c.id === 's-logo')).toBe(false);
    expect(rankTemplateClips({ interest: 'Sushi bar' }, [], { library: many, allowBranded: true })[0].id).toBe('s-logo');
  });
  it('is empty when nothing matches', () => {
    expect(rankTemplateClips({ interest: 'Zqxv' }, [], { library: many })).toEqual([]);
  });
});

describe('libraryClipsByIds', () => {
  const lib = ['a', 'b', 'c', 'd'].map((id) => clip(id));
  it('keeps the given order, drops unknown and repeated ids, and stops at three', () => {
    expect(libraryClipsByIds(['c', 'zzz', 'a', 'c', 'b', 'd'], lib).map((c) => c.id)).toEqual(['c', 'a', 'b']);
    expect(libraryClipsByIds([], lib)).toEqual([]);
  });
  it('skips a hole (null) in the library and resolves a duplicate id to the first clip', () => {
    const first = clip('x', { title: 'first' });
    const holey = [null, first, clip('x', { title: 'second' }), undefined, clip('y')] as unknown as LibraryClip[];
    expect(() => libraryClipsByIds(['x', 'y'], holey)).not.toThrow();
    const out = libraryClipsByIds(['x', 'y'], holey);
    expect(out.map((c) => c.id)).toEqual(['x', 'y']);
    expect(out[0]).toBe(first);
  });
});
