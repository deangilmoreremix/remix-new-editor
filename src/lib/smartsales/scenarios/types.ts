export type Difficulty = 'easy' | 'medium' | 'hard';
export type Outcome = 'booked' | 'followup' | 'lost';
export type Phase = 'objection' | 'explore' | 'resolve';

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
  /** What the learner is told before the call starts. */
  briefing: { context: string; goal: string; offer: string };
  /** Hidden from the learner until the call ends. */
  hidden: {
    budgetText: string;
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
  /** Lines the customer uses, by stage; filled with industry specifics. */
  vocab: { pain: string[]; painLower: string[]; customerNoun: string; businessNoun: string; offerShort: string };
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
  nextStepAsked: boolean;
  discoveryCount: number;
  warnings: number;
  ended: boolean;
  outcome: Outcome | null;
  history: DialogueTurn[];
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
