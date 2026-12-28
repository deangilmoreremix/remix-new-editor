import { describe, it, expect } from 'vitest';
import { checkRequests, assertNoPaidRequests } from '../../../../../scripts/speech-live/paidRequestCheck.mjs';

const free = ['http://127.0.0.1:3281/', 'http://127.0.0.1:3281/src/main.js', 'https://huggingface.co/rhasspy/piper-voices/resolve/main/en/en_US/ryan/medium/en_US-ryan-medium.onnx', 'https://cdn-lfs.hf.co/repos/x', 'https://cdn.jsdelivr.net/npm/onnxruntime-web/dist/ort.wasm', 'blob:http://127.0.0.1:3281/abc', 'data:audio/wav;base64,AAAA'];

describe('paid-request check', () => {
  it('passes a free run and counts what it captured', () => {
    const r = assertNoPaidRequests(free);
    expect(r.total).toBe(5); expect(r.paid).toEqual([]); expect(r.ok).toBe(true);
  });
  it('an empty capture is a failure, never a pass', () => {
    expect(() => assertNoPaidRequests([])).toThrow(/No requests were captured/);
    expect(() => assertNoPaidRequests(['blob:x', 'data:y'])).toThrow(/No requests were captured/);
  });
  it('negative control: an injected request to each paid speech endpoint is flagged', () => {
    for (const bad of ['https://api.elevenlabs.io/v1/text-to-speech/abc', 'https://api.openai.com/v1/audio/speech', 'https://api.minimax.io/v1/t2a_v2', 'https://texttospeech.googleapis.com/v1/text:synthesize', 'https://westus.tts.speech.microsoft.com/cognitiveservices/v1', 'https://polly.us-east-1.amazonaws.com/v1/speech', 'http://127.0.0.1:3281/api/agent-audio', 'http://localhost:3261/api/voice/tts']) {
      const r = checkRequests([...free, bad]);
      expect(r.ok, bad).toBe(false);
      expect(r.paid.length + r.unknownHosts.length, bad).toBeGreaterThan(0);
      expect(() => assertNoPaidRequests([...free, bad]), bad).toThrow();
    }
  });
  it('a host outside the allow-list is reported even when it is not a known paid host', () => {
    expect(() => assertNoPaidRequests([...free, 'https://tracker.example.net/x'])).toThrow(/outside the free allow-list/);
  });
  it('a model file called tts.json on the model host is not a speech API, while the same path on the app is', () => {
    const hf = 'https://huggingface.co/api/resolve-cache/models/Supertone/supertonic-3/3cadd1ee/onnx%2Ftts.json';
    expect(checkRequests([...free, hf]).paid).toEqual([]);
    expect(assertNoPaidRequests([...free, hf]).ok).toBe(true);
    expect(checkRequests([...free, 'http://127.0.0.1:3281/api/models/onnx/tts.json']).paid.length).toBe(1);
    expect(checkRequests([...free, 'https://api.elevenlabs.io/api/tts']).paid.length).toBe(1);
  });
});
