import { describe, it, expect } from 'vitest';
import { selectAlignment, ALIGNMENT_PROVIDERS, describeAlignment } from '../speechAlignmentRegistry.js';

const none = () => null;
describe('alignment provider registry', () => {
  it('prefers the voice\'s own timing when the audio has it', () => {
    const r = selectAlignment({ url: 'blob:x', language: 'en', nativeFor: () => ({ words: [] }), ready: { whisper: true } });
    expect(r.pick.id).toBe('native');
    expect(r.pick.precision).toEqual(['word', 'phoneme', 'viseme']);
  });
  it('without native timing, a recogniser already on the device beats one that needs a download, and an estimate is last', () => {
    expect(selectAlignment({ url: 'u', language: 'en', nativeFor: none, ready: { whisper: true } }).pick).toMatchObject({ id: 'whisper', onDevice: true, needsDownload: false });
    const cold = selectAlignment({ url: 'u', language: 'en', nativeFor: none, ready: {} });
    expect(cold.pick).toMatchObject({ id: 'whisper', needsDownload: true });
    expect(cold.candidates.at(-1).id).toBe('estimated');
  });
  it('SenseVoice only covers zh, yue, en, ja, ko, and wins when it is on the device', () => {
    expect(selectAlignment({ url: 'u', language: 'ja', nativeFor: none, ready: { sensevoice: true, whisper: true } }).pick.id).toBe('sensevoice');
    const es = selectAlignment({ url: 'u', language: 'es', nativeFor: none, ready: { sensevoice: true } });
    expect(es.candidates.map((c) => c.id)).not.toContain('sensevoice');
    expect(es.rejected.find((x) => x.id === 'sensevoice').reason).toMatch(/does not cover es/);
  });
  it('never offers phoneme or viseme times from a recogniser, and never an estimate when measured timing is required', () => {
    const r = selectAlignment({ url: 'u', language: 'en', nativeFor: none, needs: { phonemes: true } });
    expect(r.pick).toBeNull();
    expect(r.rejected.map((x) => x.id).sort()).toEqual(['estimated', 'forced', 'native', 'sensevoice', 'whisper']);
    const m = selectAlignment({ url: 'u', language: 'fr', nativeFor: none, needs: { measured: true } });
    expect(m.candidates.map((c) => c.id)).toEqual(['whisper']);
  });
  it('forced alignment covers only languages that have a checkpoint, is preferred once on the device, and ranks after Whisper while it needs a download', () => {
    expect(selectAlignment({ url: 'u', language: 'fr', nativeFor: none, ready: { forced: true } }).candidates.map((c) => c.id)).not.toContain('forced');
    expect(selectAlignment({ url: 'u', language: 'es', nativeFor: none, ready: { forced: true, whisper: true } }).pick).toMatchObject({ id: 'forced', kind: 'forced', onDevice: true });
    const cold = selectAlignment({ url: 'u', language: 'es', nativeFor: none, ready: {} });
    expect(cold.candidates.map((c) => c.id)).toEqual(['whisper', 'forced', 'estimated']);
    expect(selectAlignment({ url: 'u', language: 'es', nativeFor: none, needs: { measured: true } }).candidates.map((c) => c.id)).toEqual(['whisper', 'forced']);
  });
  it('estimated is never verified; every other provider is marked as measured', () => {
    expect(ALIGNMENT_PROVIDERS.find((p) => p.id === 'estimated').verified).toBe(false);
    expect(ALIGNMENT_PROVIDERS.filter((p) => p.kind !== 'estimated').every((p) => p.verified)).toBe(true);
  });
  it('describes a clip\'s timing honestly', () => {
    expect(describeAlignment(null)).toBe('Not timed.');
    expect(describeAlignment({ source: 'estimated', verified: false })).toMatch(/Estimated/);
    expect(describeAlignment({ source: 'transcribed', verified: true })).toMatch(/Measured/);
  });
});
