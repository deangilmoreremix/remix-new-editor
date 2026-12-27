// Marketing opportunities an agency could sell, read from what the other checks found. Nothing here is scored: each line separates what was seen on the site
// (the evidence) from what is suggested (the recommendation), so a suggestion is never presented as a proven problem. Also the email-readiness picture:
// what the DNS records show, and whether visitors are offered a newsletter or similar way to stay in touch.
import { extractExtras } from '../profile/extract.mjs';
import { clip, finding as f, readable, result } from '../util.mjs';

const SHORT_FORM = ['TikTok', 'Instagram', 'YouTube', 'Facebook', 'X', 'Twitter', 'Bluesky', 'Snapchat', 'Pinterest', 'LinkedIn'];
const AD_PIXELS = ['Meta Pixel', 'TikTok Pixel', 'LinkedIn Insight', 'Google Tag Manager', 'Google Analytics'];
const SIGNUP_TEXT = /\b(newsletter|subscribe|join (our|the) (mailing )?list|mailing list|sign up for (updates|news|offers|our)|get (our )?(updates|offers|tips)|stay (in touch|updated))\b/i;

const and = (a) => (a.length <= 1 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`);

/**
 * The ten kinds of video an agency can offer, each with what the site shows (evidence) and what is suggested (recommendation).
 * status: "on_site" (a video of this kind was found), "opportunity" (the site has the material for one but no such video), "not_applicable" (the site shows nothing to build it from).
 */
export function videoTypes(ctx, d) {
  const kinds = new Set(((d.content.videos || {}).kinds) || []);
  const hasVideo = (((d.content.videos || {}).embeds || 0) + ((d.content.videos || {}).files || 0)) > 0;
  const read = ctx.pages.filter(readable).length;
  // A page that already puts a video beside a form is a video landing page; only claim none exists when no read page does.
  const videoSel = 'video, iframe[src*="youtube"], iframe[src*="youtu.be"], iframe[src*="vimeo"], iframe[src*="wistia"], iframe[src*="loom"]';
  const pairsVideoAndForm = ctx.pages.filter(readable).some((p) => p.$ && p.$(videoSel).length > 0 && p.$('form').length > 0);
  const noneOf = (what) => `No ${what} video was found on the ${read} page${read === 1 ? '' : 's'} read.`;
  const quotes = (d.reputation.quotes || 0) || ((d.reputation.examples || []).length);
  const platforms = (d.social.profiles || []).map((p) => p.platform);
  const shortFormLinked = platforms.filter((p) => SHORT_FORM.includes(p));
  const pixels = (d.conversion.trackers || []).filter((t) => AD_PIXELS.includes(t));
  const services = d.offerings.services || [];
  const products = d.offerings.products || [];
  const offers = d.offerings.offers || [];
  const faqs = (d.extras.faqs || []).length;
  const posts = (d.content.blog || {}).posts || 0;
  const topics = (d.content.keywords || []).slice(0, 4).map((k) => k.word);
  const forms = d.conversion.forms || 0;
  const t = (id, label, on, opp, na) => ({ id, label, ...(on ? { status: 'on_site', evidence: on, recommendation: null } : opp ? { status: 'opportunity', evidence: opp[0], recommendation: opp[1] } : { status: 'not_applicable', evidence: na, recommendation: null }) });
  return [
    t('intro', 'Business introduction video', kinds.has('explainer') && hasVideo ? 'A video that introduces or explains the business was found.' : null,
      [noneOf('introduction or “about us”'), 'A 30 to 60 second video of the owner or team saying who they are, what they do and where; place it at the top of the homepage and About page.']),
    t('product', 'Product demonstration video', kinds.has('demo') ? 'A product or service demonstration video was found.' : null,
      products.length ? [`${products.length} product${products.length > 1 ? 's are' : ' is'} listed (${and(products.slice(0, 3).map((p) => `“${clip(p, 28)}”`))}) and no demonstration video was found.`, 'Film each best-seller in use for 30 to 45 seconds and put it on the product page.'] : null,
      'No products were detected on the pages read, so there is nothing to demonstrate.'),
    t('service', 'Service explainer video', kinds.has('explainer') && services.length && hasVideo ? 'An explainer video was found.' : null,
      services.length ? [`${services.length} service${services.length > 1 ? 's are' : ' is'} named on the site (${and(services.slice(0, 3).map((s) => `“${clip(s, 28)}”`))}) and no explainer video was found.`, 'A short “how it works” video per main service, ending with a call to action.'] : null,
      'No services were detected on the pages read.'),
    t('offer', 'Promotional offer video', null,
      offers.length && !hasVideo ? [`The site advertises ${and(offers.slice(0, 3))}, but no video promotes it.`, 'A short video announcing the offer, with the end date and one clear action, for the homepage and social posts.'] : null,
      offers.length ? 'The site advertises an offer and has video, but it could not be matched to a video for that offer, so none is suggested.' : 'No offers or promotions were detected on the pages read.'),
    t('testimonial', 'Customer testimonial video', kinds.has('testimonial') ? 'A customer testimonial video was found.' : null,
      quotes ? [`${quotes} customer quote${quotes > 1 ? 's are' : ' is'} on the site as text only.`, 'Invite two or three of those customers to say it on camera for 30 seconds; real faces convert better than text.'] : null,
      'No customer quotes were found on the pages read to build testimonials from.'),
    t('faq', 'Frequently asked question video', null,
      faqs ? [`${faqs} question${faqs > 1 ? 's are' : ' is'} answered in text on the site (for example “${clip(d.extras.faqs[0].question, 60)}”).`, 'Turn the most asked questions into short videos; they also suit social posts and search results.'] : null,
      'No frequently asked questions were found on the pages read.'),
    t('educational', 'Educational video', null,
      posts || topics.length >= 3 ? [posts ? `The blog has ${posts} post${posts > 1 ? 's' : ''}; the pages talk most about ${and(topics.slice(0, 3))}.` : `The pages talk most about ${and(topics.slice(0, 3))}.`, 'A short series that teaches one useful thing per video on those topics, reusing the written posts.'] : null,
      'Too little topic text was found on the pages read to suggest a series.'),
    t('short', 'Short-form social video', null,
      shortFormLinked.length ? [`The site links ${and(shortFormLinked)}.`, 'Cut the longer videos into 15 to 30 second clips for those channels, on a regular schedule.'] : ['No TikTok, Instagram, YouTube or similar profile is linked from the site.', 'Set up one short-video channel and link it from the site; start with behind-the-scenes and quick tips.'],
      null),
    t('ad', 'Video advertisement', null,
      pixels.length ? [`Visitor tracking is installed (${and(pixels)}), so past visitors can be shown ads.`, 'A short retargeting video ad for people who visited and did not enquire.'] : ['No advertising pixel was found, so video ads could not follow up with past visitors.', 'Install the ad platform’s tracking pixel first, then run a short video ad to visitors who did not enquire.'],
      null),
    t('landing', 'Personalised video landing page', pairsVideoAndForm ? 'A page that pairs a video with a form was found.' : null,
      forms || d.conversion.ctaCount ? [`The site has ${forms ? `${forms} form${forms > 1 ? 's' : ''} and ` : ''}${d.conversion.ctaCount || 0} call${d.conversion.ctaCount === 1 ? '' : 's'} to action, but no page pairs a video with them.`, 'A page for one offer with a short video, the benefits and one booking or quote button.'] : null,
      'No form or call to action was found to build a landing page around.'),
  ];
}

/** True when a page offers a newsletter or other way to stay in touch (an email box with signup wording nearby, or a link to a signup page). */
export function newsletterSignup(ctx) {
  const seen = [];
  for (const p of ctx.pages.filter(readable)) {
    p.$('form').each((_, el) => {
      const form = p.$(el);
      if (!form.find('input[type=email], input[name*=email i], input[placeholder*=email i]').length) return;
      const near = `${form.text()} ${form.parent().text().slice(0, 300)} ${form.find('button, input[type=submit]').text()} ${form.find('input[type=submit]').attr('value') || ''}`;
      if (SIGNUP_TEXT.test(near)) seen.push({ url: p.url, kind: 'form' });
    });
    if (!seen.length) p.$('a[href]').each((_, a) => { const el = p.$(a); if (/newsletter|subscribe|mailing-list/i.test(el.attr('href') || '') || /^(subscribe|join the list|newsletter)$/i.test(el.text().trim())) seen.push({ url: p.url, kind: 'link' }); });
    if (seen.length) break;
  }
  return seen[0] || null;
}

export function opportunities(ctx) {
  const p = ctx.prior || (() => ({}));
  const d = { content: p('content'), reputation: p('reputation'), social: p('social'), conversion: p('conversion'), offerings: p('offerings'), domain: p('domain'), extras: extractExtras(ctx) };
  const types = videoTypes(ctx, d);
  const out = [];
  const on = types.filter((t) => t.status === 'on_site');
  const opp = types.filter((t) => t.status === 'opportunity');
  out.push(f('info', `Video: ${on.length} of the 10 common video types found on the site; ${opp.length} could be built from material the site already has (${and(opp.slice(0, 3).map((t) => t.label.toLowerCase()))}${opp.length > 3 ? ' and more' : ''}). These are suggestions, not faults.`, undefined, 1, ctx.home.url));

  const nl = newsletterSignup(ctx);
  out.push(nl ? f('pass', 'Visitors can sign up for a newsletter or similar updates.', undefined, 1, nl.url) : f('info', 'No newsletter or email signup was found on the pages read. Suggestion: offer a useful guide or monthly tip in return for an email address, so visitors who are not ready to buy yet can be reached later.', undefined, 1, ctx.home.url));

  const dom = d.domain || {};
  const checked = dom.domain !== undefined;
  let email = null;
  if (checked) {
    const unchecked = dom.unchecked || [];
    email = { domain: dom.domain, mailServers: unchecked.includes('mail servers') ? null : dom.mx > 0, spf: unchecked.includes('SPF') ? null : dom.spf, dmarc: unchecked.includes('DMARC') ? null : dom.dmarc || false, dkimSelector: dom.dkimSelector || null, unchecked };
    out.push(f('info', unchecked.length ? `Email records: ${unchecked.join(', ')} could not be looked up, so the email setup is only partly known.` : `Email records: ${dom.mx ? 'mail servers are set up' : 'no mail servers'}, ${dom.spf ? 'SPF is published' : 'no SPF record'}, ${dom.dmarc ? `DMARC is ${dom.dmarc}` : 'no DMARC policy'}. These records show how the domain is set up to send authenticated email; they say nothing about inbox placement or sender reputation.`, undefined, 1, `DNS records for ${dom.domain}`));
  }
  const leads = { forms: d.conversion.forms || 0, ctaCount: d.conversion.ctaCount || 0, widgets: d.conversion.widgets || [], newsletter: Boolean(nl) };
  return result('opportunities', 'Marketing opportunities', out, { videoTypes: types, email, newsletter: nl, leadCapture: leads, faqs: d.extras.faqs.length });
}
