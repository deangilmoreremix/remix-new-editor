import { describe, it, expect, vi } from 'vitest';
import { postOpenAiKey, isFrameReady, OPENAI_KEY_MESSAGE, FRAME_READY_MESSAGE } from '../vidbeeOpenAiKey.js';

const frame = (src = 'https://api.example.com/vidbee/?parent=https%3A%2F%2Fsmartvid.app') => {
  const postMessage = vi.fn();
  return { src, contentWindow: { postMessage }, postMessage };
};

describe('postOpenAiKey', () => {
  it('sends the modal key to the frame origin only, never *', () => {
    const f = frame();
    expect(postOpenAiKey(f, { getOpenAIKey: () => 'sk-test-12345678' })).toBe(true);
    expect(f.postMessage).toHaveBeenCalledWith({ type: OPENAI_KEY_MESSAGE, key: 'sk-test-12345678' }, 'https://api.example.com');
  });
  it('sends an empty key when none is set, so a removed key is forgotten', () => {
    const f = frame();
    postOpenAiKey(f, { getOpenAIKey: () => null });
    expect(f.postMessage.mock.calls[0][0].key).toBe('');
  });
  it('sends only the OpenAI key, nothing else from the key store', () => {
    const f = frame();
    const manager = { getOpenAIKey: () => 'sk-test-12345678', getMuapiKey: () => 'muapi-secret' };
    postOpenAiKey(f, manager);
    expect(JSON.stringify(f.postMessage.mock.calls)).not.toContain('muapi-secret');
  });
  it('does nothing without a frame window or a usable origin', () => {
    expect(postOpenAiKey(null)).toBe(false);
    expect(postOpenAiKey({ src: '', contentWindow: {} }, { getOpenAIKey: () => 'k' })).toBe(false);
    expect(postOpenAiKey(frame('data:text/html,x'), { getOpenAIKey: () => 'sk-test-12345678' })).toBe(false);
  });
  it('survives a key store that throws', () => {
    const f = frame();
    expect(postOpenAiKey(f, { getOpenAIKey: () => { throw new Error('storage blocked'); } })).toBe(true);
    expect(f.postMessage.mock.calls[0][0].key).toBe('');
  });
});

describe('isFrameReady', () => {
  it('accepts the ready message only from the frame window', () => {
    const f = frame();
    expect(isFrameReady({ source: f.contentWindow, data: { type: FRAME_READY_MESSAGE } }, f)).toBe(true);
    expect(isFrameReady({ source: {}, data: { type: FRAME_READY_MESSAGE } }, f)).toBe(false);
    expect(isFrameReady({ source: f.contentWindow, data: { type: 'other' } }, f)).toBe(false);
    expect(isFrameReady({ source: f.contentWindow, data: { type: FRAME_READY_MESSAGE } }, null)).toBe(false);
  });
});
