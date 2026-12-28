// @vitest-environment jsdom
// Review fix: the experimental eye adjustment is "off every time you reopen the recorder". Its session flag is module state,
// so closing the recorder studio and opening it again WITHOUT a page reload must not bring the correction back or run the model.
import React, { act } from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
vi.mock('@mediapipe/tasks-vision/vision_wasm_internal.js?url', () => ({ default: '/loader.js' }));
vi.mock('@mediapipe/tasks-vision/vision_wasm_internal.wasm?url', () => ({ default: '/engine.wasm' }));
// The studio is stood in for by its camera-effects panel, the part that restores the session flag when it renders.
vi.mock('../studio/RecorderStudio', async () => {
  const { CameraEffects } = await import('../app/CameraEffects');
  return { RecorderStudio: () => <CameraEffects disabled={false} /> };
});
import { mountRecorderStudio, openRecorderStudio } from '../mount.tsx';
import { getEyeSession, setEyeSession, effectsSettings, loadEffects, saveEffects, applyCameraEffects } from '../../../lib/recorder/effects.js';
import { FakeStream, FakeTrack } from '../../../lib/recorder/__tests__/fakes.js';

const click = async (el) => { await act(async () => { el.dispatchEvent(new MouseEvent('click', { bubbles: true })); }); };
const byText = (root, tag, re) => [...root.querySelectorAll(tag)].find((n) => re.test(n.textContent || ''));

async function enableEye(host) {
  await click(host.querySelector('button[title^="Background blur"]'));
  await act(async () => { host.querySelector('[data-recorder="eye-panel"] input[type="checkbox"]').click(); });
  await click(byText(host, 'button', /I understand/));
}

let host;
beforeEach(() => { localStorage.clear(); setEyeSession(false); host = document.createElement('div'); document.body.appendChild(host); });
afterEach(() => { host.remove(); document.body.innerHTML = ''; setEyeSession(false); });

describe('eye adjustment consent across closing and reopening the recorder (no reload)', () => {
  it('enable, close, reopen: correction is off, the badge is gone and nothing asks the model to load', async () => {
    let unmount; await act(async () => { unmount = mountRecorderStudio(host); });
    expect(host.querySelector('[data-recorder="eye-badge"]')).toBeNull();
    await enableEye(host);
    expect(getEyeSession()).toBe(true);
    expect(host.querySelector('[data-recorder="eye-badge"]')).not.toBeNull();
    await act(async () => { unmount(); });
    expect(getEyeSession()).toBe(false); // cleared when the studio closes

    const again = document.createElement('div'); document.body.appendChild(again);
    let unmount2; await act(async () => { unmount2 = mountRecorderStudio(again); });
    expect(again.querySelector('[data-recorder="eye-badge"]')).toBeNull();
    // What the camera stream would be given for the new camera: no correction, so the model is never requested.
    const acquire = vi.fn(async () => ({ release() {}, detect: () => null }));
    globalThis.MediaStream = FakeStream;
    const doc = { createElement: (tag) => (tag === 'video' ? { videoWidth: 4, videoHeight: 4, readyState: 4, play: async () => {}, addEventListener() {}, removeAttribute() {}, pause() {}, srcObject: null } : { width: 0, height: 0, getContext: () => ({ drawImage() {}, save() {}, restore() {}, setTransform() {} }), captureStream: () => new FakeStream([new FakeTrack('video')]) }) };
    const fx = await applyCameraEffects(new FakeStream([new FakeTrack('video')]), effectsSettings({ ...loadEffects(), mirror: false, eyeCorrect: getEyeSession(), touchUp: 0.2 }), { document: doc, acquireLandmarker: acquire });
    expect(acquire).not.toHaveBeenCalled();
    fx.stop();
    await act(async () => { unmount2(); });
  });

  it('the studio opens with the flag cleared even if a stale flag was left behind', async () => {
    setEyeSession(true);
    let unmount; await act(async () => { unmount = mountRecorderStudio(host); });
    expect(getEyeSession()).toBe(false);
    expect(host.querySelector('[data-recorder="eye-badge"]')).toBeNull();
    await act(async () => { unmount(); });
  });

  it('the full-screen opener (openRecorderStudio) clears it on close, whether closed from outside or from the studio', async () => {
    let close; await act(async () => { close = openRecorderStudio(); });
    await enableEye(document.body.querySelector('[data-recorder-overlay]'));
    expect(getEyeSession()).toBe(true);
    await act(async () => { close(); });
    expect(getEyeSession()).toBe(false);
    expect(document.querySelector('[data-recorder-overlay]')).toBeNull();
    await act(async () => { close = openRecorderStudio(); });
    expect(document.querySelector('[data-recorder="eye-badge"]')).toBeNull();
    await act(async () => { close(); });
  });

  it('the quick recorder panel never remembers it: saved settings load as off, so a new panel starts with it off', () => {
    const mem = new Map();
    const store = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) };
    saveEffects(effectsSettings({ eyeCorrect: true, touchUp: 0.3 }), store);
    expect([...mem.values()].map((v) => JSON.parse(v).eyeCorrect)).toEqual([false]);
    expect(loadEffects(store).eyeCorrect).toBe(false);
    expect(loadEffects(store).touchUp).toBe(0.3); // the rest is still remembered
  });
});
