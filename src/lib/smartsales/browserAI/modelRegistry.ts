/**
 * Registry of the on-device models SmartSales AI can download. Every entry was checked against the Hugging Face
 * API (tree/main/onnx) on 2026-12-16; byte sizes are the real file sizes, not estimates.
 *
 * NOTE: onnx-community/SmolLM2-*-Instruct does not exist; the official HuggingFaceTB repos ship transformers.js-ready
 * onnx weights, so they are used directly.
 */
import type { BrowserCaps, Device } from './capabilities';
import { storageCheck, fmtBytes } from './capabilities';

export type LlmDtype = 'q4f16' | 'q4' | 'q8';

export interface LlmModelSpec {
  id: string;
  label: string;
  repo: string;
  description: string;
  params: string;
  /** exact bytes of each ONNX weights file, per dtype */
  weightBytes: Record<LlmDtype, number>;
  /** config + tokenizer files that are always fetched */
  sharedBytes: number;
  /** minimum reported device memory (GB) to offer the model without a warning */
  minMemoryGB: number;
  contextTokens: number;
  license: string;
}

export const LLM_MODELS: readonly LlmModelSpec[] = [
  {
    id: 'smollm2-135m',
    label: 'SmolLM2 135M Instruct',
    repo: 'HuggingFaceTB/SmolLM2-135M-Instruct',
    description: 'Smallest and fastest. Short, simple customer replies; best for slow devices.',
    params: '135M',
    weightBytes: { q4f16: 117_691_126, q4: 182_068_553, q8: 137_147_981 },
    sharedBytes: 861 + 132 + 2_104_556 + 3_764,
    minMemoryGB: 2,
    contextTokens: 2048,
    license: 'Apache-2.0',
  },
  {
    id: 'smollm2-360m',
    label: 'SmolLM2 360M Instruct',
    repo: 'HuggingFaceTB/SmolLM2-360M-Instruct',
    description: 'Balanced: noticeably more natural objections and follow-ups.',
    params: '360M',
    weightBytes: { q4f16: 272_737_275, q4: 387_943_246, q8: 364_564_671 },
    sharedBytes: 846 + 132 + 2_104_556 + 3_764,
    minMemoryGB: 4,
    contextTokens: 2048,
    license: 'Apache-2.0',
  },
  {
    id: 'qwen2.5-0.5b',
    label: 'Qwen2.5 0.5B Instruct',
    repo: 'onnx-community/Qwen2.5-0.5B-Instruct',
    description: 'Best quality of the three; needs a GPU or a fast computer.',
    params: '500M',
    weightBytes: { q4f16: 483_003_582, q4: 786_156_820, q8: 512_096_557 },
    sharedBytes: 678 + 242 + 7_031_673 + 7_849,
    minMemoryGB: 4,
    contextTokens: 4096,
    license: 'Apache-2.0',
  },
];

export const DEFAULT_MODEL_ID = 'smollm2-135m';

export function getModel(id: string): LlmModelSpec | undefined { return LLM_MODELS.find((m) => m.id === id); }

/** dtype per device: 4-bit on WebGPU (fp16 variant when the adapter has shader-f16), 8-bit on WASM. */
export function dtypeFor(device: Device, caps: Pick<BrowserCaps, 'gpu'>): LlmDtype {
  if (device === 'wasm') return 'q8';
  return caps.gpu.fp16 ? 'q4f16' : 'q4';
}

/** ONNX file name transformers.js requests for a dtype (used to detect the model in Cache Storage). */
export function weightFileName(dtype: LlmDtype): string {
  return dtype === 'q8' ? 'model_quantized.onnx' : `model_${dtype}.onnx`;
}

export function downloadBytes(m: LlmModelSpec, dtype: LlmDtype): number { return m.weightBytes[dtype] + m.sharedBytes; }

/** URL fragments (lower case) that prove the model is in Cache Storage. */
export function cacheFragments(m: LlmModelSpec, dtype: LlmDtype): string[] {
  return [`/${m.repo.toLowerCase()}/resolve/main/onnx/${weightFileName(dtype)}`, `/${m.repo.toLowerCase()}/resolve/main/tokenizer.json`];
}
export const repoFragment = (m: LlmModelSpec): string => `/${m.repo.toLowerCase()}/`;

/** Largest model that suits the device: memory- and speed-aware. */
export function recommendModel(caps: BrowserCaps, device: Device | null): LlmModelSpec | null {
  if (!device) return null;
  const mem = caps.deviceMemoryGB;
  const fits = LLM_MODELS.filter((m) => mem === null || mem >= m.minMemoryGB);
  if (!fits.length) return null;
  if (device === 'wasm') return fits[0]; // CPU: smallest only
  return fits[Math.min(1, fits.length - 1)]; // GPU: the balanced 360M
}

export interface ConsentRequest {
  modelId: string;
  label: string;
  repo: string;
  dtype: LlmDtype;
  device: Device;
  bytes: number;
  sizeLabel: string;
  quotaOk: boolean;
  message: string;
  /** every download host the request will touch: shown to the user */
  hosts: string[];
}

/** Describes exactly what a download will fetch. Nothing is fetched until the caller turns this into a ConsentGrant. */
export function buildConsentRequest(m: LlmModelSpec, device: Device, caps: BrowserCaps): ConsentRequest {
  const dtype = dtypeFor(device, caps);
  const bytes = downloadBytes(m, dtype);
  const q = storageCheck(bytes, caps);
  const sizeLabel = fmtBytes(bytes);
  return {
    modelId: m.id, label: m.label, repo: m.repo, dtype, device, bytes, sizeLabel, quotaOk: q.ok,
    hosts: ['huggingface.co'],
    message: q.ok
      ? `Download ${m.label} (${sizeLabel}, ${dtype}) from Hugging Face to this browser. It is stored on this device and used offline afterwards. No AI credits are used.`
      : (q.message ?? 'Not enough browser storage for this model.'),
  };
}

export interface ConsentGrant { modelId: string; dtype: LlmDtype; bytes: number; grantedAt: number }

/** Only a grant that matches the exact model/dtype/size that was shown permits a download. */
export function grantConsent(req: ConsentRequest, now = Date.now()): ConsentGrant {
  if (!req.quotaOk) throw new Error(req.message);
  return { modelId: req.modelId, dtype: req.dtype, bytes: req.bytes, grantedAt: now };
}

export function consentMatches(g: ConsentGrant | null | undefined, m: LlmModelSpec, dtype: LlmDtype): boolean {
  return !!g && g.modelId === m.id && g.dtype === dtype && g.bytes === downloadBytes(m, dtype);
}

export class ConsentRequiredError extends Error {
  constructor(public request: Pick<ConsentRequest, 'modelId' | 'bytes' | 'sizeLabel'>) {
    super(`Download of ${request.sizeLabel} needs your confirmation first.`);
    this.name = 'ConsentRequiredError';
  }
}

/** Curated Kokoro voices (4 female, 4 male) prefetched with the model so they work offline. */
export const KOKORO_VOICE_IDS = ['af_heart', 'af_bella', 'af_nicole', 'bf_emma', 'am_michael', 'am_fenrir', 'am_puck', 'bm_george'] as const;

/** Kokoro TTS (same model the SmartVideo editor uses): q8 weights, 92,361,116 bytes + voice embeddings + tokenizer. */
export const KOKORO_MODEL = {
  id: 'kokoro-82m-q8',
  label: 'Kokoro 82M (natural voices)',
  repo: 'onnx-community/Kokoro-82M-v1.0-ONNX',
  dtype: 'q8' as const,
  /** weights 92,361,116 + tokenizer/config ~8 KB + the 8 curated voice files (522,240 bytes each) */
  bytes: 92_361_116 + 8_000 + 8 * 522_240,
  voiceFiles: KOKORO_VOICE_IDS,
  cacheFragments: ['onnx-community/kokoro-82m-v1.0-onnx/resolve/main/onnx/model_quantized.onnx'],
  repoFragment: 'onnx-community/kokoro-82m-v1.0-onnx',
};

/** Whisper tiny English (speech-to-text), q8 encoder 10,124,913 + decoder 30,727,382 + tokenizer/config. */
export const WHISPER_MODEL = {
  id: 'whisper-tiny.en',
  label: 'Whisper tiny (English)',
  repo: 'Xenova/whisper-tiny.en',
  dtype: 'q8' as const,
  bytes: 10_124_913 + 30_727_382 + 2_128_494 + 5_000,
  cacheFragments: ['xenova/whisper-tiny.en/resolve/main/onnx/encoder_model_quantized.onnx', 'xenova/whisper-tiny.en/resolve/main/onnx/decoder_model_merged_quantized.onnx'],
  repoFragment: 'xenova/whisper-tiny.en',
};
