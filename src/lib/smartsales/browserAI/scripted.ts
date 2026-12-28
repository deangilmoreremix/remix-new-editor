/**
 * Built-in scripted customer used when on-device AI is unsupported, declined, low-memory or failed.
 * A small branching reply set: picks a branch from what the salesperson said, then escalates / softens by difficulty.
 * Deterministic for a given (objection, turn index, text) so it is testable. No network, no AI.
 */
import type { Difficulty, Persona } from './conversation';

type Branch = 'greeting' | 'price' | 'value' | 'question' | 'close' | 'pushy' | 'default';

const MATCHERS: Array<[Branch, RegExp]> = [
  ['close', /\b(book|schedule|demo|trial|next step|sign up|get started|meeting|call you|send you)\b/i],
  ['price', /\b(price|cost|discount|budget|afford|roi|save|payment|plan)\b/i],
  ['pushy', /\b(today only|limited time|last chance|you must|right now|act now|don't miss)\b/i],
  ['value', /\b(help|benefit|result|improve|increase|reduce|customers|case study|similar|solution|because)\b/i],
  ['question', /\?\s*$|\b(what|how|why|when|which|tell me|curious|walk me)\b/i],
  ['greeting', /^(hi|hello|hey|good (morning|afternoon|evening)|thanks for)/i],
];

const REPLIES: Record<Branch, string[]> = {
  greeting: ['Hi. I only have a minute, so what is this about?', 'Hello. Go ahead, but please keep it short.'],
  price: ['I hear you on the numbers, but it still feels like a lot for us right now.', 'Okay, that helps a bit. How would I see that payback in the first few months?'],
  value: ['That sounds fine in theory. Can you give me an example from a company like mine?', 'Alright, that is a fair point. What would change for us in practice?'],
  question: ['Honestly, I have not thought about it much. What do you usually see with people in my position?', 'Good question. Mostly we are just stretched thin at the moment.'],
  close: ['I am not ready to commit to anything yet. Could you send a short summary first?', 'Maybe. What exactly would I be agreeing to in that meeting?'],
  pushy: ['I do not like being pressured. Let me think about it on my own time.', 'That kind of urgency makes me less likely to move forward, to be honest.'],
  default: ['Okay. Can you be more specific about how that applies to us?', 'I am listening, but I am not convinced yet.'],
};

const OBJECTION_LEADS: Array<[RegExp, string]> = [
  [/expensive|price|cost/i, 'Budget is tight for us. '],
  [/time|later|busy/i, 'This is a bad time for us. '],
  [/current provider|happy/i, 'We are already happy with who we use. '],
  [/partner|boss|decision/i, 'I would have to run this by my partner. '],
  [/trust|sales call/i, 'I get a lot of sales calls like this. '],
  [/email/i, 'Honestly, email would be easier for me. '],
];

export function pickBranch(text: string): Branch {
  for (const [b, re] of MATCHERS) if (re.test(text)) return b;
  return 'default';
}

const SOFTEN: Record<Difficulty, number> = { easy: 1, medium: 2, hard: 4 };

export interface ScriptedState { turn: number; softened: boolean }

/** `turn` = number of salesperson turns so far, including this one (1-based). */
export function scriptedReply(persona: Persona, salespersonText: string, turn: number): string {
  const branch = pickBranch(salespersonText);
  const options = REPLIES[branch];
  const body = options[(turn + salespersonText.length) % options.length];
  const lead = turn <= 1 ? (OBJECTION_LEADS.find(([re]) => re.test(persona.objection))?.[1] ?? '') : '';
  // after enough turns of "value"/"question" the customer softens (sooner on easy, later on hard)
  if (turn >= SOFTEN[persona.difficulty] + 2 && (branch === 'value' || branch === 'question' || branch === 'price')) {
    return 'You make a reasonable case. I am willing to hear more: what would the next step look like?';
  }
  return lead + body;
}

export const SCRIPTED_OPENER = (p: Persona): string =>
  p.difficulty === 'hard' ? 'Yeah, hello? Who is this and what do you want? I am in the middle of something.' : 'Hello, this is Alex speaking. How can I help you?';

/** Deterministic coaching used when no local model is available: simple metrics over the salesperson's turns. */
export function scriptedCoaching(salesTurns: string[]): string[] {
  const words = salesTurns.join(' ').split(/\s+/).filter(Boolean).length;
  const questions = salesTurns.filter((t) => t.includes('?')).length;
  const out: string[] = [];
  out.push(questions === 0 ? 'Weakness: you asked no questions. Ask about their situation before pitching.' : `Strength: you asked ${questions} question${questions > 1 ? 's' : ''}, which keeps the customer talking.`);
  const avg = salesTurns.length ? words / salesTurns.length : 0;
  out.push(avg > 45 ? 'Weakness: your turns are long (about ' + Math.round(avg) + ' words). Keep answers under 30 words.' : 'Strength: your turns are concise.');
  out.push('Tip: restate the objection in your own words, then ask one question before offering a solution.');
  return out;
}
