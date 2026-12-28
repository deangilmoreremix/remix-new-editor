// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { ensureModelConsent } from '../transcribeClient.js';

const MODEL = 'onnx-community/whisper-base_timestamped';
const KEY = `remix-whisper-consent:${MODEL}`;

describe('speech model download consent', () => {
  beforeEach(() => { localStorage.clear(); vi.restoreAllMocks(); });

  it('uses the browser confirm when no own dialog is given (other studios are unchanged)', async () => {
    const confirm = vi.spyOn(globalThis, 'confirm').mockReturnValue(true);
    await ensureModelConsent(MODEL);
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem(KEY)).toBe('1');
  });

  it('asks through the own dialog instead, with the size and the message, and remembers a yes', async () => {
    const confirm = vi.spyOn(globalThis, 'confirm').mockReturnValue(true);
    const ask = vi.fn(async () => true);
    await ensureModelConsent(MODEL, { ask });
    expect(confirm).not.toHaveBeenCalled(); // the browser box is not shown
    expect(ask).toHaveBeenCalledWith(expect.objectContaining({ model: MODEL, size: expect.any(String), message: expect.stringMatching(/huggingface\.co.*Apache-2\.0/) }));
    expect(localStorage.getItem(KEY)).toBe('1');
  });

  it('a no stops with the usual cancel error and remembers nothing', async () => {
    const ask = vi.fn(async () => false);
    await expect(ensureModelConsent(MODEL, { ask })).rejects.toMatchObject({ name: 'AbortError', message: 'Model download declined' });
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it('does not ask again once agreed, by either route', async () => {
    const ask = vi.fn(async () => true);
    await ensureModelConsent(MODEL, { ask });
    await ensureModelConsent(MODEL, { ask });
    expect(ask).toHaveBeenCalledTimes(1);
    const confirm = vi.spyOn(globalThis, 'confirm');
    await ensureModelConsent(MODEL); // a later call that has no own dialog sees the same consent
    expect(confirm).not.toHaveBeenCalled();
  });

  it('asks about each model separately', async () => {
    const ask = vi.fn(async () => true);
    await ensureModelConsent(MODEL, { ask });
    await ensureModelConsent('onnx-community/whisper-small_timestamped', { ask });
    expect(ask).toHaveBeenCalledTimes(2);
  });

  it('a dialog that fails to answer is treated as no', async () => {
    await expect(ensureModelConsent(MODEL, { ask: async () => undefined })).rejects.toMatchObject({ name: 'AbortError' });
  });
});
