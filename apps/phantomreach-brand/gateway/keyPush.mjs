// What a SmartVideo site's server calls to hand a signed-in person's own OpenAI key to the pod, so the free audit can write its summary with it.
// Used by netlify/functions/phantomreach-session.mjs (remix-new-editor) and app/api/phantomreach/session/route.ts (OpenHiggsBolt), so both send the
// same thing. Only the server calls it, over https, signed with the shared secret; the browser never sends the key to the pod. It resolves true or
// false and never throws or logs, because the key must not end up in a log. `key: null` removes the person's key from the pod.
import { randomBytes } from 'node:crypto';
import { OPENAI_KEY_SHAPE, signKeyPush } from './ssoToken.mjs';

/**
 * @param {{ origin: string, secret: string, sub: string, key?: string | null, now?: () => number, fetchImpl?: typeof fetch, timeoutMs?: number }} args
 * @returns {Promise<boolean>}
 */
export async function pushUserKey({ origin, secret, sub, key = null, now = Date.now, fetchImpl = fetch, timeoutMs = 4000 }) {
  try {
    if (key !== null && !OPENAI_KEY_SHAPE.test(String(key))) key = null;
    const iat = Math.floor(now() / 1000);
    const body = signKeyPush({ sub, key, iat, exp: iat + 60, jti: randomBytes(16).toString('hex') }, secret);
    const res = await fetchImpl(`${origin}/_gate/key`, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body, signal: AbortSignal.timeout(timeoutMs), redirect: 'error' });
    return res.status === 204;
  } catch {
    return false;
  }
}
