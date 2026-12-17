/**
 * Netlify function: user-api-keys  (Clerk session required)
 *
 * Keeps the provider API keys a person enters in the "API keys" windows on their account, so they are not asked
 * again after signing in on another browser or device, or after their browser forgot the site's storage.
 *
 *   GET                       -> { available, keys: { muapi?, openai?, videodb?, pexels?, pixabay? }, unreadable: [provider] }
 *   PUT    { provider, key }  -> save one key (replaces the previous one for that provider)
 *   DELETE ?provider=muapi    -> remove that key; without `provider`, remove all of this account's keys
 *
 * Storage: public.account_api_keys, AES-256-GCM ciphertext bound to the owner AND the provider (a row copied to another
 * account or provider does not decrypt), no client policy. Same secret as the other stored keys (SCHEDULER_KEY_SECRET).
 * Keys are never logged and never put in an error message.
 *
 * `unreadable` lists providers whose stored key could not be decrypted (wrong secret, tampering). The browser must
 * treat that as "unknown", not as "removed", so it never clears a key the account may still hold.
 */
import { withClerkAuth } from './_shared/clerkAuth.js';
import { encryptKey, decryptKey, secretKey } from './_shared/socialKeyCrypto.js';
import { rest, supabaseConfig } from './_shared/supabaseRest.js';

export const PROVIDERS = ['muapi', 'openai', 'videodb', 'pexels', 'pixabay'];
const MAX_KEY_LENGTH = 512;

const json = (statusCode, body) => ({ statusCode, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }, body: JSON.stringify(body) });

/** The key bound to its owner and provider as the cipher's associated data. */
const binding = (owner, provider) => `${owner}:${provider}`;

/** Trimmed key when it is plausible (10-512 characters, no whitespace or control characters), else ''. */
export function cleanKey(raw) {
  const key = typeof raw === 'string' ? raw.trim() : '';
  // eslint-disable-next-line no-control-regex -- rejecting control characters is the point
  if (key.length < 10 || key.length > MAX_KEY_LENGTH || /[\s\u0000-\u001F\u007F]/.test(key)) return '';
  return key;
}

export async function handle(event, { env = process.env, fetchImpl = fetch } = {}) {
  const owner = event.auth?.userId;
  if (!owner) return json(401, { error: 'unauthorized' });
  const cfg = supabaseConfig(env);
  if (!cfg.url || !cfg.key) return json(503, { error: 'not_configured' });
  const call = rest(cfg, fetchImpl);
  const me = `clerk_user_id=eq.${encodeURIComponent(owner)}`;
  try {
    if (event.httpMethod === 'GET') {
      // Without the encryption secret nothing can be stored or read: say so, and the browser keeps its own copy.
      if (!secretKey(env)) return json(200, { available: false, keys: {}, unreadable: [] });
      const rows = (await call(`account_api_keys?select=provider,key_ciphertext&${me}`)) || [];
      const keys = {};
      const unreadable = [];
      for (const row of rows) {
        if (!PROVIDERS.includes(row.provider)) continue;
        const key = decryptKey(row.key_ciphertext, binding(owner, row.provider), env);
        if (key) keys[row.provider] = key; else unreadable.push(row.provider);
      }
      return json(200, { available: true, keys, unreadable });
    }

    if (event.httpMethod === 'PUT') {
      if (!secretKey(env)) return json(503, { error: 'not_configured' });
      let body;
      try { body = JSON.parse(event.body || '{}'); } catch { return json(400, { error: 'bad_request' }); }
      if (!PROVIDERS.includes(body.provider)) return json(400, { error: 'unknown_provider' });
      const key = cleanKey(body.key);
      if (!key) return json(400, { error: 'invalid_key' });
      await call('account_api_keys?on_conflict=clerk_user_id,provider', {
        method: 'POST', prefer: 'resolution=merge-duplicates,return=minimal',
        body: { clerk_user_id: owner, provider: body.provider, key_ciphertext: encryptKey(key, binding(owner, body.provider), env), updated_at: new Date().toISOString() },
      });
      return json(200, { saved: true });
    }

    if (event.httpMethod === 'DELETE') {
      const provider = event.queryStringParameters?.provider;
      if (provider !== undefined && !PROVIDERS.includes(provider)) return json(400, { error: 'unknown_provider' });
      await call(`account_api_keys?${me}${provider ? `&provider=eq.${provider}` : ''}`, { method: 'DELETE', prefer: 'return=minimal' });
      return json(200, { removed: provider || 'all' });
    }

    return json(405, { error: 'method_not_allowed' });
  } catch {
    return json(500, { error: 'failed' });
  }
}

export const handler = withClerkAuth((event) => handle(event));
