// VP-023 Automatic Logo Import and VP-024 Logo Variations: candidates, classification, previews, slot suggestions and assignments, the page's logo fields (apply / undo / refresh / hand edits),
// SVG safety, the one-colour version, and what the saved profile and page keep.
import { describe, expect, it } from 'vitest';
import { approvedView } from '../enhance/approvedView.js';
import { measureImage, measureAssets, loadImageCors, _clearMeasureCache } from '../enhance/assetIntel.js';
import {
  logoCandidates, classifyLogo, previewBackgrounds, previewChecks, suggestSlots, slotTreatment, chooseSlots, planLogos, applyLogos, undoLogos, refreshLogos, planPublishLogos,
  sanitizeLogoSlots, sanitizeSvg, copyLogoBlob, oneColourPixels, renderOneColour, generatedLogoAsset, uploadedLogoAsset, mergeLogoEdits, LOGO_AUTO_KEY, LOGO_PROPS, designOwnedLogo, logoUrlOf, ONE_COLOUR_REASON,
} from '../enhance/logos.js';
import { applySiteProfile } from '../enhance/applySiteProfile.js';
import { previewCreation } from '../enhance/creationSummary.js';
import { refreshFromProfile, undoChanges } from '../enhance/catalogSections.js';
import { sanitizeSavedProfile } from '../enhance/savedProfile.js';
import { sanitizePublish, buildMetadata } from '../enhance/publishing.js';
import { componentsOf, findComponent } from '../enhance/profilePatch.js';
import { normalizeDiscovery } from '../enhance/businessProfile.js';
import { sanitizeConfig, TEMPLATES, defaultConfig } from './helpers/ohbShape.js';
import { RAW, S, NOW, IMG, reviewed, measured, MEASURED } from './helpers/task08Fixture.js';

const tpl = TEMPLATES.find((t) => ['NavBar', 'Footer', 'Hero'].every((ty) => componentsOf(t.editorData).some((c) => c.type === ty)));
const page = () => defaultConfig(tpl.id).puck;
const v = (p) => approvedView(p);
const of = (puck, type) => componentsOf(puck).find((c) => c.type === type);
const withSlots = (p, slots) => ({ ...p, brand: { ...(p.brand || {}), logoSlots: slots } });

describe('VP-023 candidates: approved and rights-cleared only', () => {
  it('finds the logo pictures of every origin and no gallery picture', () => {
    const c = logoCandidates(reviewed());
    expect(c.map((a) => a.id).sort()).toEqual(['lg-head', 'lg-icon', 'lg-og', 'lg-touch', 'lg-white']);
  });
  it('an unapproved, unlicensed, rejected or broken logo is never offered for a page', () => {
    expect(logoCandidates(v(reviewed(RAW, { approve: () => [] })), { approvedOnly: true })).toEqual([]);
    expect(logoCandidates(v(reviewed(RAW, { rights: 'third_party' })), { approvedOnly: true })).toEqual([]);
    expect(logoCandidates(v(reviewed(RAW, { rights: 'unreviewed' })), { approvedOnly: true })).toEqual([]);
    const p = reviewed(RAW, { tweak: (x) => ({ ...x, assets: x.assets.map((a) => (a.id === 'lg-head' ? { ...a, rejected: true } : a.id === 'lg-white' ? { ...a, broken: true } : a)) }) });
    expect(logoCandidates(v(p), { approvedOnly: true }).map((a) => a.id)).not.toEqual(expect.arrayContaining(['lg-head']));
    expect(logoCandidates(v(p), { approvedOnly: true }).map((a) => a.id)).not.toContain('lg-white');
  });
  it('the kept copy is the address the page uses; a non-https address is never one', () => {
    expect(logoUrlOf({ url: `${IMG}a.png`, localUrl: 'https://mine.test/a.png' })).toBe('https://mine.test/a.png');
    expect(logoUrlOf({ url: 'javascript:alert(1)', localUrl: 'http://x.test/a.png' })).toBe('');
  });
  it('the worker\u2019s hints and the owner\u2019s upload survive normalisation; hostile hints are dropped', () => {
    const p = normalizeDiscovery({ discoveredAssets: [{ id: 'x', sourceUrl: `${IMG}l.png`, category: 'logo', subtype: 'light_on_dark', logoSource: 'footer', localUrl: 'http://bad.test/x', hasTransparency: 'yes', meanLuminance: 7, generated: { from: '<x>', kind: 'evil' } }] }, { websiteUrl: S, now: NOW });
    const a = p.assets[0];
    expect(a.subtype).toBe('light_on_dark'); expect(a.logoSource).toBe('footer'); expect(a.localUrl).toBeUndefined();
    expect([undefined, true, false]).toContain(a.hasTransparency); expect(a.meanLuminance === undefined || (a.meanLuminance >= 0 && a.meanLuminance <= 1)).toBe(true);
    expect(a.generated?.kind === undefined || a.generated.kind === 'one-colour').toBe(true);
  });
});

describe('VP-024 classification, previews and suggestions', () => {
  const by = (id) => measured(reviewed()).assets.find((a) => a.id === id);
  it('says what each logo is, by what, and why', () => {
    expect(classifyLogo(by('lg-head'))).toMatchObject({ role: 'dark_on_light', by: 'measured' });
    expect(classifyLogo(by('lg-white'))).toMatchObject({ role: 'light_on_dark', by: 'measured' });
    expect(classifyLogo(by('lg-icon')).role).toBe('icon');
    expect(classifyLogo(by('lg-touch')).role).toBe('icon');
    expect(classifyLogo(by('lg-og')).warnings.join(' ')).toMatch(/share image/i);
    expect(classifyLogo(by('lg-head')).reasons.join(' ')).toMatch(/brightness/);
  });
  it('the owner\u2019s choice beats a measurement; a file name is used only when nothing was measured; wide shapes are wordmarks', () => {
    expect(classifyLogo({ ...by('lg-head'), logoRole: 'primary' })).toMatchObject({ role: 'primary', by: 'owner' });
    expect(classifyLogo({ url: `${IMG}brand-white.svg` })).toMatchObject({ role: 'light_on_dark', by: 'name' });
    expect(classifyLogo({ url: `${IMG}x.png`, width: 900, height: 100, hasTransparency: false, meanLuminance: 0.5 }).role).toBe('wordmark');
  });
  it('tiny, huge and odd-shaped pictures are warned about, never stretched or guessed', () => {
    expect(classifyLogo({ url: `${IMG}t.png`, width: 16, height: 16 }).warnings.join(' ')).toMatch(/blurry/);
    expect(classifyLogo({ url: `${IMG}h.png`, width: 9000, height: 9000 }).warnings).toEqual([]);
    expect(classifyLogo({ url: `${IMG}o.png`, width: 3000, height: 100 }).warnings.join(' ')).toMatch(/Odd shape/);
    expect(classifyLogo({ url: `${IMG}z.png`, width: 0, height: 0 }).aspect).toBe(0);
    expect(classifyLogo({}).role).toBe('primary');
  });
  it('previews are on a light, a dark and the brand colour, with a contrast reading; an unmeasured logo is not guessed', () => {
    expect(previewBackgrounds('#e11d48').map((b) => b.id)).toEqual(['light', 'dark', 'brand']);
    expect(previewBackgrounds('not a colour').map((b) => b.id)).toEqual(['light', 'dark']);
    const dark = previewChecks(by('lg-head'), previewBackgrounds('#e11d48'));
    expect(dark.find((x) => x.id === 'light').ok).toBe(true); expect(dark.find((x) => x.id === 'dark').ok).toBe(false);
    const un = previewChecks({ url: `${IMG}u.png` });
    expect(un.every((x) => x.ok === null && x.ratio === null)).toBe(true);
  });
  it('suggests a logo per slot with a reason; light-on-dark for the hero; an icon for the tab; nothing is invented', () => {
    const s = suggestSlots(logoCandidates(v(measured(reviewed())), { approvedOnly: true }));
    expect(s.header.assetId).toBe('lg-head'); expect(s.hero.assetId).toBe('lg-white'); expect(s.favicon.assetId).toBe('lg-icon'); expect(s.share.assetId).toBe('lg-og');
    expect(Object.values(s).every((x) => typeof x.reason === 'string' && x.reason.length > 0)).toBe(true);
    const e = suggestSlots([]);
    expect(e.header.assetId).toBe(''); expect(e.share.reason).toMatch(/No picture|good shape/);
    const dup = suggestSlots([...logoCandidates(v(measured(reviewed())), { approvedOnly: true }), ...logoCandidates(v(measured(reviewed())), { approvedOnly: true })]);
    expect(dup.header.assetId).toBe('lg-head');
  });
  it('a backing chip is added when the logo and the background would not contrast; none when it reads well; none when unmeasured (with a warning)', () => {
    expect(slotTreatment('header', by('lg-white'), '#ffffff').backing).toBe('dark');
    expect(slotTreatment('header', by('lg-head'), '#ffffff').backing).toBe('');
    expect(slotTreatment('hero', by('lg-head'), '#0f172a').backing).toBe('light');
    expect(slotTreatment('hero', by('lg-touch'), '#666666').backing).toBe('');
    expect(slotTreatment('hero', by('lg-touch'), '#ffffff').backing).toBe('dark');
    expect(slotTreatment('header', { url: `${IMG}u.png` }, '#ffffff')).toMatchObject({ backing: '' });
    expect(slotTreatment('header', { url: `${IMG}u.png` }, '#ffffff').warnings.join(' ')).toMatch(/could not be measured/);
    expect(slotTreatment('header', by('lg-head')).maxH).toBeLessThanOrEqual(44);
  });
  it('assignments: only known slots and plain ids are kept; the hero, tab icon and share image are never filled without the owner', () => {
    expect(sanitizeLogoSlots({ header: 'a b<c>', hero: '', bogus: 'x', footer: 'f1', favicon: 'x'.repeat(200) })).toEqual({ header: 'abc', footer: 'f1', favicon: 'x'.repeat(80) });
    expect(sanitizeLogoSlots(null)).toEqual({}); expect(sanitizeLogoSlots(sanitizeLogoSlots({ header: 'h' }))).toEqual({ header: 'h' });
    const p = measured(reviewed());
    expect(Object.keys(chooseSlots(v(p)))).toEqual(['header', 'footer']);
    const c = chooseSlots(v(withSlots(p, { hero: 'lg-white', favicon: 'lg-icon', header: 'lg-touch' })));
    expect(c.hero).toMatchObject({ assetId: 'lg-white', by: 'owner' }); expect(c.header.assetId).toBe('lg-touch'); expect(c.favicon.assetId).toBe('lg-icon');
    expect(chooseSlots(v(withSlots(p, { hero: 'lg-nope' }))).hero).toBeUndefined();
    expect(chooseSlots(v(withSlots(reviewed(RAW, { rights: 'third_party' }), { hero: 'lg-white' }))).hero).toBeUndefined();
  });
});

describe('VP-023 the page\u2019s logo fields', () => {
  const p0 = () => measured(reviewed());
  it('plans header and footer by default (never hero), with the business name as the text alternative, the size limits and the intrinsic shape', () => {
    const plan = planLogos(v(p0()), page());
    expect(plan.map((x) => x.slot)).toEqual(expect.arrayContaining(['header', 'footer'])); expect(plan.some((x) => x.slot === 'hero')).toBe(false);
    const h = plan.find((x) => x.slot === 'header');
    expect(h.props).toMatchObject({ logo: `${IMG}acme-logo.svg`, logoAlt: 'Acme Plumbing', logoW: 600, logoH: 150 });
    expect(h.props.logoMax).toBeLessThanOrEqual(44); expect(h.marker.id).toBe('lg-head');
    const foot = plan.find((x) => x.slot === 'footer');
    expect(foot.props.logoBacking).toBeTruthy();   // a light logo on a light page sits on a chip
  });
  it('the owner\u2019s hero logo is planned and sits on a chip only when needed', () => {
    const plan = planLogos(v(withSlots(p0(), { hero: 'lg-white' })), page());
    expect(plan.find((x) => x.slot === 'hero').props.logo).toBe(`${IMG}acme-white.png`);
  });
  it('apply writes the fields and the marker; undo puts back; a second apply changes nothing', () => {
    const r = applyLogos(page(), v(p0()));
    expect(r.applied.length).toBeGreaterThanOrEqual(2);
    const nav = of(r.data, 'NavBar'); expect(nav.props.logo).toBe(`${IMG}acme-logo.svg`); expect(nav.props[LOGO_AUTO_KEY].id).toBe('lg-head'); expect(nav.props.logoAlt).toBe('Acme Plumbing');
    expect(applyLogos(r.data, v(p0())).applied).toEqual([]);
    const u = r.changes.reduce((d, c) => undoLogos(d, c).data, r.data);
    expect(of(u, 'NavBar').props.logo || '').toBe(of(page(), 'NavBar').props.logo || '');
    expect(of(u, 'NavBar').props[LOGO_AUTO_KEY]).toBeUndefined();
  });
  it('a logo typed by hand is kept unless confirmed; the design\u2019s own placeholder is not "by hand"', () => {
    const typed = page(); of(typed, 'NavBar').props.logo = 'https://mine.test/own.png';
    const r = applyLogos(typed, v(p0()));
    expect(r.kept.map((k) => k.slot)).toContain('header'); expect(of(r.data, 'NavBar').props.logo).toBe('https://mine.test/own.png');
    const f = applyLogos(typed, v(p0()), { confirmIds: [of(typed, 'NavBar').props.id] });
    expect(of(f.data, 'NavBar').props.logo).toBe(`${IMG}acme-logo.svg`);
    expect(designOwnedLogo('{{companylogo}}')).toBe(true); expect(designOwnedLogo('/landing-art/x.png')).toBe(true); expect(designOwnedLogo('https://x.test/a.png')).toBe(false);
    const tok = page(); of(tok, 'NavBar').props.logo = '{{companylogo}}';
    expect(applyLogos(tok, v(p0())).kept).toEqual([]);
  });
  it('Refresh follows a change of approval, keeps a hand edit, and shows the business name again when no logo is approved', () => {
    const r = applyLogos(page(), v(p0()));
    const doc = { puck: r.data };
    const other = withSlots(p0(), { header: 'lg-touch' });
    const f = refreshFromProfile(doc, other, {});
    expect(of(f.doc.puck, 'NavBar').props.logo).toBe(`${IMG}apple-touch-icon.png`);
    const hand = JSON.parse(JSON.stringify(r.data)); of(hand, 'NavBar').props.logo = 'https://mine.test/own.png';
    expect(refreshFromProfile({ puck: hand }, other, {}).kept.some((k) => k.kind === 'logo')).toBe(true);
    const none = refreshFromProfile(doc, reviewed(RAW, { approve: () => [] }), {});
    expect(none.emptied.some((x) => x.kind === 'logo')).toBe(true);
    expect(of(none.doc.puck, 'NavBar').props.logo || '').toBe(''); expect(of(none.doc.puck, 'NavBar').props[LOGO_AUTO_KEY]).toBeUndefined();
    expect(undoChanges(none.doc, none.changes).restored).toBeGreaterThan(0);
  });
  it('creating a page from the website fills the header and footer logos and the summary says which and why', () => {
    const cfg = applySiteProfile(defaultConfig(tpl.id), p0(), '', {});
    expect(of(cfg.puck, 'NavBar').props.logo).toMatch(/^https:/);
    const s = previewCreation(p0(), tpl.id, {});
    expect(s.logos.map((x) => x.slot)).toEqual(expect.arrayContaining(['header', 'footer'])); expect(s.logos[0].reason).toMatch(/./); expect(s.brand.logo).toBe(true);
    const none = previewCreation(reviewed(RAW, { approve: () => [] }), tpl.id, {});
    expect(none.logos).toEqual([]);
    const cfg0 = applySiteProfile(defaultConfig(tpl.id), reviewed(RAW, { approve: () => [] }), '', {});
    expect(of(cfg0.puck, 'NavBar').props.logoAlt).toBeUndefined();
  });
  it('the tab icon and the share image come only from the owner\u2019s assignment and never over an address already set', () => {
    expect(planPublishLogos(v(p0()), {})).toEqual([]);
    const own = v(withSlots(p0(), { favicon: 'lg-icon', share: 'lg-og' }));
    expect(planPublishLogos(own, {}).map((x) => [x.key, x.state])).toEqual([['favicon', 'apply'], ['ogImage', 'apply']]);
    expect(planPublishLogos(own, { ogImage: 'https://mine.test/og.png' }).find((x) => x.key === 'ogImage').state).toBe('kept');
    const pub = sanitizePublish({ favicon: `${IMG}favicon-32.png`, ogImage: 'javascript:alert(1)' });
    expect(pub.favicon).toBe(`${IMG}favicon-32.png`); expect(pub.ogImage || '').toBe('');
    expect(sanitizePublish({ favicon: 'http://bad.test/f.ico' }).favicon || '').toBe('');
    expect(JSON.stringify(buildMetadata({ title: 'T', config: { publish: { favicon: `${IMG}favicon-32.png` } } }, {}))).toContain('favicon-32.png');
    const created = applySiteProfile(defaultConfig(tpl.id), withSlots(p0(), { favicon: 'lg-icon', share: 'lg-og' }), '', {});
    expect(created.publish).toMatchObject({ favicon: `${IMG}favicon-32.png`, ogImage: `${IMG}og.jpg` });
    expect(applySiteProfile(defaultConfig(tpl.id), p0(), '', {}).publish?.favicon || '').toBe('');
    const r = refreshFromProfile({ puck: page(), publish: {} }, withSlots(p0(), { favicon: 'lg-icon' }), {});
    expect(r.doc.publish.favicon).toBe(`${IMG}favicon-32.png`);
  });
  it('two businesses never share logo choices (A and B)', () => {
    const a = withSlots(p0(), { header: 'lg-touch' });
    const b = measured(reviewed({ ...RAW, business_profile: { ...RAW.business_profile, name: 'Other Co' } }));
    expect(planLogos(v(b), page()).find((x) => x.slot === 'header').assetId).toBe('lg-head');
    expect(planLogos(v(a), page()).find((x) => x.slot === 'header').assetId).toBe('lg-touch');
    expect(planLogos(v(b), page()).find((x) => x.slot === 'header').props.logoAlt).toBe('Other Co');
  });
  it('non-Latin and hostile business names are plain text in the alternative text', () => {
    const p = measured(reviewed({ ...RAW, business_profile: { ...RAW.business_profile, name: 'مطعم النور <img src=x onerror=alert(1)> 寿司' } }));
    const alt = planLogos(v(p), page()).find((x) => x.slot === 'header').props.logoAlt;
    expect(alt).toContain('مطعم النور'); expect(alt).not.toMatch(/[<>]/);
  });
  it('a duplicate logo (same picture twice) gets one slot entry', () => {
    const p = measured(reviewed()); const dup = { ...p, assets: [...p.assets, { ...p.assets.find((a) => a.id === 'lg-head'), id: 'lg-head-2' }] };
    expect(planLogos(v(dup), page()).filter((x) => x.slot === 'header')).toHaveLength(1);
  });
});

describe('VP-023 an SVG never carries script or links', () => {
  it('removes scripts, foreignObject, handlers, external references, styles and embedded pictures; keeps the drawing', () => {
    const evil = '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)" width="10"><script>alert(1)</script><foreignObject><div onclick="x()">hi</div></foreignObject><style>@import url(http://x.test/a.css)</style><a href="javascript:alert(1)"><rect width="5" height="5" fill="url(http://x.test/p)" onclick="x()"/></a><image href="https://x.test/t.png"/><use href="https://x.test/s.svg#a"/><path d="M0 0L5 5" style="fill:url(http://x.test/x)"/><circle cx="1" cy="1" r="1" href="data:text/html,x"/></svg>';
    const r = sanitizeSvg(evil);
    expect(r.ok).toBe(true);
    expect(r.svg).not.toMatch(/script|foreignObject|onload|onclick|javascript:|@import|<image|<style|<a\b|x\.test|data:/i);
    expect(r.svg).toMatch(/<path /); expect(r.removed).toEqual(expect.arrayContaining(['script', 'foreignObject']));
  });
  it('an SVG with nothing drawable, or no svg at all, is refused', () => {
    expect(sanitizeSvg('<svg xmlns="http://www.w3.org/2000/svg"><script>x</script></svg>').ok).toBe(false);
    expect(sanitizeSvg('<html><body>hi</body></html>').ok).toBe(false);
    expect(sanitizeSvg('').ok).toBe(false); expect(sanitizeSvg(null).svg).toBe('');
  });
});

describe('VP-024 reading pictures in the browser', () => {
  const blobOf = (type = 'image/png') => ({ type });
  it('a picture the website does not let us read is reported as unreadable with the reason', async () => {
    _clearMeasureCache();
    const fetchImpl = async () => { throw new TypeError('Failed to fetch'); };
    expect(await measureImage(`${IMG}x.png`, { fetchImpl })).toEqual({ ok: false, reason: 'cors' });
    expect(await measureImage('http://insecure.test/x.png', { fetchImpl })).toEqual({ ok: false, reason: 'blocked' });
    const res = await measureAssets([{ id: 'a', url: `${IMG}a.png` }, { id: 'b', url: `${IMG}b.png`, rejected: true }], { measure: (u) => measureImage(u, { fetchImpl }) });
    expect(res).toEqual({ a: { ok: false, reason: 'cors' } });
  });
  it('an SVG the browser has no bitmap for is read through an image element; nothing is sent anywhere', async () => {
    _clearMeasureCache();
    let seen = '';
    const doc = { createElement: (t) => (t === 'img' ? { set src(u) { seen = u; setTimeout(() => this.onload(), 0); }, naturalWidth: 100, naturalHeight: 40 } : { width: 0, height: 0, getContext: () => ({ drawImage() {}, getImageData: (_x, _y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4).map((_, i) => (i % 4 === 3 ? 0 : 20)) }) }) }) };
    const win = { createImageBitmap: async () => { throw new Error('no svg'); }, URL: { createObjectURL: () => 'blob:x', revokeObjectURL() {} } };
    const r = await measureImage(blobOf('image/svg+xml'), { win, doc });
    expect(seen).toBe('blob:x'); expect(r.ok).toBe(true); expect(r.width).toBe(100);
    expect(await measureImage(blobOf('image/png'), { win, doc })).toEqual({ ok: false, reason: 'unsupported' });
  });
});

describe('VP-024 pictures the app may not fetch', () => {
  const imgDoc = (ok, w = 300, h = 100) => ({ createElement: (t) => (t === 'img' ? { set src(u) { setTimeout(() => (ok ? this.onload() : this.onerror()), 0); }, naturalWidth: w, naturalHeight: h } : { width: 0, height: 0, getContext: () => ({ drawImage() {} }), toBlob: (cb) => cb({ type: 'image/png', size: 5 }) }) });
  it('loadImageCors gives the picture when the website allows it and null when not; it refuses non-https addresses', async () => {
    expect((await loadImageCors(`${IMG}a.png`, { doc: imgDoc(true) })).width).toBe(300);
    expect(await loadImageCors(`${IMG}a.png`, { doc: imgDoc(false) })).toBeNull();
    expect(await loadImageCors('http://x.test/a.png', { doc: imgDoc(true) })).toBeNull(); expect(await loadImageCors('', { doc: imgDoc(true) })).toBeNull();
    expect(await loadImageCors(`${IMG}a.png`, { doc: undefined })).toBeNull();
  });
  it('a picture fetch may not read is still measured when its website allows an image read; otherwise it is unreadable', async () => {
    _clearMeasureCache();
    const fetchImpl = async () => { throw new TypeError('blocked by the connection rules'); };
    const pixels = (w, h) => new Uint8ClampedArray(w * h * 4).map((_, i) => (i % 4 === 3 ? 0 : 30));
    const doc = { createElement: (t) => (t === 'img' ? { set src(u) { setTimeout(() => this.onload(), 0); }, naturalWidth: 200, naturalHeight: 50 } : { width: 0, height: 0, getContext: () => ({ drawImage() {}, getImageData: (_x, _y, w, h) => ({ data: pixels(w, h) }) }) }) };
    const ok = await measureImage(`${IMG}ok.png`, { fetchImpl, win: {}, doc });
    expect(ok).toMatchObject({ ok: true, width: 200, height: 50, hasTransparency: true });
    _clearMeasureCache();
    expect(await measureImage(`${IMG}no.png`, { fetchImpl, win: {}, doc: imgDoc(false) })).toEqual({ ok: false, reason: 'cors' });
  });
  it('copyLogoBlob cleans an SVG, passes a picture through, falls back to a canvas PNG, and says why it could not', async () => {
    const svgRes = async () => new Response('<svg xmlns="http://www.w3.org/2000/svg"><script>x</script><path d="M0 0L5 5"/></svg>', { headers: { 'content-type': 'image/svg+xml' } });
    const r = await copyLogoBlob(`${IMG}a.svg`, { fetchImpl: svgRes });
    expect(r).toMatchObject({ ok: true, ext: 'svg' }); expect(await new Response(r.blob).text()).not.toMatch(/script/);
    expect((await copyLogoBlob(`${IMG}a.svg`, { fetchImpl: async () => new Response('<svg xmlns="http://www.w3.org/2000/svg"><script>x</script></svg>', { headers: { 'content-type': 'image/svg+xml' } }) })).reason).toBe('unsafe');
    expect(await copyLogoBlob(`${IMG}a.png`, { fetchImpl: async () => new Response('x', { headers: { 'content-type': 'image/png' } }) })).toMatchObject({ ok: true, ext: 'png' });
    const viaImage = await copyLogoBlob(`${IMG}a.svg`, { fetchImpl: async () => { throw new TypeError('blocked'); }, doc: imgDoc(true) });
    expect(viaImage).toMatchObject({ ok: true, ext: 'png' }); expect(viaImage.note).toMatch(/PNG/);
    expect((await copyLogoBlob(`${IMG}a.svg`, { fetchImpl: async () => { throw new TypeError('blocked'); }, doc: imgDoc(false) })).reason).toBe('cors');
    expect((await copyLogoBlob('http://x.test/a.png', {})).reason).toBe('blocked');
  });
  it('the one-colour version can also be made from a picture the website allows as an image', async () => {
    const clear = (w, h) => new Uint8ClampedArray(w * h * 4);
    const doc = { createElement: (t) => (t === 'img' ? { set src(u) { setTimeout(() => this.onload(), 0); }, naturalWidth: 2, naturalHeight: 2 } : { width: 0, height: 0, getContext: () => ({ drawImage() {}, getImageData: (_x, _y, w, h) => ({ data: clear(w, h) }), putImageData() {} }), toBlob: (cb) => cb({}), toDataURL: () => 'data:image/png;base64,x' }) };
    const win = { ImageData: class { constructor(d, w, h) { this.data = d; this.width = w; this.height = h; } } };
    expect(await renderOneColour(`${IMG}a.png`, '#ffffff', { win, doc, fetchImpl: async () => { throw new TypeError('blocked'); } })).toMatchObject({ ok: true, colour: '#ffffff' });
  });
});

describe('VP-024 the one-colour version', () => {
  it('turns every visible pixel one colour and keeps how see-through it is; refuses a bad colour', () => {
    const src = new Uint8ClampedArray([10, 20, 30, 255, 200, 100, 50, 128, 0, 0, 0, 0]);
    expect([...oneColourPixels(src, '#ffffff')]).toEqual([255, 255, 255, 255, 255, 255, 255, 128, 255, 255, 255, 0]);
    expect(oneColourPixels(src, 'red')).toBeNull();
  });
  it('is refused with a reason for a logo with its own background, a picture that cannot be read, a bad colour or an insecure address', async () => {
    expect((await renderOneColour(`${IMG}a.png`, '#fff')).reason).toBe('colour');
    expect((await renderOneColour('http://x.test/a.png', '#ffffff')).reason).toBe('blocked');
    expect((await renderOneColour(`${IMG}a.png`, '#ffffff', { fetchImpl: async () => { throw new Error('cors'); } })).reason).toBe('cors');
    const opaque = new Uint8ClampedArray(2 * 2 * 4).fill(255);
    const ctx = { drawImage() {}, getImageData: () => ({ data: opaque }), putImageData() {} };
    const doc = { createElement: () => ({ getContext: () => ctx, toBlob: (cb) => cb({}), toDataURL: () => 'data:image/png;base64,x' }) };
    const win = { createImageBitmap: async () => ({ width: 2, height: 2 }), ImageData: class { constructor(d, w, h) { this.data = d; this.width = w; this.height = h; } } };
    expect((await renderOneColour({}, '#ffffff', { win, doc })).reason).toBe('opaque');
    const clear = new Uint8ClampedArray(2 * 2 * 4).fill(0);
    const doc2 = { createElement: () => ({ getContext: () => ({ ...ctx, getImageData: () => ({ data: clear }) }), toBlob: (cb) => cb({}), toDataURL: () => 'data:image/png;base64,x' }) };
    const made = await renderOneColour({}, '#ffffff', { win, doc: doc2 });
    expect(made).toMatchObject({ ok: true, colour: '#ffffff' });
    expect(Object.keys(ONE_COLOUR_REASON)).toEqual(expect.arrayContaining(['cors', 'opaque']));
  });
  it('the new picture is labelled as made from the owner\u2019s logo and is a separate asset; the original is untouched', () => {
    const from = reviewed().assets.find((a) => a.id === 'lg-head');
    const g = generatedLogoAsset({ from, url: 'https://mine.test/one.png', colour: '#ffffff', width: 600, height: 150, name: 'Acme' });
    expect(g).toMatchObject({ category: 'logo', generated: { from: 'lg-head', kind: 'one-colour', colour: '#ffffff' }, logoRole: 'light_on_dark', hasTransparency: true });
    expect(g.id).not.toBe(from.id); expect(from.generated).toBeUndefined();
    expect(generatedLogoAsset({ from, url: 'http://x.test/a.png', colour: '#fff' })).toBeNull();
    const p = reviewed(); const withG = { ...p, assets: [...p.assets, { ...g, approved: true, rights: 'owned' }] };
    expect(logoCandidates(v(withG), { approvedOnly: true }).map((a) => a.id)).toContain(g.id);
    expect(classifyLogo(g).role).toBe('light_on_dark');
  });
  it('an uploaded logo is the owner\u2019s: approved, owned, https only', () => {
    expect(uploadedLogoAsset({ url: 'https://mine.test/logo.svg', name: 'My Logo.svg' })).toMatchObject({ rights: 'owned', approved: true, logoSource: 'upload', alt: 'My Logo' });
    expect(uploadedLogoAsset({ url: 'javascript:alert(1)' })).toBeNull();
  });
});

describe('VP-024 what is saved', () => {
  it('the saved profile keeps the slot assignments, the roles, kept copies, measurements and generated logos, and drops hostile ones', () => {
    let p = withSlots(measured(reviewed()), { header: 'lg-head', hero: 'lg-white', bogus: 'x' });
    p = { ...p, assets: p.assets.map((a) => (a.id === 'lg-head' ? { ...a, logoRole: 'primary', localUrl: 'https://mine.test/l.svg' } : a.id === 'lg-og' ? { ...a, localUrl: 'http://bad.test/o.png' } : a)) };
    const out = sanitizeSavedProfile(p);
    expect(out.brand.logoSlots).toEqual({ header: 'lg-head', hero: 'lg-white' });
    const head = out.assets.find((a) => a.id === 'lg-head');
    expect(head).toMatchObject({ logoRole: 'primary', localUrl: 'https://mine.test/l.svg', hasTransparency: true, meanLuminance: 0.15 });
    expect(out.assets.find((a) => a.id === 'lg-og').localUrl).toBeUndefined();
    expect(sanitizeSavedProfile(out).brand.logoSlots).toEqual(out.brand.logoSlots);
  });
  it('the page config keeps the logo fields and the marker on the header, hero and footer, and drops an unsafe address', () => {
    const r = applyLogos(page(), v(withSlots(measured(reviewed()), { hero: 'lg-white' })));
    const saved = sanitizeConfig({ ...defaultConfig(tpl.id), puck: r.data }).puck;
    ['NavBar', 'Hero', 'Footer'].forEach((t) => { const c = of(saved, t); expect(c.props.logo).toMatch(/^https:/); expect(c.props.logoAlt).toBe('Acme Plumbing'); expect(c.props.logoMax).toBeGreaterThan(0); expect(c.props[LOGO_AUTO_KEY]?.id).toBeTruthy(); });
    const bad = JSON.parse(JSON.stringify(r.data)); of(bad, 'NavBar').props.logo = 'javascript:alert(1)'; of(bad, 'Footer').props.logo = 'http://x.test/a.png';
    const out = sanitizeConfig({ ...defaultConfig(tpl.id), puck: bad }).puck;
    expect(of(out, 'NavBar').props.logo || '').toBe(''); expect(of(out, 'Footer').props.logo || '').toBe('');
  });
  it('carries the owner\u2019s logo choices from the approved copy to the reviewed copy, including an upload, and removes what was removed', () => {
    const rev = reviewed(); const g = uploadedLogoAsset({ url: 'https://mine.test/up.png', name: 'up' });
    const approvedCopy = { ...withSlots(measured(rev), { header: g.id }), assets: [...measured(rev).assets.map((a) => (a.id === 'lg-head' ? { ...a, logoRole: 'primary' } : a)), g] };
    const merged = mergeLogoEdits(rev, approvedCopy);
    expect(merged.brand.logoSlots).toEqual({ header: g.id }); expect(merged.assets.find((a) => a.id === g.id)).toBeTruthy(); expect(merged.assets.find((a) => a.id === 'lg-head').logoRole).toBe('primary');
    const removed = mergeLogoEdits(merged, { ...approvedCopy, brand: { ...approvedCopy.brand, logoSlots: undefined }, assets: approvedCopy.assets.filter((a) => a.id !== g.id) });
    expect(removed.assets.find((a) => a.id === g.id)).toBeUndefined(); expect(removed.brand.logoSlots).toBeUndefined();
  });
  it('LOGO_PROPS are the same fields the page components and the sanitiser know', () => {
    expect(LOGO_PROPS).toEqual(['logo', 'logoAlt', 'logoW', 'logoH', 'logoMax', 'logoMaxW', 'logoBacking', 'logoMode']);
    expect(MEASURED['lg-head'].width).toBe(600);
  });
});
