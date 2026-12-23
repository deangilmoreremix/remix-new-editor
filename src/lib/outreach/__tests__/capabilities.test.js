import { describe, it, expect } from 'vitest';
import { detectCapabilities, summarizeCapabilities } from '../capabilities.js';

const byId = (items) => Object.fromEntries(items.map((i) => [i.id, i]));

describe('capability detection', () => {
  it('reports everything unavailable for an empty environment, without throwing', () => {
    const r = byId(detectCapabilities({}));
    expect(r.camera.status).toBe('unavailable');
    expect(r.webgpu.status).toBe('unavailable');
    expect(r.memory.status).toBe('unknown');
  });
  it('separates supported from needs-permission', () => {
    const env = {
      isSecureContext: true,
      navigator: { mediaDevices: { getUserMedia() {}, getDisplayMedia() {} }, clipboard: { writeText() {}, write() {} }, share() {}, gpu: {}, serviceWorker: {}, locks: {}, deviceMemory: 8, storage: { getDirectory() {} } },
      MediaRecorder: class {}, VideoEncoder: class {}, VideoDecoder: class {}, ClipboardItem: class {}, PushManager: class {}, Notification: class {}, indexedDB: {}, BroadcastChannel: class {}, Worker: class {}, WebAssembly: {},
    };
    const r = byId(detectCapabilities(env));
    expect(r.camera.status).toBe('permission');
    expect(r.screen.status).toBe('permission');
    expect(r.push.status).toBe('permission');
    for (const id of ['recorder', 'webcodecs', 'webgpu', 'clipboard', 'clipboardRich', 'share', 'indexeddb', 'opfs', 'locks', 'broadcast', 'wasm', 'workers']) expect(r[id].status).toBe('supported');
    expect(r.memory.detail).toContain('8');
  });
  it('explains a page that is not secure', () => {
    const r = byId(detectCapabilities({ isSecureContext: false }));
    expect(r.secure.status).toBe('unavailable');
    expect(r.secure.detail).toMatch(/https/);
  });
  it('summarises by status', () => {
    const s = summarizeCapabilities(detectCapabilities({}));
    expect(s.unavailable).toBeGreaterThan(10);
    expect(s.supported + s.permission + s.unavailable + s.unknown).toBe(detectCapabilities({}).length);
  });
  it('reports insertable streams and VP9 recording support from what the browser really has', () => {
    const none = byId(detectCapabilities({}));
    expect(none.insertable.status).toBe('unavailable');
    expect(none.vp9.status).toBe('unavailable');
    const MR = Object.assign(class {}, { isTypeSupported: (t) => t === 'video/webm;codecs=vp9' });
    const yes = byId(detectCapabilities({ MediaStreamTrackProcessor: class {}, MediaStreamTrackGenerator: class {}, MediaRecorder: MR }));
    expect(yes.insertable.status).toBe('supported');
    expect(yes.insertable.detail).toMatch(/not used/i); // honest: detected, but recording stays on MediaRecorder
    expect(yes.vp9.status).toBe('supported');
    expect(yes.vp9.detail).toMatch(/not tested/i); // honest: the format is checked, transparency is not
    const onlyProcessor = byId(detectCapabilities({ MediaStreamTrackProcessor: class {} }));
    expect(onlyProcessor.insertable.status).toBe('unavailable'); // needs both halves
    const noVp9 = byId(detectCapabilities({ MediaRecorder: Object.assign(class {}, { isTypeSupported: () => false }) }));
    expect(noVp9.vp9.status).toBe('unavailable');
  });
});

import { compatWarnings, recordingTypes, lookupStorage } from '../capabilities.js';

describe('production-readiness detection', () => {
  it('detects SIMD, cross-origin isolation, OffscreenCanvas and the recording formats from what the browser reports', () => {
    const MR = Object.assign(class {}, { isTypeSupported: (t) => t === 'video/webm;codecs=vp9,opus' || t === 'video/mp4' });
    const yes = byId(detectCapabilities({ WebAssembly: { validate: () => true }, crossOriginIsolated: true, SharedArrayBuffer: class {}, OffscreenCanvas: class {}, MediaRecorder: MR }));
    expect(yes.simd.status).toBe('supported');
    expect(yes.isolated.status).toBe('supported');
    expect(yes.offscreen.status).toBe('supported');
    expect(yes.recorderTypes.detail).toBe('video/webm;codecs=vp9,opus, video/mp4');
    const no = byId(detectCapabilities({ WebAssembly: { validate: () => false }, crossOriginIsolated: false, SharedArrayBuffer: class {} }));
    expect(no.simd.status).toBe('unavailable');
    expect(no.isolated.status).toBe('unavailable'); // SharedArrayBuffer alone is not enough without the page headers
    expect(byId(detectCapabilities({ WebAssembly: { validate() { throw new Error('x'); } } })).simd.status).toBe('unavailable');
    expect(recordingTypes({})).toEqual([]);
  });
  it('gives a plain message and the fallback for each missing feature, blockers first', () => {
    const w = compatWarnings(detectCapabilities({}));
    expect(w[0].severity).toBe('blocker');
    expect(w.map((x) => x.severity)).toEqual([...w.map((x) => x.severity)].sort((a, b) => ({ blocker: 0, warning: 1, info: 2 })[a] - ({ blocker: 0, warning: 1, info: 2 })[b]));
    expect(w.find((x) => x.id === 'webgpu').message).toMatch(/WebAssembly/);
    expect(w.find((x) => x.id === 'camera').message).toMatch(/upload/i);
  });
  it('says nothing when everything is there', () => {
    const MR = Object.assign(class {}, { isTypeSupported: () => true });
    const env = {
      isSecureContext: true, crossOriginIsolated: true,
      navigator: { mediaDevices: { getUserMedia() {}, getDisplayMedia() {} }, clipboard: { writeText() {}, write() {} }, share() {}, gpu: {}, serviceWorker: {}, locks: {}, storage: { getDirectory() {} } },
      MediaRecorder: MR, VideoEncoder: class {}, VideoDecoder: class {}, ClipboardItem: class {}, PushManager: class {}, Notification: class {}, indexedDB: {}, BroadcastChannel: class {}, Worker: class {},
      WebAssembly: { validate: () => true }, SharedArrayBuffer: class {}, OffscreenCanvas: class {}, AudioWorklet: class {}, document: { pictureInPictureEnabled: true },
    };
    expect(compatWarnings(detectCapabilities(env))).toEqual([]);
  });
  it('reads the storage quota without prompting, and returns null when the browser will not say', async () => {
    expect(await lookupStorage({ navigator: { storage: { estimate: async () => ({ quota: 5 * 1048576, usage: 1048576 }) } } })).toEqual({ quotaMB: 5, usageMB: 1 });
    expect(await lookupStorage({ navigator: {} })).toBeNull();
    expect(await lookupStorage({ navigator: { storage: { estimate: async () => ({ quota: 0 }) } } })).toBeNull();
  });
});
