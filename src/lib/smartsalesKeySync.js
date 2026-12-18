// src/lib/smartsalesKeySync.js
//
// SmartSales AI runs on the customer's own OpenAI key — the one they entered in the app's Settings modal, stored by
// apiKeyManager. The framed app is a different origin, so nobody puts that key in a URL: this module reads it locally and
// pushes it to the app's own key endpoint (which encrypts it per tenant) with the customer's session cookie, over
// credentialed CORS. Nothing else leaves the browser.
import { apiKeyManager } from './apiKeyManager.js';

const ENDPOINT = '/api/host/key';

/** Same shape the PHP side shows: first four, ellipsis, last four. */
export function maskKey(key) {
  const value = typeof key === 'string' ? key.trim() : '';
  if (!value) return null;
  return value.length > 12 ? `${value.slice(0, 4)}…${value.slice(-4)}` : `…${value.slice(-2)}`;
}

async function readJson(response) {
  try {
    return await response.json();
  } catch {
    return {};
  }
}

/**
 * Makes the pod's stored key match the customer's key from the modal.
 *
 * Returns one of:
 *   unchanged   — the pod already holds this key (same mask); no PUT, no re-validation
 *   synced      — pushed and accepted
 *   no_key      — the customer has no OpenAI key saved in SmartVideo
 *   rejected    — the provider refused the key (422); the pod did not store it
 *   unsupported — this deployment cannot store customer keys (platform key mode)
 *   error       — network or unexpected response
 */
export async function syncSmartSalesKey({ origin, keyToken, getKey = () => apiKeyManager.getOpenAIKey(), fetchImpl = fetch } = {}) {
  if (!origin) return { status: 'error', message: 'missing_origin' };
  // Beam answers every response with ACAO '*', so credentialed CORS cannot work from the shell. The short-lived token is
  // the credential; without it there is nothing to sync to.
  if (!keyToken) return { status: 'error', message: 'missing_key_token' };
  const auth = { Authorization: `Bearer ${keyToken}`, Accept: 'application/json' };
  const key = getKey();
  const localMask = maskKey(key);

  let response;
  try {
    response = await fetchImpl(`${origin}${ENDPOINT}`, { method: 'GET', credentials: 'omit', headers: auth });
  } catch {
    return { status: 'error', message: 'network' };
  }

  const state = await readJson(response);
  if (response.status === 401 || response.status === 403) return { status: 'no_key', message: 'not_signed_in' };
  if (!response.ok) return { status: 'error', message: `http_${response.status}` };
  if (state.supported === false) return { status: 'unsupported' };

  if (!key) return { status: 'no_key' };

  if (state.configured && state.mask && state.mask === localMask) {
    return { status: 'unchanged', mask: localMask };
  }

  let put;
  try {
    put = await fetchImpl(`${origin}${ENDPOINT}`, {
      method: 'PUT',
      credentials: 'omit',
      headers: { ...auth, 'Content-Type': 'application/json' },
      body: JSON.stringify({ key }),
    });
  } catch {
    return { status: 'error', message: 'network' };
  }

  const saved = await readJson(put);
  if (put.ok) return { status: 'synced', mask: saved.mask || localMask };
  if (put.status === 422 || saved.error === 'key_rejected') return { status: 'rejected', message: 'key_rejected' };
  if (put.status === 503 || saved.error === 'byok_not_configured') return { status: 'unsupported' };
  if (put.status === 401 || put.status === 403) return { status: 'no_key', message: 'not_signed_in' };

  return { status: 'error', message: saved.error || `http_${put.status}` };
}

/**
 * Removes the customer's key from their own SmartSales workspace (the pod deletes its encrypted copy). The key saved in the
 * SmartVideo Settings modal is not touched. Returns removed | no_key | unsupported | error.
 */
export async function removeSmartSalesKey({ origin, keyToken, fetchImpl = fetch } = {}) {
  if (!origin) return { status: 'error', message: 'missing_origin' };
  if (!keyToken) return { status: 'error', message: 'missing_key_token' };
  let response;
  try {
    response = await fetchImpl(`${origin}${ENDPOINT}`, {
      method: 'DELETE',
      credentials: 'omit',
      headers: { Authorization: `Bearer ${keyToken}`, Accept: 'application/json' },
    });
  } catch {
    return { status: 'error', message: 'network' };
  }
  if (response.status === 401 || response.status === 403) return { status: 'no_key', message: 'not_signed_in' };
  if (response.status === 503) return { status: 'unsupported' };
  if (!response.ok && response.status !== 404) return { status: 'error', message: `http_${response.status}` };
  return { status: 'removed' };
}

/**
 * Re-syncs whenever the customer saves or clears a key in the Settings modal. Returns an unsubscribe function.
 * `onResult` receives the same object as syncSmartSalesKey.
 */
export function installSmartSalesKeySync({ origin, keyToken, onResult, getKey, fetchImpl } = {}) {
  let closed = false;
  let running = null;

  const run = () => {
    if (closed || !origin) return;
    // One sync at a time: saving twice quickly must not race two PUTs.
    if (running) return;
    running = syncSmartSalesKey({ origin, keyToken, getKey, fetchImpl })
      .then((result) => {
        if (!closed && typeof onResult === 'function') onResult(result);
        return result;
      })
      .finally(() => {
        running = null;
      });
  };

  const subscribe = apiKeyManager.addListener || apiKeyManager.subscribe;
  const unsubscribe = typeof subscribe === 'function' ? subscribe.call(apiKeyManager, run) : () => {};

  return {
    run,
    stop() {
      closed = true;
      try {
        unsubscribe();
      } catch {
        /* already gone */
      }
    },
  };
}
