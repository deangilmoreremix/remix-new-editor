/**
 * Free AI tasks that are not sales practice: summarise, classify, sentiment, marketing copy, proposal and
 * business-report drafts. Every task works in two ways and says which one ran:
 *   - "on-device": a small model running in this browser (see engine.ts), or
 *   - "rules": built-in rule-based text (no model, no network, no paid API).
 * Nothing here calls a server. Small models make mistakes, so every draft carries a review label.
 */

export const DRAFT_LABEL = 'Draft from a small on-device model: review before use.';
export const RULES_LABEL = 'Draft from built-in rules (no AI model ran): review before use.';

export type TaskSource = 'on-device' | 'rules'
export interface TaskResult<T = string> { value: T; source: TaskSource; label: string; note?: string }

/** The only thing a task needs from the model: one chat completion. Implemented by FreeAiEngine and by test stubs. */
export interface TextGenerator {
  generate(messages: { role: 'system' | 'user' | 'assistant'; content: string }[], o?: { maxNewTokens?: number; temperature?: number; signal?: AbortSignal }): Promise<{ text: string }>
}
export interface TaskOptions { generator?: TextGenerator | null; signal?: AbortSignal }

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n)}…` : s);
const clean = (s: string) => s.replace(/\s+/g, ' ').trim();
/** Small models echo role tags and quotes; strip them. */
export const tidyModelText = (s: string) => String(s || '').replace(/^\s*(assistant|answer|output)\s*:\s*/i, '').replace(/^["“]|["”]$/g, '').trim();

async function viaModel(gen: TextGenerator | null | undefined, system: string, user: string, o: TaskOptions, maxNewTokens: number, temperature = 0.4): Promise<string | null> {
  if (!gen) return null;
  try {
    const r = await gen.generate([{ role: 'system', content: system }, { role: 'user', content: user }], { maxNewTokens, temperature, signal: o.signal });
    const text = tidyModelText(r.text);
    return text.length >= 8 ? text : null;
  } catch (e) {
    if ((e as { name?: string })?.name === 'AbortError' || o.signal?.aborted) throw e;
    return null; // a model failure drops to the rule-based text; it never reaches for a paid API
  }
}

const done = (value: string, model: boolean, note?: string): TaskResult => ({ value, source: model ? 'on-device' : 'rules', label: model ? DRAFT_LABEL : RULES_LABEL, note });

// ---------- summarise ----------

const STOP = new Set('a an the and or but if then of to in on at for with from by as is are was were be been it its this that these those i you he she we they them his her our your their not no so do does did have has had will would can could should may might about into over than very just also more most some any each which who whom what when where how'.split(' '));
const sentences = (t: string) => (t.replace(/\s+/g, ' ').match(/[^.!?]+[.!?]+(?:\s|$)|[^.!?]+$/g) || []).map((s) => s.trim()).filter((s) => s.length > 3);
const words = (s: string): string[] => s.toLowerCase().match(/[a-z0-9']+/g) ?? [];

/** Extractive summary: the highest-scoring sentences by word frequency, kept in the order they were written. */
export function summarizeByRules(text: string, maxSentences = 3): string {
  const sents = sentences(text);
  if (sents.length <= maxSentences) return sents.join(' ');
  const freq = new Map<string, number>();
  for (const w of words(text)) if (!STOP.has(w) && w.length > 2) freq.set(w, (freq.get(w) || 0) + 1);
  const scored = sents.map((s, i) => {
    const ws = words(s).filter((w) => !STOP.has(w) && w.length > 2);
    const score = ws.reduce((a, w) => a + (freq.get(w) || 0), 0) / Math.max(6, ws.length) + (i === 0 ? 0.5 : 0);
    return { s, i, score };
  });
  return scored.sort((a, b) => b.score - a.score).slice(0, maxSentences).sort((a, b) => a.i - b.i).map((x) => x.s).join(' ');
}

export async function summarize(text: string, o: TaskOptions & { sentences?: number } = {}): Promise<TaskResult> {
  const input = clean(text);
  if (!input) return done('', false, 'Nothing to summarise.');
  const n = o.sentences ?? 3;
  const ai = await viaModel(o.generator, `You summarise text. Reply with at most ${n} short sentences. Use only facts in the text.`, clip(input, 3500), o, 40 * n + 20);
  return ai ? done(ai, true) : done(summarizeByRules(input, n), false);
}

// ---------- classify ----------

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
const stem = (w: string) => w.replace(/(ing|ed|es|s)$/, '');

/** Scores labels by shared word stems between the text and each label (and its optional hint words). */
export function classifyByRules(text: string, labels: string[], hints: Record<string, string[]> = {}): { label: string; scores: Record<string, number> } {
  const body = new Set(words(norm(text)).map(stem));
  const scores: Record<string, number> = {};
  for (const l of labels) {
    const keys = [...words(norm(l)), ...(hints[l] || []).flatMap((h) => words(norm(h)))].map(stem).filter((k) => k.length > 2 && !STOP.has(k));
    scores[l] = keys.reduce((a, k) => a + (body.has(k) ? 1 : 0), 0);
  }
  const best = [...labels].sort((a, b) => scores[b] - scores[a])[0] || '';
  return { label: scores[best] > 0 ? best : '', scores };
}

export interface ClassifyValue { label: string; confident: boolean }
/** Zero-shot: asks the small model to choose one label; the answer is matched back to the list, never trusted as free text. */
export async function classify(text: string, labels: string[], o: TaskOptions & { hints?: Record<string, string[]> } = {}): Promise<TaskResult<ClassifyValue>> {
  const list = labels.map((l) => l.trim()).filter(Boolean);
  const input = clean(text);
  if (!list.length || !input) return { value: { label: '', confident: false }, source: 'rules', label: RULES_LABEL, note: 'Give some text and at least one label.' };
  const ai = await viaModel(o.generator, 'You are a classifier. Answer with exactly one label from the list and nothing else.', `Labels: ${list.join(' | ')}\n\nText: ${clip(input, 1500)}\n\nLabel:`, o, 12, 0);
  if (ai) {
    const a = norm(ai);
    const hit = list.find((l) => norm(l) === a) || list.find((l) => a.includes(norm(l))) || list.find((l) => norm(l).includes(a) && a.length > 2);
    if (hit) return { value: { label: hit, confident: true }, source: 'on-device', label: DRAFT_LABEL };
  }
  const r = classifyByRules(input, list, o.hints);
  return { value: { label: r.label, confident: false }, source: 'rules', label: RULES_LABEL, note: r.label ? undefined : 'No label matched the words in the text.' };
}

// ---------- sentiment (rule-based, VADER) ----------

export interface SentimentValue { compound: number; positive: number; neutral: number; negative: number; label: 'positive' | 'neutral' | 'negative' }

/** VADER is a word-list model: it runs instantly with no download, and it is the only path for sentiment. */
export async function sentiment(text: string): Promise<TaskResult<SentimentValue>> {
  const mod = (await import('vader-sentiment')) as unknown as { SentimentIntensityAnalyzer?: { polarity_scores(t: string): { compound: number; pos: number; neu: number; neg: number } }; default?: { SentimentIntensityAnalyzer: { polarity_scores(t: string): { compound: number; pos: number; neu: number; neg: number } } } };
  const sia = mod.SentimentIntensityAnalyzer || mod.default!.SentimentIntensityAnalyzer;
  const s = sia.polarity_scores(String(text || ''));
  const label = s.compound >= 0.05 ? 'positive' : s.compound <= -0.05 ? 'negative' : 'neutral';
  return { value: { compound: s.compound, positive: s.pos, neutral: s.neu, negative: s.neg, label }, source: 'rules', label: 'Rule-based word-list score (no AI model): a rough guide, review before use.' };
}

// ---------- drafts ----------

export interface CopyBrief { product: string; audience?: string; tone?: string; goal?: string; channel?: string; keyPoints?: string[] }

export function marketingCopyByRules(b: CopyBrief): string {
  const aud = b.audience || 'you';
  const goal = b.goal || 'learn more';
  const pts = (b.keyPoints || []).filter(Boolean);
  return [
    `${b.product}: made for ${aud}.`,
    pts.length ? pts.map((p) => `- ${p}`).join('\n') : `${b.product} helps ${aud} get more done with less effort.`,
    `Ready to ${goal}? Get in touch today.`,
  ].join('\n\n');
}

export async function draftMarketingCopy(b: CopyBrief, o: TaskOptions = {}): Promise<TaskResult> {
  const user = `Product: ${b.product}\nAudience: ${b.audience || 'general'}\nTone: ${b.tone || 'friendly'}\nChannel: ${b.channel || 'email'}\nGoal: ${b.goal || 'get a reply'}\nKey points: ${(b.keyPoints || []).join('; ') || 'none'}`;
  const ai = await viaModel(o.generator, 'You write short marketing copy. Use only the facts given. 60 words at most. End with one call to action.', user, o, 120, 0.7);
  return ai ? done(ai, true) : done(marketingCopyByRules(b), false);
}

export interface ProposalBrief { client: string; project: string; scope?: string[]; price?: string; timeline?: string; sender?: string }

export function proposalByRules(b: ProposalBrief): string {
  const scope = (b.scope || []).filter(Boolean);
  return [
    `Proposal for ${b.client}: ${b.project}`,
    'Overview\nThank you for the chance to work with you. This proposal sets out what we will do, when, and the cost.',
    `Scope\n${scope.length ? scope.map((s) => `- ${s}`).join('\n') : '- To be agreed with you'}`,
    `Timeline\n${b.timeline || 'To be agreed with you.'}`,
    `Investment\n${b.price || 'To be confirmed.'}`,
    `Next steps\nReply to accept, or tell us what you would like changed.${b.sender ? `\n\n${b.sender}` : ''}`,
  ].join('\n\n');
}

export async function draftProposal(b: ProposalBrief, o: TaskOptions = {}): Promise<TaskResult> {
  const user = `Client: ${b.client}\nProject: ${b.project}\nScope: ${(b.scope || []).join('; ') || 'not given'}\nTimeline: ${b.timeline || 'not given'}\nPrice: ${b.price || 'not given'}`;
  const ai = await viaModel(o.generator, 'You draft a short business proposal with these headings: Overview, Scope, Timeline, Investment, Next steps. Use only the facts given and write "to be confirmed" for anything missing.', user, o, 260, 0.5);
  return ai ? done(ai, true) : done(proposalByRules(b), false);
}

export type BusinessData = Record<string, string | number | boolean | null | undefined | (string | number)[]>

const label = (k: string) => k.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').replace(/^./, (c) => c.toUpperCase());
const show = (v: BusinessData[string]) => (Array.isArray(v) ? v.join(', ') : v === null || v === undefined || v === '' ? 'not provided' : String(v));

/** A plain, factual report: every figure comes straight from the data, nothing is invented. */
export function businessReportByRules(name: string, data: BusinessData): string {
  const rows = Object.entries(data).map(([k, v]) => `- ${label(k)}: ${show(v)}`);
  const missing = Object.entries(data).filter(([, v]) => v === '' || v === null || v === undefined).map(([k]) => label(k));
  return [`Business report: ${name}`, `Facts\n${rows.join('\n')}`, missing.length ? `Gaps\nNot provided: ${missing.join(', ')}.` : 'Gaps\nNone of the supplied fields was empty.', 'Next steps\nCheck the facts above, fill the gaps, then decide the priorities.'].join('\n\n');
}

export async function draftBusinessReport(name: string, data: BusinessData, o: TaskOptions = {}): Promise<TaskResult> {
  const facts = clip(Object.entries(data).map(([k, v]) => `${label(k)}: ${show(v)}`).join('\n'), 1600);
  const ai = await viaModel(o.generator, 'You write a short business report from the facts given. Sections: Summary, Strengths, Risks, Next steps. Use only the facts given; never invent numbers.', `Business: ${name}\n${facts}`, o, 260, 0.4);
  return ai ? done(ai, true) : done(businessReportByRules(name, data), false);
}
