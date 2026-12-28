// The written marketing package for one audited business, made with rules from the audit's own findings: no model, no key, no outside service.
// Everything here is either a finding the audit measured (marked basis "finding", with the page it came from where there is one) or a suggestion
// for an agency to review (basis "recommendation"). Nothing invents a number: the only figures are ones the audit measured, and the ROI page uses
// assumptions the person can change. Text taken from the audited site is cut to length and only ever drawn as text.
import '../ui/roi.js';
import { buildSummary } from '../summary.mjs';

const cut = (s, n) => { const t = String(s ?? '').replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t; };
const lower = (s) => String(s || '').toLowerCase();
const cat = (report, id) => (report.categories || []).find((c) => c.id === id) || { data: {}, findings: [], score: null };
const word = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const SCHEMA_WORDS = { LocalBusiness: 'local business', ProfessionalService: 'professional service', HomeAndConstructionBusiness: 'home services business', AutoRepair: 'auto repair shop', HVACBusiness: 'heating and cooling company', LegalService: 'law firm', MedicalBusiness: 'clinic', Dentist: 'dental practice', RealEstateAgent: 'real estate agency', FoodEstablishment: 'restaurant', Restaurant: 'restaurant', Store: 'shop', HealthAndBeautyBusiness: 'salon' };
const industryOf = (schema) => { const s = String(schema || ''); return SCHEMA_WORDS[s] || (s && s !== 'LocalBusiness' ? s.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase() : 'local business'); };
const placeOf = (address) => {
  const parts = String(address || '').split(',').map((x) => x.trim()).filter(Boolean);
  while (parts.length > 1 && (/^[\d -]{4,10}$/.test(parts[parts.length - 1]) || /^[A-Z]{2}(\s+\d{4,5}(-\d{4})?)?$/.test(parts[parts.length - 1]))) parts.pop();
  return parts.length >= 2 ? parts[parts.length - 1].replace(/\d+/g, '').trim().slice(0, 50) : '';
};
const WEAK = 70;
const isLink = (t) => /^\s*(see\s+)?https?:\/\/\S+\s*$/i.test(String(t || ''));
/** What to do about a finding: its own fix wording, or (when the fix is only a link to a guide) the finding itself as the thing to sort out. */
const actionOf = (f) => (f.fix && !isLink(f.fix) ? cut(f.fix, 200) : `Sort out: ${cut(f.text, 160)}`);

/** Who this is about and what the audit actually found out about them. */
function profile(report) {
  const local = cat(report, 'local').data || {};
  const offer = cat(report, 'offerings').data || {};
  const content = cat(report, 'content').data || {};
  // The normalised profile (which includes what the person typed) comes before the raw fallbacks, so a site with no name, schema or address still gets the entered values.
  const pf = report.profile || {};
  const pv = (f) => (f && f.availability === 'found' && f.value ? f.value : null);
  const name = cut((report.business && report.business.name) || local.name || pv(pf.identity && pf.identity.name) || report.host, 80);
  return {
    name, host: cut(report.host, 80), url: cut(report.finalUrl || report.url, 300),
    industry: industryOf(local.schema || (report.business && report.business.schema) || pv(pf.identity && pf.identity.industry)),
    place: placeOf(local.address || (report.business && report.business.address)) || cut((pf.input && pf.input.place) || '', 50),
    phone: cut((Array.isArray(local.phones) && local.phones[0]) || '', 40),
    services: (Array.isArray(offer.services) ? offer.services : []).map((s) => cut(typeof s === 'string' ? s : s && s.name, 60)).filter(Boolean).slice(0, 6),
    offers: (Array.isArray(offer.offers) ? offer.offers : []).map((s) => cut(s, 80)).slice(0, 3),
    keywords: (Array.isArray(content.keywords) ? content.keywords : []).map((k) => cut(k && k.word, 40)).filter(Boolean).slice(0, 5),
  };
}

const sourceOf = (report, id) => { const c = cat(report, id); const d = c.data || {}; return (d.pages && d.pages[0] && d.pages[0].url) || report.finalUrl || report.url || ''; };

function evidence(report) {
  return (report.priorityFixes || []).slice(0, 8).map((f) => ({ area: cut(f.categoryTitle, 60), text: cut(f.text, 240), fix: f.fix && !isLink(f.fix) ? cut(f.fix, 240) : '', impact: f.impact || 'medium', source: cut(f.source || sourceOf(report, f.categoryId || f.category), 300), collectedAt: f.collectedAt || null, basis: 'finding' }));
}

function swot(report, p, summary) {
  const strengths = summary.strengths.map((s) => ({ text: `${s.title} scores ${s.score} out of 100.`, basis: 'finding' }));
  const weaknesses = summary.weaknesses.map((w) => ({ text: `${w.title} scores ${w.score} out of 100.`, basis: 'finding' }));
  const opportunities = summary.opportunities.map((o) => ({ text: `${o.service}: ${o.pitch}`, basis: 'recommendation' }));
  const threats = [];
  const sec = cat(report, 'security');
  if (sec.score !== null && sec.score < WEAK) threats.push({ text: 'Browser security warnings and missing security headers can make visitors leave before they get in touch.', basis: 'finding' });
  const dom = cat(report, 'domain');
  // Only when SPF or DMARC was actually measured and found weak: an MX warning with the other lookups timing out is not weak authentication.
  if (dom.score !== null && dom.score < WEAK && (dom.findings || []).some((x) => /SPF|DMARC/.test(x.text) && (x.severity === 'warn' || x.severity === 'fail'))) threats.push({ text: 'Weak email authentication can send the business’s own emails to spam.', basis: 'finding' });
  const rep = cat(report, 'reputation').data || {};
  if (!rep.error && !rep.quotes) threats.push({ text: 'No customer quotes were found on the site, so a visitor has little proof to compare against competitors.', basis: 'finding' });
  const comps = (cat(report, 'footprint').data || {}).competitors;
  if (Array.isArray(comps) && comps.length) threats.push({ text: `${word(comps.length, 'similar business', 'similar businesses')} found nearby on OpenStreetMap, so visitors have other choices (a sample, coverage varies).`, basis: 'finding' });
  if (!strengths.length) strengths.push({ text: 'The site is live and reachable, which is the starting point for every improvement below.', basis: 'finding' });
  if (!threats.length) threats.push({ text: 'Competitors who keep their sites and listings up to date can take the same searches. Re-audit monthly to stay ahead.', basis: 'recommendation' });
  return { strengths, weaknesses, opportunities, threats };
}

/** 30, 60 and 90 days: the worst problems first, then services, then steady monthly work. */
function plans(report, p, summary) {
  // The recommendation layer already decided what goes in which month (and why), so the package says the same thing the reports do.
  const r = report.recommendations && report.recommendations.plan90;
  if (r && Array.isArray(r.days1to30)) {
    const text = (list) => list.map((t) => cut(t.task, 220));
    return { d30: text(r.days1to30), d60: text(r.days31to60), d90: text(r.days61to90) };
  }
  const fixes = (report.priorityFixes || []).filter((f) => f.fix || f.text);
  const opp = summary.opportunities;
  const d30 = fixes.slice(0, 4).map((f) => `${cut(f.categoryTitle, 50)}: ${actionOf(f)}`);
  if (!d30.length) d30.push('Re-run the audit and confirm nothing has slipped.');
  d30.push('Set up a monthly re-audit so the score can be shown moving.');
  const d60 = opp.slice(0, 3).map((o) => `${o.service}. ${o.pitch}`);
  d60.push(p.services.length ? `Give each main service its own page (${p.services.slice(0, 3).join(', ')}) with a clear call to action.` : 'Give each main service its own page with a clear description and call to action.');
  d60.push('Publish two helpful posts or pages a month on the topics customers ask about.');
  const d90 = [
    'Collect genuine customer reviews and show them on the key pages.',
    'Add a short video on the home page that explains what the business does and how to get in touch.',
    'Re-audit and compare with the first score; adjust the plan around what moved.',
    'Agree the next quarter’s focus with the owner.',
  ];
  return { d30, d60, d90 };
}

const hashtagOf = (s) => `#${String(s).replace(/[^A-Za-z0-9]+/g, '').slice(0, 24)}`;

/** Thirty ideas for a month of posts, spread over five themes. Wording is a starting point to edit, never a claim about the business. */
function social(report, p) {
  const tags = [hashtagOf(p.industry), p.place ? hashtagOf(p.place) : null, ...p.keywords.slice(0, 1).map(hashtagOf)].filter((x) => x && x !== '#').slice(0, 3);
  const svc = p.services.length ? p.services : [`our ${p.industry} work`];
  const themes = [
    (i) => ({ theme: 'Service spotlight', text: `What does ${svc[i % svc.length]} involve? A short plain-English explanation from ${p.name}, with one tip and how to get in touch.` }),
    (i) => ({ theme: 'Customer question', text: `A question we hear a lot at ${p.name}: answer it in two sentences and invite people to ask their own.` }),
    (i) => ({ theme: 'Behind the scenes', text: `Show a normal day at ${p.name}: the team, the tools, a job in progress. Keep it honest and unpolished.` }),
    (i) => ({ theme: 'Proof', text: `Share a real customer comment or finished job from ${p.name} (with permission) and say what made the difference.` }),
    (i) => ({ theme: 'Call to action', text: `${p.offers[0] ? `Remind people about ${p.offers[0]}.` : 'Remind people how to book or get a quote.'} Put the phone number or booking link in the first line.` }),
  ];
  const channels = ['Facebook', 'Instagram', 'LinkedIn'];
  return Array.from({ length: 30 }, (_, i) => ({ day: i + 1, channel: channels[i % channels.length], ...themes[i % themes.length](Math.floor(i / 5)), hashtags: tags, basis: 'recommendation' }));
}

function blog(report, p) {
  const kw = p.keywords.length ? p.keywords : [p.industry];
  const place = p.place ? ` in ${p.place}` : '';
  const svc = p.services.length ? p.services : [p.industry];
  const ideas = [
    [`How to choose a ${p.industry}${place}: ${kw[0]} questions to ask first`, 'buyer guide'],
    [`${cut(svc[0], 50)}: what it costs and what changes the price`, 'pricing explainer'],
    [`Five signs it is time to call a ${p.industry}`, 'checklist'],
    [`Frequently asked questions about ${cut(svc[0], 50)}`, 'FAQ'],
    [`What to expect on the day: how ${p.name} works`, 'process'],
    [`A homeowner’s checklist before you hire a ${p.industry}`, 'checklist'],
    [`Common mistakes with ${cut(svc[svc.length > 1 ? 1 : 0], 50)} and how to avoid them`, 'how-to'],
    [`Local guide${place}: what ${kw[kw.length > 1 ? 1 : 0]} customers ask us most`, 'local'],
    [`Before and after: a recent ${p.industry} job (with the customer’s permission)`, 'case study'],
    [`What our customers say, and what we changed because of it`, 'proof'],
  ];
  return ideas.map(([title, kind]) => ({ title: cut(title, 120), kind, keyword: kw[0], basis: 'recommendation' }));
}

function videoScripts(report, p, summary) {
  const top = (report.priorityFixes || []).slice(0, 3).map((f) => cut(f.text, 110));
  return [
    { title: 'Business introduction', seconds: 30, lines: [`Hi, we are ${p.name}${p.place ? `, ${p.place}` : ''}.`, p.services.length ? `We help with ${p.services.slice(0, 3).join(', ')}.` : `We are a local ${p.industry}.`, 'Here is how to get in touch.'] },
    { title: 'Website improvement walkthrough', seconds: 45, lines: [`We looked at ${p.host}.`, ...top.map((t, i) => `${['First', 'Second', 'Third'][i]}: ${t}`), 'Each one is a quick fix.'] },
    { title: 'Customer proof', seconds: 30, lines: ['Read one real customer comment on screen (with permission).', `Say what ${p.name} did and what the customer said afterwards.`, 'End with how to book.'] },
    ...p.services.slice(0, 3).map((s) => ({ title: `Service: ${s}`, seconds: 30, lines: [`What is ${s}?`, 'Who it is for and what is included.', 'What to do next.'] })),
    { title: 'Closing call to action', seconds: 15, lines: [p.offers[0] ? `Ask about ${p.offers[0]}.` : 'Get a quote today.', p.phone ? `Call ${p.phone}.` : 'Use the contact form on the site.'] },
  ].map((v) => ({ ...v, basis: 'recommendation' }));
}

function emails(report, p, summary) {
  const top = (report.priorityFixes || []).slice(0, 3);
  const score = Number.isFinite(report.overall) ? Math.round(report.overall) : null;
  const list = top.map((f) => `• ${cut(f.text, 140)}`).join('\n');
  const sign = '[Your name]\n[Your agency]';
  return {
    outreach: { subject: `A quick look at ${p.host}`, body: `Hi ${p.name} team,\n\nI took a quick, free look at ${p.host}${score === null ? '' : ` and it scored ${score} out of 100 on our checks`}. The three things that stood out:\n\n${list}\n\nNone of these are hard to fix. I have put the full report together, with the fixes in order. Would you like me to send it over?\n\n${sign}` },
    followUps: [
      { delayDays: 3, subject: `Re: A quick look at ${p.host}`, body: `Hi again,\n\nJust checking you saw my note about ${p.host}. The first item (${cut(top[0] && top[0].text, 100) || 'the first fix'}) is the quickest win. Happy to walk you through it in ten minutes.\n\n${sign}` },
      { delayDays: 7, subject: `One more idea for ${p.name}`, body: `Hi,\n\nOne more thing from the audit: ${cut(summary.opportunities[0] ? `${summary.opportunities[0].service}. ${summary.opportunities[0].pitch}` : 'a simple monthly check keeps the site on track.', 220)}\n\nIf it is useful I can include it in a short proposal.\n\n${sign}` },
      { delayDays: 14, subject: `Closing the loop on ${p.host}`, body: `Hi,\n\nI will leave it here. If the timing is wrong, no problem; the report is yours to keep. If you would like help later, just reply.\n\n${sign}` },
    ],
    reactivation: { subject: `It has been a while, ${p.name}`, body: `Hi,\n\nWe looked at ${p.host} a while ago. I would be glad to re-run the checks and show you what has changed since. It takes a minute and costs nothing.\n\n${sign}` },
    nurture: [
      { delayDays: 0, subject: 'What a website audit actually checks', body: `Hi,\n\nEvery audit covers search visibility, speed, security, accessibility, how well the site turns visitors into enquiries, and how the business shows up locally. Here is what that means for ${p.name}.\n\n${sign}` },
      { delayDays: 5, subject: `The easiest fix on ${p.host}`, body: `Hi,\n\n${top[0] ? actionOf(top[0]) : 'Start with the first item in the report.'}\n\n${sign}` },
      { delayDays: 12, subject: 'Want me to take care of it?', body: `Hi,\n\nIf you would rather not do this yourself, I can handle the fixes in the proposal and re-audit each month so you can see the score move.\n\n${sign}` },
    ],
    booking: { subject: `Your call about ${p.host}`, body: `Hi,\n\nThanks for booking. On the call we will go through the audit, agree what matters most, and decide next steps. No preparation is needed.\n\n${sign}` },
    basis: 'recommendation',
  };
}

function sales(report, p, summary) {
  const first = summary.opportunities[0];
  return {
    elevator: `We help local businesses like ${p.name} get more enquiries from their website. We checked ${p.host}${report.counts ? `, found ${word(report.counts.fail || 0, 'problem', 'problems')} and ${word(report.counts.warn || 0, 'improvement', 'improvements')}` : ' and have the audit findings to share'}, and we can fix them in order of impact${first ? `, starting with ${lower(first.service)}` : ''}.`,
    discovery: [
      'How do most of your customers find you today?',
      'What is a new customer worth to you, on average?',
      'How many enquiries a month do you get from the website?',
      'What has stopped you improving the website so far?',
      'If we fixed one thing first, what would you want it to be?',
    ],
    objections: [
      { objection: 'We cannot afford it right now.', reply: 'Understood. Start with the quick wins in the plan, which cost the least, and we measure the result before you commit to more.' },
      { objection: 'Our nephew or a friend looks after the site.', reply: 'That is fine. Give them the fix list from the report; we can help with the parts they do not have time for.' },
      { objection: 'We get enough work already.', reply: 'Good. The checks protect what you have: security, email delivery and your Google listing keep working without effort.' },
      { objection: 'How do I know it works?', reply: 'We re-run the same audit each month and show the score and the fixes that changed. I will not promise revenue; I will show what moved.' },
      { objection: 'I need to think about it.', reply: 'Of course. The report is yours either way. Shall I check in next week?' },
    ],
    basis: 'recommendation',
  };
}

/** Three monthly packages made from the services the audit pointed to. Prices are left for the agency to set. */
function packages(summary) {
  const opp = summary.opportunities;
  const names = opp.map((o) => o.service);
  return [
    { name: 'Starter fix', summary: 'The quick wins, done once.', includes: names.slice(0, 2).length ? names.slice(0, 2) : ['The first fixes from the report'], cadence: 'one-off', price: '[set by you]' },
    { name: 'Growth', summary: 'Fixes plus steady monthly work.', includes: [...names.slice(0, 4), 'Two posts or pages a month', 'Monthly re-audit and report'], cadence: 'monthly', price: '[set by you]' },
    { name: 'Full service', summary: 'Everything above, plus video and reviews.', includes: [...names, 'Short video for the home page', 'Review requests and responses', 'Monthly call'], cadence: 'monthly', price: '[set by you]' },
  ];
}

function proposal(report, p, summary, pl) {
  const score = Number.isFinite(report.overall) ? `${Math.round(report.overall)} out of 100` : 'not scored';
  return {
    title: `Website and marketing proposal for ${p.name}`,
    intro: `${summary.headline} This proposal turns the audit into a plan: what to fix first, what we would do over 30, 60 and 90 days, and three ways to work together.`,
    scope: [`Audit of ${p.url} (score: ${score}).`, ...summary.opportunities.map((o) => `${o.service}: ${o.pitch}`)],
    timeline: [{ label: 'Days 1–30', items: pl.d30 }, { label: 'Days 31–60', items: pl.d60 }, { label: 'Days 61–90', items: pl.d90 }],
    packages: packages(summary),
    assumptions: ['Scores come from automated checks of the public website. Some checks (such as search ranking and traffic) cannot be measured this way.', 'Estimates of extra enquiries are illustrations from numbers you choose, not predictions.', 'Prices and terms are set by the agency.'],
    nextSteps: ['Review the plan together.', 'Pick a package.', 'Agree the start date and who from the business approves changes.'],
  };
}

function landing(report, p, summary) {
  return {
    headline: `${p.name}: your website check`,
    subhead: summary.headline,
    score: Number.isFinite(report.overall) ? Math.round(report.overall) : null,
    grade: report.grade || '',
    fixes: evidence(report).slice(0, 5),
    cta: p.phone ? `Call ${p.phone} to talk it through` : 'Reply to book a ten-minute walkthrough',
  };
}

/** The whole package. `roiInputs` are the person's own assumptions (visitors, conversion, lift, close rate, sale value). */
export function buildPackage(report, roiInputs) {
  if (!report || typeof report !== 'object' || !Array.isArray(report.categories)) return null;
  const summary = report.summary && report.summary.opportunities ? report.summary : buildSummary(report);
  const p = profile(report);
  const pl = plans(report, p, summary);
  const { roi } = globalThis.SmartRoi;
  const r = roi(roiInputs);
  return {
    version: 1, generatedFor: p.host, business: p,
    evidence: evidence(report), swot: swot(report, p, summary), plans: pl, proposal: proposal(report, p, summary, pl),
    social: social(report, p), blog: blog(report, p), videoScripts: videoScripts(report, p, summary), emails: emails(report, p, summary), sales: sales(report, p, summary),
    landing: landing(report, p, summary),
    roi: { inputs: { visitors: r.visitors, conversionPct: r.conversionPct, liftPct: r.liftPct, closePct: r.closePct, saleValue: r.saleValue }, extraLeads: r.extraLeads, extraCustomers: r.extraCustomers, monthly: r.monthly, note: 'An illustration from the numbers above, which are editable defaults. It is not measured from this business and not a promise.' },
    notes: ['“Finding” means the audit measured it on the public site. “Recommendation” means a suggestion for you to review and edit before it goes to anyone.', 'No private analytics, search rankings or revenue were used.'],
  };
}

export const COUNTS = (pkg) => ({ socialPosts: pkg.social.length, blogIdeas: pkg.blog.length, videoScripts: pkg.videoScripts.length, emails: 1 + pkg.emails.followUps.length + 1 + pkg.emails.nurture.length + 1 });
