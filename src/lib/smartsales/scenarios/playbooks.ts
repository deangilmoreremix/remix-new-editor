/**
 * Gate scenarios: the call shapes the original dialogue engine did not have (a gatekeeper, a video follow-up, a demo, a renewal ...).
 * Pure and deterministic, like engine.ts: no network, no AI. The customer reacts to what the seller actually says.
 *
 * A scenario has three gates (salesScenarios.js). The call is on the first gate not yet earned. Each turn the reply is tested against the
 * gates in order (a reply can earn several at once). Nothing here is a script of the whole call: which line the customer speaks depends on
 * what the seller just did: earned a gate (its `pass` line), jumped ahead (its `skip` line), said nothing useful (its `ask` line),
 * pushed or over-promised (a warning), or ran out of patience. The customer never agrees just because the seller asks for the sale:
 * the win needs all three gates.
 */
import { classifyReply } from './classify';
import { getSalesScenario } from './registry';
import type { DialogueState, DialogueTurn, Objective, Scenario, StepResult } from './types';

type Alt = RegExp | RegExp[];
const DAY = /\b(thursday|friday|monday|tuesday|wednesday|tomorrow|next week|this week|later today|\d{1,2} ?(am|pm)|morning|afternoon)\b/i;

/** What earns each gate. A gate is earned when any alternative matches (an alternative given as a list needs every pattern). */
export const GATE_TESTS: Record<string, Alt[]> = {
  'gatekeeper.purpose': [[/\b(my name is|this is|i am|i'?m|it'?s)\s+\w+/i, /\b(calling (about|regarding|because|to)|regarding|reason (for|i'?m) calling|i (wanted|want|would like|help|work with)|we (help|work with|make|build|create)|about (your|the|how)|noticed|saw that|i saw|i found|a (short )?video)\b/i]],
  'gatekeeper.help': [/\b(who (would|should|is|handles|looks after|deals with|takes care of|decides)|who'?s the (best|right)|best way to (reach|get|contact)|could you help|can you help|would you (be able|mind)|any advice|point me|what would you suggest|what'?s the best (way|time)|when (is|would be) (a good|the best) time)\b/i],
  'gatekeeper.access': [/\b(put me through|transfer|connect me|call (him|her|them) back|call back (at|on|tomorrow|later)|leave a message|take a message|(what|which) time (is|would be)|(schedule|book|arrange)\b[^.?!]{0,40}\b(call|time|slot)|(can|could|may) i (speak|talk) (to|with)|(is|are) (he|she|they) (free|available|in))\b/i],
  'reach-decision-maker.who': [/\b(who (makes|decides|signs|approves|has the final|is involved|else)|who (will|would) (decide|sign|approve)|decision.?makers?|final say|who'?s? (the )?(owner|boss|manager)|how (do|does) (decisions|you decide)|what (does|do) (he|she|they|your (boss|manager|owner)) care)\b/i],
  'reach-decision-maker.champion': [/\b(help you (explain|make|present|put|show|bring)|make (it easy|the case)|what would (help|make it easy)|(summary|one.?pager|short (note|document|summary)|something (short|you can show))|(how|what) (would|should|can) (i|we) (help|explain|position|bring it up)|what (would|do) you need (from me|to (bring|show|explain))|talking points)\b/i],
  'reach-decision-maker.joint': [[/\b(call|meeting|conversation|demo|session|chat|catch up)\b/i, /\b(together|all three|the three of us|with (him|her|them|your (boss|manager|owner|partner))|both of you|includ|bring (him|her|them|your)|you and (him|her|them|your))\b/i, DAY]],
  'video-outreach-follow-up.reaction': [/\b(did you (get a chance to )?(watch|see|view|open)|have you (had a chance|watched|seen)|what (did you think|do you think|stood out|caught)|any thoughts on|your (thoughts|reaction)|how did (it|the video) (land|look|feel)|did it (make sense|resonate))\b/i],
  'video-outreach-follow-up.need': [/\b(which means|how (does|would|do) (that|it)|does that (match|sound like|reflect)|is (that|this) (something|a problem|an issue|important)|how (much|often|big)|a priority|what (would|does) (that|it) (do|mean|change) for|what are you (trying|hoping))\b/i],
  'video-outreach-follow-up.meeting': [[/\b(call|chat|meeting|conversation|talk|demo|walk)\b/i, /\b(minutes?|short|quick|brief|fifteen|twenty|thirty|\d+ ?min)\b/i], [/\b(call|chat|meeting|conversation|talk|demo|walk)\b/i, DAY]],
  'hidden-needs.why': [/\b(why (is|do|does|did|would)|what'?s (behind|driving|prompting|the reason)|what (made|makes|led|prompted)|what is (behind|driving)|what are you hoping|what'?s (important|the goal|the point)|what would that (do|change|mean))\b/i],
  'hidden-needs.impact': [/\b(what happens if|what if (nothing|you don'?t)|if nothing changes|what (does|would|did) (it|that|this) cost|how much (does|is|would|has|are)|cost(ing)? you|(lost|losing) (customers|sales|money|time)|how (often|many|much) (do|does|is|are)|impact on|affect(s|ed)? (your|the)|what (is|was) the effect)\b/i],
  'hidden-needs.confirm': [/\b(so (what|if) i'?m hearing|if i (understand|heard|got) (you )?(right|correctly)|what i'?m hearing|so the (real|main|bigger|underlying)|so it'?s (really|actually|more)|let me (check|make sure|confirm|see if)|is that (right|correct|fair|it)|did i (get|understand)|sounds like (the|you|it)|am i right)\b/i],
  'present-video.frame': [/\b(before (i|we) (play|show|start|watch)|what to (look|watch)|i'?d like you to (notice|look|watch|pay)|(watch|look) (for|at how)|this (video )?(is (meant|made|designed)|shows|was made)|i made this (for|to)|it'?s (about|for|designed|meant))\b/i],
  'present-video.reaction': [/\b(what (did you think|do you think|stood out|caught your eye|was your (first )?(impression|reaction))|how (did|does) (that|it) (look|feel|land|sound)|what('?s| is) your (reaction|take|impression)|which part|any (thoughts|first thoughts|reactions)|what do you (like|make of))\b/i],
  'present-video.result': [[/\b(result|more (customers|patients|clients|bookings|enquiries|leads)|bring|help (you|us)|so (that|you)|which means|goal)\b/i, /\b(pilot|trial|start (with|small)|first (video|one|step)|next step|test|try|small|book|schedule|call|thursday|friday|monday|tuesday|wednesday)\b/i]],
  'demo-software.scope': [/\b(what (do|would|should) you (most )?(want|need|like) to see|which (task|part|process|feature|problem)|what matters (most|to you)|before i (show|start|demo)|tell me (what|which)|what (task|workflow|problem|result) (do|would|is)|what are you (hoping|looking) (to|for))\b/i],
  'demo-software.task': [/\b(let me show you (how|your|the)|here'?s (how|your)|this is (how|where) you|(watch|see) how (this|it|you)|your (task|workflow|process)|step by step|i'?ll (do|show|run|walk)|for (your|the) [^.?!]{0,30} (task|process|problem|case))\b/i],
  'demo-software.fit': [[/\b(fit|work for|make sense|would (this|that) (work|help|solve)|is (this|that) what you|how does (this|that) (look|feel|sound)|does (this|that))\b/i, /\b(trial|pilot|try|follow.?up|team|next step|test|week|schedule|book|thursday|friday|monday|tuesday|wednesday)\b/i]],
  'present-strategy.goal': [/\b(your goal|you (said|told me|want)|goal (is|of)|trying to achieve|you want to|so that you|your aim)\b/i],
  'present-strategy.order': [[/\b(first|start with|begin with|phase (one|1)|step one)\b/i, /\b(then|after that|next|second|phase (two|2)|later)\b/i]],
  'present-strategy.expect': [[/\b(realistic|expect|typically|usually|can'?t (promise|guarantee)|no guarantee|depends|honest|within (a few )?(weeks|months)|(weeks|months) to)\b/i, /\b(first phase|start|pilot|begin|go ahead|next step|kick ?off|schedule|book|agree)\b/i]],
  'present-proposal.scope': [/\b(scope|included|includes|what'?s in|deliverables?|you (get|receive)|walk (you )?through|let me (go|walk) through|here'?s what|covers?|outcome)\b/i],
  'present-proposal.questions': [/\b(any questions|what questions|what (concerns|worries)|anything (unclear|you'?d like|you want to ask)|what (do|would) you (think|make of)|does (that|this) (make sense|answer)|how does (that|this) (sound|look)|is there anything)\b/i],
  'present-proposal.decision': [[/\b(decide|decision|answer|sign|go ahead|confirm|respond|get back|revisit)\b/i, /\b(by|on|before|friday|thursday|monday|tuesday|wednesday|next week|this week|tomorrow|\d ?(am|pm))\b/i]],
  'objection-competitor-cheaper.compare': [/\b(what (does|do|is) (their|the other|that) (quote|offer|proposal|price)|(what|which) (does|is) (included|in) (their|the other)|how did you compare|what (are|were) you comparing|can i (see|look at)|(like|apples) for (like|apples)|side by side|what('?s| is) (included|covered) (in|with)|tell me (about|what) (their|the other)|does (it|theirs) include)\b/i],
  'objection-competitor-cheaper.value': [[/\b(difference|what you get|you get|includes?|we (include|handle|cover|provide)|worth|because)\b/i, /\b(results?|customers|clients|patients|bookings|enquiries|leads|problem|time|risk)\b/i]],
  'objection-competitor-cheaper.alive': [[/\b(compare|comparison|side by side|like for like|smaller (start|version)|pilot|trial|send you|revised|review|talk|call|meet)\b/i, DAY]],
  'follow-up-proposal.silence': [/\b(what('?s| has| have)? (happened|changed|been going on|been your thoughts)|where (does|do|are) (things|we|it) stand|how (are|is) (things|it going)|any (news|thoughts|questions|update)|what did you think|had a chance to (look|read|review)|what'?s (going on|the status))\b/i],
  'follow-up-proposal.concern': [[/\b(what (is|are|was) (the|your) (main )?(worry|concern|doubt|hesitation)|what'?s (holding|stopping|making)|is (it|there) (the|a) (price|budget|timing|scope)|what (would|could) (help|change)|(other|another) (offer|quote|company|provider)|your partner|what (does|did) your partner|let me (address|answer|explain|show))\b/i, /\b(sample|example|pilot|smaller|phase|trial|case study|reference|adjust|option|revise|flexible|payment plan|guarantee|show|explain)\b/i]],
  'follow-up-proposal.date': [[/\b(decide|decision|answer|sign|go ahead|confirm|respond|get back|revisit)\b/i, /\b(by|on|before|friday|thursday|monday|tuesday|wednesday|next week|this week|tomorrow|\d ?(am|pm))\b/i]],
  'reengage-lost-prospect.reason': [[/\b(new|launched|changed|since we (last )?(spoke|talked)|noticed|saw (that|your)|recently|latest|update|results|we now|something (new|different)|i came across|i saw)\b/i, /\b\w+\b(\W+\w+){5,}/]],
  'reengage-lost-prospect.changed': [/\b(what('?s| has| have)? changed|what'?s (different|new) (for|with|on) you|how (are|is) (things|business)|where are you (now|at)|has anything changed|since (then|we spoke)|(is|are) (it|things|you) still|how'?s [^.?!]{0,30} going)\b/i],
  'reengage-lost-prospect.step': [[/\b(no (obligation|pressure|commitment)|low.?pressure|just (a|an)|quick|short|sample|no strings|without (any )?(commitment|obligation)|if you'?d like|only if)\b/i, /\b(call|chat|coffee|look|sample|email|demo|visit|talk)\b/i]],
  'recover-stalled-deal.change': [/\b(what (changed|shifted)|what'?s (changed|different)|did something (change|happen)|what slowed|why (did|has) (it|things) (slow|stall|stop)|where did (it|we) (stall|stop)|what has (happened|changed))\b/i],
  'recover-stalled-deal.blocker': [/\b(smaller (start|scope|version)|phase|pilot|trial|defer|postpone|spread|payment (plan|schedule)|reduce (the )?scope|start (smaller|with)|show (it|the sample|an example) to|sample for|proof for|speak (to|with) (your|the)|case study)\b/i],
  'recover-stalled-deal.restart': [[/\b(call|meeting|session|review|walk|go through|catch up)\b/i, DAY]],
  'upsell-cross-sell.health': [/\b(how('?s| is| are) (it|things|the|everything|your)|how (has|have) (it|things|the)|are you (happy|satisfied|getting)|what (has|have) (changed|been working|you seen)|how (is|has) [^.?!]{0,30} (going|working|been)|any (issues|problems|changes))\b/i],
  'upsell-cross-sell.newneed': [/\b(what (else|other|new)|any (new|other|upcoming)|have you (thought|noticed|been)|what('?s| is| are) (your|the) (next|biggest|new)|growing|growth|busier|expanding|struggl|challenge|what (would|could) (make|help)|if you could (change|improve|fix))\b/i],
  'upsell-cross-sell.extend': [[/\b(add|extend|extra|also|another|expand|upgrade|package|complement|alongside|on top|add.?on|new (service|option))\b/i, /\b(call|scope|talk|schedule|book|trial|pilot|quote|proposal|next step|thursday|friday|monday|tuesday|wednesday|next week)\b/i]],
  'renewal-and-referrals.review': [/\b(delivered|results?|achieved|what we'?ve (done|achieved)|over the (past|last)|since we (started|began)|so far|look back|progress|numbers|(been|has been) (working|going))\b/i],
  'renewal-and-referrals.renew': [[/\b(renew|renewal|continue|extend (the|our)|another (year|term|month|six)|keep (going|working|it)|next (term|year)|new term)\b/i, /\b(\$\s?\d|terms?|price|same|per month|monthly|annual|year|months?)\b/i]],
  'renewal-and-referrals.referral': [/\b(refer|referral|introduc(e|tion)|know (anyone|someone|any)|anyone (else|you know)|recommend|who (else|do you know)|colleagues?|friend|another (business|owner|company))\b/i],
};

/** A reply that matches this does not earn the gate on this turn: for example, giving the price away before the value. */
const GATE_BLOCKS: Record<string, RegExp> = {
  'objection-competitor-cheaper.value': /\b(\d+ ?%|discount|match (their|the) price|lower (it|the price)|knock|cut the price|i can do \$)/i,
};

/** What counts as a warning in a given scenario, on top of the classifier's own "pushy". `unless` clears an honest use of the same words. */
const WARNINGS: Record<string, { re: RegExp; unless?: RegExp }> = {
  gatekeeper: { re: /\b(expecting my call|old friend|personal matter|he knows me|she knows me|tell (him|her) (it'?s|it is) urgent|(it'?s|it is) (an )?(urgent|emergency))\b/i },
  'present-strategy': { re: /\b(guarantee(d)?|100 ?%|definitely will|promise (you|results)|you will (double|triple))\b/i, unless: /\b(can'?t|cannot|can not|no|not|won'?t|don'?t|never|without)\s+(\w+\s+)?(promise|guarantee)/i },
  'objection-competitor-cheaper': { re: /\b(they'?re? (a )?(scam|terrible|awful|rubbish|bad|useless)|their (work|quality) is (bad|poor|terrible)|avoid them|the worst)\b/i },
};
const warnsOn = (id: string, reply: string): boolean => { const w = WARNINGS[id]; return !!w && w.re.test(reply) && !(w.unless && w.unless.test(reply)); };

const PUSHY_LINES = [
  'That is a bit much. I need you to slow down and listen.',
  'I do not like being pushed. Let us stay on what I actually need.',
];
const HANGUP_LINES = ['I do not think this is going anywhere. I have to go.', 'I am going to stop you there. Thank you, goodbye.'];
const WRAP_PARTIAL = ['Let us leave it there for today. Send me a short note and I will think about it.'];
const WRAP_LOST = ['I do not think this is for us right now. Thank you for your time.'];
const IGNORED = ['Sorry, I did not catch that. Could you say it again?', 'I am not sure what you mean.'];

const hash = (str: string): number => { let h = 2166136261; for (let i = 0; i < str.length; i += 1) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
const clamp = (n: number) => Math.max(0, Math.min(100, n));

function fillP(template: string, s: Scenario): string {
  const pain = s.vocab.painLower[(hash(s.id) >>> 5) % s.vocab.painLower.length];
  const vars: Record<string, string> = { biz: s.persona.businessName, pain, offer: s.vocab.offerShort, cust: s.vocab.customerNoun };
  return template.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? '');
}

function earns(key: string, reply: string): boolean {
  const alts = GATE_TESTS[key];
  if (!alts) return false;
  if (GATE_BLOCKS[key]?.test(reply)) return false;
  return alts.some((a) => (Array.isArray(a) ? a.every((r) => r.test(reply)) : a.test(reply)));
}

export function isGateScenario(s: Scenario): boolean { return s.playbook?.kind === 'gates'; }

/** The three objectives of a gate scenario: its gates. */
export function gateObjectives(id: string): [Objective, Objective, Objective] | null {
  const def = getSalesScenario(id);
  if (!def?.gates || def.gates.length !== 3) return null;
  const [a, b, c] = def.gates.map((g) => ({ id: g.id, label: g.label, measure: g.measure }));
  return [a, b, c];
}

/** One seller reply against a gate scenario. Same contract as step() in engine.ts. */
export function playbookStep(s: Scenario, prev: DialogueState, reply: string): StepResult {
  if (prev.ended) return { state: prev, customerLine: '', moodDelta: 0, intents: [], branch: 'ended', ended: true, outcome: prev.outcome };
  const def = getSalesScenario(s.playbook?.id);
  const gates = def?.gates ?? [];
  const lastRep = [...prev.history].reverse().find((t) => t.speaker === 'rep');
  const cls = classifyReply(reply, lastRep?.text);
  const st: DialogueState = { ...prev, history: [...prev.history], gates: { ...(prev.gates ?? {}) }, stalls: prev.stalls ?? 0, turn: prev.turn + 1 };
  const turn = st.turn;
  const hard = s.difficulty === 'hard';
  const easy = s.difficulty === 'easy';
  const intents = cls.intents as string[];
  const warn = intents.includes('pushy') || warnsOn(s.playbook!.id, reply);
  const key = (g: { id: string }) => `${s.playbook!.id}.${g.id}`;

  let delta = 0;
  let branch = 'stall';
  let line = '';
  let outcome: DialogueState['outcome'] = null;
  const earned: string[] = [];

  if (warn) {
    st.warnings += 1;
    delta = hard ? -12 : -8;
    branch = 'warned';
    line = PUSHY_LINES[(hash(s.id) + turn) % PUSHY_LINES.length];
  } else {
    // Gates are earned in order; one reply can earn several.
    for (const g of gates) {
      if (st.gates![g.id]) continue;
      if (earns(key(g), reply)) { st.gates![g.id] = turn; earned.push(g.id); } else break;
    }
    const open = gates.find((g) => !st.gates![g.id]);
    if (earned.length) {
      const last = gates.find((g) => g.id === earned[earned.length - 1])!;
      delta = 8 * earned.length;
      branch = `gate:${earned[earned.length - 1]}`;
      line = last.pass;
      if (!open) { outcome = 'booked'; branch = 'win'; }
    } else if (open) {
      const jumpedAhead = gates.some((g) => g !== open && !st.gates![g.id] && earns(key(g), reply));
      if (jumpedAhead) { delta = -3; branch = 'skip'; line = open.skip; }
      else if (intents.includes('ignore')) { delta = -6; branch = 'ignored'; line = IGNORED[(hash(s.id) + turn) % IGNORED.length]; }
      else { delta = easy ? -1 : hard ? -3 : -2; branch = 'stall'; line = open.ask[st.stalls! % open.ask.length]; st.stalls = (st.stalls ?? 0) + 1; }
    }
  }

  st.mood = clamp(prev.mood + delta);
  if (!outcome) {
    if (st.mood <= 8 || st.warnings >= (hard ? 2 : 3)) {
      outcome = 'lost'; branch = 'hangup';
      line = HANGUP_LINES[(hash(s.id) + turn) % HANGUP_LINES.length];
    } else if (turn >= s.maxTurns) {
      const got = Object.keys(st.gates!).length;
      outcome = got >= 2 ? 'followup' : 'lost';
      branch = got >= 2 ? 'wrap-followup' : 'wrap-lost';
      line = `${fillP(line, s)} ${got >= 2 ? WRAP_PARTIAL[0] : WRAP_LOST[0]}`.trim();
    }
  }
  if (outcome === 'booked') st.mood = Math.max(st.mood, s.bookThreshold);
  const customerLine = fillP(line, s).replace(/\s+/g, ' ').trim();
  const repTurn: DialogueTurn = { speaker: 'rep', text: reply, intents: cls.intents, moodAfter: st.mood, at: turn };
  const custTurn: DialogueTurn = { speaker: 'customer', text: customerLine, moodAfter: st.mood, at: turn };
  st.history.push(repTurn, custTurn);
  st.ended = outcome !== null;
  st.outcome = outcome;
  return { state: st, customerLine, moodDelta: st.mood - prev.mood, intents, branch, ended: st.ended, outcome };
}

/** The opening line of a gate scenario, filled with the business. */
export function playbookOpening(s: Scenario, template: string): string { return fillP(template, s); }
