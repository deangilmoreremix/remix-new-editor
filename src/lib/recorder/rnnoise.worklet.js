// The AudioWorklet processor for live noise removal with RNNoise (engine: src/lib/outreach/rnnoiseEngine.js). Loaded through Vite
// (?worker&url, see rnnoiseStream.js). The model bytes arrive in processorOptions, so the worklet itself downloads nothing.
// It collects 480-sample frames and the model answers one frame late, so sound comes out about 20 ms late (the first 20 ms are silent).
import { RnnoiseEngine, FRAME, cleanAmount } from '../outreach/rnnoiseEngine.js';

export const RNNOISE_PROCESSOR = 'rnnoise-suppressor';

const Base = globalThis.AudioWorkletProcessor;
const register = globalThis.registerProcessor;

if (Base && register) {
  class RnnoiseProcessor extends Base {
    constructor(options) {
      super();
      const o = options?.processorOptions || {};
      this.amount = cleanAmount(o.amount, 1);
      this.engine = null; this.dead = false;
      this.inBuf = new Float32Array(FRAME); this.fill = 0;
      this.wet = new Float32Array(FRAME); this.dry = new Float32Array(FRAME); this.prevDry = new Float32Array(FRAME);
      this.outQueue = []; // finished frames waiting to be played; the model answers one frame late, so it is mixed with prevDry (the frame before)
      this.cur = null; this.curAt = 0;
      this.port.onmessage = (e) => { if (e.data?.amount != null) this.amount = cleanAmount(e.data.amount, this.amount); if (e.data === 'destroy') { this.dead = true; this.engine?.destroy(); this.engine = null; } };
      RnnoiseEngine.create(o.wasmBinary).then((en) => { if (this.dead) en.destroy(); else { this.engine = en; this.port.postMessage('ready'); } }, () => { this.failed = true; this.port.postMessage('failed'); });
    }

    process(inputs, outputs) {
      if (this.dead) return false;
      const i = inputs[0]?.[0]; const outCh = outputs[0];
      if (!outCh?.length) return true;
      const out = outCh[0];
      if (!i) { out.fill(0); return true; }
      // Until the model is ready (or if it failed) the sound passes through untouched: the take is never silenced.
      if (!this.engine) { out.set(i); for (let c = 1; c < outCh.length; c += 1) outCh[c].set(i); return true; }
      for (let k = 0; k < i.length; k += 1) {
        this.inBuf[this.fill] = i[k]; this.fill += 1;
        if (this.fill === FRAME) {
          this.prevDry.set(this.dry); this.dry.set(this.inBuf);
          this.engine.processFrame(this.inBuf, this.wet);
          const mixed = new Float32Array(FRAME);
          for (let j = 0; j < FRAME; j += 1) mixed[j] = this.prevDry[j] * (1 - this.amount) + this.wet[j] * this.amount;
          this.outQueue.push(mixed); this.fill = 0;
        }
        if (!this.cur && this.outQueue.length) { this.cur = this.outQueue.shift(); this.curAt = 0; }
        out[k] = this.cur ? this.cur[this.curAt++] : 0;
        if (this.cur && this.curAt >= FRAME) this.cur = null;
      }
      for (let c = 1; c < outCh.length; c += 1) outCh[c].set(out);
      return true;
    }
  }
  register(RNNOISE_PROCESSOR, RnnoiseProcessor);
}
