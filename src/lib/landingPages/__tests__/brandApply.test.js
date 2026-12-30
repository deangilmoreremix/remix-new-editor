import { describe, it, expect } from 'vitest';
import { planBrandRoot } from '../enhance/brand.js';
import { sanitizeExtras } from '../enhance/configExtras.js';
import { buildProposals } from '../enhance/profilePatch.js';
import { contrastRatio } from '../templates.js';

const kit = { colors: ['#f1c40f', '#1a5276', '#27ae60'], fonts: ['playfair', 'dm-sans'] };

describe('planBrandRoot (Task 02: brand colours and fonts, hand changes kept)', () => {
  it('sets a readable accent, a different readable secondary and both fonts, and records what it wrote', () => {
    const r = planBrandRoot({ background: '#ffffff', text: '#0f172a', accent: '#2563eb' }, kit);
    expect(contrastRatio(r.props.accent, '#ffffff')).toBeGreaterThanOrEqual(3);
    expect(r.props.secondary).toBeTruthy(); expect(r.props.secondary).not.toBe(r.props.accent);
    expect(contrastRatio(r.props.secondary, '#ffffff')).toBeGreaterThanOrEqual(3);
    expect(r.props).toMatchObject({ headingFont: 'playfair', bodyFont: 'dm-sans' });
    expect(r.applied).toMatchObject({ accent: r.props.accent, headingFont: 'playfair' });
    expect(r.kept).toEqual([]);
  });
  it('keeps a colour or font the owner changed since the brand was applied, and replaces it only when forced', () => {
    const first = planBrandRoot({ background: '#ffffff' }, kit);
    const edited = { ...first.props, accent: '#8e44ad', headingFont: 'poppins' };
    const again = planBrandRoot(edited, kit, { applied: first.applied });
    expect(again.props.accent).toBe('#8e44ad'); expect(again.props.headingFont).toBe('poppins');
    expect(again.kept.sort()).toEqual(['accent', 'headingFont']);
    expect(again.props.bodyFont).toBe('dm-sans');   // untouched by the owner: still the brand's
    const forced = planBrandRoot(edited, kit, { applied: first.applied, force: ['accent'] });
    expect(forced.props.accent).toBe(first.props.accent); expect(forced.props.headingFont).toBe('poppins');
  });
  it('repairs a text colour that does not read on the page background, never a good one', () => {
    expect(contrastRatio(planBrandRoot({ background: '#ffffff', text: '#eeeeee' }, kit).props.text, '#ffffff')).toBeGreaterThanOrEqual(4.5);
    expect(planBrandRoot({ background: '#ffffff', text: '#0f172a' }, kit).props.text).toBe('#0f172a');
  });
  it('ignores a font key that is not allow-listed and a colour that is not a hex', () => {
    const r = planBrandRoot({ background: '#ffffff' }, { colors: ['red', 'url(x)'], fonts: ['evil;}'] });
    expect(r.props.accent).toBeUndefined(); expect(r.props.headingFont).toBeUndefined();
  });
});

describe('the saved brand record (config.brandKit.applied)', () => {
  it('keeps only hex colours and font keys', () => {
    const k = sanitizeExtras({ brandKit: { name: 'X', colors: ['#112233'], applied: { accent: '#ABCDEF', secondary: 'red', headingFont: 'play fair;', bodyFont: 'dm-sans', junk: 1 } } }).brandKit;
    expect(k.applied).toEqual({ accent: '#abcdef', headingFont: 'playfair', bodyFont: 'dm-sans' });
  });
});

describe('hero and about pictures (VP-006 / VP-027)', () => {
  const asset = (id, o = {}) => ({ id, type: 'image', url: `https://cdn.example.com/${id}.jpg`, category: 'gallery', alt: id, approved: true, rights: 'owned', width: 1600, height: 800, ...o });
  const puck = { root: { props: {} }, content: [
    { type: 'Hero', props: { id: 'h1', variant: 'copy-video-form', photo: '' } },
    { type: 'Showcase', props: { id: 's1', variant: 'split', image: '' } },
  ], zones: {} };
  const view = { business: {}, assets: [asset('shop', { category: 'storefront' }), asset('inside', { category: 'office' }), asset('bad', { rights: 'third_party' }), asset('gone', { broken: true }), asset('no', { rejected: true }), asset('logo', { category: 'logo' })] };
  it('fills the Hero and a different About picture from approved, rights-cleared pictures only', () => {
    const { proposals } = buildProposals(view, puck);
    const hero = proposals.find((p) => p.path === 'h1#photo'); const about = proposals.find((p) => p.path === 's1#image');
    expect(hero?.next).toContain('/shop.jpg'); expect(about?.next).toBeTruthy(); expect(about.next).not.toBe(hero.next);
    const all = JSON.stringify(proposals);
    expect(all).not.toMatch(/bad\.jpg|gone\.jpg|no\.jpg|logo\.jpg/);
  });
  it('uses the background for the photo-story hero', () => {
    const p2 = { ...puck, content: [{ type: 'Hero', props: { id: 'h1', variant: 'story', background: '' } }] };
    expect(buildProposals(view, p2).proposals.some((p) => p.path === 'h1#background')).toBe(true);
  });
});

describe('no approved logo shows the business name, not the design\u2019s sample logo', () => {
  const puck = { root: { props: {} }, content: [{ type: 'NavBar', props: { id: 'n1', brand: 'Your brand', logo: '/landing-art/x/logo.webp' } }, { type: 'Footer', props: { id: 'f1', logo: '{{companylogo}}' } }], zones: {} };
  it('clears a stock sample logo when there is a name and no approved logo; leaves a token alone', () => {
    const { proposals } = buildProposals({ business: { name: { value: 'Luna' } }, assets: [] }, puck);
    const p = proposals.find((x) => x.path === 'n1#logo');
    expect(p?.next).toBe('');
    expect(proposals.some((x) => x.path === 'f1#logo')).toBe(false);
  });
  it('does nothing without a business name', () => {
    expect(buildProposals({ business: {}, assets: [] }, puck).proposals.some((x) => x.path === 'n1#logo')).toBe(false);
  });
});

describe('the picture the site marks as its main one wins the Hero', () => {
  it('ranks a hero-category picture first for the hero role even when another is closer to 16:9', async () => {
    const { rankAssetsForRole } = await import('../enhance/assetIntel.js');
    const a = (id, category, w, h) => ({ id, type: 'image', url: `https://x.test/${id}.jpg`, category, width: w, height: h, rights: 'owned', approved: true });
    const r = rankAssetsForRole([a('inside', 'office', 1400, 900), a('banner', 'hero', 1920, 800)], 'hero');
    expect(r[0].id).toBe('banner'); expect(r[0].reasons.join(' ')).toMatch(/main picture/);
  });
});
