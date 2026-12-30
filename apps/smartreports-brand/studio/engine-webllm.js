// Text writing through WebLLM (Apache-2.0) on WebGPU. Loaded only when a person presses the download button, as its own file. The weights come from the one host
// the operator named, pinned to the revision in the allowlist; the compiled model library address is the operator's too (a model without one is not offered).
import { CreateMLCEngine } from '@mlc-ai/web-llm';

export async function load(model, { host, onProgress }) {
  const base = `${String(host).replace(/\/+$/, '')}/${model.repo}/resolve/${model.revision}/`;
  const appConfig = { model_list: [{ model: base, model_id: model.id, model_lib: model.lib }], useIndexedDBCache: false };
  const engine = await CreateMLCEngine(model.id, { appConfig, initProgressCallback: (r) => onProgress && onProgress({ fraction: typeof r.progress === 'number' ? r.progress : null, text: String(r.text || '') }) });
  return {
    async generate({ messages, signal, onToken, maxTokens = 600 }) {
      const stop = () => { try { engine.interruptGenerate(); } catch { /* not generating */ } };
      if (signal) { if (signal.aborted) stop(); else signal.addEventListener('abort', stop, { once: true }); }
      let text = '';
      const stream = await engine.chat.completions.create({ messages, stream: true, temperature: 0.3, max_tokens: maxTokens, response_format: { type: 'json_object' } });
      for await (const chunk of stream) { const d = chunk.choices && chunk.choices[0] && chunk.choices[0].delta && chunk.choices[0].delta.content; if (d) { text += d; if (onToken) onToken(text); } }
      return text;
    },
    async dispose() { try { await engine.unload(); } catch { /* already gone */ } },
  };
}
