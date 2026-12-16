/**
 * The optional narration model, off the main thread (Transformers.js, WebAssembly). Downloaded once and cached by the browser;
 * only runs after the person confirmed the download. in: { id, op: 'load' | 'generate', model, dtype, messages, maxNewTokens }
 * out: { id, type: 'progress' | 'ready' | 'done' | 'error', ... }
 *
 * Plain JavaScript on purpose: the dev server serves worker files without stripping TypeScript (the other Smart Speech workers are .js too).
 */
let pipe = null;

function load(id, model, dtype) {
  if (pipe) return pipe;
  const files = new Map();
  // Imported here, not at the top, so a failure to load the runtime comes back as a readable error instead of a silent worker crash.
  pipe = import('@huggingface/transformers').then(({ pipeline, env }) => {
    env.allowLocalModels = false;
    return pipeline('text-generation', model, {
      device: 'wasm',
      dtype,
      progress_callback: (e) => {
        if (e.status !== 'progress' || !e.total || !e.file) return;
        files.set(e.file, [e.loaded ?? 0, e.total]);
        const [loaded, total] = [...files.values()].reduce((a, [l, t]) => [a[0] + l, a[1] + t], [0, 0]);
        self.postMessage({ id, type: 'progress', loaded, total });
      },
    });
  });
  pipe.catch(() => { pipe = null; });
  return pipe;
}

self.onmessage = async ({ data }) => {
  const { id, op } = data ?? {};
  const post = (m) => self.postMessage({ id, ...m });
  try {
    const gen = await load(id, data.model, data.dtype);
    if (op === 'load') { post({ type: 'ready' }); return; }
    const out = await gen(data.messages, { max_new_tokens: data.maxNewTokens ?? 40, do_sample: false, repetition_penalty: 1.1, return_full_text: false });
    const g = out[0]?.generated_text;
    post({ type: 'done', text: typeof g === 'string' ? g : g?.at(-1)?.content ?? '' });
  } catch (e) {
    post({ type: 'error', message: String((e && e.message) ?? e) });
  }
};
