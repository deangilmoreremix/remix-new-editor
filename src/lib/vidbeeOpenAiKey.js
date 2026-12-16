// SmartVid has one place to enter an OpenAI key (Settings → API keys). The SmartVidDownloader frame is a different origin and
// cannot read it, so the page hands it over with postMessage: only to the frame's own origin (never '*'), and only the
// OpenAI key. The frame keeps it in memory and sends it with each AI request (apps/vidbee/apps/web/src/lib/byok-key.ts).
import { apiKeyManager } from './apiKeyManager.js';

export const OPENAI_KEY_MESSAGE = 'smartviddownloader:openai-key';
export const FRAME_READY_MESSAGE = 'smartviddownloader:ready';

/** Send the current key (an empty string when there is none, so a removed key is forgotten) to `frame`. Returns whether a message was posted. */
export function postOpenAiKey(frame, manager = apiKeyManager) {
  const target = frame?.contentWindow;
  if (!target || !frame.src) return false;
  let origin;
  try { origin = new URL(frame.src, globalThis.location?.href).origin; } catch { return false; }
  if (origin === 'null') return false;
  let key;
  try { key = manager.getOpenAIKey?.() || ''; } catch { key = ''; }
  target.postMessage({ type: OPENAI_KEY_MESSAGE, key }, origin);
  return true;
}

/** True when `event` is the frame announcing it is listening (so the key is sent even if the frame loaded before we looked). */
export const isFrameReady = (event, frame) =>
  !!frame && event.source === frame.contentWindow && event.data?.type === FRAME_READY_MESSAGE;
