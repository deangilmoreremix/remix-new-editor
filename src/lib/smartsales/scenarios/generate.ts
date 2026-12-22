import { INDUSTRIES, OBJECTIONS } from '../../../data/smartsales/industries.js';
import { DEALS, FLEXIBILITY } from '../../../data/smartsales/industryDeals.js';
import type { Deal, Difficulty, Objective, ObjectiveKind, Scenario, Stage } from './types';

interface IndustryRecord {
  id: string; name: string; buyer: string; painPoints: string[]; offer: string;
  scenario: { context: string; goal: string; openingLine: string; difficulty: string; stage: string; hiddenBrief: { budget: string; decisionMaker: string; realObjection: string; whatGetsYes: string } };
  objections: string[];
}
interface ObjectionRecord { id: string; label: string; why: string; rebuttal: string; question: string }

const IND = INDUSTRIES as unknown as IndustryRecord[];
const OBJ = OBJECTIONS as unknown as ObjectionRecord[];

export const DIFFICULTIES: Difficulty[] = ['easy', 'medium', 'hard'];
export const STAGES: Stage[] = ['opening', 'discovery', 'presentation', 'objection-handling', 'pricing', 'closing'];
export const STAGE_LABEL: Record<Stage, string> = { opening: 'Opening the call', discovery: 'Discovery', presentation: 'Presenting the solution', 'objection-handling': 'Handling the objection', pricing: 'Pricing', closing: 'Closing' };

type DealRecord = {
  pricing: { project: number | null; retainer: number | null; minimum: number; flexibility: 'low' | 'medium' | 'high'; payment: string; contract: string };
  customer: Omit<Deal['customer'], 'decisionMaker'>;
};
const DEAL = DEALS as unknown as Record<string, DealRecord>;
export const getDealRecord = (industryId: string): DealRecord | null => DEAL[industryId] || null;
export const industryIds = () => IND.map((i) => i.id);
export const objectionIds = () => OBJ.map((o) => o.id);
export const getIndustry = (id: string) => IND.find((i) => i.id === id) || null;
export const getObjection = (id: string) => OBJ.find((o) => o.id === id) || null;

/** What the owner calls their own business and customers, per vertical. */
const NOUNS: Record<string, { biz: string; customer: string; names: string[] }> = {
  dentists: { biz: 'practice', customer: 'patient', names: ['Bright Smile Dental', 'Lakeside Family Dental', 'Harbor Dental Care'] },
  restaurants: { biz: 'restaurant', customer: 'guest', names: ['The Copper Table', 'Olive & Ember', 'Corner Kitchen'] },
  'real-estate-agents': { biz: 'brokerage', customer: 'buyer', names: ['Northgate Realty', 'Hearthstone Homes', 'Cedar & Key Realty'] },
  chiropractors: { biz: 'clinic', customer: 'patient', names: ['Upright Chiropractic', 'Spine & Motion', 'Valley Wellness Chiropractic'] },
  attorneys: { biz: 'firm', customer: 'client', names: ['Marlowe & Pike Law', 'Reeves Legal Group', 'Summit Law Offices'] },
  accountants: { biz: 'firm', customer: 'client', names: ['Ledger & Co', 'Brightline Accounting', 'Tidewater Tax & Advisory'] },
  'roofing-companies': { biz: 'roofing company', customer: 'homeowner', names: ['Ridgeline Roofing', 'Stormguard Roofing', 'Keystone Roof Co'] },
  'hvac-companies': { biz: 'HVAC company', customer: 'homeowner', names: ['Comfort Crew Heating & Air', 'Polar Ridge HVAC', 'Evergreen Climate Control'] },
  plumbers: { biz: 'plumbing company', customer: 'customer', names: ['Clearwater Plumbing', 'Rapid Rooter Plumbing', 'Anchor Plumbing & Drain'] },
  electricians: { biz: 'electrical company', customer: 'customer', names: ['Bright Wire Electric', 'Ampere Home Electric', 'Redline Electrical'] },
  'auto-dealerships': { biz: 'dealership', customer: 'buyer', names: ['Crestview Motors', 'Lakeshore Auto Group', 'Pioneer Ford & Used Cars'] },
  'auto-repair-businesses': { biz: 'shop', customer: 'driver', names: ['Torque Works Auto', 'Main Street Garage', 'Trusty Wrench Auto Repair'] },
  'beauty-salons': { biz: 'salon', customer: 'client', names: ['Luma Hair Studio', 'The Style House', 'Rosewood Salon'] },
  barbershops: { biz: 'barbershop', customer: 'client', names: ['Sharp Edge Barbers', 'Old Town Barbershop', 'Fade District'] },
  'fitness-centers': { biz: 'gym', customer: 'member', names: ['Ironworks Fitness', 'Pulse Athletic Club', 'Summit Strength & Fitness'] },
  'personal-trainers': { biz: 'training business', customer: 'client', names: ['Stride Personal Training', 'Forge Fitness Coaching', 'Peak Form Training'] },
  'medical-spas': { biz: 'med spa', customer: 'client', names: ['Glow Medical Spa', 'Aura Aesthetics', 'Serenity Skin & Wellness'] },
  'landscaping-companies': { biz: 'landscaping company', customer: 'homeowner', names: ['Greenline Landscaping', 'Stonebrook Lawn & Garden', 'Evergreen Outdoor Design'] },
  'cleaning-companies': { biz: 'cleaning company', customer: 'customer', names: ['Spotless Crew', 'Fresh Start Cleaning', 'Tidy Nest Cleaning Co'] },
  'e-commerce-businesses': { biz: 'store', customer: 'shopper', names: ['Wildgrove Goods', 'Northwind Supply', 'Tiny Orchard Shop'] },
  hotels: { biz: 'hotel', customer: 'guest', names: ['The Harborview Inn', 'Maple Court Hotel', 'Lantern House Suites'] },
  'insurance-agencies': { biz: 'agency', customer: 'policyholder', names: ['Steadfast Insurance Group', 'Beacon Insurance Agency', 'Hallmark Coverage Partners'] },
  'marketing-agencies': { biz: 'agency', customer: 'client', names: ['Fieldnote Creative', 'Orbit Growth Agency', 'Northstar Digital'] },
  coaches: { biz: 'coaching business', customer: 'client', names: ['Clear Path Coaching', 'Momentum Method', 'Thrive Leadership Coaching'] },
  consultants: { biz: 'consultancy', customer: 'client', names: ['Keystone Advisory', 'Meridian Strategy Partners', 'Plainview Consulting'] },
};

const FIRST = ['Dana', 'Marcus', 'Priya', 'Tom', 'Elena', 'Jamal', 'Kate', 'Raj', 'Lena', 'Omar', 'Sofia', 'Greg', 'Nina', 'Carlos', 'Hannah', 'Victor'];
const LAST = ['Okafor', 'Brennan', 'Patel', 'Lindqvist', 'Moreno', 'Hughes', 'Tanaka', 'Rivera', 'Walsh', 'Ahmed', 'Kowalski', 'Bennett'];

/** Stable string hash (FNV-1a) so the same combination always generates the same persona. */
export function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** First-person "real reason" each objection hides, with the industry's own pain points worked in. */
function realReason(objectionId: string, v: { customerNoun: string; painLower: string }): string {
  const c = v.customerNoun;
  const p = v.painLower;
  switch (objectionId) {
    case 'too-expensive':
      return `Honestly, I have never worked out what one new ${c} is worth to us, so any price feels like a gamble. And the truth is that ${p}.`;
    case 'no-budget':
      return `The money is already committed for the year and I would have to take it from something that is working. The reality is that ${p}.`;
    case 'already-using-another-provider':
      return `I do not want to rock the boat with the people I use now, even though ${p}.`;
    case 'send-me-information':
      return `I get pitched all week and never read any of it. I only want to know whether this actually helps, because ${p}.`;
    case 'need-to-think-about-it':
      return `I am worried about making a call I will have to defend later if it does not work, especially when ${p}.`;
    case 'need-to-speak-to-my-partner':
      return `I am not the only one who signs off, and I do not want to carry something half-explained back to them. It is a sore point for both of us that ${p}.`;
    case 'no-time':
      return `I am swamped and the last thing I need is another project eating my week, especially when ${p}.`;
    case 'bad-previous-experience':
      return `We got burned before: paid up front, got generic work nobody used. It is why we never fixed the fact that ${p}.`;
    case 'concerned-about-results':
      return `I cannot see a number that proves this brings in more ${c}s. It has been hard to measure anything when ${p}.`;
    case 'interested-but-not-ready':
      return `There is something we have to sort out first and I do not want to start something I cannot finish. It is partly that ${p}.`;
    case 'dont-understand-the-value':
      return `Nobody has ever shown me how video connects to a ${c} actually picking up the phone. What keeps me up is that ${p}.`;
    case 'can-i-do-this-myself':
      return `I tried filming things on my phone and it stopped after two weeks. I just never keep it up, and meanwhile ${p}.`;
    default:
      return `There is a reason behind this I have not said out loud yet. It is mostly that ${p}.`;
  }
}

function parseBudget(text: string): { min: number | null; max: number | null; label: string } {
  const nums = (text.match(/\$\s?[\d,]+(?:\.\d+)?/g) || []).map((m) => Number(m.replace(/[$,\s]/g, '')));
  if (nums.length === 0) return { min: null, max: null, label: 'a small test budget' };
  const fmt = (n: number) => `$${n.toLocaleString('en-US')}`;
  const min = Math.min(...nums.slice(0, 2));
  const max = Math.max(...nums.slice(0, 2));
  return { min, max, label: min === max ? fmt(min) : `${fmt(min)} to ${fmt(max)}` };
}

// Keep acronyms and brand names intact ("OTA commissions", "EV charger", "Instagram is..."): only an ordinary first word is lowercased.
const KEEP_CASE = /^(?:[A-Z]{2,}\b|Instagram|Google|Facebook|TikTok|Yelp|Zillow|Airbnb|Invisalign)/;
const lowerFirst = (s: string) => (s && !KEEP_CASE.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s);
const stripDot = (s: string) => s.replace(/[.\s]+$/g, '');

/** The structured deal for one industry: the data file's pricing and motivations, plus the hidden budget the library already holds. */
export function buildDeal(industry: IndustryRecord, budget: { min: number | null; max: number | null }): Deal {
  const rec = DEAL[industry.id];
  if (!rec) throw new Error(`No deal data for industry: ${industry.id}`);
  const flex = (FLEXIBILITY as Record<string, number>)[rec.pricing.flexibility] ?? 0;
  return {
    simulated: true,
    pricing: {
      ...rec.pricing,
      budgetMin: budget.min,
      budgetMax: budget.max,
      ceiling: budget.max == null ? null : Math.round(budget.max * (1 + flex)),
    },
    customer: { ...rec.customer, decisionMaker: industry.scenario.hiddenBrief.decisionMaker },
  };
}

const COMMIT_LABEL: Record<Stage, string> = {
  opening: 'Secure a next conversation',
  discovery: 'Agree a follow-up meeting',
  presentation: 'Agree a sample review or a pilot',
  'objection-handling': 'Move to a clear next step',
  pricing: 'Agree a price and a next step',
  closing: 'Secure the commitment',
};
/** Which three objectives each stage practises. The three are always distinct, and the last is always the commitment. */
const STAGE_OBJECTIVES: Record<Stage, [ObjectiveKind, ObjectiveKind, ObjectiveKind]> = {
  opening: ['rapport', 'discover', 'commit'],
  discovery: ['discover', 'authority', 'commit'],
  presentation: ['value', 'proof', 'commit'],
  'objection-handling': ['rapport', 'value', 'commit'],
  pricing: ['value', 'budget', 'commit'],
  closing: ['confirm', 'terms', 'commit'],
};

export function buildObjectives(stage: Stage, objectionLabel: string, deal: Deal, offerShort: string): [Objective, Objective, Objective] {
  const make = (id: ObjectiveKind): Objective => {
    switch (id) {
      case 'rapport':
        return { id, label: 'Show you understood before you pitched', measure: 'Acknowledge the customer, then ask at least one question about their business.' };
      case 'discover':
        return { id, label: `Discover the real reason behind "${objectionLabel.replace(/[.\s]+$/, '')}"`, measure: 'Ask at least two discovery questions and uncover what is really holding them back.' };
      case 'authority':
        return { id, label: 'Find out who decides', measure: 'Ask who makes or signs off the decision, and listen to the answer.' };
      case 'value':
        return { id, label: `Connect the offer to their problem: ${deal.customer.problem.replace(/[.\s]+$/, '').toLowerCase()}`, measure: `Present the value of ${offerShort.toLowerCase()} at least twice, in terms of their own problem or the result they want.` };
      case 'proof':
        return { id, label: 'Offer proof they can check', measure: 'Offer a sample, an example, a pilot or a reference made from their own material.' };
      case 'budget':
        return { id, label: 'Quote a price this business could approve', measure: 'State a price after showing value, without being told the budget first, and be ready to negotiate.' };
      case 'terms':
        return { id, label: 'Agree how it is paid for and committed', measure: 'Name the payment and contract terms (a pilot, month to month, an invoice) and check they suit the customer.' };
      case 'confirm':
        return { id, label: 'Confirm what must be true for a yes', measure: 'Check the customer\'s conditions out loud before you ask for the commitment.' };
      default:
        return { id: 'commit', label: COMMIT_LABEL[stage], measure: stage === 'closing' ? 'End the call with the commitment booked.' : 'End the call with a booked step or a follow-up agreed.' };
    }
  };
  const [a, b, c] = STAGE_OBJECTIVES[stage];
  return [make(a), make(b), make(c)];
}

const TUNING: Record<Difficulty, { mood: number; book: number; follow: number; turns: number }> = {
  easy: { mood: 55, book: 58, follow: 42, turns: 8 },
  medium: { mood: 45, book: 68, follow: 50, turns: 8 },
  hard: { mood: 35, book: 78, follow: 58, turns: 9 },
};

export function buildScenario(input: { industryId: string; objectionId: string; difficulty: Difficulty; businessName?: string; stage?: Stage }): Scenario {
  const industry = getIndustry(input.industryId);
  const objection = getObjection(input.objectionId);
  if (!industry) throw new Error(`Unknown industry: ${input.industryId}`);
  if (!objection) throw new Error(`Unknown objection: ${input.objectionId}`);
  const difficulty: Difficulty = DIFFICULTIES.includes(input.difficulty) ? input.difficulty : 'medium';
  const seed = hash(`${industry.id}|${objection.id}|${difficulty}`);
  const noun = NOUNS[industry.id] || { biz: 'business', customer: 'customer', names: [industry.name] };
  const first = FIRST[seed % FIRST.length];
  const last = LAST[(seed >>> 4) % LAST.length];
  const businessName = (input.businessName || '').trim() || noun.names[(seed >>> 8) % noun.names.length];
  const budget = parseBudget(industry.scenario.hiddenBrief.budget);
  const painLower = stripDot(lowerFirst(industry.painPoints[(seed >>> 3) % industry.painPoints.length]));
  const t = TUNING[difficulty];
  const offerShort = stripDot(industry.offer.split('.')[0]);
  const stage: Stage = STAGES.includes(input.stage as Stage) ? (input.stage as Stage) : STAGES.includes(industry.scenario.stage as Stage) ? (industry.scenario.stage as Stage) : 'discovery';
  const deal = buildDeal(industry, { min: budget.min, max: budget.max });
  const v = { customerNoun: noun.customer, painLower };
  const brief = industry.scenario.hiddenBrief;
  const opener =
    objection.id === industry.objections[0]
      ? industry.scenario.openingLine
      : `${['Hello,', 'Yes, speaking.', 'Hi, this is me.', 'Go ahead.'][seed % 4]} ${objection.label} ${difficulty === 'hard' ? 'I have about a minute.' : `We run a ${noun.biz} and ${painLower} is already enough to deal with.`}`;
  return {
    id: `${industry.id}:${objection.id}:${difficulty}`,
    industryId: industry.id,
    industryName: industry.name,
    objectionId: objection.id,
    difficulty,
    stage,
    deal,
    objectives: buildObjectives(stage, objection.label, deal, offerShort),
    persona: {
      name: `${first} ${last}`,
      role: stripDot(industry.buyer.split('.')[0].replace(/^The /, '').replace(/, who .*$/, '')).replace(/^./, (c) => c.toUpperCase()),
      businessName,
    },
    briefing: { context: industry.scenario.context, goal: industry.scenario.goal, offer: industry.offer },
    hidden: {
      budgetText: brief.budget,
      decisionMaker: brief.decisionMaker,
      budgetMin: budget.min,
      budgetMax: budget.max,
      motivation: brief.whatGetsYes,
      realObjection: brief.realObjection,
      whatGetsYes: brief.whatGetsYes,
      statedObjection: objection.label,
      realReason: realReason(objection.id, v),
    },
    startMood: t.mood,
    bookThreshold: t.book,
    followupThreshold: t.follow,
    maxTurns: t.turns,
    openingLine: opener,
    vocab: {
      pain: industry.painPoints,
      painLower: industry.painPoints.map((p) => stripDot(lowerFirst(p))),
      customerNoun: noun.customer,
      businessNoun: noun.biz,
      offerShort,
    },
  };
}

/** The budget the persona would share, as a speakable phrase. */
export function budgetPhrase(s: Scenario): string {
  if (s.hidden.budgetMin == null) return 'a small test budget';
  if (s.hidden.budgetMin === s.hidden.budgetMax) return `$${s.hidden.budgetMin.toLocaleString('en-US')}`;
  return `$${s.hidden.budgetMin.toLocaleString('en-US')} to $${(s.hidden.budgetMax as number).toLocaleString('en-US')}`;
}

export function allCombinations(): Array<{ industryId: string; objectionId: string; difficulty: Difficulty }> {
  const out: Array<{ industryId: string; objectionId: string; difficulty: Difficulty }> = [];
  for (const i of IND) for (const o of OBJ) for (const d of DIFFICULTIES) out.push({ industryId: i.id, objectionId: o.id, difficulty: d });
  return out;
}
