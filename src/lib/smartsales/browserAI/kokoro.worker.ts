/// <reference lib="webworker" />
/** Dedicated worker for Kokoro TTS: WebGPU or WASM, weights from huggingface.co cached in Cache Storage. */
import { createKokoroEngine, type KokoroDeps } from './kokoroCore';
import { KOKORO_VOICES_CACHE } from './cache';
import { KOKORO_MODEL, KOKORO_VOICE_IDS } from './modelRegistry';
import type { KokoroIn, KokoroOut } from './protocol';

const voiceUrl = (id: string) => `https://huggingface.co/${KOKORO_MODEL.repo}/resolve/main/voices/${id}.bin`;

const deps: KokoroDeps = {
  async from_pretrained(repo, o) {
    const { KokoroTTS } = await import('kokoro-js');
    return (await KokoroTTS.from_pretrained(repo, o as never)) as never;
  },
  setWasmPaths(p) {
    // kokoro-js can carry its own transformers.js copy, so set the path on both
    void import('@huggingface/transformers').then((t) => { (t.env.backends.onnx.wasm as { wasmPaths?: string }).wasmPaths = p; });
    void import('kokoro-js').then((k) => { (k.env as { wasmPaths?: string }).wasmPaths = p; });
  },
  async prefetchVoices(voices, onBytes) {
    // kokoro-js reads/writes voices in the "kokoro-voices" cache keyed by this exact URL
    const cache = await caches.open(KOKORO_VOICES_CACHE);
    for (const v of voices) {
      const url = voiceUrl(v);
      if (await cache.match(url)) continue;
      const r = await fetch(url);
      if (!r.ok) throw new Error(`Could not download voice ${v} (${r.status}).`);
      const buf = await r.arrayBuffer();
      await cache.put(url, new Response(buf, { headers: r.headers }));
      onBytes(buf.byteLength);
    }
  },
};

const engine = createKokoroEngine(deps, (m: KokoroOut) => {
  if (m.type === 'audio') (self as unknown as Worker).postMessage(m, [m.samples.buffer]);
  else (self as unknown as Worker).postMessage(m);
}, KOKORO_VOICE_IDS);

self.onmessage = (ev: MessageEvent<KokoroIn>) => { void engine.handle(ev.data); };
