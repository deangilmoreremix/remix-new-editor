/**
 * Keyword / intent classifier for the salesperson's replies in Free Practice.
 * Pure and deterministic: no network, no AI. The same text always yields the same intents.
 */
export type Intent =
  | 'discovery'
  | 'empathy'
  | 'value'
  | 'price'
  | 'nextStep'
  | 'pushy'
  | 'ignore';

export interface Classification {
  intents: Intent[];
  wordCount: number;
  isQuestion: boolean;
  openQuestion: boolean;
  /** Intents that matched, with the phrase that triggered each (used as coaching evidence). */
  matches: Partial<Record<Intent, string>>;
}

const RX: Record<Exclude<Intent, 'ignore'>, RegExp> = {
  empathy:
    /\b(i (completely |totally )?(understand|get (it|that|you))|that makes (total |complete )?sense|fair (enough|point|question|concern)|that'?s (fair|reasonable|understandable|a good point|a great question)|i hear you|appreciate (you|that|your)|sounds like|makes sense|totally|no problem|of course|i'?m sorry|thanks for (telling|sharing|being)|thank you for (telling|sharing|being)|good point|you'?re right)\b/i,
  discovery:
    /\b(what|how|why|which|who|when|where|tell me|walk me through|describe|help me understand|can you share|curious|talk me through|how many|how much|how do you|what'?s your|what is your)\b[^.!]*\?|\b(tell me (more )?about|walk me through|help me understand)\b/i,
  value:
    /\b(so (that )?you (can|could|get|don'?t)|which means|that means|helps? (you|your|the)|you('?ll| will| would) (get|see|have|save|book)|(more|extra|additional) (new )?(patients|customers|jobs|clients|bookings|calls|leads|guests|enquiries|inquiries|appointments|reservations|sales|members|listings)|save[sd]? (you )?(time|money|hours)|increase|reduce|faster|without (the|having|any)|results?|return on|roi|payback|pays for itself|case study|example|clients (like|of ours)|similar (to|business)|pilot|proof|measure[ds]?|booked|explainers?|clips?)\b/i,
  price:
    /(\$\s?\d|\b(price|pricing|cost|costs|per month|monthly|investment|budget|fee|afford|compare[ds]? (to|with)|compared (to|with)|worth (it|the)|payback|one[- ]off|packages?)\b)/i,
  nextStep:
    /\b(can we|could we|shall we|should we|would you (be open|like|be available|be free|want)|let'?s (set|book|schedule|do|get|find|pick|plan|talk|meet|jump)|how about|are you (free|available|open)|what (day|time) (works|suits)|(book|schedule|set up|arrange|grab|pencil)( in)?( a| an| the| us| me| some| you)?( \d+[- ]?(minute|min|hour)s?)? ?(call|time|demo|meeting|chat|slot|walkthrough|review|visit|appointment|consult|session)|(book|schedule) (us|you|it|that|this)|calendar|next step|next week|tomorrow|(mon|tues|wednes|thurs|fri)day|follow[- ]?up|circle back|send (you|over)|get back to you|i'?ll (call|email|send|check in))\b/i,
  pushy:
    /\b(you (must|have to|need to|should just|can'?t afford|will regret|won'?t regret)|last chance|today only|limited[- ]time|decide (now|today|right now)|sign (up )?(now|today)|just (sign|say yes|trust me|do it)|trust me|everyone else (is|has|does)|don'?t you think you|you'?re (making a mistake|wrong)|stop (being|worrying)|what'?s (the|your) problem|no[,.]? (you|but you)|i'?m not (going to|leaving|taking no)|you don'?t (understand|get it)|come on)\b/i,
};

function words(text: string): string[] {
  return (text.toLowerCase().match(/[a-z0-9$%']+/g) || []);
}

export function normalizeText(text: string): string {
  return words(text).join(' ');
}

/** Classify one reply. `previous` (the salesperson's prior reply) lets us catch copy-paste repetition. */
export function classifyReply(text: string, previous?: string): Classification {
  const clean = (text || '').trim();
  const wc = words(clean).length;
  const matches: Classification['matches'] = {};
  const intents: Intent[] = [];
  (Object.keys(RX) as Array<keyof typeof RX>).forEach((k) => {
    const m = clean.match(RX[k]);
    if (m) {
      intents.push(k);
      matches[k] = m[0].trim();
    }
  });
  // "How does that sound?" is a check-in, not discovery; keep a bare check-in out of the discovery bucket.
  if (intents.includes('discovery') && /^(how (does|did) that (sound|work|feel)|does that (make sense|sound|work)|sound good|make sense)\??$/i.test(clean.replace(/^.*[.!]\s*/, ''))) {
    if (!/\b(what|which|who|when|why|tell me|walk me|describe)\b/i.test(clean)) {
      intents.splice(intents.indexOf('discovery'), 1);
      delete matches.discovery;
    }
  }
  const repeated = !!previous && normalizeText(previous) === normalizeText(clean) && wc > 0;
  if (wc < 3 || repeated) {
    intents.push('ignore');
    matches.ignore = clean || '(no reply)';
  }
  const isQuestion = /\?/.test(clean);
  const openQuestion = isQuestion && /\b(what|how|why|which|tell me|walk me|describe|help me understand)\b/i.test(clean);
  return { intents, wordCount: wc, isQuestion, openQuestion, matches };
}
