// What a Video Pages (page editor) video field hands to the shared Thumbnail Designer, built from data the page already has:
// the page's video and title, the contact being previewed, and that contact's business. Nothing is invented: a value the
// contact does not have is simply left out, and the designer's own fallbacks (shorter wording, no logo) apply.
const clean = (v, n = 120) => (typeof v === 'string' || typeof v === 'number' ? String(v).replace(/\s+/g, ' ').trim().slice(0, n) : '');
const https = (u) => (/^https:\/\/[^\s"'<>()\\]+$/i.test(String(u || '').trim()) ? String(u).trim() : '');
const HEX6 = /^#[0-9a-f]{6}$/i;

/** Pure: the contact tokens of a personal link, as the designer's personalization values (only what is present). */
export function personalizationFromTokens(tokens = {}) {
  const t = tokens && typeof tokens === 'object' ? tokens : {};
  const out = {};
  const put = (k, v) => { if (v) out[k] = v; };
  const first = clean(t.firstname, 60); const last = clean(t.lastname, 60);
  put('firstName', first); put('lastName', last);
  put('fullName', first && last ? `${first} ${last}` : '');
  put('businessName', clean(t.company, 80));
  const site = clean(t.website, 200);
  put('website', site);
  put('industry', clean(t.industry, 60));
  put('location', clean(t.city, 60));
  put('offer', clean(t.offer, 120));
  put('cta', clean(t.cta, 60));
  put('logoUrl', https(t.companylogo));
  if (HEX6.test(clean(t.accent, 7))) out.brandColor = clean(t.accent, 7);
  const custom = {};
  ['custom1', 'custom2', 'custom3'].forEach((k) => { const v = clean(t[k], 120); if (v) custom[k] = v; });
  if (Object.keys(custom).length) out.custom = custom;
  return out;
}

/**
 * The context for openThumbnailDesigner from a video field. `want: 'gif'` asks the designer to offer "Use as animated
 * cover" once its GIF is made. pageId / field travel with the result so it is routed back to the right component.
 */
export function designerContextFor({ page, tokens, field = '', want = 'still', initialProject = null, contactId = '' } = {}) {
  return {
    source: 'video-pages',
    videoUrl: https(page?.video_url),
    headline: clean(page?.title, 80),
    personalization: personalizationFromTokens(tokens),
    initialProject,
    want: want === 'gif' ? 'gif' : 'still',
    pageId: clean(page?.id, 64),
    field: clean(field, 64),
    contactId: clean(contactId, 64),
  };
}
