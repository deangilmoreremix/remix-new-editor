/**
 * Shared self-audit rules for the owner's OWN Video Pages: SEO metadata and conversion basics.
 * One pure module, mirrored byte for byte in both repos; each repo's quality gate adapts the result to its own issue shape.
 * Everything here is advice (warning/info), never a publish blocker.
 *
 *   pageModelFromEditor({ editor, page }) -> model     read title, description, calls to action, forms, phone/booking links
 *   selfAuditRules(model)             -> rule hits [{ id, group:'seo'|'conversion', level:'warning'|'info', message, fix }]
 */
export const BOOKING_HOSTS = /(^|\.)(calendly\.com|cal\.com|acuityscheduling\.com|as\.me|squareup\.com|square\.site|booksy\.com|vagaro\.com|setmore\.com|simplybook\.(me|it)|mindbodyonline\.com|fresha\.com|zocdoc\.com|opentable\.com|resy\.com|tidycal\.com|youcanbook\.me|appointlet\.com|schedulicity\.com|jane\.app|10to8\.com|meetings\.hubspot\.com|tock\.com)$/i;
const BOOKING_PATH = /\/(book(ing)?|appointments?|schedule|reserv(e|ations?))(\/|$|\?)/i;
const LINK_KEY = /(^|[a-z])(url|href|link)$/i;
const isComponent = (x) => !!x && typeof x === 'object' && typeof x.type === 'string' && !!x.props && typeof x.props === 'object';

export const TITLE_RANGE = Object.freeze({ min: 30, max: 60 });
export const DESCRIPTION_RANGE = Object.freeze({ min: 70, max: 160 });

function* components(list, depth = 0) {
  if (depth > 6) return;
  for (const c of Array.isArray(list) ? list : []) {
    if (!isComponent(c)) continue;
    yield c;
    for (const v of Object.values(c.props)) if (Array.isArray(v) && v.some(isComponent)) yield* components(v, depth + 1);
  }
}

export function isBookingUrl(url) {
  try { const u = new URL(String(url)); return BOOKING_HOSTS.test(u.hostname) || BOOKING_PATH.test(u.pathname); } catch { return false; }
}

/** Plain facts about a page, from its editor data (page editor) and saved page record. Tolerant of missing pieces. */
export function pageModelFromEditor({ editor, page = {} } = {}) {
  const publish = page?.config?.publish || {};
  const model = { title: String(publish.seoTitle || page?.title || '').trim(), description: String(publish.metaDescription || page?.config?.subhead || '').trim(), ogImage: String(publish.ogImage || page?.poster_url || '').trim(), ctaCount: 0, formCount: 0, hasPhoneLink: false, hasBookingLink: false, hasContactLink: false, imageCount: 0, imagesWithoutAlt: 0, sections: 0 };
  const links = [];
  for (const c of components(editor?.content)) {
    model.sections += 1; const p = c.props;
    for (const [k, v] of Object.entries(p)) if (typeof v === 'string' && v.trim() && LINK_KEY.test(k)) links.push({ url: v.trim(), label: '' });
    for (const key of ['buttons', 'links']) if (Array.isArray(p[key])) p[key].forEach((b) => { if (b && typeof b === 'object' && !isComponent(b) && typeof b.url === 'string' && b.url.trim()) links.push({ url: b.url.trim(), label: String(b.label || ''), cta: key === 'buttons' }); });
    if (c.type === 'CtaBar' && (p.label || p.url)) model.ctaCount += 1;
    if (c.type === 'ContactBand') model.hasContactLink = true;
    const fields = p.formFields || p.fields;
    if ((p.showForm === 'yes' || c.type === 'ContactBand' || c.type === 'OutreachActions' || /form|optin/i.test(c.type)) && (Array.isArray(fields) ? fields.length > 0 : p.showForm === 'yes')) model.formCount += 1;
    if (c.type === 'PageImage' && p.src) { model.imageCount += 1; if (!String(p.alt || '').trim()) model.imagesWithoutAlt += 1; }
  }
  for (const l of links) {
    if (/^tel:/i.test(l.url)) { model.hasPhoneLink = true; model.ctaCount += 1; }
    else if (/^mailto:/i.test(l.url)) { model.hasContactLink = true; model.ctaCount += 1; }
    else if (isBookingUrl(l.url)) { model.hasBookingLink = true; model.ctaCount += 1; }
    else if (l.cta && /^(https:|#)/i.test(l.url)) model.ctaCount += 1;
  }
  return model;
}

const hit = (id, group, level, message, fix) => ({ id, group, level, message, fix });

/** @param {ReturnType<typeof pageModelFromEditor>} m */
export function selfAuditRules(m) {
  const out = [];
  const tl = (m.title || '').length; const dl = (m.description || '').length;
  if (!tl) out.push(hit('seo-title-missing', 'seo', 'warning', 'The page has no title. Search results and link previews will show a plain address instead.', 'Add an SEO title of about 30 to 60 characters in the page settings.'));
  else if (tl > TITLE_RANGE.max) out.push(hit('seo-title-long', 'seo', 'info', `The title is ${tl} characters; search results usually cut it around ${TITLE_RANGE.max}.`, 'Shorten it, with the main words first.'));
  else if (tl < TITLE_RANGE.min) out.push(hit('seo-title-short', 'seo', 'info', `The title is only ${tl} characters; there is room to say more about the offer.`, 'Expand it to about 30 to 60 characters.'));
  if (!dl) out.push(hit('seo-description-missing', 'seo', 'warning', 'The page has no description for search results and link previews.', 'Add a description of about 70 to 160 characters in the page settings.'));
  else if (dl > DESCRIPTION_RANGE.max) out.push(hit('seo-description-long', 'seo', 'info', `The description is ${dl} characters; it is usually cut after about ${DESCRIPTION_RANGE.max}.`, 'Trim it.'));
  else if (dl < DESCRIPTION_RANGE.min) out.push(hit('seo-description-short', 'seo', 'info', `The description is only ${dl} characters.`, 'Expand it to about 70 to 160 characters.'));
  if (!m.ogImage) out.push(hit('seo-share-image-missing', 'seo', 'info', 'No share picture is set, so shared links may show no preview image.', 'Set a share image (or a video poster) in the page settings.'));
  if (m.imagesWithoutAlt > 0) out.push(hit('seo-image-alt', 'seo', 'info', `${m.imagesWithoutAlt} of ${m.imageCount} pictures have no description for screen readers and image search.`, 'Fill in the alt text for each picture.'));
  if (m.sections > 0) {
    if (m.ctaCount === 0) out.push(hit('conv-no-cta', 'conversion', 'warning', 'No button or link tells visitors what to do next. Consider adding one clear action.', 'Add a button such as "Book a call", or a call-to-action bar.'));
    if (m.formCount === 0 && !m.hasBookingLink) out.push(hit('conv-no-form', 'conversion', 'info', 'The page has no form and no booking link, so visitors have no way to leave their details. Consider adding one.', 'Turn on the lead form in the hero, or add a contact section.'));
    if (!m.hasPhoneLink && !m.hasBookingLink) out.push(hit('conv-no-phone-or-booking', 'conversion', 'info', 'There is no phone or booking link. If you take calls or appointments, consider adding a tap-to-call (tel:) or booking link.', 'Add a button linking to tel:+1\u2026 or to your booking page.'));
  }
  return out;
}
