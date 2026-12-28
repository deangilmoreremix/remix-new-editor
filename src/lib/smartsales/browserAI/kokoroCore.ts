/** Worker-side Kokoro engine (kokoro-js 1.2.1). `loadKokoro` is injected so the protocol is unit-testable. */
import { describeModelError } from './errors';
import { createProgressAggregator, type KokoroIn, type KokoroOut } from './protocol';

export interface KokoroLike {
  generate(text: string, o: { voice: string; speed: number }): Promise<{ audio: Float32Array; sampling_rate: number }>;
  model?: { dispose?: () => Promise<void> };
}
export interface KokoroDeps {
  from_pretrained(repo: string, o: { dtype: 'q8'; device: 'webgpu' | 'wasm'; progress_callback: (e: any) => void }): Promise<KokoroLike>;
  setWasmPaths?(p: string): void;
  /** fetch the voice .bin files into the cache kokoro-js reads, so every curated voice works offline */
  prefetchVoices?(voices: readonly string[], onBytes: (n: number) => void): Promise<void>;
}

export function createKokoroEngine(deps: KokoroDeps, post: (m: KokoroOut) => void, voices: readonly string[], now: () => number = () => performance.now()) {
  let tts: KokoroLike | null = null;
  const err = describeModelError;
  return {
    async handle(msg: KokoroIn): Promise<void> {
      switch (msg.type) {
        case 'init': if (msg.wasmPaths) deps.setWasmPaths?.(msg.wasmPaths); return;
        case 'load': {
          const t0 = now();
          const agg = createProgressAggregator(msg.expectedBytes);
          let bytes = 0;
          try {
            tts = await deps.from_pretrained(msg.repo, {
              dtype: msg.dtype, device: msg.device,
              progress_callback: (e) => { const p = agg(e); if (p) { bytes = p.bytesDownloaded; post({ type: 'progress', id: msg.id, fraction: p.fraction, bytesDownloaded: bytes }); } },
            });
            let extra = 0;
            await deps.prefetchVoices?.(voices, (n) => { extra += n; post({ type: 'progress', id: msg.id, fraction: Math.min(0.99, (bytes + extra) / msg.expectedBytes), bytesDownloaded: bytes + extra }); });
            post({ type: 'ready', id: msg.id, device: msg.device, loadMs: Math.round(now() - t0), bytesDownloaded: bytes + extra });
          } catch (e) { tts = null; post({ type: 'error', id: msg.id, message: err(e) }); }
          return;
        }
        case 'speak': {
          if (!tts) { post({ type: 'error', id: msg.id, message: 'Kokoro is not loaded.' }); return; }
          const t0 = now();
          try {
            const a = await tts.generate(msg.text, { voice: msg.voice, speed: msg.speed });
            if (!a.audio?.length) throw new Error('The voice returned no audio.');
            post({ type: 'audio', id: msg.id, samples: a.audio, sampleRate: a.sampling_rate, ms: Math.round(now() - t0) });
          } catch (e) { post({ type: 'error', id: msg.id, message: err(e) }); }
          return;
        }
        case 'unload':
          try { await tts?.model?.dispose?.(); } catch { /* best effort */ }
          tts = null; post({ type: 'unloaded', id: msg.id });
      }
    },
  };
}
