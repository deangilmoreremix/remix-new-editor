// Branded, responsive email templates. Each template is plain data (copy with {{tokens}}); the
// HTML is built with MJML (lazy-loaded), every merged value is escaped and every URL and colour is
// validated before it enters the markup, and the compiled HTML is cleaned with DOMPurify. Nothing
// here sends mail: the output is copy-HTML, a downloadable .html file or a mail-merge CSV.

import { fixPersonName, fixBusinessName } from '../nameCase.js'

export type BrandKit = {
  businessName: string
  primary: string
  accent: string
  background: string
  textColor: string
  /** https URL of a logo; empty for a text header. */
  logoUrl: string
  fontFamily: string
  /** Postal address or sign-off shown in the footer. */
  footerText: string
}

export const DEFAULT_BRAND: BrandKit = {
  businessName: 'Your business', primary: '#4f46e5', accent: '#0ea5e9', background: '#f4f4f7', textColor: '#1f2937',
  logoUrl: '', fontFamily: 'Helvetica, Arial, sans-serif', footerText: 'You are receiving this because we think it is relevant to you. Reply "stop" and we will not write again.',
};

export type TemplateStep = {
  /** Days after the previous step (0 for the first). */
  delayDays: number
  subject: string
  preheader: string
  heading: string
  paragraphs: string[]
  cta?: { label: string; url: string }
  /** Show the video thumbnail (token {{thumbnail}}) linking to {{link}}. */
  video?: boolean
  bullets?: string[]
  signoff?: string
}
export type EmailTemplate = { id: string; name: string; description: string; steps: TemplateStep[] }

const S = 'Thanks,\n{{sender}}';
const link = '{{link}}';

export const EMAIL_TEMPLATES: EmailTemplate[] = [
  {
 id: 'business-intro', name: 'Personalized business intro', description: 'A short first hello that says who you are and why you are writing to this company.',
    steps: [{
 delayDays: 0, subject: 'Hello {{firstname}}, an idea for {{company}}', preheader: 'A short note from {{sender}}', heading: 'Hello {{firstname}}',
      paragraphs: ['I am writing from {{business}}. I came across {{company}} and thought a quick introduction made sense.', 'We help businesses like yours save time and win more customers. If that sounds useful, I would be glad to share a few ideas that fit {{company}}.'],
      cta: { label: 'See how we can help', url: link }, signoff: S 
}] 
},
  {
 id: 'sales-outreach', name: 'Sales outreach', description: 'A direct offer with one clear next step.',
    steps: [{
 delayDays: 0, subject: 'A faster way to grow {{company}}', preheader: 'One idea, two minutes to read', heading: 'Can we help {{company}} grow?',
      paragraphs: ['Hi {{firstname}},', 'Businesses like {{company}} often tell us the same three things hold them back. Here is how we address them:'],
      bullets: ['Clear, simple pricing with no surprises', 'Set up in days, not months', 'Support from a real person'],
      cta: { label: 'Take a look', url: link }, signoff: S 
}] 
},
  {
 id: 'follow-up-sequence', name: 'Follow-up sequence (4 steps)', description: 'Four spaced emails: first note, gentle reminder, added value, polite close.',
    steps: [
      {
 delayDays: 0, subject: 'Quick question, {{firstname}}', preheader: 'Is this on your radar?', heading: 'Quick question',
        paragraphs: ['Hi {{firstname}},', 'I wanted to ask whether improving how {{company}} reaches new customers is a priority this quarter.'], cta: { label: 'Tell me more', url: link }, signoff: S 
},
      {
 delayDays: 3, subject: 'Following up, {{firstname}}', preheader: 'Just in case my first note got buried', heading: 'Just following up',
        paragraphs: ['Hi {{firstname}},', 'I know inboxes get busy, so I am bringing my last note back to the top in case it is useful.'], cta: { label: 'Have a look', url: link }, signoff: S 
},
      {
 delayDays: 7, subject: 'Something useful for {{company}}', preheader: 'No strings, just a helpful idea', heading: 'A useful idea',
        paragraphs: ['Hi {{firstname}},', 'Here is a practical idea other businesses have used, whether or not we ever work together.'], cta: { label: 'Read the idea', url: link }, signoff: S 
},
      {
 delayDays: 14, subject: 'Should I close the loop?', preheader: 'A last, short note', heading: 'Closing the loop',
        paragraphs: ['Hi {{firstname}},', 'I have not heard back, so I will assume the timing is not right and will not write again. If that changes, the link below is the easiest way to reach me.'], cta: { label: 'Get in touch', url: link }, signoff: S 
},
    ] 
},
  {
 id: 'video-outreach', name: 'Video outreach email', description: 'A personal video as a thumbnail that links to the contact\'s page.',
    steps: [{
 delayDays: 0, subject: 'A quick video for {{firstname}}', preheader: 'Two minutes, recorded for {{company}}', heading: 'I recorded this for you',
      paragraphs: ['Hi {{firstname}},', 'I made a short video for {{company}}. It takes two minutes.'], video: true, cta: { label: 'Watch the video', url: link }, signoff: S 
}] 
},
  {
 id: 'promo-newsletter', name: 'Promotional newsletter', description: 'An announcement with highlights and a single call to action.',
    steps: [{
 delayDays: 0, subject: 'News from {{business}}', preheader: 'What is new this month', heading: 'What is new at {{business}}',
      paragraphs: ['Hi {{firstname}},', 'Here is a quick look at what we have been working on and a special offer for subscribers.'],
      bullets: ['A new service you asked for', 'A limited-time offer for readers of this newsletter', 'A short guide to getting more from what you already have'],
      cta: { label: 'See the offer', url: link }, signoff: S 
}] 
},
  {
 id: 'customer-reactivation', name: 'Customer reactivation', description: 'Win back a customer who has gone quiet.',
    steps: [{
 delayDays: 0, subject: 'We miss you, {{firstname}}', preheader: 'A reason to come back', heading: 'It has been a while',
      paragraphs: ['Hi {{firstname}},', 'We have not seen {{company}} for a while and wanted to say we would love to have you back. A lot has improved since you last visited.'],
      cta: { label: 'Come back and take a look', url: link }, signoff: S 
}] 
},
  {
 id: 'lead-nurturing', name: 'Lead nurturing sequence (5 steps)', description: 'Five emails that educate a new lead before asking for anything.',
    steps: [
      {
 delayDays: 0, subject: 'Welcome, {{firstname}}', preheader: 'Here is what to expect', heading: 'Welcome',
        paragraphs: ['Hi {{firstname}},', 'Thanks for your interest. Over the next few weeks I will share short, practical tips for {{company}}.'], signoff: S 
},
      {
 delayDays: 3, subject: 'Tip 1 for {{company}}', preheader: 'One small change that helps', heading: 'Tip one',
        paragraphs: ['Hi {{firstname}},', 'Start with the one task that takes the most time each week and write down the steps. That list is the base for everything else.'], cta: { label: 'Read more', url: link }, signoff: S 
},
      {
 delayDays: 7, subject: 'How others do it', preheader: 'A short example', heading: 'A short example',
        paragraphs: ['Hi {{firstname}},', 'Here is how a business similar to {{company}} approached this and what changed for them.'], cta: { label: 'See the example', url: link }, signoff: S 
},
      {
 delayDays: 12, subject: 'Common questions answered', preheader: 'What people usually ask', heading: 'Your questions',
        paragraphs: ['Hi {{firstname}},', 'These are the questions we hear most. If yours is not here, just reply.'], cta: { label: 'Read the answers', url: link }, signoff: S 
},
      {
 delayDays: 18, subject: 'Ready to talk, {{firstname}}?', preheader: 'When you are ready', heading: 'Ready when you are',
        paragraphs: ['Hi {{firstname}},', 'If any of this was useful, a short call is the easiest way to see how it applies to {{company}}.'], cta: { label: 'Book a time', url: link }, signoff: S 
},
    ] 
},
  {
 id: 'appointment-booking', name: 'Appointment booking', description: 'Invite the contact to pick a time.',
    steps: [{
 delayDays: 0, subject: 'Pick a time that suits you, {{firstname}}', preheader: 'A short call, your schedule', heading: 'Let us find a time',
      paragraphs: ['Hi {{firstname}},', 'I would like to set up a short call to talk about {{company}}. Choose any slot that works for you.'], cta: { label: 'Choose a time', url: link }, signoff: S 
}] 
},
  {
 id: 'proposal-follow-up', name: 'Marketing proposal follow-up', description: 'Check in after sending a proposal.',
    steps: [{
 delayDays: 0, subject: 'Your proposal for {{company}}', preheader: 'Any questions so far?', heading: 'Following up on the proposal',
      paragraphs: ['Hi {{firstname}},', 'I wanted to check that the proposal reached you and see whether you have questions. I am happy to adjust the scope or timing for {{company}}.'], cta: { label: 'View the proposal', url: link }, signoff: S 
}] 
},
];

// ---------- merge tokens ----------

export type MergeValues = Record<string, string>
const TOKEN_RE = /\{\{\s*([A-Za-z0-9_]+)\s*\}\}/g;
const LINK_MARK = '\u0000LINK\u0000';
const THUMB_MARK = '\u0000THUMB\u0000';

/** Contact fields in the shape the studios already use ({ firstName, company, ... }) as lower-case token values. */
export function contactTokenValues(c: Record<string, unknown> = {}): MergeValues {
  const s = (v: unknown) => String(v ?? '').trim();
  return { firstname: fixPersonName(s(c.firstName)), lastname: fixPersonName(s(c.lastName)), email: s(c.email), company: fixBusinessName(s(c.company)), jobtitle: s(c.jobTitle), website: s(c.website) };
}

/** The same rule as outreach/draft.js fillTemplate: contact value, else fallback, else ''. Unknown tokens vanish. */
export function fillTokens(text: string, values: MergeValues, fallbacks: MergeValues = {}): string {
  const lower = (o: MergeValues) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k.toLowerCase(), v]));
  const v = lower(values); const fb = lower(fallbacks);
  return String(text || '').split('\n').map((line) => line.replace(TOKEN_RE, (_, key: string) => {
    const k = key.toLowerCase();
    return String(v[k] ?? '').trim() || String(fb[k] ?? '').trim();
  }).replace(/[ \t]{2,}/g, ' ').trim()).join('\n');
}

export const DEFAULT_FALLBACKS: MergeValues = { firstname: 'there', company: 'your business', sender: 'The team', business: 'our team' };

// ---------- safe values ----------

const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const escapeHtml = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);
export const safeUrl = (u: unknown) => { try { const x = new URL(String(u ?? '').trim()); return x.protocol === 'https:' || x.protocol === 'http:' || x.protocol === 'mailto:' ? x.toString() : ''; } catch { return ''; } };
const safeColor = (c: unknown, d: string) => (/^#[0-9a-f]{3}([0-9a-f]{3})?$/i.test(String(c ?? '').trim()) ? String(c).trim() : d);
const safeFont = (f: unknown, d: string) => (/^[A-Za-z0-9 ,'"-]{1,120}$/.test(String(f ?? '')) ? String(f).replace(/["']/g, '') : d);

export function normalizeBrand(b: Partial<BrandKit> = {}): BrandKit {
  const d = DEFAULT_BRAND;
  return {
    businessName: String(b.businessName || d.businessName).slice(0, 120), primary: safeColor(b.primary, d.primary), accent: safeColor(b.accent, d.accent),
    background: safeColor(b.background, d.background), textColor: safeColor(b.textColor, d.textColor),
    logoUrl: /^https:/i.test(String(b.logoUrl || '')) ? safeUrl(b.logoUrl) : '', fontFamily: safeFont(b.fontFamily, d.fontFamily),
    footerText: String(b.footerText ?? d.footerText).slice(0, 400),
  };
}

// ---------- MJML ----------

export type RenderedEmail = { subject: string; preheader: string; html: string; text: string; delayDays: number; warnings: string[] }
export type RenderContext = { values?: MergeValues; fallbacks?: MergeValues; link?: string; thumbnailUrl?: string }

const para = (t: string) => escapeHtml(t).replace(/\n/g, '<br/>');

/** MJML source for one step. All text is already merged; everything is escaped here. */
export function stepToMjml(step: { heading: string; preheader: string; paragraphs: string[]; bullets?: string[]; cta?: { label: string; url: string }; video?: boolean; signoff?: string }, brand: BrandKit, ctx: { link: string; thumbnailUrl: string }): string {
  const b = brand;
  const header = b.logoUrl
    ? `<mj-image src="${escapeHtml(b.logoUrl)}" alt="${escapeHtml(b.businessName)}" width="140px" align="left" padding="0"/>`
    : `<mj-text font-size="20px" font-weight="700" color="${b.primary}" padding="0">${escapeHtml(b.businessName)}</mj-text>`;
  const bullets = step.bullets?.length ? `<mj-text padding-top="0"><ul style="margin:0;padding-left:20px">${step.bullets.map((x) => `<li>${escapeHtml(x)}</li>`).join('')}</ul></mj-text>` : '';
  const video = step.video && ctx.link
    ? (ctx.thumbnailUrl ? `<mj-image src="${escapeHtml(ctx.thumbnailUrl)}" href="${escapeHtml(ctx.link)}" alt="Play the video" border-radius="12px" padding="8px 0 16px"/>` : '')
    : '';
  const cta = step.cta && ctx.link ? `<mj-button href="${escapeHtml(ctx.link)}" background-color="${b.primary}" color="#ffffff" border-radius="8px" font-weight="600" inner-padding="12px 24px" align="left" padding="8px 0 16px">${escapeHtml(step.cta.label)}</mj-button>` : '';
  return `<mjml>
<mj-head>
  <mj-title>${escapeHtml(step.heading)}</mj-title>
  <mj-preview>${escapeHtml(step.preheader)}</mj-preview>
  <mj-attributes><mj-all font-family="${b.fontFamily}"/><mj-text font-size="16px" line-height="1.55" color="${b.textColor}"/></mj-attributes>
</mj-head>
<mj-body background-color="${b.background}" width="600px">
  <mj-section padding="24px 24px 8px"><mj-column>${header}</mj-column></mj-section>
  <mj-section background-color="#ffffff" border-radius="12px" padding="24px"><mj-column>
    <mj-text font-size="24px" font-weight="700" color="${b.primary}" padding-bottom="12px">${escapeHtml(step.heading)}</mj-text>
    ${step.paragraphs.map((p) => `<mj-text>${para(p)}</mj-text>`).join('\n    ')}
    ${bullets}
    ${video}
    ${cta}
    ${step.signoff ? `<mj-text>${para(step.signoff)}</mj-text>` : ''}
  </mj-column></mj-section>
  <mj-section padding="8px 24px 24px"><mj-column><mj-text font-size="12px" color="#6b7280" line-height="1.5">${para(b.footerText)}</mj-text></mj-column></mj-section>
</mj-body>
</mjml>`;
}

// ---------- sanitising ----------

type Purifier = { sanitize: (html: string, cfg?: Record<string, unknown>) => string }
let purifierPromise: Promise<Purifier> | null = null;

/** DOMPurify in the browser, DOMPurify over jsdom on the server. Loaded once, on first use. */
export function getPurifier(): Promise<Purifier> {
  if (!purifierPromise) {
    purifierPromise = (async () => {
      const mod = (await import('dompurify')) as unknown as { default: Purifier & ((w: unknown) => Purifier) };
      if (typeof window !== 'undefined' && typeof document !== 'undefined') return mod.default;
      // Server only: the specifier is kept out of the browser bundle (jsdom is huge and not needed there).
      const serverOnly = 'jsdom';
      const { JSDOM } = (await import(/* webpackIgnore: true */ /* @vite-ignore */ serverOnly)) as typeof import('jsdom');
      return mod.default(new JSDOM('').window);
    })();
  }
  return purifierPromise;
}

/** Removes scripts, event handlers and unsafe URLs from compiled email HTML but keeps the document, <style> and layout. */
export async function sanitizeEmailHtml(html: string): Promise<string> {
  const p = await getPurifier();
  return p.sanitize(html, {
    WHOLE_DOCUMENT: true,
    ADD_TAGS: ['style', 'head', 'meta', 'title'],
    ADD_ATTR: ['target', 'content', 'charset'],
    FORBID_TAGS: ['script', 'iframe', 'object', 'embed', 'form', 'link', 'base'],
    FORBID_ATTR: ['http-equiv'],
    ALLOWED_URI_REGEXP: /^(?:https?:|mailto:|tel:|#)/i,
  });
}

export async function compileMjml(mjml: string): Promise<{ html: string; errors: string[] }> {
  const mod = (await import('mjml-browser')) as unknown as { default: (m: string, o?: Record<string, unknown>) => Promise<{ html: string; errors: { formattedMessage?: string; message?: string }[] }> | { html: string; errors: { formattedMessage?: string; message?: string }[] } };
  const res = await mod.default(mjml, { validationLevel: 'soft', keepComments: false });
  return { html: res.html, errors: (res.errors || []).map((e) => e.formattedMessage || e.message || 'MJML warning') };
}

export const htmlToText = (html: string) => html
  .replace(/<(style|head|script)[\s\S]*?<\/\1>/gi, '').replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|h\d|li|tr)>/gi, '\n')
  .replace(/<a [^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi, (_, h, t) => `${String(t).replace(/<[^>]+>/g, '').trim()} (${h})`)
  .replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&')
  .replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();

/** One step of a template, merged for one contact, compiled and sanitised. */
export async function renderEmail(step: TemplateStep, brandInput: Partial<BrandKit>, ctx: RenderContext = {}): Promise<RenderedEmail> {
  const brand = normalizeBrand(brandInput);
  const values: MergeValues = { business: brand.businessName, ...(ctx.values || {}) };
  const fallbacks = { ...DEFAULT_FALLBACKS, ...(ctx.fallbacks || {}) };
  const link = safeUrl(ctx.link);
  const thumbnailUrl = safeUrl(ctx.thumbnailUrl);
  // {{link}} and {{thumbnail}} are URLs, not text: swapped in after the text fill, only when they passed safeUrl.
  const fill = (t: string) => fillTokens(String(t).replace(/\{\{\s*link\s*\}\}/gi, LINK_MARK).replace(/\{\{\s*thumbnail\s*\}\}/gi, THUMB_MARK), values, fallbacks).split(LINK_MARK).join(link).split(THUMB_MARK).join(thumbnailUrl);
  const warnings: string[] = [];
  if (step.cta && !link) warnings.push('No link was supplied, so the button is left out.');
  if (step.video && !thumbnailUrl) warnings.push('No thumbnail was supplied, so the video image is left out.');
  const merged = {
    heading: fill(step.heading), preheader: fill(step.preheader), paragraphs: step.paragraphs.map(fill).filter(Boolean),
    bullets: step.bullets?.map(fill), cta: step.cta ? { label: fill(step.cta.label), url: link } : undefined, video: step.video, signoff: step.signoff ? fill(step.signoff) : '',
  };
  const mjml = stepToMjml(merged, brand, { link, thumbnailUrl });
  const compiled = await compileMjml(mjml);
  warnings.push(...compiled.errors);
  const html = await sanitizeEmailHtml(compiled.html);
  return { subject: fill(step.subject), preheader: merged.preheader, html, text: htmlToText(html), delayDays: step.delayDays, warnings };
}

// ---------- outputs: copy HTML, .html file, mail-merge CSV ----------

const csvCell = (v: unknown) => {
  const s = String(v ?? '');
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s; // a leading = + - @ would run as a spreadsheet formula
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

export type MergeContact = { email?: string; firstName?: string; lastName?: string; company?: string; link?: string; thumbnailUrl?: string; [k: string]: unknown }

/** One row per contact and step: the finished subject, text and HTML for a mail-merge. */
export async function mailMergeCsvFor(template: EmailTemplate, brand: Partial<BrandKit>, contacts: MergeContact[], opts: { fallbacks?: MergeValues } = {}): Promise<string> {
  const lines = ['Email,First Name,Last Name,Company,Step,Send After Days,Subject,Body,HTML,Link,Thumbnail'];
  for (const c of contacts) {
    for (let i = 0; i < template.steps.length; i += 1) {
      const r = await renderEmail(template.steps[i], brand, { values: contactTokenValues(c), fallbacks: opts.fallbacks, link: c.link, thumbnailUrl: c.thumbnailUrl });
      lines.push([c.email, c.firstName, c.lastName, c.company, i + 1, r.delayDays, r.subject, r.text, r.html, c.link, c.thumbnailUrl].map(csvCell).join(','));
    }
  }
  return `${lines.join('\r\n')}\r\n`;
}

/** Starts a browser download of text content. Browser only. */
export function downloadText(filename: string, content: string, mime = 'text/html;charset=utf-8'): void {
  const url = URL.createObjectURL(new Blob([content], { type: mime }));
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function copyHtml(html: string): Promise<boolean> {
  try {
    if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
      await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([html], { type: 'text/plain' }) })]);
      return true;
    }
    await navigator.clipboard.writeText(html);
    return true;
  } catch { return false; }
}
