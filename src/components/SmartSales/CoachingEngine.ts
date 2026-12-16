/**
 * SmartSales AI: free sales performance analysis.
 * Pure functions that turn a timestamped transcript into a coaching report using counting, keyword intent
 * detection and timing arithmetic. No network, no AI, no randomness.
 *
 * Every metric carries `evidence` (quoted transcript snippets with timestamps) and a `basis`:
 *   'measured'  - an exact count or timing taken directly from the transcript/timestamps,
 *   'estimated' - a keyword/intent heuristic (e.g. "is this sentence a discovery question?") or typed-input timing.
 * Feedback strings are generated from that evidence, never invented.
 */
import { classifyReply } from '../../lib/smartsales/scenarios/classify';

export type Speaker = 'rep' | 'customer';
export interface SessionTurn {
  speaker: Speaker;
  text: string;
  /** Milliseconds from the start of the call. */
  startMs: number;
  endMs: number;
  /** How the rep produced the words. Typed turns cannot give a real speaking pace. */
  source?: 'voice' | 'typed';
}
export interface CoachSession {
  id?: string;
  turns: SessionTurn[];
  customerName?: string;
  businessName?: string;
  productTerms?: string[];
  script?: string;
  /** Evaluation criteria of the lesson being practised. */
  evaluation?: string[];
}
export interface Evidence { quote: string; atMs: number; turnIndex: number }
export type Basis = 'measured' | 'estimated';

export const METRIC_IDS = [
  'wordsPerMinute', 'talkRatio', 'interruptions', 'pauses', 'fillerWords', 'repetition',
  'discoveryQuestions', 'customerNameUsage', 'productMentions', 'benefitStatements', 'pricing',
  'objectionHandling', 'closingAttempts', 'appointmentRequests', 'followUpCommitment',
  'scriptAdherence', 'objectiveCompletion',
] as const;
export type MetricId = (typeof METRIC_IDS)[number];

export interface Metric {
  id: MetricId;
  label: string;
  value: number;
  unit: string;
  /** 0-100, or null when the metric does not apply to this session (e.g. no script supplied). */
  score: number | null;
  basis: Basis;
  evidence: Evidence[];
  feedback: string;
  detail?: Record<string, unknown>;
}
export interface CoachingReport {
  metrics: Record<MetricId, Metric>;
  overall: number;
  durationMs: number;
  repWords: number;
  strengths: string[];
  improvements: string[];
}

export const METRIC_LABELS: Record<MetricId, string> = {
  wordsPerMinute: 'Speaking pace', talkRatio: 'Talk ratio', interruptions: 'Interruptions', pauses: 'Long pauses',
  fillerWords: 'Filler words', repetition: 'Repetition', discoveryQuestions: 'Discovery questions',
  customerNameUsage: 'Using the customer name', productMentions: 'Product mentions', benefitStatements: 'Benefit statements',
  pricing: 'Pricing discussion', objectionHandling: 'Objection handling', closingAttempts: 'Closing attempts',
  appointmentRequests: 'Appointment requests', followUpCommitment: 'Follow-up commitment',
  scriptAdherence: 'Script adherence', objectiveCompletion: 'Training objective completion',
};

const WEIGHTS: Record<MetricId, number> = {
  wordsPerMinute: 1, talkRatio: 1.5, interruptions: 1, pauses: 0.5, fillerWords: 1, repetition: 0.5,
  discoveryQuestions: 2, customerNameUsage: 0.5, productMentions: 0.5, benefitStatements: 1.5, pricing: 1,
  objectionHandling: 2, closingAttempts: 1, appointmentRequests: 1.5, followUpCommitment: 1,
  scriptAdherence: 1, objectiveCompletion: 2,
};

export const FILLER_LIST = ['um', 'uh', 'er', 'like', 'you know', 'basically', 'actually', 'sort of', 'kind of', 'right', 'i mean', 'literally'] as const;

const FILLER_RX: Array<[string, RegExp]> = [
  ['um', /\bum+\b/gi],
  ['uh', /\buh+\b/gi],
  ['er', /\berm?\b/gi],
  ['like', /,\s*like\b|\blike,|\b(?:was|is|it's|he's|she's|and|so|just|i'm)\s+like\b(?!\s+(?:to|a|an|the|that|this|your|our|my)\b)/gi],
  ['you know', /\byou know\b/gi],
  ['basically', /\bbasically\b/gi],
  ['actually', /\bactually\b/gi],
  ['sort of', /\bsort of\b/gi],
  ['kind of', /\bkind of\b/gi],
  ['right', /,\s*right\b|\bright\?\s*$|\bright,\s/gi],
  ['i mean', /\bi mean\b/gi],
  ['literally', /\bliterally\b/gi],
];

const STOP = new Set(['the', 'a', 'an', 'to', 'of', 'and', 'is', 'you', 'i', 'it', 'that', 'we', 'in', 'for', 'on', 'with', 'are', 'be', 'this', 'your', 'so', 'my', 'me', 'at', 'as', 'or', 'do', 'can']);

export function formatTime(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
const clamp = (n: number, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, n));
const round1 = (n: number) => Math.round(n * 10) / 10;
const tokens = (t: string): string[] => (t.toLowerCase().match(/[a-z0-9$']+/g) || []);
const wordCount = (t: string) => tokens(t).length;

function snippet(text: string, index: number, len: number, radius = 36): string {
  const start = Math.max(0, index - radius);
  const end = Math.min(text.length, index + len + radius);
  return `${start > 0 ? '…' : ''}${text.slice(start, end).trim()}${end < text.length ? '…' : ''}`;
}
/** Timestamp of a character position inside a turn, interpolated across the turn's duration. */
function atWithin(turn: SessionTurn, charIndex: number): number {
  const dur = Math.max(0, turn.endMs - turn.startMs);
  const frac = turn.text.length ? charIndex / turn.text.length : 0;
  return Math.round(turn.startMs + dur * frac);
}
function sentences(text: string): string[] {
  return (text.match(/[^.!?]+[.!?]*/g) || []).map((s) => s.trim()).filter(Boolean);
}
function ev(quote: string, atMs: number, turnIndex: number): Evidence { return { quote, atMs, turnIndex }; }
function evText(e: Evidence[], max = 2): string {
  return e.slice(0, max).map((x) => `"${x.quote}" at ${formatTime(x.atMs)}`).join('; ');
}
function plural(n: number, one: string, many = `${one}s`) { return `${n} ${n === 1 ? one : many}`; }

function mk(id: MetricId, p: Omit<Metric, 'id' | 'label'>): Metric {
  return { id, label: METRIC_LABELS[id], ...p, value: round1(p.value), score: p.score == null ? null : Math.round(clamp(p.score)) };
}

interface RepTurn { turn: SessionTurn; index: number }

// ---------------------------------------------------------------------------------------------------------------------
// timing metrics
// ---------------------------------------------------------------------------------------------------------------------
function timing(turns: SessionTurn[], reps: RepTurn[]) {
  const dur = (t: SessionTurn) => Math.max(0, t.endMs - t.startMs);
  const repMs = reps.reduce((a, r) => a + dur(r.turn), 0);
  const custMs = turns.filter((t) => t.speaker === 'customer').reduce((a, t) => a + dur(t), 0);
  const durationMs = turns.reduce((a, t) => Math.max(a, t.endMs), 0);
  return { repMs, custMs, durationMs, valid: reps.length > 0 && reps.every((r) => dur(r.turn) > 0) };
}

const MAX_PLAUSIBLE_WPM = 300;

function wpmMetric(reps: RepTurn[], t: ReturnType<typeof timing>): Metric {
  const voice = reps.filter((r) => r.turn.source !== 'typed' && r.turn.endMs > r.turn.startMs);
  const used = voice.length ? voice : reps.filter((r) => r.turn.endMs > r.turn.startMs);
  const words = used.reduce((a, r) => a + wordCount(r.turn.text), 0);
  const ms = used.reduce((a, r) => a + (r.turn.endMs - r.turn.startMs), 0);
  const basis: Basis = voice.length && voice.length === used.length ? 'measured' : 'estimated';
  if (!words || !ms) {
    return mk('wordsPerMinute', { value: 0, unit: 'wpm', score: null, basis: 'estimated', evidence: [], feedback: 'No timed speech was captured, so pace could not be calculated.' });
  }
  const wpm = words / (ms / 60000);
  // Typed answers are pasted or typed in moments, so their timing says nothing about how fast you speak.
  // Past any human speaking rate, report that pace could not be measured instead of a meaningless number.
  if (basis === 'estimated' && wpm > MAX_PLAUSIBLE_WPM) {
    return mk('wordsPerMinute', { value: 0, unit: 'wpm', score: null, basis: 'estimated', evidence: [], feedback: 'Your answers were typed, so there is no speaking pace to measure. Speak your replies aloud to get one.' });
  }
  const lo = 130, hi = 170;
  const dist = wpm < lo ? lo - wpm : wpm > hi ? wpm - hi : 0;
  const best = [...used].sort((a, b) => wordCount(b.turn.text) - wordCount(a.turn.text))[0];
  const evidence = [ev(best.turn.text.slice(0, 90), best.turn.startMs, best.index)];
  const verdict = wpm < lo ? 'a little slow: add energy and trim hesitations' : wpm > hi ? 'fast: slow down so the customer can absorb each point' : 'in the 130-170 range that sounds confident and clear';
  const caveat = basis === 'estimated' ? ' (estimated from typed answers, so speak it aloud for a true pace)' : '';
  return mk('wordsPerMinute', {
    value: wpm, unit: 'wpm', score: 100 - dist * 2, basis, evidence,
    feedback: `You spoke ${Math.round(wpm)} words per minute, which is ${verdict}${caveat}. Longest turn: ${evText(evidence, 1)}.`,
    detail: { words, speakingMs: ms },
  });
}

function talkRatioMetric(t: ReturnType<typeof timing>, reps: RepTurn[], turns: SessionTurn[]): Metric {
  const total = t.repMs + t.custMs;
  if (!total) return mk('talkRatio', { value: 0, unit: '% rep', score: null, basis: 'estimated', evidence: [], feedback: 'No timing data to compare speaking and listening time.' });
  const ratio = (t.repMs / total) * 100;
  const dist = ratio < 30 ? 30 - ratio : ratio > 45 ? ratio - 45 : 0;
  const longest = [...reps].sort((a, b) => (b.turn.endMs - b.turn.startMs) - (a.turn.endMs - a.turn.startMs))[0];
  const evidence = longest ? [ev(longest.turn.text.slice(0, 90), longest.turn.startMs, longest.index)] : [];
  const advice = ratio > 45 ? 'You talked more than the customer. Ask a question and let them fill the silence.' : ratio < 30 ? 'The customer carried most of the call; add a clear point of view and guide the next step.' : 'A healthy balance: the customer did most of the talking.';
  return mk('talkRatio', {
    value: ratio, unit: '% rep', score: 100 - dist * 3, basis: 'measured', evidence,
    feedback: `You spoke ${formatTime(t.repMs)} and listened ${formatTime(t.custMs)} (${Math.round(ratio)}% / ${Math.round(100 - ratio)}%). ${advice}${evidence.length ? ` Longest stretch: ${evText(evidence, 1)}.` : ''}`,
    detail: { speakingMs: t.repMs, listeningMs: t.custMs, turns: turns.length },
  });
}

function interruptionMetric(turns: SessionTurn[]): Metric {
  const evidence: Evidence[] = [];
  for (let i = 1; i < turns.length; i++) {
    const p = turns[i - 1], c = turns[i];
    if (c.speaker === 'rep' && p.speaker === 'customer' && c.startMs < p.endMs - 300) evidence.push(ev(c.text.slice(0, 80), c.startMs, i));
  }
  return mk('interruptions', {
    value: evidence.length, unit: 'times', score: 100 - evidence.length * 25, basis: 'measured', evidence,
    feedback: evidence.length ? `You started talking before the customer finished ${plural(evidence.length, 'time')}, e.g. ${evText(evidence, 1)}. Wait for the full stop, then pause for a beat.` : 'You let the customer finish every point. No interruptions.',
  });
}

function pauseMetric(turns: SessionTurn[]): Metric {
  const evidence: Evidence[] = [];
  const gaps: number[] = [];
  for (let i = 1; i < turns.length; i++) {
    const p = turns[i - 1], c = turns[i];
    if (c.speaker === 'rep' && p.speaker === 'customer') {
      const gap = c.startMs - p.endMs;
      if (gap > 0) gaps.push(gap);
      if (gap > 3000) evidence.push(ev(`${(gap / 1000).toFixed(1)}s of silence before: ${c.text.slice(0, 60)}`, p.endMs, i));
    }
  }
  const avg = gaps.length ? gaps.reduce((a, b) => a + b, 0) / gaps.length : 0;
  return mk('pauses', {
    value: evidence.length, unit: 'long pauses', score: 100 - evidence.length * 15, basis: 'measured', evidence,
    feedback: evidence.length ? `${plural(evidence.length, 'pause')} longer than 3 seconds before you answered, e.g. ${evText(evidence, 1)}. Your average response time was ${(avg / 1000).toFixed(1)}s.` : `No pauses over 3 seconds. Average response time ${(avg / 1000).toFixed(1)}s.`,
    detail: { averageResponseMs: Math.round(avg) },
  });
}

// ---------------------------------------------------------------------------------------------------------------------
// language metrics
// ---------------------------------------------------------------------------------------------------------------------
function fillerMetric(reps: RepTurn[], totalWords: number): Metric {
  const hits: Array<{ filler: string; ev: Evidence }> = [];
  for (const r of reps) {
    const used: Array<[number, number]> = [];
    for (const [name, rx] of FILLER_RX) {
      rx.lastIndex = 0;
      let m: RegExpExecArray | null;
      while ((m = rx.exec(r.turn.text))) {
        const s = m.index, e = s + m[0].length;
        if (used.some(([a, b]) => s < b && e > a)) continue;
        used.push([s, e]);
        hits.push({ filler: name, ev: ev(snippet(r.turn.text, s, m[0].length), atWithin(r.turn, s), r.index) });
      }
    }
  }
  hits.sort((a, b) => a.ev.atMs - b.ev.atMs);
  const counts: Record<string, number> = {};
  hits.forEach((h) => { counts[h.filler] = (counts[h.filler] || 0) + 1; });
  const per100 = totalWords ? (hits.length / totalWords) * 100 : 0;
  const top = Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([k, v]) => `"${k}" x${v}`).join(', ');
  const evidence = hits.slice(0, 5).map((h) => h.ev);
  return mk('fillerWords', {
    value: hits.length, unit: 'fillers', score: 100 - Math.max(0, per100 - 1) * 15, basis: 'measured', evidence,
    feedback: hits.length ? `You used ${plural(hits.length, 'filler word')} (${top}), about ${per100.toFixed(1)} per 100 words. Example: ${evText(evidence, 2)}. Replace them with a short silent pause.` : 'No filler words detected. Clean delivery.',
    detail: { counts, per100Words: round1(per100) },
  });
}

function repetitionMetric(reps: RepTurn[]): Metric {
  const seq: Array<{ w: string; turn: RepTurn }> = [];
  reps.forEach((r) => tokens(r.turn.text).forEach((w) => seq.push({ w, turn: r })));
  const count = (n: number) => {
    const m = new Map<string, number[]>();
    for (let i = 0; i + n <= seq.length; i++) {
      const gram = seq.slice(i, i + n).map((x) => x.w);
      if (gram.every((w) => STOP.has(w))) continue;
      const key = gram.join(' ');
      m.set(key, [...(m.get(key) || []), i]);
    }
    return [...m.entries()].filter(([, pos]) => pos.length >= 3);
  };
  const four = count(4);
  const three = count(3).filter(([k]) => !four.some(([k4]) => k4.includes(k)));
  const phrases = [...four, ...three].sort((a, b) => b[1].length - a[1].length);
  const evidence: Evidence[] = [];
  phrases.slice(0, 3).forEach(([phrase, pos]) => {
    const r = seq[pos[0]].turn;
    evidence.push(ev(`"${phrase}" said ${pos.length} times`, r.turn.startMs, r.index));
  });
  return mk('repetition', {
    value: phrases.length, unit: 'repeated phrases', score: 100 - phrases.length * 20, basis: 'measured', evidence,
    feedback: phrases.length ? `You repeated ${plural(phrases.length, 'phrase')}: ${evText(evidence, 2)}. Vary your wording or move on once the point has landed.` : 'No phrase was repeated three or more times.',
    detail: { phrases: phrases.map(([p, pos]) => ({ phrase: p, count: pos.length })) },
  });
}

const DISC_RX = /\b(what|how|why|which|who|when|tell me|walk me|describe|help me understand|currently|goals?|challenges?|priorit|biggest|struggl|frustrat|looking for)\b/i;
const OPEN_RX = /\b(what|how|why|which|tell me|walk me|describe|help me understand)\b/i;

function discoveryMetric(reps: RepTurn[]): Metric {
  const evidence: Evidence[] = [];
  let questions = 0, open = 0, closed = 0;
  for (const r of reps) {
    for (const s of sentences(r.turn.text)) {
      const isQ = /\?\s*$/.test(s) || /^(what|how|why|which|who|when|where|tell me|walk me|do you|are you|is there|have you|would you|can you)\b/i.test(s) && /\?/.test(s);
      if (!isQ) continue;
      questions++;
      if (OPEN_RX.test(s)) open++; else closed++;
      if (DISC_RX.test(s)) evidence.push(ev(s, atWithin(r.turn, r.turn.text.indexOf(s)), r.index));
    }
  }
  const n = evidence.length;
  return mk('discoveryQuestions', {
    value: n, unit: 'questions', score: (n / 3) * 100, basis: 'estimated', evidence,
    feedback: n >= 3 ? `You asked ${plural(n, 'discovery question')} (${open} open-ended, ${closed} closed of ${questions} total), e.g. ${evText(evidence, 2)}.` : n ? `Only ${plural(n, 'discovery question')}: ${evText(evidence, 1)}. Aim for at least three open questions before presenting anything.` : 'No discovery questions found. Ask what is happening today and why it matters before you pitch.',
    detail: { totalQuestions: questions, openEnded: open, closedEnded: closed },
  });
}

function wordHits(reps: RepTurn[], rx: RegExp): Evidence[] {
  const out: Evidence[] = [];
  for (const r of reps) {
    const g = new RegExp(rx.source, rx.flags.includes('g') ? rx.flags : `${rx.flags}g`);
    let m: RegExpExecArray | null;
    while ((m = g.exec(r.turn.text))) {
      out.push(ev(snippet(r.turn.text, m.index, m[0].length), atWithin(r.turn, m.index), r.index));
      if (m[0].length === 0) g.lastIndex++;
    }
  }
  return out;
}
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function nameMetric(reps: RepTurn[], session: CoachSession): Metric {
  const name = (session.customerName || '').trim();
  const biz = (session.businessName || '').trim();
  if (!name) return mk('customerNameUsage', { value: 0, unit: 'times', score: null, basis: 'measured', evidence: [], feedback: 'No customer name was provided for this session.' });
  const first = name.split(/\s+/)[0];
  const evidence = wordHits(reps, new RegExp(`\\b${esc(first)}\\b`, 'i'));
  const bizHits = biz ? wordHits(reps, new RegExp(`\\b${esc(biz)}\\b`, 'i')) : [];
  const n = evidence.length;
  const score = n === 0 ? 0 : n === 1 ? 70 : n <= 6 ? 100 : 80;
  return mk('customerNameUsage', {
    value: n, unit: 'times', score, basis: 'measured', evidence,
    feedback: n === 0 ? `You never used ${first}'s name. Using it once or twice makes the call personal.` : n > 6 ? `You said "${first}" ${n} times, which can sound scripted. Two or three is plenty.` : `You used "${first}" ${plural(n, 'time')}, e.g. ${evText(evidence, 1)}.${bizHits.length ? ` You also named their business ${plural(bizHits.length, 'time')}.` : ''}`,
    detail: { businessNameMentions: bizHits.length },
  });
}

const DEFAULT_PRODUCT_TERMS = ['smartvideo', 'smart video', 'video', 'videos', 'clip', 'clips', 'explainer', 'explainers', 'reel', 'reels', 'avatar', 'presenter'];
function productMetric(reps: RepTurn[], session: CoachSession): Metric {
  const terms = [...(session.productTerms?.length ? session.productTerms : DEFAULT_PRODUCT_TERMS)].sort((a, b) => b.length - a.length);
  const evidence = wordHits(reps, new RegExp(`\\b(?:${terms.map(esc).join('|')})\\b`, 'i'));
  const n = evidence.length;
  return mk('productMentions', {
    value: n, unit: 'mentions', score: Math.min(100, (n / 2) * 100), basis: 'measured', evidence,
    feedback: n ? `You named the product or offer ${plural(n, 'time')}, e.g. ${evText(evidence, 1)}.` : 'You never named what you are offering. Say it clearly once the customer has described the problem.',
  });
}

const BENEFIT_RX = /\b(so (that )?(you|your|they)|which means|that means|helps? (you|your|the|them)|you('ll| will| would| can) (get|be able|see|save|have|book|keep)|saves?|without (the|having|any)|reduces?|more (new )?(customers|patients|clients|jobs|bookings|leads|calls|guests|enquiries|appointments|sales|members)|increases?|faster|instead of|results? in|frees? up)\b/i;
function benefitMetric(reps: RepTurn[]): Metric {
  const evidence: Evidence[] = [];
  reps.forEach((r) => sentences(r.turn.text).forEach((s) => { if (BENEFIT_RX.test(s)) evidence.push(ev(s, atWithin(r.turn, r.turn.text.indexOf(s)), r.index)); }));
  const n = evidence.length;
  return mk('benefitStatements', {
    value: n, unit: 'statements', score: (n / 2) * 100, basis: 'estimated', evidence,
    feedback: n >= 2 ? `You tied the offer to outcomes ${plural(n, 'time')}, e.g. ${evText(evidence, 2)}.` : n ? `One benefit statement: ${evText(evidence, 1)}. Add a second that speaks to what the customer told you.` : 'You described features but not what changes for the customer. Use "which means..." or "so you can..." to state the outcome.',
  });
}

function pricingMetric(reps: RepTurn[]): Metric {
  const evidence: Evidence[] = [];
  let anchored = false, hasNumber = false;
  reps.forEach((r) => sentences(r.turn.text).forEach((s) => {
    if (classifyReply(s).intents.includes('price')) {
      evidence.push(ev(s, atWithin(r.turn, r.turn.text.indexOf(s)), r.index));
      if (/\$\s?\d/.test(s)) hasNumber = true;
      if (/\b(compared (to|with)|versus|vs\.?|cost of|payback|pays for itself|per (lead|patient|customer|client|job|booking)|roi|return on)\b/i.test(s)) anchored = true;
    }
  }));
  if (!evidence.length) return mk('pricing', { value: 0, unit: 'mentions', score: null, basis: 'estimated', evidence, feedback: 'Pricing did not come up in this call.' });
  const score = hasNumber ? (anchored ? 100 : 65) : 50;
  return mk('pricing', {
    value: evidence.length, unit: 'mentions', score, basis: 'estimated', evidence,
    feedback: anchored ? `You put the price in context of value: ${evText(evidence, 1)}.` : hasNumber ? `You quoted a price without anchoring it: ${evText(evidence, 1)}. Compare it with what one new customer is worth.` : `Price came up but you gave no number: ${evText(evidence, 1)}. Be specific about the investment.`,
    detail: { quotedNumber: hasNumber, anchored },
  });
}

const OBJECTION_RX = /\b(too expensive|too much|can'?t afford|no budget|don'?t have the budget|not interested|no time|too busy|send (me )?(some )?(info|information|something)|think about it|talk to my|speak (to|with) my|partner|already (use|have|work)|happy with|not (right now|ready|now|sure)|burned|bad experience|won'?t work|doesn'?t work|do (it|this) myself|in[- ]house|can'?t see|not convinced)\b/i;
const CONFIRM_RX = /\b(does that (make sense|address|answer|help|sound)|how does that sound|fair enough|would that work|is that (fair|reasonable|okay|ok)|sound (good|fair|reasonable)|what do you think|can you see|did that answer)\b/i;
function objectionMetric(turns: SessionTurn[]): Metric {
  const episodes: Array<{ ack: Evidence | null; clar: Evidence | null; resp: Evidence | null; conf: Evidence | null; objection: Evidence }> = [];
  turns.forEach((t, i) => {
    if (t.speaker !== 'customer' || !OBJECTION_RX.test(t.text)) return;
    let j = i + 1;
    while (j < turns.length && turns[j].speaker !== 'rep') j++;
    const rep = turns[j];
    const e: (typeof episodes)[number] = { ack: null, clar: null, resp: null, conf: null, objection: ev(t.text.slice(0, 80), t.startMs, i) };
    if (rep) {
      for (const s of sentences(rep.text)) {
        const at = atWithin(rep, rep.text.indexOf(s));
        const c = classifyReply(s);
        if (!e.ack && c.intents.includes('empathy')) e.ack = ev(s, at, j);
        if (!e.clar && /\?/.test(s) && DISC_RX.test(s) && !CONFIRM_RX.test(s)) e.clar = ev(s, at, j);
        if (!e.conf && CONFIRM_RX.test(s)) e.conf = ev(s, at, j);
        if (!e.resp && (c.intents.includes('value') || BENEFIT_RX.test(s) || c.intents.includes('price')) && !/\?\s*$/.test(s)) e.resp = ev(s, at, j);
      }
    }
    episodes.push(e);
  });
  if (!episodes.length) return mk('objectionHandling', { value: 0, unit: 'steps/objection', score: null, basis: 'estimated', evidence: [], feedback: 'The customer raised no clear objection to handle.' });
  const steps = (e: (typeof episodes)[number]) => [e.ack, e.clar, e.resp, e.conf].filter(Boolean).length;
  const avg = episodes.reduce((a, e) => a + steps(e), 0) / episodes.length;
  const miss = ['ack', 'clar', 'resp', 'conf'].filter((k) => episodes.some((e) => !(e as Record<string, unknown>)[k]));
  const names: Record<string, string> = { ack: 'acknowledge', clar: 'clarify', resp: 'respond', conf: 'confirm' };
  const evidence = episodes.flatMap((e) => [e.objection, e.ack, e.clar, e.resp, e.conf].filter((x): x is Evidence => !!x)).slice(0, 8);
  return mk('objectionHandling', {
    value: avg, unit: 'of 4 steps', score: (avg / 4) * 100, basis: 'estimated', evidence,
    feedback: `${plural(episodes.length, 'objection')} raised; you completed ${avg.toFixed(1)} of 4 steps (acknowledge, clarify, respond, confirm) on average.${miss.length ? ` Missing: ${miss.map((k) => names[k]).join(', ')}.` : ''} Objection: ${evText([episodes[0].objection], 1)}.`,
    detail: { objections: episodes.length, missing: miss.map((k) => names[k]) },
  });
}

const CLOSE_RX = /\b(shall we|should we|can we|could we|let'?s|would you like to|are you ready to|ready to|do you want to|want to) (go ahead|get started|start|move forward|proceed|sign|begin|do (this|it)|set (this|it) up|lock)\b|\b(go ahead and|move forward|get you started|get started|sign (up|off)|the next step is|move ahead)\b/i;
const APPT_RX = /\b(book|schedule|set up|arrange|grab|pencil( in)?)\b[^.?!]*\b(call|time|demo|meeting|chat|slot|walkthrough|review|visit|appointment|session|minutes)\b|\b(are you (free|available)|what (day|time) (works|suits)|how about (monday|tuesday|wednesday|thursday|friday|next week|tomorrow)|(monday|tuesday|wednesday|thursday|friday) (at|morning|afternoon)|calendar invite|your calendar|my calendar)\b/i;
const FOLLOW_RX = /\b(i'?ll|i will|let me|we'?ll|we will) (send|email|text|follow up|call|circle back|check in|ring|get back|drop)\b|\bfollow(ing)? up\b|\bcircle back\b|\bget back to you\b/i;

function sentenceMetric(id: MetricId, reps: RepTurn[], rx: RegExp, unit: string, copy: { yes: (n: number, e: Evidence[]) => string; no: string }): Metric {
  const evidence: Evidence[] = [];
  reps.forEach((r) => sentences(r.turn.text).forEach((s) => { if (rx.test(s)) evidence.push(ev(s, atWithin(r.turn, r.turn.text.indexOf(s)), r.index)); }));
  const n = evidence.length;
  return mk(id, { value: n, unit, score: n ? 100 : 0, basis: 'estimated', evidence, feedback: n ? copy.yes(n, evidence) : copy.no });
}

// ---------------------------------------------------------------------------------------------------------------------
// script adherence and objectives
// ---------------------------------------------------------------------------------------------------------------------
function lcsLength(a: string[], b: string[]): number {
  if (!a.length || !b.length) return 0;
  let prev = new Array(b.length + 1).fill(0);
  for (let i = 1; i <= a.length; i++) {
    const cur = new Array(b.length + 1).fill(0);
    for (let j = 1; j <= b.length; j++) cur[j] = a[i - 1] === b[j - 1] ? prev[j - 1] + 1 : Math.max(prev[j], cur[j - 1]);
    prev = cur;
  }
  return prev[b.length];
}
export function scriptAdherence(script: string, said: string): number {
  const s = tokens(script);
  return s.length ? lcsLength(s, tokens(said)) / s.length : 0;
}
function scriptMetric(reps: RepTurn[], script?: string): Metric {
  if (!script || !script.trim()) return mk('scriptAdherence', { value: 0, unit: '% of script', score: null, basis: 'measured', evidence: [], feedback: 'No script was supplied for this session.' });
  const ratio = scriptAdherence(script, reps.map((r) => r.turn.text).join(' '));
  const evidence: Evidence[] = [];
  const missed: string[] = [];
  for (const s of sentences(script)) {
    const st = tokens(s);
    let best: { r: RepTurn; score: number } | null = null;
    for (const r of reps) {
      const sc = st.length ? lcsLength(st, tokens(r.turn.text)) / st.length : 0;
      if (!best || sc > best.score) best = { r, score: sc };
    }
    if (best && best.score >= 0.6) evidence.push(ev(best.r.turn.text.slice(0, 100), best.r.turn.startMs, best.r.index));
    else missed.push(s);
  }
  return mk('scriptAdherence', {
    value: ratio * 100, unit: '% of script', score: ratio * 100, basis: 'measured', evidence: evidence.slice(0, 4),
    feedback: `You followed ${Math.round(ratio * 100)}% of the script word-for-word in order.${missed.length ? ` Not covered: "${missed[0].slice(0, 80)}"${missed.length > 1 ? ` and ${missed.length - 1} more` : ''}.` : ' You covered every line.'}${evidence.length ? ` Matched: ${evText(evidence, 1)}.` : ''}`,
    detail: { missedLines: missed },
  });
}

const OBJ_STOP = new Set(['about', 'before', 'after', 'their', 'there', 'where', 'which', 'would', 'should', 'could', 'that', 'this', 'with', 'from', 'have', 'into', 'clear', 'least', 'offering', 'anything']);
function objectiveMetric(reps: RepTurn[], c: Record<string, Metric>, session: CoachSession): Metric {
  const crit = session.evaluation || [];
  if (!crit.length) return mk('objectiveCompletion', { value: 0, unit: '% met', score: null, basis: 'estimated', evidence: [], feedback: 'No training objectives were attached to this session.' });
  const repText = reps.map((r) => r.turn.text).join(' ');
  const results = crit.map((text) => {
    const t = text.toLowerCase();
    const need = (/(?:at least|minimum of)?\s*(two|three|four|2|3|4)\b/.exec(t) || [])[1];
    const num = need ? ({ two: 2, three: 3, four: 4 } as Record<string, number>)[need] ?? Number(need) : 1;
    let met = false;
    let evidence: Evidence[] = [];
    const take = (m: Metric, min: number) => { met = m.value >= min; evidence = m.evidence.slice(0, 2); };
    if (/without pitching|opens? without|first (twenty|20|ten|10|thirty|30) seconds|opening/.test(t)) {
      const first = reps[0];
      met = !!first && !c.productMentions.evidence.some((e) => e.turnIndex === first.index) && !classifyReply(first.turn.text).intents.includes('price');
      evidence = first ? [ev(first.turn.text.slice(0, 90), first.turn.startMs, first.index)] : [];
    } else if (/question/.test(t)) take(c.discoveryQuestions, num);
    else if (/next step|appointment|book|decision|follow-?up|commit/.test(t)) {
      const m = [c.appointmentRequests, c.followUpCommitment, c.closingAttempts].find((x) => x.value > 0) || c.appointmentRequests;
      met = m.value > 0; evidence = m.evidence.slice(0, 2);
    } else if (/price|pricing|fee|cost|invest/.test(t)) { met = c.pricing.value > 0; evidence = c.pricing.evidence.slice(0, 2); }
    else if (/empath|acknowledg|listen/.test(t)) { const o = c.objectionHandling; met = o.score != null ? o.score >= 25 : classifyReply(repText).intents.includes('empathy'); evidence = o.evidence.slice(0, 2); }
    else if (/benefit|value|outcome|result|payback/.test(t)) take(c.benefitStatements, 1);
    else if (/objection/.test(t)) { met = (c.objectionHandling.score ?? 0) >= 50; evidence = c.objectionHandling.evidence.slice(0, 2); }
    else if (/\bname\b/.test(t)) take(c.customerNameUsage, 1);
    else {
      const words: string[] = [...new Set(tokens(text).filter((w) => w.length > 4 && !OBJ_STOP.has(w)))];
      const said = new Set(tokens(repText));
      const hit: string[] = words.filter((w) => said.has(w));
      met = words.length > 0 && hit.length / words.length >= 0.5;
    }
    return { criterion: text, met, evidence };
  });
  const metCount = results.filter((r) => r.met).length;
  const evidence = results.flatMap((r) => r.evidence).slice(0, 6);
  const unmet = results.filter((r) => !r.met).map((r) => r.criterion);
  return mk('objectiveCompletion', {
    value: (metCount / crit.length) * 100, unit: '% met', score: (metCount / crit.length) * 100, basis: 'estimated', evidence,
    feedback: `You met ${metCount} of ${crit.length} lesson objectives.${unmet.length ? ` Still to work on: ${unmet[0]}` : ' Every objective was met.'}`,
    detail: { criteria: results.map((r) => ({ criterion: r.criterion, met: r.met })) },
  });
}

// ---------------------------------------------------------------------------------------------------------------------
export function analyzeSession(session: CoachSession): CoachingReport {
  const turns = (session.turns || []).filter((t) => t && typeof t.text === 'string').map((t) => ({ ...t }));
  const reps: RepTurn[] = turns.map((turn, index) => ({ turn, index })).filter((r) => r.turn.speaker === 'rep');
  const repWords = reps.reduce((a, r) => a + wordCount(r.turn.text), 0);
  const t = timing(turns, reps);
  const m = {} as Record<MetricId, Metric>;
  m.wordsPerMinute = wpmMetric(reps, t);
  m.talkRatio = talkRatioMetric(t, reps, turns);
  m.interruptions = interruptionMetric(turns);
  m.pauses = pauseMetric(turns);
  m.fillerWords = fillerMetric(reps, repWords);
  m.repetition = repetitionMetric(reps);
  m.discoveryQuestions = discoveryMetric(reps);
  m.customerNameUsage = nameMetric(reps, session);
  m.productMentions = productMetric(reps, session);
  m.benefitStatements = benefitMetric(reps);
  m.pricing = pricingMetric(reps);
  m.objectionHandling = objectionMetric(turns);
  m.closingAttempts = sentenceMetric('closingAttempts', reps, CLOSE_RX, 'attempts', {
    yes: (n, e) => `You asked for the decision ${plural(n, 'time')}: ${evText(e, 1)}.`,
    no: 'You never asked for a decision. Ask directly: "Shall we get started?"',
  });
  m.appointmentRequests = sentenceMetric('appointmentRequests', reps, APPT_RX, 'requests', {
    yes: (n, e) => `You proposed a meeting ${plural(n, 'time')}: ${evText(e, 1)}.`,
    no: 'You did not propose a specific meeting. Offer two concrete times.',
  });
  m.followUpCommitment = sentenceMetric('followUpCommitment', reps, FOLLOW_RX, 'commitments', {
    yes: (n, e) => `You committed to a follow-up ${plural(n, 'time')}: ${evText(e, 1)}.`,
    no: 'You made no follow-up commitment. Say what you will send and when you will call.',
  });
  m.scriptAdherence = scriptMetric(reps, session.script);
  m.objectiveCompletion = objectiveMetric(reps, m, session);

  let num = 0, den = 0;
  METRIC_IDS.forEach((id) => { const s = m[id].score; if (s != null) { num += s * WEIGHTS[id]; den += WEIGHTS[id]; } });
  const scored = METRIC_IDS.filter((id) => m[id].score != null);
  const strengths = scored.filter((id) => (m[id].score as number) >= 80).sort((a, b) => (m[b].score as number) - (m[a].score as number)).slice(0, 3).map((id) => m[id].feedback);
  const improvements = scored.filter((id) => (m[id].score as number) < 70).sort((a, b) => (m[a].score as number) - (m[b].score as number)).slice(0, 3).map((id) => m[id].feedback);
  return { metrics: m, overall: den && reps.length ? Math.round(num / den) : 0, durationMs: t.durationMs, repWords, strengths, improvements };
}

/** Flat id -> score map (null scores dropped), handy for storage, charts and recommendations. */
export function scoreMap(report: CoachingReport): Partial<Record<MetricId, number>> {
  const out: Partial<Record<MetricId, number>> = {};
  METRIC_IDS.forEach((id) => { const s = report.metrics[id].score; if (s != null) out[id] = s; });
  return out;
}
