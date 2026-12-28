// src/lib/outreach/localWriter.js
//
// "Write with a model on this device": prompts, the facts a draft may use, and the grounding check. Pure functions, no model and no
// network here; the model call itself is passed in (`generate`), so this file is tested without one.
//
// The rules this file enforces:
//   1. A draft may use only (a) the prospect's APPROVED research facts (researchValues), (b) the contact's own fields and (c) text the user typed.
//   2. Every number, price, name, place or claim in the output that is not in those facts is FLAGGED and shown to the user. Nothing is silently accepted
//      and nothing is silently removed.
//   3. Nothing here sends or applies a draft. The studio shows it and the user accepts it.
import { researchValues } from './research/personalize.js';
import { contactValues, fillTemplate, GREETING_LIMIT, CTA_LIMIT } from './draft.js';

const MAX_FACT = 300;
const MAX_USER = 1200;
const MAX_TONE = 120;
const norm = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const lower = (s) => norm(s).toLowerCase();

/** The kinds of text the helper writes. `words` is the target length; `lines` marks a one-per-line answer. */
export const LOCAL_TASKS = Object.freeze({
  script: { label: 'Outreach script', words: 90, fills: 'script', ask: 'Write a short script to read aloud on camera to the prospect. Short sentences, one per line. Start with the line [pause] on its own (the greeting is added there).' },
  promo: { label: 'Product or service promotion', words: 100, fills: 'script', ask: 'Write a short script in which the sender promotes the product or service described in the sender\'s notes, in plain words, to this prospect. Mention the prospect\'s business only with the facts given. Short sentences, one per line. Start with the line [pause] on its own.' },
  teleprompter: { label: 'Teleprompter script', words: 120, fills: 'script', ask: 'Write a script to read from a teleprompter. Short lines, one thought per line, easy to say aloud.' },
  // The greeting field holds GREETING_LIMIT characters (and is what the free local voice speaks per prospect), so the intro is one short line.
  intro: { label: 'Video intro', words: 12, limit: GREETING_LIMIT, fills: 'greeting', ask: `Write one short greeting line (under ${GREETING_LIMIT} characters) said at the very start of the video.` },
  headline: { label: 'Headline', words: 10, fills: 'header', ask: 'Write one headline (under 70 characters) for the page that holds the video.' },
  description: { label: 'Description', words: 40, fills: 'message', ask: 'Write a two-sentence description of the video for the page under it.' },
  cta: { label: 'Call to action', words: 4, limit: CTA_LIMIT, fills: 'cta', ask: 'Write one button label of 2 to 4 words that asks for the next step.' },
  emailIntro: { label: 'Email intro', words: 50, fills: 'email', ask: 'Write the opening of an email that introduces the personal video. Put {{link}} on its own line after it.' },
  message: { label: 'Outreach message', words: 60, fills: null, ask: 'Write a short message (for chat or a DM) that introduces the video and asks for a reply. Put {{link}} on its own line.' },
  thumbnail: { label: 'Thumbnail headline', words: 6, fills: 'thumbText', ask: 'Write the short text printed on the video thumbnail (under 40 characters).' },
  landing: { label: 'Landing-page headline', words: 12, fills: 'header', ask: 'Write the large headline at the top of the landing page (under 80 characters).' },
  summary: { label: 'Video summary', words: 50, fills: null, ask: 'Summarise the transcript below in two or three sentences.', needsTranscript: true },
  chapters: { label: 'Chapters', words: 60, fills: 'chapters', ask: 'Give each timestamp below a short chapter title (3 to 6 words). Reply with one line per chapter: the timestamp, a space, the title.', needsTranscript: true, lines: true },
});
export const LOCAL_TASK_IDS = Object.keys(LOCAL_TASKS);

const FACT_LABELS = {
  businessname: 'Business name', product: 'Product', service: 'Service', industry: 'Industry', city: 'City', location: 'Location', offer: 'Published offer', testimonial: 'Customer quote (permission given)',
  productdescription: 'Chosen product description', productprice: 'Chosen product price', productlink: 'Chosen product link', servicedescription: 'Chosen service description', serviceprice: 'Chosen service price', bookinglink: 'Chosen service booking link',
  firstname: 'Prospect first name', lastname: 'Prospect last name', company: 'Prospect company', jobtitle: 'Prospect job title', website: 'Website',
};

/**
 * The facts a draft may use: approved research (or the user's own overrides), plus the contact's own fields. Anything unapproved is absent.
 * @returns {{ facts:{key:string,label:string,value:string,from:'research'|'contact'}[], left:{token:string,reason:string}[] }}
 */
export function collectFacts({ contact = {}, research = null, now = Date.now() } = {}) {
  const rv = research ? researchValues(research, { now }) : { values: {}, left: [] };
  const facts = [];
  const seen = new Set();
  const add = (key, value, from) => { const v = norm(value).slice(0, MAX_FACT); if (v && !seen.has(key)) { seen.add(key); facts.push({ key, label: FACT_LABELS[key] || key, value: v, from }); } };
  for (const [k, v] of Object.entries(contactValues(contact || {}))) if (['firstname', 'lastname', 'company', 'jobtitle', 'website'].includes(k)) add(k, v, 'contact');
  for (const [k, v] of Object.entries(rv.values)) add(k, v, 'research');
  return { facts, left: rv.left };
}


// One worked example per kind. Small models follow a shown example far better than an instruction; the example uses made-up facts (below), never the
// real prospect's, and every line of it uses only those facts.
const EXAMPLE = Object.freeze({
  facts: [
    { key: 'firstname', label: 'Prospect first name', value: 'Sam' },
    { key: 'company', label: 'Prospect company', value: 'Bayside Plumbing' },
    { key: 'service', label: 'Service', value: 'drain cleaning' },
    { key: 'city', label: 'City', value: 'Austin' },
  ],
  userText: 'I make short personal videos for local businesses. I made one that explains how drain cleaning works. I want to ask for a 10 minute call.',
  transcript: [{ at: '0:00', text: 'Hi Sam, this is a short video for Bayside Plumbing.' }, { at: '0:15', text: 'Drain cleaning starts with a camera check of the pipe.' }, { at: '0:40', text: 'Pick a time for a 10 minute call.' }],
  out: {
    script: '[pause]\nI made this short video for Bayside Plumbing.\nI make quick personal videos for local businesses.\nThis one explains how drain cleaning works, so your Austin customers know what to expect.\nIf it sounds useful, pick a time for a 10 minute call.',
    promo: '[pause]\nI make short personal videos for local businesses.\nThis one explains how drain cleaning works, made for Bayside Plumbing.\nIf that sounds useful, pick a time for a 10 minute call.',
    teleprompter: '[pause]\nI made this short video for Bayside Plumbing.\nIt explains how drain cleaning works.\nIf you like it, pick a time for a 10 minute call.\nThanks for watching.',
    intro: 'Hi {{firstname}}, I made this short video for Bayside Plumbing.',
    headline: 'Drain cleaning, explained for Bayside Plumbing',
    description: 'A short video I made for Bayside Plumbing about how drain cleaning works. Pick a time for a 10 minute call if it is useful.',
    cta: 'Book a 10 minute call',
    emailIntro: 'Hi {{firstname}},\n\nI made a short video for Bayside Plumbing that explains how drain cleaning works.\n\n{{link}}',
    message: 'Hi {{firstname}}, I made a short video for Bayside Plumbing about drain cleaning. Take a look and tell me what you think.\n{{link}}',
    thumbnail: 'A video for Bayside Plumbing',
    landing: 'Drain cleaning, explained for Austin',
    summary: 'A short video for Bayside Plumbing. It explains that drain cleaning starts with a camera check of the pipe, then invites Sam to pick a time for a 10 minute call.',
    chapters: '0:00 Hello Bayside Plumbing\n0:15 Camera check of the pipe\n0:40 Pick a time for a call',
  },
});

const factLines = (facts) => (facts.length ? facts.map((f) => `- ${f.label}: ${f.value}`).join('\n') : '- (no facts about the prospect are available)');

/**
 * The chat messages for one task. Tells the model to use only the facts and the user's text, and to say nothing it cannot support.
 * `transcript` is [{ at:'0:42', text }] for the summary and chapters tasks (the user's own recording).
 */
export function buildLocalMessages(task, { facts = [], userText = '', language = 'English', useName = true, transcript = [], tone = '' } = {}) {
  const t = LOCAL_TASKS[task];
  if (!t) throw new Error(`Unknown kind: ${task}`);
  const name = useName ? 'Where the prospect\'s first name belongs, write {{firstname}} exactly.' : 'Do not address the prospect by name.';
  const system = [
    'You are a copywriter. You write short outreach text for a sender to use when contacting a prospect.',
    'The sender is the person who makes the video. The prospect is the person who receives it. Always write as the sender, speaking to the prospect, never as the prospect\'s business.',
    'Use ONLY the facts and the sender\'s notes you are given. Do not add any number, price, percentage, name, place, date, award, result or promise that is not in them. If you lack a fact, use plain generic wording.',
    `No hashtags, no emojis, no markdown, no placeholders other than {{firstname}} and {{link}}. Write in ${norm(language) || 'English'}. ${name} Reply with the requested text only, in the same form as the earlier example.`,
  ].join(' ');
  const body = (f, notes, tr, withTone = false) => {
    const first = f.find((x) => x.key === 'firstname')?.value;
    const company = f.find((x) => x.key === 'company')?.value || f.find((x) => x.key === 'businessname')?.value;
    const who = useName && first ? `${first}${company ? ` at ${company}` : ''}` : company ? `someone at ${company}` : 'the prospect';
    const parts = [`Task: ${t.ask}`, `The prospect is ${who}. You are the sender, writing to them. You do not work at their company and you do not offer their service.`, `Facts you may use about the prospect (they describe the prospect and their business, not you):\n${factLines(f)}`, `What you, the sender, want to say (you are the person who makes the video):\n${norm(notes).slice(0, MAX_USER) || '(nothing specific: keep it generic)'}`];
    if (t.needsTranscript) parts.push(`Transcript of the video:\n${tr.slice(0, 60).map((l) => `${l.at} ${norm(l.text).slice(0, 200)}`).join('\n') || '(none)'}`);
    const voice = withTone ? norm(tone).slice(0, MAX_TONE) : '';
    if (voice) parts.push(`Tone of voice: ${voice}. This changes only how it sounds. It adds no facts.`);
    parts.push(`Length: about ${t.words} words at most.`);
    return parts.join('\n\n');
  };
  return [
    { role: 'system', content: system },
    { role: 'user', content: body(EXAMPLE.facts, EXAMPLE.userText, EXAMPLE.transcript) },
    { role: 'assistant', content: EXAMPLE.out[task] },
    { role: 'user', content: body(facts, userText, transcript, true) },
  ];
}

/**
 * The greeting is ONE template spoken to every prospect ({{firstname}}, {{company}}). A draft written for one prospect names that prospect's business
 * in plain words; kept as it is, every other prospect would hear the wrong company. Swap the prospect's own business name (contact company and
 * approved business name) for {{company}} so each prospect hears their own.
 */
export function tokenizeCompany(text, { contact = {}, facts = [] } = {}) {
  const names = [...new Set([contact?.company, ...facts.filter((f) => f.key === 'businessname' || f.key === 'company').map((f) => f.value)].map(norm).filter((n) => n.length >= 3))].sort((a, b) => b.length - a.length);
  let out = String(text ?? '');
  for (const n of names) {
    const re = new RegExp(`(?<![\\p{L}\\p{N}])${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`, 'giu');
    // A one-word name that also appears in ordinary lowercase prose ("next week works for Next") is ambiguous: replace only the occurrences written
    // exactly like the name that was supplied and not at the start of a sentence, so the plain word is left alone.
    const ambiguous = !/\s/.test(n) && n !== n.toLowerCase() && new RegExp(`(?<![\\p{L}\\p{N}])${n.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`, 'u').test(out);
    out = out.replace(re, (m, offset, whole) => {
      if (ambiguous && (m !== n || /(?:^|[.!?\n]\s*)$/.test(whole.slice(0, offset)))) return m;
      return '{{company}}';
    });
  }
  return out;
}

/**
 * Fit text into a field that holds `limit` characters without cutting a word, a {{token}} or (when a whole sentence fits) a sentence in half.
 * Returns the text unchanged when it already fits.
 */
export function fitText(text, limit) {
  const s = norm(text);
  if (!limit || s.length <= limit) return s;
  const cut = s.slice(0, limit);
  const sentence = cut.match(/^[\s\S]*[.!?](?=\s|$)/);
  if (sentence && sentence[0].length >= limit * 0.4) return sentence[0].trim();
  let out = cut.replace(/\{\{[^}]*$/, '').replace(/\s+\S*$/, '').replace(/[\s,;:–-]+$/, '').trim();
  if (!out) out = cut.trim();
  return out;
}

/**
 * A script as it should be spoken: the [pause] cue lines and {{link}} are dropped and {{firstname}} / {{company}} are filled from the prospect
 * (or the campaign's fallback words), so the free local voice reads clean sentences.
 */
export function spokenScript(text, contact = {}, fallbacks = {}) {
  const lines = String(text ?? '').split('\n').map((l) => l.trim()).filter((l) => l && !/^\[pause\]$/i.test(l));
  return fillTemplate(lines.join(' ').replace(/\{\{\s*link\s*\}\}/gi, ''), contactValues(contact || {}), fallbacks).replace(/\s+/g, ' ').trim();
}

// Labels the request itself uses; a reply that repeats one has run on into the prompt.
const PROMPT_ECHO = /^(?:tone of voice|length|task|facts you may use(?: about the prospect)?(?: \([^)]*\))?|what (?:you, )?the sender (?:wants|want) to say(?: \([^)]*\))?|transcript of the video)\s*:/i;

/**
 * A small model can fall into a loop and repeat its own lines until it runs out of room. Cut the reply at the first line it says twice, and drop a last
 * script line that was cut off by the length limit (no end mark), so the draft ends on a whole sentence.
 */
function dropLoops(text, task) {
  const seen = new Set(); const out = [];
  for (const line of text.split('\n')) {
    const k = lower(line).replace(/[^\p{L}\p{N} ]/gu, '').trim();
    if (k && seen.has(k)) break;
    if (k) seen.add(k);
    out.push(line);
  }
  const lines = out.filter((l, i) => l.trim() || i < out.length - 1);
  const last = lines[lines.length - 1]?.trim() || '';
  if (['script', 'teleprompter', 'promo'].includes(task) && lines.length > 2 && last && !/[.!?"”)\]}]$/.test(last)) lines.pop();
  return lines.join('\n').trim();
}

/** Trim a model reply to the text: no code fences, no quotes around the whole reply, no leading label. */
export function cleanReply(text, task) {
  let s = String(text ?? '').replace(/^```\w*\n?|```$/g, '').trim();
  s = s.replace(/^(here(?:'s| is)[^\n:]*:|sure[^\n:]*:)\s*/i, '').trim();
  // A small model sometimes goes on to repeat the request's own labels ("Tone of voice: ...", "Length: ..."). Cut the reply at the first such line.
  s = s.split('\n').reduce((acc, line) => (acc.stop || PROMPT_ECHO.test(line.trim()) ? { ...acc, stop: true } : { ...acc, out: [...acc.out, line] }), { out: [], stop: false }).out.join('\n').trim();
  if (/^".*"$/s.test(s) && !s.slice(1, -1).includes('"')) s = s.slice(1, -1).trim();
  const t = LOCAL_TASKS[task];
  if (t && !t.lines && ['headline', 'cta', 'thumbnail', 'landing'].includes(task)) s = s.split('\n')[0].trim().replace(/^["'“]|["'”]$/g, '');
  s = dropLoops(s, task);
  s = s.replace(/\{\{\s*(?:first[_ -]?name|name|first)\s*\}\}/gi, '{{firstname}}').replace(/\[(?:insert |your )?link\]/gi, '{{link}}');
  return s.slice(0, 4000);
}

// ---------------------------------------------------------------- grounding check

const SMALL_WORDS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twenty: 20, thirty: 30, fifty: 50, hundred: 100, thousand: 1000, million: 1e6 };
// Words that start a sentence or are ordinary capitalised words that are not names.
const COMMON = new Set(('a an and are as at be but by can could do for from get got had has have he her here his how i if in into is it its just let like may me my no not of on or our out so some that the their them then there these they this to up us was we were what when where which who why will with would you your yours hi hello hey dear thanks thank regards best sincerely cheers please quick short video watch pick book call time today tomorrow monday tuesday wednesday thursday friday saturday sunday see reply tell let know look made make think thought idea ideas feel free if when after before while also still yet').split(' '));
// Ordinary words of 6+ letters that outreach copy uses without adding a fact. Any other long word that is not in the facts is shown as a "detail".
const GENERIC = new Set(('about above after again always another anything around because before better between booked check chosen coming company contact could create definitely different during easily either enough everyone example explain follow friendly further getting happy having helpful helps ideas include inside instead interest introduce introduction itself knowing letting little looking making maybe message minute minutes moment months nothing number offer offering other others people personal please possible quick quickly rather really record recorded recording remember reply request right second seconds share should simple simply someone something sometimes started story summary talking thanks thinking thought through together tomorrow towards understand useful wanted watch watching website welcome whether without wonder working worth would write writing yours yourself').split(' '));
const stem = (w) => w.replace(/(?:ing|ed|es|s|ly)$/, '');
const CLAIM_WORDS = [
  [/\b(?:best|#\s?1|number one|no\.?\s?1|leading|top[- ]rated|award[- ]winning|world[- ]class|unmatched|unrivall?ed)\b/i, 'a superlative or ranking'],
  [/\b(?:guarantee[ds]?|guaranteed|risk[- ]free|proven|certified|trusted by|used by|loved by|as seen (?:in|on))\b/i, 'a guarantee or proof'],
  [/\b(?:free|discount|% off|save|saving|cheaper|lowest price|no cost)\b/i, 'a price or offer'],
  [/\b(?:increase[ds]?|boost(?:ed|s)?|doubl(?:e|ed)|tripl(?:e|ed)|grow(?:th|n)|grew|gained|earned|saved|generated|more (?:leads|sales|customers|revenue)|roi|results?)\b/i, 'a result'],
  // A testimonial or review is a customer's own words. Only an approved quote (a fact) may appear; the model may not write one.
  [/\b(?:customers?|clients?|patients?|users?|people|everyone|neighbou?rs)\s+(?:say|said|says|love|loved|loves|rave|raved|praise|praised|trust|trusted|recommend|recommended)\b/i, 'a customer opinion or testimonial'],
  [/\b(?:5|five)[- ]stars?\b|\brated\b|\b(?:reviews?|testimonials?)\b/i, 'a rating or review'],
  [/\b(?:for (?:years|decades)|years of|decades of|a long time)\b/i, 'a track record'],
  [/\b(?:since|for|over|more than|nearly|almost|around)\s+\d+\s*(?:\+\s*)?(?:years?|months?|customers|clients|projects|reviews|stores|locations)\b/i, 'a track record'],
];

const digitsIn = (s) => [...String(s).matchAll(/\$?\s?\d[\d,]*(?:\.\d+)?\s?(?:%|k\b|m\b)?/gi)].map((m) => m[0].replace(/[\s,$]/g, '').toLowerCase());
const stripTokens = (s) => String(s).replace(/\{\{[^}]*\}\}/g, ' ');

/**
 * Check a draft against the supplied facts. Returns what is NOT supported, so the user can see it.
 * `allowed` is every string the draft may repeat (fact values, the user's notes, transcript text).
 * @returns {{ ok:boolean, flags:{kind:'number'|'price'|'name'|'claim'|'link'|'detail', text:string, why:string}[] }}
 */
export function groundingCheck(output, { facts = [], userText = '', transcript = [] } = {}) {
  const text = stripTokens(output);
  const corpus = lower([...facts.map((f) => f.value), userText, ...transcript.flatMap((l) => [l.at, l.text])].join(' \n '));
  const corpusNums = new Set(digitsIn(corpus));
  const corpusWords = new Set(corpus.match(/[\p{L}\p{N}'’-]+/gu) || []);
  const flags = [];
  const push = (kind, t, why) => { if (!flags.some((f) => f.kind === kind && f.text.toLowerCase() === t.toLowerCase())) flags.push({ kind, text: t, why }); };

  // numbers and prices (digits)
  for (const m of text.matchAll(/(\$|€|£)?\s?\d[\d,]*(?:\.\d+)?\s?(?:%|k\b|m\b)?/gi)) {
    const raw = m[0].trim(); const key = raw.replace(/[\s,$€£]/g, '').toLowerCase();
    if (corpusNums.has(key) || corpusNums.has(key.replace(/%|k|m$/i, ''))) continue;
    // a timestamp like 0:42 in chapters is checked as part of the transcript text above
    push(m[1] || /%/.test(raw) ? 'price' : 'number', raw, m[1] ? 'a price that is not in your facts' : /%/.test(raw) ? 'a percentage that is not in your facts' : 'a number that is not in your facts');
  }
  // number words
  for (const m of text.matchAll(new RegExp(`\\b(${Object.keys(SMALL_WORDS).join('|')})\\b`, 'gi'))) {
    const w = m[1].toLowerCase();
    if (['one'].includes(w)) continue; // "one of", "one minute": too common to be a claim
    if (!corpusWords.has(w) && !corpusNums.has(String(SMALL_WORDS[w]))) push('number', m[1], 'a number that is not in your facts');
  }
  // placeholders the studio does not fill
  for (const m of output.matchAll(/\{\{\s*([A-Za-z0-9_]+)\s*\}\}|\[[A-Z][A-Za-z' ]{2,24}\]/g)) {
    if (m[1] && ['firstname', 'link', 'company', 'lastname'].includes(m[1].toLowerCase())) continue;
    if (m[0].toLowerCase() === '[pause]') continue;
    push('claim', m[0], 'a placeholder that nothing fills in');
  }
  // links and emails
  for (const m of text.matchAll(/(?:https?:\/\/|www\.)[^\s)]+|[\w.+-]+@[\w-]+\.[\w.-]+/gi)) if (!corpus.includes(m[0].toLowerCase().replace(/[.,;]+$/, ''))) push('link', m[0], 'a link or address that is not in your facts');
  // claims
  for (const [re, why] of CLAIM_WORDS) {
    // every match counts: a supported word ("generated" in the notes) must not hide a later unsupported claim ("boost")
    for (const m of text.matchAll(new RegExp(re.source, re.flags.includes('g') ? re.flags : `${re.flags}g`))) if (!corpus.includes(m[0].toLowerCase())) push('claim', m[0], `${why} that is not in your facts`);
  }
  // quotations: words put in someone's mouth. Only text that is already in the facts or your notes may be quoted.
  for (const m of text.matchAll(/["“]([^"”]{10,})["”]/g)) if (!corpus.includes(lower(m[1]))) push('claim', `“${norm(m[1]).slice(0, 40)}”`, 'a quotation that is not in your facts (a testimonial must come from an approved quote)');
  // names and places: capitalised words that are not the start of a sentence and not in the facts
  const sentences = text.split(/(?<=[.!?\n])\s+/);
  for (const s of sentences) {
    const words = [...s.matchAll(/[\p{L}][\p{L}'’-]*/gu)];
    words.forEach((m, i) => {
      const w = m[0];
      if (!/^\p{Lu}/u.test(w) || w.length < 2) return;
      const lw = w.toLowerCase().replace(/['’]s$/, '');
      if (/^(?:i|we|you|he|she|it|they|that|there|let|here|what|who)['’](?:m|ll|d|ve|re|s|t)$/i.test(w)) return; // contractions: I'm, we're
      if (i === 0 || COMMON.has(lw) || corpusWords.has(lw) || corpusWords.has(`${lw}s`)) return;
      if (/^\p{Lu}+$/u.test(w) && w.length <= 3) return; // CTA, AI
      push('name', w, 'a capitalised word that is not in your facts (a name, place or brand?)');
    });
  }
  // details: long words that are in neither the facts, your notes nor the ordinary outreach vocabulary (a treatment, a feature, a benefit that was invented)
  const corpusStems = new Set([...corpusWords].map(stem));
  const seenDetail = new Set();
  for (const m of text.matchAll(/\b[a-z][a-z'’-]{5,}\b/g)) {
    const w = m[0]; const st = stem(w);
    if (/['’](?:re|ll|ve|m|d|s|t)$/.test(w)) continue; // contractions and possessives
    if (GENERIC.has(w) || GENERIC.has(st) || corpusWords.has(w) || corpusStems.has(st) || seenDetail.has(st)) continue;
    seenDetail.add(st);
    if (seenDetail.size <= 12) push('detail', w, 'a detail that is not in your facts');
  }
  return { ok: flags.length === 0, flags };
}

/** One sentence the studio shows with the flags. */
export function describeFlags(flags) {
  if (!flags.length) return 'Every number, name and claim in this draft matches the facts you supplied.';
  return `${flags.length} thing${flags.length === 1 ? '' : 's'} in this draft ${flags.length === 1 ? 'is' : 'are'} not in your facts: ${flags.slice(0, 8).map((f) => `"${f.text}"`).join(', ')}. Check ${flags.length === 1 ? 'it' : 'them'} before you use the draft.`;
}

/** Chapters: keep only lines that start with a timestamp you supplied; the model may not invent one. */
export function parseChapters(reply, transcript = []) {
  const allowed = new Map(transcript.map((l) => [l.at, l]));
  const out = []; const dropped = [];
  for (const line of String(reply || '').split('\n')) {
    const m = line.trim().match(/^(?:[-*\d.)\s]*)?(\d{1,2}:\d{2})\s*[-–:]?\s*(.+)$/);
    if (!m) continue;
    if (allowed.has(m[1])) out.push({ at: m[1], title: norm(m[2]).replace(/^["']|["']$/g, '').slice(0, 80) }); else dropped.push(m[1]);
  }
  return { chapters: out, dropped };
}

/**
 * Write one draft with the supplied `generate(messages, { signal, maxNewTokens, variant }) -> reply text` (variant 0 = the same answer every time; above 0 = a different wording).
 * Returns the draft plus the grounding result. It never applies the draft anywhere.
 */
export async function writeLocalDraft(task, input, { generate, signal } = {}) {
  const t = LOCAL_TASKS[task];
  if (!t) throw new Error(`Unknown kind: ${task}`);
  if (t.needsTranscript && !(input.transcript || []).length) throw new Error(`The ${t.label.toLowerCase()} is written from your recording's transcript. Add captions first.`);
  const messages = buildLocalMessages(task, input);
  const raw = await generate(messages, { signal, maxNewTokens: Math.min(200, Math.round(t.words * 1.5) + 16), variant: Number(input.variant) || 0 });
  let text = cleanReply(raw, task);
  if (!text) throw new Error('The model returned nothing. Try again, or use the built-in templates.');
  let chapters = null; let dropped = [];
  if (task === 'chapters') {
    const p = parseChapters(text, input.transcript);
    if (!p.chapters.length) throw new Error('The model did not return usable chapters. Try again.');
    chapters = p.chapters; dropped = p.dropped; text = chapters.map((c) => `${c.at} ${c.title}`).join('\n');
  }
  const grounding = groundingCheck(text, input);
  return { task, text, chapters, droppedTimestamps: dropped, grounding, message: describeFlags(grounding.flags) };
}
