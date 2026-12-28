// src/lib/outreach/capabilities.js
//
// What this browser can do for Video Outreach (requirement 48). Pure feature detection: nothing is requested,
// no permission prompt is shown and nothing is downloaded. "permission" means the feature exists but needs the
// user's OK when it is first used; "unknown" means the browser can't say without asking.

const has = (v) => v !== undefined && v !== null;

// The standard WebAssembly SIMD feature test: a tiny module using a v128 instruction. Pure validation; nothing runs.
const SIMD_PROBE = new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11]);
function wasmSimd(env) {
  try { return typeof env.WebAssembly?.validate === 'function' && env.WebAssembly.validate(SIMD_PROBE) === true; } catch { return false; }
}

const REC_TYPES = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm;codecs=h264,opus', 'video/mp4;codecs=avc1,mp4a', 'video/mp4'];
/** The MediaRecorder formats the browser says it can save (an answer from isTypeSupported, not a recording test). */
export function recordingTypes(env = globalThis) {
  const mr = env.MediaRecorder;
  if (!mr || typeof mr.isTypeSupported !== 'function') return [];
  return REC_TYPES.filter((t) => { try { return mr.isTypeSupported(t); } catch { return false; } });
}

/**
 * @param {object} [env] window-like object (default: globalThis), for tests
 * @returns {{ id:string, group:string, label:string, status:'supported'|'unavailable'|'permission'|'unknown', detail:string }[]}
 */
export function detectCapabilities(env = globalThis) {
  const nav = env.navigator || {};
  const md = nav.mediaDevices || {};
  const items = [];
  const add = (id, group, label, status, detail = '') => items.push({ id, group, label, status, detail });
  const yes = (ok, perm = false) => (ok ? (perm ? 'permission' : 'supported') : 'unavailable');

  add('secure', 'Basics', 'Secure page (https)', yes(env.isSecureContext !== false), env.isSecureContext === false ? 'Recording, push and the clipboard need https.' : '');
  add('camera', 'Recording', 'Camera and microphone', yes(typeof md.getUserMedia === 'function', true), 'Asks for permission when you start.');
  add('screen', 'Recording', 'Screen recording', yes(typeof md.getDisplayMedia === 'function', true), 'Mostly desktop browsers; not on most phones.');
  add('recorder', 'Recording', 'MediaRecorder', yes(has(env.MediaRecorder)));
  add('pip', 'Recording', 'Floating window (Picture-in-Picture)', yes(has(env.documentPictureInPicture) || (env.document && env.document.pictureInPictureEnabled === true)), 'Chromium browsers.');
  add('webcodecs', 'Media', 'WebCodecs (fast MP4 export)', yes(has(env.VideoEncoder) && has(env.VideoDecoder)), 'Without it, exports use the slower path or WebM.');
  add('insertable', 'Media', 'Insertable streams (frame-level capture)', yes(has(env.MediaStreamTrackProcessor) && has(env.MediaStreamTrackGenerator)), 'Assessed, not used: recording stays on MediaRecorder, which is steadier across browsers and gives a finished file.');
  const vp9 = typeof env.MediaRecorder?.isTypeSupported === 'function' && env.MediaRecorder.isTypeSupported('video/webm;codecs=vp9');
  add('recorderTypes', 'Recording', 'Recording formats this browser can save', recordingTypes(env).length ? 'supported' : (has(env.MediaRecorder) ? 'unknown' : 'unavailable'), recordingTypes(env).length ? recordingTypes(env).join(', ') : 'None reported.');
  add('vp9', 'Media', 'WebM VP9 video (needed for transparent video)', yes(!!vp9), 'Only the format is checked. Whether transparency survives recording and playback is not tested here.');
  add('audioworklet', 'Media', 'AudioWorklet (live audio processing)', yes(has(env.AudioWorklet) || has(env.AudioContext?.prototype?.audioWorklet) || (has(env.AudioContext) && 'audioWorklet' in (env.AudioContext.prototype || {}))));
  add('webgpu', 'On-device AI', 'WebGPU (faster local models)', yes(has(nav.gpu)), 'Without it, local models use WebAssembly and run slower.');
  add('wasm', 'On-device AI', 'WebAssembly', yes(typeof env.WebAssembly === 'object'));
  add('simd', 'On-device AI', 'WebAssembly SIMD (faster on-device AI on the CPU)', yes(wasmSimd(env)), 'Without it, WebAssembly models still run, more slowly.');
  add('isolated', 'On-device AI', 'Shared memory for threads (cross-origin isolation)', yes(env.crossOriginIsolated === true && has(env.SharedArrayBuffer)), 'Needs special page headers. Without it, WebAssembly models run on one thread.');
  add('offscreen', 'Media', 'OffscreenCanvas (drawing off the main thread)', yes(has(env.OffscreenCanvas)), 'Without it, thumbnails and previews draw on the main thread and can feel slower.');
  add('workers', 'On-device AI', 'Web Workers', yes(has(env.Worker)));
  add('clipboard', 'Sharing', 'Copy to clipboard', yes(has(nav.clipboard) && typeof nav.clipboard.writeText === 'function'));
  add('clipboardRich', 'Sharing', 'Copy images and rich text', yes(has(nav.clipboard) && typeof nav.clipboard.write === 'function' && has(env.ClipboardItem)));
  add('share', 'Sharing', 'Share sheet (Web Share)', yes(typeof nav.share === 'function'), 'Mainly phones and Safari; files are not always accepted.');
  add('push', 'Notifications', 'Browser notifications (Push)', yes(has(nav.serviceWorker) && has(env.PushManager) && has(env.Notification), true), 'On iPhone it works only for an app added to the Home Screen.');
  add('indexeddb', 'Storage', 'IndexedDB (offline drafts)', yes(has(env.indexedDB)));
  add('opfs', 'Storage', 'Private file storage (OPFS)', yes(typeof nav.storage?.getDirectory === 'function'));
  add('locks', 'Storage', 'Multi-tab protection (Web Locks)', yes(has(nav.locks)), 'Without it you only get a "changed in another tab" notice.');
  add('broadcast', 'Storage', 'Tab messages (BroadcastChannel)', yes(has(env.BroadcastChannel)));
  add('memory', 'Device', 'Device memory', has(nav.deviceMemory) ? 'supported' : 'unknown', has(nav.deviceMemory) ? `About ${nav.deviceMemory} GB` : 'This browser does not say.');
  return items;
}

/** Counts by status, for a one-line summary. */
export function summarizeCapabilities(items) {
  const out = { supported: 0, permission: 0, unavailable: 0, unknown: 0 };
  for (const i of items) out[i.status] = (out[i.status] || 0) + 1;
  return out;
}

// What to tell the person when something is missing, and what happens instead. `blocker` means that part of the studio cannot work
// here; `warning` means it works a slower or smaller way; `info` is good to know. Only missing features produce a message.
const FALLBACKS = [
  ['secure', 'blocker', 'This page is not on https', 'The browser blocks the camera, microphone and screen recording on pages that are not secure. Open the https address.'],
  ['camera', 'blocker', 'This browser cannot record from a camera', 'You can still upload a video you already have. To record here, use a current Chrome, Edge, Firefox or Safari.'],
  ['recorder', 'blocker', 'This browser cannot save recordings', 'Upload a video you already have, or record in a current Chrome, Edge, Firefox or Safari.'],
  ['screen', 'info', 'Screen recording is not available', 'Phones and some browsers cannot record the screen. Record yourself with the camera, or upload a screen recording made elsewhere.'],
  ['webcodecs', 'warning', 'Fast MP4 export is not available', 'Exports use the slower built-in path or save a WebM file. Long videos take longer.'],
  ['webgpu', 'warning', 'No graphics acceleration for on-device AI', 'Face framing, background tools and other on-device models use WebAssembly instead and run slower. Free, but slower.'],
  ['wasm', 'warning', 'WebAssembly is not available', 'On-device AI features cannot run in this browser. Use a current browser.'],
  ['indexeddb', 'warning', 'Offline drafts cannot be saved', 'Your draft is kept only while this tab stays open. Export or publish before closing it.'],
  ['audioworklet', 'warning', 'Live audio processing is not available', 'The live sound check and level tools are limited here. Recording itself still works.'],
  ['workers', 'warning', 'Background processing is not available', 'Heavy steps run on the main thread and the page may freeze for a moment.'],
  ['opfs', 'info', 'Large private file storage is not available', 'Long recordings are held in memory instead, so very long ones are riskier here.'],
  ['simd', 'info', 'WebAssembly SIMD is not available', 'On-device models run, more slowly.'],
  ['isolated', 'info', 'Shared-memory threads are not available', 'On-device models run on one thread.'],
  ['offscreen', 'info', 'OffscreenCanvas is not available', 'Thumbnails and previews are drawn on the main thread.'],
];

/** @returns {{ id:string, severity:'blocker'|'warning'|'info', title:string, message:string }[]} blockers first */
export function compatWarnings(items) {
  const status = Object.fromEntries((items || []).map((i) => [i.id, i.status]));
  const order = { blocker: 0, warning: 1, info: 2 };
  return FALLBACKS.filter(([id]) => status[id] === 'unavailable').map(([id, severity, title, message]) => ({ id, severity, title, message })).sort((a, b) => order[a.severity] - order[b.severity]);
}

/** Facts that need a promise: storage quota. Never prompts. Resolves to { quotaMB, usageMB } or null when the browser does not say. */
export async function lookupStorage(env = globalThis) {
  try {
    const est = await env.navigator.storage.estimate();
    if (!est || !(est.quota > 0)) return null;
    return { quotaMB: Math.round(est.quota / 1048576), usageMB: Math.round((est.usage || 0) / 1048576) };
  } catch { return null; }
}
