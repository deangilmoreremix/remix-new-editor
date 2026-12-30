// The server's half of the optional Browser AI page: the real wording from an audit that a model may read, and the checks on what the page saves back.
// The page runs a model in the person's own browser, so nothing the page sends is trusted: the texts are taken from the stored audit (never from the request), every
// label and score is checked, and the written summary goes through the same refusal rules as the server's own summary, against the same facts.
import { PERMISSIVE } from './ai-models.mjs';
import { unsupported, validateAi } from './ai-check.mjs';
import { factsFor } from './summary.mjs';

const LABELS = ['POSITIVE', 'NEGATIVE', 'UNCLEAR'];
const trim = (s, n) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
export const MAX_TEXTS = 10;

/** The words the audit collected that a model may classify, the fact set it may write from, and the recommendation ids it may explain. Nothing here is made up. */
export function aiInputOf(report) {
  const texts = []; const seen = new Set();
  const wording = (x) => (typeof x === 'string' ? x : x && typeof x === 'object' ? (typeof x.text === 'string' ? x.text : typeof x.title === 'string' ? x.title : '') : '');
  const add = (kind, prefix, text) => { const t = trim(wording(text), 300); if (t.length < 8 || seen.has(t.toLowerCase()) || texts.length >= MAX_TEXTS) return; seen.add(t.toLowerCase()); texts.push({ id: `${prefix}${texts.filter((x) => x.id.startsWith(prefix)).length + 1}`, kind, text: t }); };
  const pr = (report && report.profile) || {};
  const mk = pr.marketing || {}; const idn = pr.identity || {};
  const val = (f) => (f && f.availability === 'found' ? f.value : null);
  for (const q of Array.isArray(val(mk.testimonials)) ? val(mk.testimonials) : []) add('Customer quote', 'q', q);
  const rep = ((report && report.categories) || []).find((c) => c.id === 'reputation');
  for (const e of (rep && rep.data && rep.data.examples) || []) add('Customer quote', 'q', e && e.text);
  const d = val(idn.description); if (typeof d === 'string') add('Website description', 'd', d);
  for (const hl of (Array.isArray(val(mk.headlines)) ? val(mk.headlines) : []).slice(0, 3)) add('Headline', 'h', hl);
  const rec = (report && report.recommendations) || {};
  const recs = Object.values(rec.sections || {}).flatMap((s) => s.items || []).map((r) => ({ id: r.id, title: trim(r.title, 120) })).filter((r) => r.id && (rec.ids || []).includes(r.id));
  return { texts, facts: factsFor(report), ids: rec.ids || [], recs };
}

/** What the page may save. Returns { remove: true }, { value } to store, or { error } with a plain reason. catalogue: the models this server currently allows. */
export function cleanBrowserAi(report, body, catalogue, now = Date.now) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { error: 'Send the result as JSON.' };
  if (body.remove === true) return { remove: true };
  const input = aiInputOf(report);
  const picked = (id, task) => { const m = (catalogue || []).find((x) => x.id === id && x.task === task); return m && PERMISSIVE.includes(m.licence) ? { id: m.id, label: m.label, task: m.task, licence: m.licence, revision: m.revision, repo: m.repo } : null; };
  const out = { at: new Date(now()).toISOString(), models: [], sentiment: [], summary: null, why: null };
  const mm = body.models && typeof body.models === 'object' ? body.models : {};
  if (Array.isArray(body.sentiment) && body.sentiment.length) {
    const m = picked(mm.sentiment, 'sentiment'); if (!m) return { error: 'That sentiment model is not on this server’s allowed list.' };
    const seen = new Set();
    for (const s of body.sentiment.slice(0, MAX_TEXTS)) {
      const t = s && input.texts.find((x) => x.id === s.id);
      if (!t || seen.has(t.id)) return { error: 'A sentiment result does not match any text in this audit.' };
      if (!LABELS.includes(s.label) || typeof s.score !== 'number' || !(s.score >= 0 && s.score <= 1)) return { error: 'A sentiment result has an unknown label or score.' };
      seen.add(t.id); out.sentiment.push({ id: t.id, kind: t.kind, text: t.text, label: s.label, score: Math.round(s.score * 1000) / 1000 });
    }
    out.models.push(m);
  }
  if (typeof body.summary === 'string' && body.summary.trim()) {
    const m = picked(mm.generate, 'generate'); if (!m) return { error: 'That writing model is not on this server’s allowed list.' };
    const v = validateAi(JSON.stringify({ summary: body.summary, ...(body.why && typeof body.why === 'object' && !Array.isArray(body.why) ? { why: body.why } : {}) }), input.facts, input.ids);
    if (!v.ok) return { error: `The written part was refused: ${v.reason}.` };
    out.summary = v.text; out.why = v.why || null; out.models.push(m);
    if (out.why) out.titles = Object.fromEntries(input.recs.filter((r) => r.id in out.why).map((r) => [r.id, r.title]));
  }
  if (!out.sentiment.length && !out.summary) return { error: 'There is nothing to add.' };
  return { value: out };
}

export { unsupported };
