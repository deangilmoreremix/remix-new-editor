/**
 * Conversion, mobile, booking and lead-capture recommendations built from the audit signals.
 * Every item is a RECOMMENDATION. None claims to be the proven cause of lost leads or revenue; the report repeats the
 * disclaimer. Wording rule: items start from what was found, and say "consider".
 */
import { issue } from './seoRules.js';

export const CONVERSION_DISCLAIMER = 'These are recommendations based on signals found in the page HTML. They are not evidence that the site is losing visitors, enquiries or revenue, and the audit cannot measure how visitors actually behave. Test any change before relying on it.';

export function buildConversionRecommendations(pages, ctx = {}) {
  const items = [];
  const home = pages[0];
  if (!home) return { disclaimer: CONVERSION_DISCLAIMER, items };
  const all = (key) => pages.flatMap((p) => p[key] || []);
  const rec = (id, sev, title, detail, fix, evidence = [], url = home.url) => items.push({ ...issue(id, 'conversion', sev, title, detail, fix, url, evidence), kind: 'recommendation' });

  const ctasHome = home.ctas.filter((c) => c.kind !== 'email');
  if (!ctasHome.length) rec('no-cta', 'high', 'No clear call to action was found on the home page', 'The audit found no button or link such as "Book now", "Get a quote" or "Call us" in the HTML.', 'Consider adding one primary action near the top of the page and repeating it further down.', []);
  else if (home.firstCtaOffset != null && home.firstCtaOffset > 0.5) rec('cta-low', 'medium', 'The first call to action appears late in the page source', `The first action link sits about ${Math.round(home.firstCtaOffset * 100)}% of the way through the HTML.`, 'Consider placing the main action in the first screen as well as below.', ctasHome.slice(0, 2).map((c) => c.text));
  if (!all('forms').some((f) => f.lead) && !all('bookingLinks').length) rec('no-form', 'medium', 'No contact or enquiry form was found', 'None of the crawled pages has a form with an email, phone or message field, and no booking widget was found.', 'Consider a short enquiry form (name, contact detail, a message) on the home and contact pages.', []);
  const leadForms = all('forms').filter((f) => f.lead);
  const longForm = leadForms.find((f) => f.fields > 6);
  if (longForm) rec('long-form', 'low', `A form asks for ${longForm.fields} fields`, 'Forms with many fields are often filled in less than short ones.', 'Consider asking only for what you need to reply, and collecting the rest on the follow-up.', [`${longForm.fields} fields`]);
  if (leadForms.some((f) => f.unlabelled)) rec('form-unlabelled', 'medium', 'Some form fields have no label or placeholder', 'Visitors, especially screen-reader users, may not know what to type.', 'Consider adding a visible label to each field.', []);
  const phoneAny = all('phones').length > 0;
  const telLink = all('ctas').some((c) => c.kind === 'phone');
  if (!phoneAny) rec('no-phone', 'medium', 'No phone number was found', 'No phone number appears in the text or in a tel: link on the crawled pages.', 'If customers phone you, consider showing the number in the header and footer.', []);
  else if (!telLink) rec('phone-not-clickable', 'medium', 'A phone number is shown but is not a tap-to-call link', 'On a phone, a tel: link starts the call with one tap; plain text does not.', 'Consider wrapping the number in <a href="tel:\u2026">.', [`number seen: ${all('phones')[0]}`]);
  if (!all('bookingLinks').length) rec('no-booking', 'low', 'No booking or scheduling link was found', 'No link to a booking page or a scheduling tool (such as Calendly) was found.', 'If you take appointments, consider a "Book now" link to an online booking page.', []);
  if (pages.some((p) => !p.hasViewport)) rec('mobile-viewport', 'high', 'Some pages have no mobile viewport tag', 'Without it phones show a zoomed-out desktop page that is hard to tap.', 'Consider adding the viewport meta tag and checking the pages on a phone.', pages.filter((p) => !p.hasViewport).slice(0, 3).map((p) => p.url));
  if (ctx.tinyTapTargets > 0) rec('tap-targets', 'medium', `${ctx.tinyTapTargets} tap targets are smaller than 44 by 44 pixels on a phone-width screenshot`, 'Small buttons and links are easy to miss with a thumb.', 'Consider larger buttons and more space between links.', []);
  if (!/review|testimonial|rated|stars?|customers say|what (our )?(clients|customers)/i.test(home.text) && !home.schemaTypes.some((t) => /review|rating/i.test(t))) rec('no-social-proof', 'low', 'No reviews or testimonials were found on the home page', 'The page text has no sign of customer reviews, ratings or testimonials.', 'Consider adding two or three real customer quotes or a link to your reviews.', []);
  if (!pages.some((p) => /pric|cost|rates|packages|plans/i.test(p.url + ' ' + p.title))) rec('no-pricing', 'low', 'No pricing or "how much does it cost" page was found', 'Visitors often look for a price range before getting in touch.', 'Consider a page with typical prices or ranges, even if each job is quoted.', []);
  if (!pages.some((p) => /faq|questions/i.test(p.url + ' ' + p.title + ' ' + p.headings.map((h) => h.text).join(' ')))) rec('no-faq', 'low', 'No FAQ was found', 'No page or heading refers to frequently asked questions.', 'Consider an FAQ that answers the questions customers ask before booking.', []);
  if (!pages.some((p) => /contact/i.test(p.url) || /contact/i.test(p.title))) rec('no-contact-page', 'medium', 'No dedicated contact page was found', 'No crawled page has "contact" in its address or title.', 'Consider a contact page with the address, phone, hours, a form and a map.', []);
  const landing = pages.find((p) => /landing|offer|promo|special|campaign/i.test(p.url));
  if (!landing) rec('landing-page', 'low', 'No campaign or offer landing page was found', 'A page built around one offer gives ads, emails and videos a single place to send people.', 'Consider a focused landing page with one headline, one action and one form.', []);
  const order = { high: 0, medium: 1, low: 2 };
  items.sort((a, b) => order[a.severity] - order[b.severity]);
  return { disclaimer: CONVERSION_DISCLAIMER, items };
}
