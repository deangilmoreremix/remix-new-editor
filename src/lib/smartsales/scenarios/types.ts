export type Difficulty = 'easy' | 'medium' | 'hard';
export type Outcome = 'booked' | 'followup' | 'lost';
export type Phase = 'objection' | 'explore' | 'resolve';
export type Stage = 'opening' | 'discovery' | 'presentation' | 'objection-handling' | 'pricing' | 'closing';
export type Flexibility = 'low' | 'medium' | 'high';

/** SIMULATED training numbers and behaviour for one industry: never a real quote, market rate or promise (see industryDeals.js). */
export interface Deal {
  simulated: true;
  pricing: {
    /** One-time project price the seller opens with (null: sold as a retainer). */
    project: number | null;
    /** Monthly retainer price (null: sold per project). */
    retainer: number | null;
    /** The seller's training floor: below it, margin is given away. */
    minimum: number;
    /** The customer's hidden budget, in dollars (null: no figure in the library text). */
    budgetMin: number | null;
    budgetMax: number | null;
    flexibility: Flexibility;
    /** The highest price this customer can stretch to: budgetMax plus the flexibility margin. */
    ceiling: number | null;
    payment: string;
    contract: string;
  };
  customer: {
    problem: string;
    outcome: string;
    motivation: string;
    urgency: 'low' | 'medium' | 'high';
    urgencySay: string;
    authority: 'sole' | 'shared' | 'committee';
    authoritySay: string;
    /** Who signs off, from the industry library. */
    decisionMaker: string;
    /** A previous marketing experience, in the customer's voice. */
    history: string;
    /** What they need to feel safe, in the customer's voice. */
    trust: string;
    conditions: string[];
  };
}

export type ObjectiveKind = 'rapport' | 'discover' | 'authority' | 'value' | 'proof' | 'budget' | 'terms' | 'confirm' | 'commit';
export interface Objective {
  /** A standard kind (stage scenarios) or a gate id (gate scenarios, see playbooks.ts). */
  id: ObjectiveKind | (string & {});
  label: string;
  /** How it is measured, in words the learner can read before the call (never the hidden budget or the hidden reason). */
  measure: string;
}

export interface Persona {
  name: string;
  role: string;
  businessName: string;
}

export interface Scenario {
  id: string;
  industryId: string;
  industryName: string;
  objectionId: string;
  difficulty: Difficulty;
  persona: Persona;
  /** The sales stage this call practises. */
  stage: Stage;
  /** Simulated pricing and customer motivations behind this industry. */
  deal: Deal;
  /** Three distinct, measurable objectives for this stage, each assessed on its own in the debrief. */
  objectives: [Objective, Objective, Objective];
  /** What the learner is told before the call starts. */
  briefing: { context: string; goal: string; offer: string };
  /** Hidden from the learner until the call ends. */
  hidden: {
    budgetText: string;
    /** Who signs off, as the industry library describes them. */
    decisionMaker: string;
    budgetMin: number | null;
    budgetMax: number | null;
    motivation: string;
    realObjection: string;
    whatGetsYes: string;
    statedObjection: string;
    realReason: string;
  };
  startMood: number;
  bookThreshold: number;
  followupThreshold: number;
  maxTurns: number;
  openingLine: string;
  /** Set when the call was started from the 40-scenario registry (salesScenarios.js); carries what the debrief and the coach need. */
  playbook?: PlaybookInfo;
  /** Lines the customer uses, by stage; filled with industry specifics. */
  vocab: { pain: string[]; painLower: string[]; customerNoun: string; businessNoun: string; offerShort: string };
}

/** The registry scenario behind a call, as plain strings and numbers (the recognisers for its gates live in playbooks.ts). */
export interface PlaybookInfo {
  id: string;
  name: string;
  category: string;
  kind: 'stage' | 'gates';
  description: string;
  objective: string;
  customerRole: string;
  situation: string;
  motivations: string[];
  hiddenConcerns: string[];
  progress: string[];
  success: string[];
  failure: string[];
  /** The scenario-specific evaluation criteria handed to the coaching engine. */
  evaluation: string[];
  podSituation: string | null;
  /** A configurable deal value (training figure), when the scenario has one. A range has min/max and `options` are the steps between them. */
  dealValue: { amount: number; unit: DealUnit; options: number[]; min?: number; max?: number } | null;
  /** SmartVideo Sales Playbook offers: what is sold, to whom, and how the call should end. Never a guaranteed result. */
  offer?: PlaybookOffer | null;
  /** The recommended closing strategy for this scenario, shown in the debrief. */
  recommendedClose?: string | null;
  simulated: true;
}

export type DealUnit = 'one-time' | 'monthly' | 'annual';

export interface PlaybookOffer {
  short: string;
  /** The price as the library states it (a range for most offers), e.g. "$2,000-$4,000 a month". Simulated. */
  priceLabel: string;
  /** The price of the chosen deal size, e.g. "$3,000 a month". */
  chosenPrice: string;
  deliverables: string[];
  idealCustomer: string;
  businessProblem: string;
  pricing: string;
  negotiation: string;
  /** Discusses expected outcomes without guaranteeing them. */
  roi: string;
  hiddenBudget: string;
  decisionAuthority: string;
}

export interface DialogueState {
  scenarioId: string;
  phase: Phase;
  mood: number;
  turn: number;
  revealed: boolean;
  acknowledged: boolean;
  valueGiven: boolean;
  priceDiscussed: boolean;
  budgetShared: boolean;
  /** What the customer has been asked about and has shared: 'authority' | 'history' | 'urgency' | 'trust'. */
  probes: string[];
  /** Every dollar amount the salesperson quoted, in order. */
  quotes: number[];
  /** The price the customer countered with, when the quote was above their budget but inside what they could stretch to. */
  counter: number | null;
  /** True once the salesperson moved to something the customer could approve (a lower price or a smaller start). */
  negotiated: boolean;
  /** Quotes the customer refused as far above what they could approve. */
  priceRejected: number;
  nextStepAsked: boolean;
  /** Playbook offers: replies that guaranteed a result or an income (each costs trust and points). */
  overPromises?: number;
  discoveryCount: number;
  warnings: number;
  ended: boolean;
  outcome: Outcome | null;
  history: DialogueTurn[];
  /** Gate scenarios: gate id -> the turn it was earned on. */
  gates?: Record<string, number>;
  /** Gate scenarios: replies that made no progress. */
  stalls?: number;
}

export interface DialogueTurn {
  speaker: 'customer' | 'rep';
  text: string;
  intents?: string[];
  moodAfter: number;
  at: number;
}

export interface StepResult {
  state: DialogueState;
  customerLine: string;
  moodDelta: number;
  intents: string[];
  branch: string;
  ended: boolean;
  outcome: Outcome | null;
}
