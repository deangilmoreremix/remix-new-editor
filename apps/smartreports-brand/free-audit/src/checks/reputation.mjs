// How customers sound, from the testimonials and reviews the site publishes: VADER (a rules-based sentiment scorer for short texts, no model, no
// key) scores each quote, and review markup (schema.org Review / AggregateRating) is read for the rating the site claims. Only what the site itself
// shows is read; Google and Yelp reviews need their own keys and are not part of this audit.
import vader from 'vader-sentiment';
import { clip, finding as f, readable, result } from '../util.mjs';

const QUOTE = 'blockquote, [class*="testimonial" i], [class*="review" i], [itemprop="reviewBody"], [class*="quote" i]';

function quotesOf(pages) {
  const seen = new Set();
  const quotes = [];
  for (const p of pages.slice(0, 5)) p.$(QUOTE).each((_, el) => {
    const t = p.$(el).text().replace(/\s+/g, ' ').trim();
    // A container that wraps many quotes would be one huge "quote": keep single quotes of a sensible length only.
    if (t.length < 25 || t.length > 600 || p.$(el).find('p,li,blockquote,div,article').length > 6 || new Set(t.toLowerCase().split(' ')).size < 5) return;
    const k = t.slice(0, 80).toLowerCase();
    if (seen.has(k)) return;
    seen.add(k);
    quotes.push(t);
  });
  return quotes.slice(0, 30);
}

function ratingOf(pages) {
  for (const p of pages) {
    let found = null;
    p.$('script[type="application/ld+json"]').each((_, el) => {
      try {
        const walk = (n) => { if (!n || typeof n !== 'object' || found) return; if (n.aggregateRating) { const a = n.aggregateRating; const v = Number(a.ratingValue); const c = Number(a.reviewCount || a.ratingCount); if (v > 0 && v <= (Number(a.bestRating) || 5)) found = { value: v, count: Number.isFinite(c) ? c : null, best: Number(a.bestRating) || 5 }; } Object.values(n).forEach(walk); };
        walk(JSON.parse(p.$(el).text()));
      } catch { /* not valid JSON-LD */ }
    });
    if (found) return found;
  }
  return null;
}

export function reputation(ctx) {
  const pages = ctx.pages.filter(readable); // an error page's text is not the business's reviews
  const quotes = quotesOf(pages);
  const rating = ratingOf(pages);
  if (!quotes.length && !rating) return null;
  const out = [];
  const data = { quotes: quotes.length, rating, positive: 0, negative: 0, neutral: 0, average: null, examples: [] };

  if (rating) out.push(f(rating.value / rating.best >= 0.8 ? 'pass' : 'warn', `The site shows a rating of ${rating.value} out of ${rating.best}${rating.count ? ` from ${rating.count} reviews` : ''} in its structured data.`, rating.value / rating.best >= 0.8 ? undefined : 'Ask happy customers for reviews to lift the average, and respond to the critical ones.', 1));
  if (quotes.length) {
    const scored = quotes.map((t) => ({ t, c: vader.SentimentIntensityAnalyzer.polarity_scores(t).compound }));
    data.positive = scored.filter((s) => s.c >= 0.35).length;
    data.negative = scored.filter((s) => s.c <= -0.35).length;
    data.neutral = scored.length - data.positive - data.negative;
    data.average = Math.round((100 * scored.reduce((n, s) => n + s.c, 0)) / scored.length) / 100;
    data.examples = scored.sort((a, b) => b.c - a.c).slice(0, 2).map((s) => ({ text: clip(s.t, 140), score: Math.round(100 * s.c) / 100 }));
    out.push(f(data.average >= 0.35 ? 'pass' : data.average >= 0.1 ? 'warn' : 'fail', `${quotes.length} customer quote${quotes.length > 1 ? 's' : ''} on the site: ${data.positive} read as clearly positive, ${data.neutral} neutral, ${data.negative} negative.`,
      data.average >= 0.35 ? undefined : 'Lead with quotes that name a specific result (“fixed the same day”, “saved us $400”); they persuade more than general praise.', 1));
    if (data.negative) out.push(f('warn', `${data.negative} of the quotes read as negative. A testimonial that sounds critical hurts more than it helps.`, 'Check those quotes are real endorsements.', 1));
    if (quotes.length < 3) out.push(f('info', 'Three or more quotes make the proof more convincing.'));
  }
  return result('reputation', 'Customer voice', out, data);
}
