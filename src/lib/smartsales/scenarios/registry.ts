/**
 * Typed view of the 56-scenario registry (9 categories) (src/data/smartsales/salesScenarios.js). Data only: how a scenario runs is in generate.ts
 * (stage scenarios reuse the existing engine) and playbooks.ts (the call shapes the engine did not have).
 */
import { CATEGORIES as RAW_CATEGORIES, SALES_SCENARIOS as RAW } from '../../../data/smartsales/salesScenarios.js';
import type { Stage, ObjectiveKind } from './types';

export interface RegistryGate { id: string; label: string; measure: string; ask: string[]; pass: string; skip: string }
export interface RegistryDealValue { default: number; options: number[]; unit: 'one-time' | 'monthly' | 'annual'; min?: number; max?: number }
export interface RegistryOffer {
  short: string; priceLabel: string; deliverables: string[]; idealCustomer: string; businessProblem: string; pricing: string; negotiation: string;
  roi: string; hiddenBudget: string; decisionAuthority: string; authoritySay: string;
}
export type RegistryEngine =
  | { kind: 'gates' }
  | { kind: 'stage'; stage: Stage; objectionId?: string; mood?: number; authority?: 'sole' | 'shared' | 'committee'; dealMode?: 'project' | 'retainer'; objectives?: Array<{ kind: ObjectiveKind; label: string; measure: string }> };
export interface SalesScenarioDef {
  id: string;
  name: string;
  category: string;
  description: string;
  objective: string;
  customerRole: string;
  situation: string;
  motivations: string[];
  pains: string[];
  opening: string | null;
  objections: string[];
  hidden: string[];
  progress: string[];
  success: string[];
  failure: string[];
  evaluation: string[];
  dealValue: RegistryDealValue | null;
  podSituation: string | null;
  engine: RegistryEngine;
  gates?: RegistryGate[];
  /** SmartVideo Sales Playbook only. */
  offer?: RegistryOffer;
  recommendedClose?: string;
}

export const SCENARIO_CATEGORIES = RAW_CATEGORIES as Array<{ id: string; label: string }>;
export const SALES_SCENARIO_LIST = RAW as SalesScenarioDef[];
export const SALES_SCENARIO_IDS = SALES_SCENARIO_LIST.map((s) => s.id);

export function getSalesScenario(id: string | null | undefined): SalesScenarioDef | null {
  return SALES_SCENARIO_LIST.find((s) => s.id === id) || null;
}
export function scenariosByCategory(): Array<{ id: string; label: string; scenarios: SalesScenarioDef[] }> {
  return SCENARIO_CATEGORIES.map((c) => ({ ...c, scenarios: SALES_SCENARIO_LIST.filter((s) => s.category === c.id) }));
}
