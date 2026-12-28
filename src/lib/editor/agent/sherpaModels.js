/**
 * Speech models that run through sherpa-onnx (Apache-2.0, WebAssembly) in the browser. Plain data on purpose: callers
 * read the size and licence here (to ask the user) without loading any engine code. Files come from Hugging Face at a pinned
 * revision; sizes are the exact bytes of the files that are downloaded.
 */
const HF = (repo, rev, file) => `https://huggingface.co/${repo}/resolve/${rev}/${file}`;

/** The engine itself (WebAssembly + glue + the small Silero voice-activity model), served from this app. */
export const SHERPA_RUNTIME = { base: 'vendor/sherpa/', sizeMB: 13, license: 'Apache-2.0 (sherpa-onnx), MIT (Silero VAD)' };

const whisper = (size, rev, label, bytes) => {
  const repo = `csukuangfj/sherpa-onnx-whisper-${size}`;
  return {
    id: `whisper-${size}`, label, kind: 'asr', languages: 'multi', license: 'MIT (OpenAI Whisper)', sizeMB: Math.round(bytes / 1e6), totalBytes: bytes, tokenTimes: false,
    files: [[`${size}-encoder.int8.onnx`, 'whisper-encoder.onnx'], [`${size}-decoder.int8.onnx`, 'whisper-decoder.onnx'], [`${size}-tokens.txt`, 'tokens.txt']].map(([f, name]) => ({ url: HF(repo, rev, f), name })),
    config: { modelConfig: { debug: 0, tokens: './tokens.txt', whisper: { encoder: './whisper-encoder.onnx', decoder: './whisper-decoder.onnx', task: 'transcribe' } } },
  };
};

export const SHERPA_MODELS = [
  whisper('tiny', '65176e2deb88badc814a94058666cadccc29b61c', 'Whisper tiny (99 languages)', 12937772 + 89855401 + 816730),
  whisper('base', 'bb53ee204431c90d314c1cc08d28d23e5b7927cc', 'Whisper base (99 languages, more accurate)', 29120534 + 130672026 + 816730),
];

const SV = 'csukuangfj/sherpa-onnx-sense-voice-zh-en-ja-ko-yue-2024-07-17';
SHERPA_MODELS.push({
  id: 'sensevoice', label: 'SenseVoice (Chinese, Cantonese, English, Japanese, Korean)', kind: 'asr', languages: ['zh', 'yue', 'en', 'ja', 'ko'], license: 'FunASR model licence (commercial use allowed with attribution)',
  sizeMB: Math.round((239233841 + 315894) / 1e6), totalBytes: 239233841 + 315894, tokenTimes: true,
  files: [{ url: HF(SV, '2365baeacb507f821a0c8120fcee3d484dba7a07', 'model.int8.onnx'), name: 'sense-voice.onnx' }, { url: HF(SV, '2365baeacb507f821a0c8120fcee3d484dba7a07', 'tokens.txt'), name: 'tokens.txt' }],
  config: { modelConfig: { debug: 0, tokens: './tokens.txt', senseVoice: { model: './sense-voice.onnx', useInverseTextNormalization: 1 } } },
});

export const sherpaModel = (id) => SHERPA_MODELS.find((m) => m.id === id) || null;
