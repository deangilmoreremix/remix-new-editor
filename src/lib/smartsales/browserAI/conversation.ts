/** Persona prompt + rolling-window context management for the on-device customer. */
import type { ChatMessage } from './protocol';

export type Difficulty = 'easy' | 'medium' | 'hard';
export interface Persona { industry: string; objection: string; difficulty: Difficulty; customerName?: string; industryId?: string; objectionId?: string; playbookId?: string; dealValue?: number }
export interface Turn { speaker: 'customer' | 'salesperson'; text: string; time: number }

export const INDUSTRIES = ['Software (SaaS)', 'Real estate', 'Insurance', 'Home services', 'Fitness & wellness', 'Marketing agency'] as const;
export const OBJECTIONS = ['Too expensive', 'Not the right time', 'Happy with my current provider', 'I need to talk to my partner', 'I do not trust sales calls', 'Send me an email instead'] as const;

export const TONE: Record<Difficulty, string> = {
  easy: 'You are friendly and open-minded; a good answer convinces you quickly.',
  medium: 'You are polite but skeptical; you need a clear benefit and one good answer before softening.',
  hard: 'You are busy, blunt and skeptical; you push back repeatedly and only soften for a specific, relevant, well-asked question.',
};

/** System prompt. Short on purpose: small models follow brief, concrete instructions better. */
export function buildSystemPrompt(p: Persona): string {
  return [
    `You are ${p.customerName || 'Alex'}, a prospective customer on a sales call. Industry: ${p.industry}.`,
    `Your main objection: "${p.objection}". ${TONE[p.difficulty]}`,
    'Stay in character as the customer, never as the salesperson or an assistant.',
    'Reply with 1 to 2 short spoken sentences. No lists, no stage directions, no quotation marks.',
  ].join(' ');
}

/** ~3.6 characters per token for English: a deliberately conservative estimate that avoids loading a tokenizer on the main thread. */
export const estimateTokens = (s: string): number => Math.ceil(s.length / 3.6) + 4;

export interface ContextOptions { contextTokens: number; reserveForReply: number; maxTurns?: number }

/**
 * System prompt + the most recent turns that fit the token budget (oldest dropped first, the latest salesperson turn is always kept).
 * Customer turns map to the assistant role, salesperson turns to the user role.
 */
export function buildMessages(persona: Persona, history: Turn[], o: ContextOptions, systemPrompt?: string): { messages: ChatMessage[]; dropped: number; tokens: number } {
  const system: ChatMessage = { role: 'system', content: systemPrompt ?? buildSystemPrompt(persona) };
  const budget = Math.max(64, o.contextTokens - o.reserveForReply - estimateTokens(system.content));
  const turns = history.slice(-(o.maxTurns ?? 12));
  const kept: ChatMessage[] = [];
  let used = 0;
  for (let i = turns.length - 1; i >= 0; i--) {
    const m: ChatMessage = { role: turns[i].speaker === 'customer' ? 'assistant' : 'user', content: turns[i].text };
    const cost = estimateTokens(m.content);
    if (used + cost > budget && kept.length > 0) break;
    kept.unshift(m);
    used += cost;
  }
  // the chat template expects the conversation to start with a user turn
  while (kept.length > 1 && kept[0].role === 'assistant') kept.shift();
  const dropped = history.length - kept.length;
  return { messages: [system, ...kept], dropped, tokens: used + estimateTokens(system.content) };
}

/** Light cleanup of a small model's reply: strip role prefixes, quotes and trailing partial sentences when it ran out of tokens. */
export function cleanReply(raw: string): string {
  let t = raw.replace(/^\s*here(?:'|’)?s (?:my|the) (?:response|reply)(?: for you)?\s*:\s*/i, '').replace(/^\s*(customer|alex|assistant)\s*:\s*/i, '').replace(/^["“]|["”]$/g, '').replace(/\s+/g, ' ').trim();
  const lastEnd = Math.max(t.lastIndexOf('.'), t.lastIndexOf('?'), t.lastIndexOf('!'));
  if (lastEnd > 20 && lastEnd < t.length - 1) t = t.slice(0, lastEnd + 1);
  return t;
}

/** Prompt for the on-device coach: critiques the salesperson, not the customer. */
export function buildCoachMessages(persona: Persona, history: Turn[], criteria: string[] = []): ChatMessage[] {
  const transcript = history.map((t) => `${t.speaker === 'customer' ? 'Customer' : 'Salesperson'}: ${t.text}`).join('\n').slice(-3500);
  return [
    { role: 'system', content: 'You are a concise sales coach. Critique ONLY the salesperson. Give exactly 3 bullet points: one strength, one weakness, one concrete tip for handling the objection. Max 60 words.' },
    { role: 'user', content: `Industry: ${persona.industry}. Customer objection: ${persona.objection}.${criteria.length ? ` Judge the salesperson only against these goals: ${criteria.join(' ')}` : ''}\n\nTranscript:\n${transcript}\n\nCoaching:` },
  ];
}
