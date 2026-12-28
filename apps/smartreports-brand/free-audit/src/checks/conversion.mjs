import { clip, finding as f, readable, result } from '../util.mjs';

const CTA = /\b(get|book|schedule|request|start|call|contact|buy|order|quote|free|sign\s?up|try|reserve|download|learn more|shop|join)\b/i;
const TRACKERS = [
  ['Google Analytics', /googletagmanager\.com\/gtag\/js|google-analytics\.com\/(analytics|ga)\.js|gtag\(/i], ['Google Tag Manager', /googletagmanager\.com\/gtm\.js|GTM-[A-Z0-9]+/],
  ['Meta Pixel', /connect\.facebook\.net\/[^"']*fbevents\.js|fbq\(/i], ['TikTok Pixel', /analytics\.tiktok\.com|ttq\.load/i], ['LinkedIn Insight', /snap\.licdn\.com|_linkedin_partner_id/i],
  ['Hotjar', /static\.hotjar\.com|hjSettings/i], ['Microsoft Clarity', /clarity\.ms/i], ['Plausible', /plausible\.io\/js/i], ['Matomo', /matomo|piwik/i],
];
const WIDGETS = [['live chat', /intercom|drift\.com|tawk\.to|crisp\.chat|livechat|tidio|zendesk|hubspot.*conversations|olark/i], ['online booking', /calendly|acuityscheduling|squareup\.com\/appointments|booksy|setmore|simplybook|cal\.com/i]];
const PROOF = /testimonial|what (our )?(clients|customers) say|reviews?\b|rated\s+\d|5[- ]star|★|⭐|case stud/i;
const TRUST = /guarantee|certified|licensed|insured|accredited|award|years of experience|bbb|since\s+(19|20)\d\d/i;

/** What a visitor can do on the site, and whether the business could tell what they did. */
export function conversion(ctx) {
  const { home, pages } = ctx;
  const $ = home.$;
  const out = [];
  const html = pages.filter(readable).map((p) => p.html).join('\n');

  const ctas = []; // each distinct label, for display
  let ctaCount = 0; // every matching button or link: the same label repeated in the header, the middle and the footer is exactly what the advice asks for
  $('a,button,input[type=submit]').each((_, el) => {
    const t = ($(el).text() || $(el).attr('value') || '').replace(/\s+/g, ' ').trim();
    if (!t || t.length > 40 || !CTA.test(t)) return;
    ctaCount++;
    if (!ctas.includes(t)) ctas.push(t);
  });
  out.push(ctaCount >= 2 ? f('pass', ctas.length === 1 ? `A clear call to action, repeated ${ctaCount} times on the homepage (“${ctas[0]}”).` : `Clear calls to action on the homepage (${ctas.slice(0, 4).map((c) => `“${c}”`).join(', ')}).`, undefined, 3) : ctaCount ? f('warn', `Only one call to action on the homepage (“${ctas[0]}”).`, 'Repeat the main action (book, call, get a quote) in the header, the middle and the end of the page.', 3) : f('fail', 'No clear call to action on the homepage, so visitors are not told what to do next.', 'Add a button such as “Book a call” or “Get a free quote” near the top and again at the bottom.', 3));

  const tel = $('a[href^="tel:"]').length;
  const phoneText = /(\+?\d[\d\s().-]{8,}\d)/.test($('body').text());
  out.push(tel ? f('pass', 'The phone number is a tap-to-call link.', undefined, 2) : phoneText ? f('warn', 'A phone number is shown but is not a tap-to-call link, so mobile visitors must copy it.', 'Wrap the number in <a href="tel:+1…">.', 2) : f('warn', 'No phone number found on the homepage.', 'Show a phone number in the header.', 2));

  const forms = pages.filter(readable).reduce((n, p) => n + p.$('form').length, 0);
  const formPage = (pages.filter(readable).find((p) => p.$('form').length) || {}).url; // the first page that has a form
  const contactPage = pages.some((p) => /contact|get-in-touch|quote|book/i.test(new URL(p.url).pathname)) || $('a[href*="contact"]').length > 0;
  out.push(forms ? f('pass', `A form is available to capture enquiries (${forms} found across ${pages.length} pages).`, undefined, 2, formPage) : f('warn', 'No contact or enquiry form found on the pages checked.', 'Add a short form (name, email, message) so visitors can reach you out of hours.', 2));
  out.push(contactPage ? f('pass', 'There is a contact page or contact link.') : f('warn', 'No contact page found.', 'Add a Contact page and link it from the header.'));

  const widgets = WIDGETS.filter(([, re]) => re.test(html)).map(([n]) => n);
  out.push(widgets.length ? f('pass', `Visitors can also reach the business through ${widgets.join(' and ')}.`) : f('info', 'No live chat or online booking widget detected.'));

  const ld = pages.filter(readable).some((p) => /aggregateRating|"review"/i.test(p.html));
  out.push(PROOF.test($('body').text()) || ld ? f('pass', 'The site shows social proof (reviews or testimonials).', undefined, 2) : f('warn', 'No reviews or testimonials found on the homepage.', 'Add three to five short customer quotes with names, and link your review profiles.', 2));
  out.push(TRUST.test($('body').text()) ? f('pass', 'Trust signals such as guarantees, licences or years in business are mentioned.') : f('info', 'No guarantees, licences, awards or years-in-business statements found.'));

  const trackers = TRACKERS.filter(([, re]) => re.test(html)).map(([n]) => n);
  out.push(trackers.length ? f('pass', `Visitor tracking is installed (${trackers.join(', ')}).`, undefined, 2) : f('warn', 'No analytics or ad pixel found, so the business cannot tell where visitors come from or run retargeting.', 'Install Google Analytics, and a Meta or TikTok pixel if you advertise.', 2));

  return result('conversion', 'Conversion and lead capture', out, { ctas: ctas.slice(0, 8).map((c) => clip(c, 40)), ctaCount, trackers, widgets, forms });
}
