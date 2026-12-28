/**
 * Keyword and topic analysis of the crawled pages, in-house (tokenizer, stopwords, TF-IDF, n-grams) plus compromise for
 * noun phrases. It reports terms FOUND ON THE SITE'S OWN PAGES. It has no search-volume, ranking or competitor data.
 */
import nlp from 'compromise';

export const KEYWORD_LABEL = 'Terms found on your pages and suggested topics';
export const KEYWORD_LIMITATION = 'This cannot provide Google search volumes or ranking history. It only counts words and phrases that appear on the crawled pages.';

export const STOPWORDS = new Set(('a about above after again against all also am an and any are as at be because been before being below between both but by can could did do does doing down during each few for from further had has have having he her here hers herself him himself his how i if in into is it its itself just let me more most my myself no nor not now of off on once only or other our ours ourselves out over own same she should so some such than that the their theirs them themselves then there these they this those through to too under until up us very was we were what when where which while who whom why will with would you your yours yourself yourselves ' +
  'get got make made new one two see use used using view call click home page pages site website menu skip content privacy policy terms cookies cookie accept copyright rights reserved login log sign search read learn contact us today free want need like just may might every many much well back top next previous share facebook twitter instagram linkedin youtube').split(' '));

/** Lower-case word tokens (letters, digits, inner apostrophes and hyphens), numbers-only and 1-letter tokens dropped. */
export function tokenize(text) {
  return (String(text || '').toLowerCase().match(/[a-z\u00c0-\u024f][a-z0-9\u00c0-\u024f'’-]*/g) || [])
    .map((t) => t.replace(/^['’-]+|['’-]+$/g, '').replace(/['’]s$/, ''))
    .filter((t) => t.length > 1);
}
export const contentTokens = (text) => tokenize(text).filter((t) => !STOPWORDS.has(t) && t.length > 2);

/** Contiguous n-grams whose first and last words are not stopwords, from a token list that keeps stopwords inside. */
export function ngrams(text, n) {
  const toks = tokenize(text); const out = [];
  for (let i = 0; i + n <= toks.length; i += 1) {
    const w = toks.slice(i, i + n);
    if (STOPWORDS.has(w[0]) || STOPWORDS.has(w[n - 1]) || w.some((x) => x.length < 2)) continue;
    if (w.every((x) => STOPWORDS.has(x))) continue;
    if (n === 2 && STOPWORDS.has(w[1])) continue;
    out.push(w.join(' '));
  }
  return out;
}

const count = (arr) => { const m = new Map(); arr.forEach((x) => m.set(x, (m.get(x) || 0) + 1)); return m; };

/** TF-IDF across pages: one score per term (sum of tf*idf over pages), with the pages and counts it was found on. */
export function tfidf(docs, tokensOf = contentTokens) {
  const perDoc = docs.map((d) => count(tokensOf(d.text)));
  const N = docs.length || 1; const df = new Map();
  perDoc.forEach((m) => { for (const t of m.keys()) df.set(t, (df.get(t) || 0) + 1); });
  const scores = new Map();
  perDoc.forEach((m, i) => {
    const total = [...m.values()].reduce((a, b) => a + b, 0) || 1;
    for (const [t, c] of m) {
      const idf = Math.log((1 + N) / (1 + df.get(t))) + 1;
      const e = scores.get(t) || { term: t, score: 0, count: 0, pages: [] };
      e.score += (c / total) * idf; e.count += c; e.pages.push(docs[i].url); scores.set(t, e);
    }
  });
  return [...scores.values()].map((e) => ({ ...e, score: Math.round(e.score * 10000) / 10000 })).sort((a, b) => b.score - a.score);
}

/** Noun phrases via compromise, kept to 2 to 4 words with no stopword at the edges. */
export function nounPhrases(text, limit = 40) {
  const sample = String(text || '').slice(0, 12000);
  let phrases;
  try { phrases = nlp(sample).nouns().out('array'); } catch { phrases = []; }
  const counts = count(phrases.map((p) => tokenize(p).filter((w, i, a) => !(STOPWORDS.has(w) && (i === 0 || i === a.length - 1))).join(' ')).filter((p) => { const w = p.split(' '); return w.length >= 2 && w.length <= 4 && w.every((x) => x.length > 1) && !w.every((x) => STOPWORDS.has(x)); }));
  return [...counts].map(([phrase, c]) => ({ phrase, count: c })).sort((a, b) => b.count - a.count).slice(0, limit);
}

const GENERIC_PAGES = [
  { slug: 'about', re: /about|our[- ]story|who we are|team/i, suggestion: 'An About page that says who runs the business, how long it has operated and where.' },
  { slug: 'contact', re: /contact|get[- ]in[- ]touch/i, suggestion: 'A Contact page with the address, phone, opening hours, a form and a map.' },
  { slug: 'pricing', re: /pric|cost|rates|packages|plans/i, suggestion: 'A Pricing or "How much does it cost" page with typical ranges.' },
  { slug: 'reviews', re: /review|testimonial|case[- ]stud|portfolio|our[- ]work|gallery/i, suggestion: 'A Reviews, Testimonials or Our Work page that shows real results.' },
  { slug: 'faq', re: /faq|questions/i, suggestion: 'An FAQ page answering the questions customers ask before they book.' },
  { slug: 'areas', re: /service[- ]area|areas|locations?|serving|near[- ]me/i, suggestion: 'A Service Area page listing the towns or neighbourhoods you serve (helps local searches).' },
];

/**
 * @param {{url:string,title:string,description?:string,h1?:string[],headings?:{level:number,text:string}[],text:string,internalLinks?:string[],navLabels?:string[]}[]} pages crawled pages
 */
export function analyzeKeywords(pages, { limit = 25 } = {}) {
  const docs = pages.map((p) => ({ url: p.url, text: `${p.title}. ${p.h1.join('. ')}. ${(p.headings || []).map((h) => h.text).join('. ')}. ${p.text}` }));
  const terms = tfidf(docs).filter((t) => t.count >= 2).slice(0, limit);
  const all = docs.map((d) => d.text).join(' \n ');
  const bi = [...count(ngrams(all, 2))].filter(([, c]) => c >= 2).map(([term, c]) => ({ term, count: c })).sort((a, b) => b.count - a.count).slice(0, limit);
  const tri = [...count(ngrams(all, 3))].filter(([, c]) => c >= 2).map(([term, c]) => ({ term, count: c })).sort((a, b) => b.count - a.count).slice(0, 15);
  const phrases = nounPhrases(all, 40).filter((p) => p.count >= 2).slice(0, 25);

  // Topic suggestions: prominent phrases that no page is named after.
  const named = (phrase) => pages.some((p) => `${p.title} ${p.h1.join(' ')} ${p.url}`.toLowerCase().includes(phrase.replace(/ /g, '-')) || `${p.title} ${p.h1.join(' ')} ${p.url}`.toLowerCase().includes(phrase));
  const candidates = [...phrases.map((p) => ({ term: p.phrase, count: p.count })), ...bi.map((b) => ({ term: b.term, count: b.count }))];
  const seen = new Set(); const missingServicePages = [];
  for (const c of candidates) {
    if (c.count < 3 || seen.has(c.term) || named(c.term)) continue;
    seen.add(c.term);
    missingServicePages.push({ term: c.term, count: c.count, suggestion: `"${c.term}" appears ${c.count} times across the site but no page title, heading or address is about it. Consider a dedicated page for it.` });
    if (missingServicePages.length >= 8) break;
  }
  const haystack = pages.map((p) => `${p.url} ${p.title} ${(p.navLabels || []).join(' ')}`).join(' ');
  const missingStandardPages = GENERIC_PAGES.filter((g) => !g.re.test(haystack)).map((g) => ({ slug: g.slug, suggestion: g.suggestion }));

  const topicSuggestions = [
    ...missingServicePages.map((m) => m.suggestion),
    ...missingStandardPages.map((m) => m.suggestion),
  ];
  return { label: KEYWORD_LABEL, limitation: KEYWORD_LIMITATION, pagesAnalysed: pages.length, topTerms: terms, bigrams: bi, trigrams: tri, nounPhrases: phrases, missingServicePages, missingStandardPages, topicSuggestions };
}

/**
 * Internal-linking suggestions: (1) pages with few or no inbound links, (2) text on one page that names another page's
 * topic without linking to it. Pure and capped.
 */
export function suggestInternalLinks(pages, { limit = 15 } = {}) {
  const out = [];
  if (pages.length < 2) return out;
  const norm = (u) => u.replace(/\/$/, '');
  const inbound = new Map(pages.map((p) => [norm(p.url), 0]));
  pages.forEach((p) => new Set(p.internalLinks.map(norm)).forEach((l) => { if (inbound.has(l) && l !== norm(p.url)) inbound.set(l, inbound.get(l) + 1); }));
  const home = pages[0];
  pages.slice(1).forEach((p) => { if ((inbound.get(norm(p.url)) || 0) <= 1) out.push({ kind: 'weakly-linked', from: home.url, to: p.url, anchor: (p.h1[0] || p.title || '').slice(0, 60), reason: `${p.url} has ${inbound.get(norm(p.url)) || 0} internal link(s) pointing to it.` }); });
  const topicOf = (p) => (p.h1[0] || (p.title || '').split(/[|\u2013\u2014-]/)[0] || '').trim().toLowerCase();
  for (const a of pages) {
    const linked = new Set(a.internalLinks.map(norm));
    for (const b of pages) {
      if (a === b || linked.has(norm(b.url))) continue;
      const topic = topicOf(b);
      if (topic.split(' ').length >= 2 && topic.length >= 8 && a.text.toLowerCase().includes(topic)) out.push({ kind: 'mentioned-not-linked', from: a.url, to: b.url, anchor: topic, reason: `${a.url} mentions "${topic}" but does not link to ${b.url}.` });
    }
  }
  return out.slice(0, limit);
}
