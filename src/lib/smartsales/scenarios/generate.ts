import { INDUSTRIES, OBJECTIONS } from '../../../data/smartsales/industries.js';
import type { Difficulty, Scenario } from './types';

interface IndustryRecord {
  id: string; name: string; buyer: string; painPoints: string[]; offer: string;
  scenario: { context: string; goal: string; openingLine: string; hiddenBrief: { budget: string; decisionMaker: string; realObjection: string; whatGetsYes: string } };
  objections: string[];
}
interface ObjectionRecord { id: string; label: string; why: string; rebuttal: string; question: string }

const IND = INDUSTRIES as unknown as IndustryRecord[];
const OBJ = OBJECTIONS as unknown as ObjectionRecord[];

export const DIFFICULTIES: Difficulty[] = ['easy', 'medium', 'hard'];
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
      return `Honestly, I have never worked out what one new ${c} is worth to us, so any price feels like a gamble. We are already dealing with ${p}.`;
    case 'no-budget':
      return `The money is already committed for the year and I would have to take it from something that is working. ${p} eats most of it.`;
    case 'already-using-another-provider':
      return `I do not want to rock the boat with the people I use now, even though ${p} has not really improved.`;
    case 'send-me-information':
      return `I get pitched all week and never read any of it. I only want to know whether this actually helps with ${p}.`;
    case 'need-to-think-about-it':
      return `I am worried about making a call I will have to defend later if it does not work, especially with ${p} already on my plate.`;
    case 'need-to-speak-to-my-partner':
      return `I am not the only one who signs off, and I do not want to carry something half-explained back to them. ${p} is a sore point for both of us.`;
    case 'no-time':
      return `I am swamped and the last thing I need is another project eating my week on top of ${p}.`;
    case 'bad-previous-experience':
      return `We got burned before: paid up front, got generic work nobody used. That is why ${p} is still unsolved.`;
    case 'concerned-about-results':
      return `I cannot see a number that proves this brings in more ${c}s. ${p} has been hard to measure for us.`;
    case 'interested-but-not-ready':
      return `There is something we have to sort out first and I do not want to start something I cannot finish. ${p} is part of it.`;
    case 'dont-understand-the-value':
      return `Nobody has ever shown me how video connects to a ${c} actually picking up the phone. ${p} is what keeps me up.`;
    case 'can-i-do-this-myself':
      return `I tried filming things on my phone and it stopped after two weeks. I just never keep it up, and ${p} gets worse.`;
    default:
      return `There is a reason behind this I have not said out loud yet. It is mostly ${p}.`;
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

const lowerFirst = (s: string) => (s ? s.charAt(0).toLowerCase() + s.slice(1) : s);
const stripDot = (s: string) => s.replace(/[.\s]+$/g, '');

const TUNING: Record<Difficulty, { mood: number; book: number; follow: number; turns: number }> = {
  easy: { mood: 55, book: 58, follow: 42, turns: 8 },
  medium: { mood: 45, book: 68, follow: 50, turns: 8 },
  hard: { mood: 35, book: 78, follow: 58, turns: 9 },
};

export function buildScenario(input: { industryId: string; objectionId: string; difficulty: Difficulty; businessName?: string }): Scenario {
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
    persona: {
      name: `${first} ${last}`,
      role: stripDot(industry.buyer.split('.')[0].replace(/^The /, '').replace(/, who .*$/, '')).replace(/^./, (c) => c.toUpperCase()),
      businessName,
    },
    briefing: { context: industry.scenario.context, goal: industry.scenario.goal, offer: industry.offer },
    hidden: {
      budgetText: brief.budget,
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
