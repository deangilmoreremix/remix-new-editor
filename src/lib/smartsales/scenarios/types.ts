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
  /** A configurable deal value (training figure), when the scenario has one. */
  dealValue: { amount: number; unit: 'one-time' | 'monthly'; options: number[] } | null;
  simulated: true;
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
