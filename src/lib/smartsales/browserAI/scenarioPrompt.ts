/**
 * The on-device customer's system prompt, built from the SAME scenario Free Practice plays (25 industries x 12 objections x 3 levels).
 *
 * The deterministic dialogue engine runs beside the model as a "director": it reads what the salesperson has earned so far (empathy,
 * a good discovery question, value shown) and this prompt only ever contains the secrets that have been earned. A small model cannot
 * leak a budget, a real reason or a decision-maker it was never given, so hidden information stays hidden until the call earns it.
 */
import type { DialogueState, Scenario } from '../scenarios/types';
import { budgetPhrase } from '../scenarios/generate';
import { moodLabel } from '../scenarios/engine';
import { TONE } from './conversation';

export function buildScenarioSystemPrompt(s: Scenario, st: DialogueState): string {
  const problems = s.vocab.painLower.slice(0, 3).join('; ');
  const parts = [
    `You are ${s.persona.name}, ${s.persona.role} at ${s.persona.businessName}, a ${s.industryName.toLowerCase()} business. A salesperson from SmartVideo has called you.`,
    `They are offering: ${s.vocab.offerShort}.`,
    `Your first reaction was: "${s.hidden.statedObjection}" ${TONE[s.difficulty]}`,
    `Problems you live with, to mention only if they ask good questions about your business: ${problems}.`,
    `Your mood right now: ${moodLabel(st.mood)}.`,
  ];

  if (st.revealed) {
    parts.push(`They listened and asked well, so you may now say the real reason behind your objection, in your own words: ${s.hidden.realReason}`);
    parts.push(`Only if asked who decides: ${s.hidden.decisionMaker}`);
  } else {
    parts.push('You have a deeper reason you have not said out loud. Do not reveal it, and do not say who decides, until they show they understand you and ask a real open question.');
  }

  if (st.valueGiven || st.priceDiscussed || st.budgetShared) {
    parts.push(`If they ask about money, you could approve ${budgetPhrase(s)} for a small test and not more.`);
  } else {
    parts.push('Never mention a budget or any dollar amount unless they ask, and only once they have shown you real value.');
  }

  if (st.nextStepAsked || moodLabel(st.mood) === 'warm' || moodLabel(st.mood) === 'sold') {
    parts.push(`If they propose a clear next step, you may agree to this: ${s.briefing.goal}`);
  } else {
    parts.push('Do not agree to any meeting or purchase yet.');
  }

  parts.push('Stay in character as the customer, never as the salesperson or an assistant. Reply with 1 to 2 short spoken sentences. No lists, no stage directions, no quotation marks.');
  return parts.join(' ');
}
