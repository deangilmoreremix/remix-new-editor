import { describe, it, expect } from 'vitest';
import { providerCard, PROVIDER_IDS, selectProvider } from '../speechRegistry.js';

const memory = () => ({ getItem: () => null, setItem: () => {} });
const FIELDS = ['providerId', 'modelId', 'modelVersion', 'languages', 'locales', 'voices', 'characteristics', 'accents', 'environments', 'hardware', 'downloadSize', 'downloadState', 'synthesis', 'duration', 'sampleRate', 'format', 'wordTimestamps', 'phonemeTimestamps', 'visemeTimestamps', 'timestampSource', 'speed', 'pitch', 'expression', 'pronunciation', 'streaming', 'batch', 'progress', 'cancel', 'errors'];

describe('providerCard', () => {
  it('has every field for every engine and never claims what the engine lacks', () => {
    for (const id of PROVIDER_IDS) {
      const rows = providerCard(id, { storage: memory() });
      expect(rows.map((r) => r.field)).toEqual(FIELDS);
      expect(rows.every((r) => r.value.length > 0)).toBe(true);
    }
    const by = (id) => Object.fromEntries(providerCard(id, { storage: memory() }).map((r) => [r.field, r.value]));
    expect(by('head').visemeTimestamps).toMatch(/^Yes/);
    expect(by('piper').visemeTimestamps).toBe('No');
    expect(by('piper').pitch).toMatch(/^No/);
    expect(by('minimax').pitch).toBe('Yes');
    expect(by('openai').expression).toMatch(/^Yes/);
  });
  it('a need no free engine meets is refused, not swapped', () => {
    const r = selectProvider({ language: 'ko', needs: { visemes: true }, caps: { webgpu: false, wasm: true }, storage: memory() });
    expect(r.ok).toBe(false);
    expect(r.reason).toMatch(/no paid engine is tried/i);
  });
});
