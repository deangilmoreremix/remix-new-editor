// The checks every piece of model-written text goes through before it is shown, on the server (narrate.mjs) and in the browser (the Browser AI page): the model
// may only reword facts the audit already gave it. A number, price, address or promise that is not in the audit refuses the whole written part. Pure: no Node or
// browser APIs, so the same file is bundled into the browser page.

export const clean = (t) => String(t || '').replace(/\r/g, '').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, 2000);

const PROMISE = /\b(guarantee[ds]?|guaranteed results|will (?:definitely |certainly )?(?:increase|boost|double|triple|grow|improve|skyrocket)(?: your)? (?:revenue|sales|traffic|leads|rankings?|conversions?|profit)|(?:rank(?:ing)?|rank you) (?:#|number )?1\b|first page of google|top of google|risk[- ]free)\b/i;
const numbersOf = (t) => (String(t).match(/\d+(?:[.,]\d+)?/g) || []).map((n) => n.replace(',', '.'));
// Numbers that need no source because they are about the plan itself, not the business: the 30, 60 and 90 day periods, the 100-point score scale, and a small
// count of the model's own list ("the top 3 fixes"). Any other number, including a small one about the business ("30 enquiries a month"), must come from the audit.
const PLAN_CONTEXT = /\b(?:30|60|90)[- ]days?\b|\bout of 100\b|\/\s?100\b|\b(?:top|first|next|best|[1-5])\s+(?:[1-5]\s+)?(?:fix|fixes|steps?|priorities|areas|things|items|recommendations?|actions?)\b/gi;

/** The first reason a piece of model text must be refused, or null: a number, address, price or promise that the audit did not give it. */
export function unsupported(text, factsText) {
  // 80 and 80.00 are the same figure, so each number the audit gave is known in both spellings.
  const known = new Set(numbersOf(factsText).flatMap((n) => [n, String(Number(n))]));
  const prose = String(text).replace(PLAN_CONTEXT, ' ');
  if (PROMISE.test(text)) return 'it promised a result';
  const prices = (s) => (String(s).match(/[$£€]\s?\d[\d,]*(?:\.\d+)?|\b\d[\d,]*(?:\.\d+)?\s?(?:usd|gbp|eur|dollars|pounds|euros)\b/gi) || []).map((x) => String(Number(((x.match(/\d[\d,]*(?:\.\d+)?/) || [''])[0]).replace(/,/g, ''))));
  const knownPrices = new Set(prices(factsText));
  for (const pr of prices(text)) if (!knownPrices.has(pr)) return 'it quoted a price';
  for (const n of numbersOf(prose)) if (!known.has(n)) return `it used the number ${n}, which is not in the audit`;
  for (const u of String(text).match(/https?:\/\/\S+|www\.\S+|[\w.-]+@[\w.-]+\.[a-z]{2,}/gi) || []) if (!String(factsText).includes(u.replace(/[).,;]+$/, ''))) return 'it included an address that is not in the audit';
  return null;
}

/**
 * Checks what a model sent back. JSON of the form { summary, why } is validated: the summary is text of a sensible length, "why" keys must be recommendation ids we
 * listed, each value a short sentence. Plain text is accepted as the summary alone. Every string is then checked against the facts the model was given, so a number,
 * address, price or promise that came from nowhere is refused. Returns { ok: true, text, why? } or { ok: false, reason }.
 */
export function validateAi(raw, facts, ids = []) {
  const t = String(raw || '').trim();
  if (!t) return { ok: false, reason: 'it was empty' };
  let obj = null;
  try { obj = JSON.parse(t); } catch { const m = /\{[\s\S]*\}/.exec(t); if (m) { try { obj = JSON.parse(m[0]); } catch { obj = null; } } }
  const factsText = JSON.stringify(facts, (k, v) => (k === 'id' ? undefined : v));
  let text; let why = null;
  if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
    if (typeof obj.summary !== 'string') return { ok: false, reason: 'it had no summary' };
    text = clean(obj.summary);
    if (text.length < 20) return { ok: false, reason: 'the summary was too short' };
    if (obj.why !== undefined && obj.why !== null) {
      if (typeof obj.why !== 'object' || Array.isArray(obj.why)) return { ok: false, reason: 'its reasons were not in the expected form' };
      const known = new Set(ids);
      const entries = Object.entries(obj.why).filter(([k, v]) => known.has(k) && typeof v === 'string' && v.trim().length >= 5).slice(0, 8);
      if (entries.length) why = Object.fromEntries(entries.map(([k, v]) => [k, v.replace(/\s+/g, ' ').trim().slice(0, 240)]));
    }
  } else if (obj !== null || /^[\[{]/.test(t)) return { ok: false, reason: 'it was not in the expected form' };
  else text = clean(t);
  if (!text) return { ok: false, reason: 'it was empty' };
  for (const piece of [text, ...(why ? Object.values(why) : [])]) { const bad = unsupported(piece, factsText); if (bad) return { ok: false, reason: bad }; }
  return { ok: true, text, ...(why ? { why } : {}) };
}
