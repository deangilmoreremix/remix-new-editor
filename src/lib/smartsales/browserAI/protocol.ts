/** Message protocol between the page and the dedicated model workers. Plain structured-clone data only. */
import type { Device } from './capabilities';
import type { LlmDtype } from './modelRegistry';

export interface ChatMessage { role: 'system' | 'user' | 'assistant'; content: string }

// NOTE: `bytesDownloaded` counts bytes read by the loader, which includes reads from Cache Storage (progress events also fire for cache hits).
// ---------- LLM worker ----------
export type LlmIn =
  | { type: 'init'; wasmPaths?: string }
  | { type: 'load'; id: number; repo: string; modelId: string; dtype: LlmDtype; device: Device; expectedBytes: number }
  | { type: 'generate'; id: number; messages: ChatMessage[]; maxNewTokens: number; temperature: number }
  | { type: 'interrupt'; id: number }
  | { type: 'unload'; id: number };

export type LlmOut =
  | { type: 'progress'; id: number; file: string; loaded: number; total: number; fraction: number; bytesDownloaded: number }
  | { type: 'ready'; id: number; modelId: string; device: Device; dtype: LlmDtype; loadMs: number; bytesDownloaded: number }
  | { type: 'token'; id: number; text: string }
  | { type: 'done'; id: number; text: string; tokens: number; ms: number; tokensPerSec: number; interrupted: boolean }
  | { type: 'unloaded'; id: number }
  | { type: 'error'; id: number; message: string };

// ---------- Kokoro worker ----------
export type KokoroIn =
  | { type: 'init'; wasmPaths?: string }
  | { type: 'load'; id: number; repo: string; dtype: 'q8'; device: Device; expectedBytes: number }
  | { type: 'speak'; id: number; text: string; voice: string; speed: number }
  | { type: 'unload'; id: number };
export type KokoroOut =
  | { type: 'progress'; id: number; fraction: number; bytesDownloaded: number }
  | { type: 'ready'; id: number; device: Device; loadMs: number; bytesDownloaded: number }
  | { type: 'audio'; id: number; samples: Float32Array; sampleRate: number; ms: number }
  | { type: 'unloaded'; id: number }
  | { type: 'error'; id: number; message: string };

// ---------- Whisper worker ----------
export type WhisperIn =
  | { type: 'init'; wasmPaths?: string }
  | { type: 'load'; id: number; repo: string; device: Device; expectedBytes: number }
  | { type: 'transcribe'; id: number; audio: Float32Array; language?: string }
  | { type: 'unload'; id: number };
export type WhisperOut =
  | { type: 'progress'; id: number; fraction: number; bytesDownloaded: number }
  | { type: 'ready'; id: number; device: Device; loadMs: number; bytesDownloaded: number }
  | { type: 'text'; id: number; text: string; ms: number }
  | { type: 'unloaded'; id: number }
  | { type: 'error'; id: number; message: string };

/** Aggregates transformers.js per-file progress events into one fraction + byte count. */
export function createProgressAggregator(expectedBytes: number) {
  const files = new Map<string, { loaded: number; total: number }>();
  return (e: { status?: string; file?: string; loaded?: number; total?: number }) => {
    if (e.status !== 'progress' || !e.file || typeof e.loaded !== 'number') return null;
    files.set(e.file, { loaded: e.loaded, total: e.total ?? e.loaded });
    let loaded = 0;
    let total = 0;
    for (const f of files.values()) { loaded += f.loaded; total += f.total; }
    const denom = Math.max(expectedBytes, total, 1);
    return { file: e.file, loaded: e.loaded, total: e.total ?? e.loaded, fraction: Math.min(0.99, loaded / denom), bytesDownloaded: loaded };
  };
}
