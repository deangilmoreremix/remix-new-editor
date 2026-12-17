/** Chooses between real on-device generation and the scripted fallback, with a human reason. */
import type { BrowserCaps, CompatibilityReport } from './capabilities';
import { MIN_LLM_MEMORY_GB } from './capabilities';
import type { LlmModelSpec } from './modelRegistry';

export type ReplyEngine = 'local-llm' | 'scripted';
export interface EngineChoice { engine: ReplyEngine; reason: string }

export interface EngineInputs {
  caps: BrowserCaps | null;
  report: CompatibilityReport | null;
  model: LlmModelSpec | null;
  /** the model finished loading */
  modelReady: boolean;
  /** the user declined (or never confirmed) the download */
  declined: boolean;
  /** loading or generation failed this session */
  failed: string | null;
}

export function selectReplyEngine(i: EngineInputs): EngineChoice {
  if (i.failed) return { engine: 'scripted', reason: `The on-device model failed (${i.failed}). Using built-in scripted replies.` };
  if (i.caps && i.report?.verdict === 'unsupported') return { engine: 'scripted', reason: i.report.reasons[0] ?? 'On-device AI is not supported on this device.' };
  if (i.caps && i.caps.deviceMemoryGB !== null && i.caps.deviceMemoryGB < MIN_LLM_MEMORY_GB) return { engine: 'scripted', reason: 'Low device memory: using built-in scripted replies.' };
  if (i.declined) return { engine: 'scripted', reason: 'No model downloaded: using built-in scripted replies.' };
  if (!i.model || !i.modelReady) return { engine: 'scripted', reason: 'The AI model is not loaded yet: using built-in scripted replies.' };
  return { engine: 'local-llm', reason: `${i.model.label} runs on this device.` };
}
