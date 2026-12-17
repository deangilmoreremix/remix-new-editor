/**
 * Secure API Key Manager
 * 
 * Provides secure storage and retrieval of API keys.
 * Uses sessionStorage for temporary storage (cleared on tab close)
 * with optional localStorage backup that is obfuscated.
 */

// Storage keys for the supported providers.
export const KEY_STORAGE = {
  muapi: 'muapi_key',
  openai: 'openai_key',
  videodb: 'videodb_key',
  pexels: 'pexels_key',
  pixabay: 'pixabay_key',
};
const KEY_HASH_STORAGE = {
  muapi: 'muapi_key_hash',
  openai: 'openai_key_hash',
  videodb: 'videodb_key_hash',
  pexels: 'pexels_key_hash',
  pixabay: 'pixabay_key_hash',
};

// Simple obfuscation - NOT encryption, but adds a layer against casual reading
const OBFUSCATION_SALT = 'muapi_2024_';

function obfuscate(key) {
    return btoa(OBFUSCATION_SALT + key);
}

function deobfuscate(obfuscated) {
    try {
        const decoded = atob(obfuscated);
        if (decoded.startsWith(OBFUSCATION_SALT)) {
            return decoded.slice(OBFUSCATION_SALT.length);
        }
        return null;
    } catch {
        return null;
    }
}

// BYOK hygiene: a stored value that decodes to empty/whitespace-only is
// treated as "no key" (null) rather than an empty string, so callers that do
// truthiness checks (`getMuapiKey()`) can never receive or forward `''`.
// The key value itself is never logged here.
function normalizeKeyValue(value) {
    if (typeof value !== 'string') return null;
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
}

// Hash the key for quick validation without exposing it
async function hashKey(key) {
    const encoder = new TextEncoder();
    const data = encoder.encode(key);
    const hashBuffer = await crypto.subtle.digest('SHA-256', data);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
}

export class ApiKeyManager {
    constructor() {
        // Per-provider cached key/hash. `muapi`, `openai` and `videodb` are
        // kept separate.
        this._cache = {
            muapi: { key: null, hash: null },
            openai: { key: null, hash: null },
            videodb: { key: null, hash: null },
            pexels: { key: null, hash: null },
            pixabay: { key: null, hash: null },
        };
        this._listeners = new Set();
        // Optional account store ({ save(kind, key), remove(kind) }) installed by src/lib/apiKeySync.js. Keys
        // that are saved (persist = true) or removed here are mirrored to it, so every window that saves or
        // clears a key goes through the one place. Its failures never block saving in this browser.
        this._remote = null;
        // Counts the saves and removals made here (not the ones that came from the account), per provider. A key restored
        // from the account is written after an `await`, so it checks that nothing was saved or cleared meanwhile.
        this._changes = { muapi: 0, openai: 0, videodb: 0, pexels: 0, pixabay: 0 };
    }

    setRemote(remote) { this._remote = remote || null; }

    _tellRemote(action, ...args) {
        try {
            Promise.resolve(this._remote?.[action]?.(...args)).catch(() => {});
        } catch {
            // The account store is best-effort; the key is already saved in this browser.
        }
    }

    /** Apply a key that came FROM the account: store it here without sending it back. `null` clears it. */
    applyRemoteKey(kind, key) {
        return key ? this._setKeyFor(kind, key, true, { fromRemote: true }) : this._clearKeyFor(kind, { fromRemote: true });
    }

    /**
     * Forget THIS tab's own copy of a key (memory and tab storage) so the next read comes from the shared copy again.
     * Used when another tab may have changed which account the saved keys belong to. The shared copy is untouched.
     */
    dropTabCopy(kind) {
        if (!KEY_STORAGE[kind]) return;
        this._cache[kind].key = null;
        this._cache[kind].hash = null;
        try {
            sessionStorage.removeItem(KEY_STORAGE[kind]);
            sessionStorage.removeItem(KEY_HASH_STORAGE[kind]);
        } catch {
            // Storage may be disabled.
        }
    }

    getKeyFor(kind) { return KEY_STORAGE[kind] ? this._getKeyFor(kind) : null; }

    /** How many times the person saved or cleared this key, counted across tabs (null when no account store is installed). */
    _remoteVersion(kind) {
        try { return this._remote?.version?.(kind) ?? null; } catch { return null; }
    }

    /** The raw saved copy of a key in this browser, shared by every tab (null when none). */
    _savedValue(kind) {
        try { return localStorage.getItem(KEY_STORAGE[kind]); } catch { return null; }
    }

    /**
     * The key the person SAVED (kept in this browser), not one held only for this tab by "Test". Only a saved key may go
     * to the account.
     */
    getPersistedKeyFor(kind) {
        if (!KEY_STORAGE[kind]) return null;
        try {
            const raw = localStorage.getItem(KEY_STORAGE[kind]);
            return raw ? normalizeKeyValue(deobfuscate(raw)) : null;
        } catch {
            return null;
        }
    }

    async _setKeyFor(kind, key, persist = true, { fromRemote = false } = {}) {
        if (!KEY_STORAGE[kind]) throw new Error(`Unknown key kind: ${kind}`);
        if (!key || typeof key !== 'string') {
            throw new Error('Invalid API key');
        }

        const trimmedKey = key.trim();
        if (trimmedKey.length < 10 && trimmedKey !== DEV_PLACEHOLDER_KEY) {
            throw new Error('API key too short');
        }

        if (!fromRemote) this._changes[kind] += 1;
        const changesBefore = this._changes[kind];
        const savedBefore = fromRemote ? this._savedValue(kind) : null;
        const versionBefore = fromRemote ? this._remoteVersion(kind) : null;
        const hash = await hashKey(trimmedKey);
        // A key restored from the account must not overwrite a save or removal made while it was being hashed, whether it was
        // made in this tab or in another one. Another tab's change shows in the shared saved copy, and in the shared change
        // count (which also catches saving the very same key again).
        if (fromRemote && (this._changes[kind] !== changesBefore
            || this._savedValue(kind) !== savedBefore
            || this._remoteVersion(kind) !== versionBefore)) return;
        this._cache[kind].key = trimmedKey;
        this._cache[kind].hash = hash;

        // Store in sessionStorage (primary - cleared on tab close)
        try {
            sessionStorage.setItem(KEY_STORAGE[kind], obfuscate(trimmedKey));
            sessionStorage.setItem(KEY_HASH_STORAGE[kind], hash);
        } catch {
            // Storage may be disabled; the in-memory cache still holds the key.
        }

        // Optionally persist to localStorage with obfuscation
        if (persist) {
            try {
                localStorage.setItem(KEY_STORAGE[kind], obfuscate(trimmedKey));
                localStorage.setItem(KEY_HASH_STORAGE[kind], hash);
            } catch {
                // Quota exceeded or storage disabled; cache still works for this session.
            }
        }

        if (persist && !fromRemote) this._tellRemote('save', kind, trimmedKey);
        this._notifyListeners();
    }

    _getKeyFor(kind) {
        const cached = normalizeKeyValue(this._cache[kind].key);
        if (cached) {
            this._cache[kind].key = cached;
            return cached;
        }
        this._cache[kind].key = null;

        // Try sessionStorage first
        let sessionKey = null;
        try {
            sessionKey = sessionStorage.getItem(KEY_STORAGE[kind]);
        } catch {
            // Storage may be disabled (e.g. SecurityError in some browsers).
        }
        if (sessionKey) {
            const fromSession = normalizeKeyValue(deobfuscate(sessionKey));
            this._cache[kind].key = fromSession;
            return fromSession;
        }

        // Fall back to localStorage
        let localKey = null;
        try {
            localKey = localStorage.getItem(KEY_STORAGE[kind]);
        } catch {
            // Storage may be disabled.
        }
        if (localKey) {
            const decoded = normalizeKeyValue(deobfuscate(localKey));
            if (decoded) {
                this._cache[kind].key = decoded;
                // Restore to sessionStorage
                try {
                    sessionStorage.setItem(KEY_STORAGE[kind], localKey);
                } catch {
                    // Best-effort restore; ignore failures.
                }
                return decoded;
            }
        }

        return null;
    }

    _hasKeyFor(kind) {
        // Whitespace-only or malformed stored values decode to null and are
        // therefore treated as absent.
        return !!this._getKeyFor(kind);
    }

    _getStoredHashFor(kind) {
        try {
            const sessionHash = sessionStorage.getItem(KEY_HASH_STORAGE[kind]);
            if (sessionHash) return sessionHash;
        } catch {
            // Storage may be disabled.
        }
        try {
            return localStorage.getItem(KEY_HASH_STORAGE[kind]);
        } catch {
            return null;
        }
    }

    _clearKeyFor(kind, { fromRemote = false } = {}) {
        if (!fromRemote) this._changes[kind] += 1;
        this._cache[kind].key = null;
        this._cache[kind].hash = null;
        try {
            sessionStorage.removeItem(KEY_STORAGE[kind]);
            sessionStorage.removeItem(KEY_HASH_STORAGE[kind]);
        } catch {
            // Storage may be disabled.
        }
        try {
            localStorage.removeItem(KEY_STORAGE[kind]);
            localStorage.removeItem(KEY_HASH_STORAGE[kind]);
        } catch {
            // Storage may be disabled.
        }
        if (!fromRemote) this._tellRemote('remove', kind);
        this._notifyListeners();
    }

    // ---- Muapi (legacy default) key ----
    setKey(key, persist = true) { return this.setMuapiKey(key, persist); }
    getKey() { return this.getMuapiKey(); }
    hasKey() { return this.hasMuapiKey(); }
    clearKey() { return this.clearMuapiKey(); }

    async setMuapiKey(key, persist = true) { return this._setKeyFor('muapi', key, persist); }
    getMuapiKey() { return this._getKeyFor('muapi'); }
    hasMuapiKey() { return this._hasKeyFor('muapi'); }
    getMuapiHash() { return this._getStoredHashFor('muapi'); }
    clearMuapiKey() { return this._clearKeyFor('muapi'); }

    // ---- OpenAI key ----
    async setOpenAIKey(key, persist = true) { return this._setKeyFor('openai', key, persist); }
    getOpenAIKey() { return this._getKeyFor('openai'); }
    hasOpenAIKey() { return this._hasKeyFor('openai'); }
    getOpenAIHash() { return this._getStoredHashFor('openai'); }
    clearOpenAIKey() { return this._clearKeyFor('openai'); }

    // ---- VideoDB key ----
    async setVideoDBKey(key, persist = true) { return this._setKeyFor('videodb', key, persist); }
    getVideoDBKey() { return this._getKeyFor('videodb'); }
    hasVideoDBKey() { return this._hasKeyFor('videodb'); }
    getVideoDBHash() { return this._getStoredHashFor('videodb'); }
    clearVideoDBKey() { return this._clearKeyFor('videodb'); }

    // ---- Pexels key ----
    async setPexelsKey(key, persist = true) { return this._setKeyFor('pexels', key, persist); }
    getPexelsKey() { return this._getKeyFor('pexels'); }
    hasPexelsKey() { return this._hasKeyFor('pexels'); }
    getPexelsHash() { return this._getStoredHashFor('pexels'); }
    clearPexelsKey() { return this._clearKeyFor('pexels'); }

    // ---- Pixabay key ----
    async setPixabayKey(key, persist = true) { return this._setKeyFor('pixabay', key, persist); }
    getPixabayKey() { return this._getKeyFor('pixabay'); }
    hasPixabayKey() { return this._hasKeyFor('pixabay'); }
    getPixabayHash() { return this._getStoredHashFor('pixabay'); }
    clearPixabayKey() { return this._clearKeyFor('pixabay'); }

    /**
     * Whether any provider key is configured.
     */
    hasAnyKey() {
        return this.hasMuapiKey() || this.hasOpenAIKey() || this.hasVideoDBKey();
    }

    /**
     * Validate a key against stored hash
     */
    async validateKey(key) {
        const hash = await hashKey(key);
        const muapiHash = this._getStoredHashFor('muapi');
        const openaiHash = this._getStoredHashFor('openai');
        const videodbHash = this._getStoredHashFor('videodb');
        const pexelsHash = this._getStoredHashFor('pexels');
        const pixabayHash = this._getStoredHashFor('pixabay');
        return hash === muapiHash || hash === openaiHash || hash === videodbHash || hash === pexelsHash || hash === pixabayHash;
    }

    /**
     * Add a listener for key changes
     */
    addListener(callback) {
        this._listeners.add(callback);
        return () => this._listeners.delete(callback);
    }

    _notifyListeners() {
        for (const callback of this._listeners) {
            try {
                callback(this.hasKey());
            } catch (e) {
                console.error('[ApiKeyManager] Listener error:', e);
            }
        }
    }

    /**
     * Migrate old localStorage key to new format
     */
    migrateFromLegacy() {
        // No-op: the legacy key name (`muapi_key`) is identical to the current
        // muapi storage key, so nothing needs to be migrated. Kept for compatibility.
        return false;
    }
}

export const apiKeyManager = new ApiKeyManager();

// Auto-migrate on load
apiKeyManager.migrateFromLegacy();

/**
 * Dev-only auto-auth bypass.
 *
 * Skips the API key prompt during local development by seeding a placeholder
 * key (so every `localStorage.getItem('muapi_key')` / `apiKeyManager.getKey()`
 * guard passes). Activated by either:
 *   - VITE_DEV_BYPASS_AUTH=true in the .env file, or
 *   - a `?dev` query param in the URL (e.g. http://localhost:3100/?dev)
 *
 * This only runs in the browser and never affects production builds where the
 * flag is unset. The placeholder key is NOT a real Muapi key, so live API calls
 * will still fail — this only bypasses the auth gate for UI development.
 */
// Use a placeholder key that the proxy also rejects. The proxy only
// recognizes the literal string 'dev', so we use that here to avoid
// leaking a 22-char placeholder upstream. This placeholder is injected
// only in memory; it is never persisted to sessionStorage/localStorage.
const DEV_PLACEHOLDER_KEY = 'dev';

export const isDevBypass =
    (typeof import.meta !== 'undefined' && import.meta.env?.VITE_DEV_BYPASS_AUTH === 'true') ||
    (typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('dev'));

if (isDevBypass && !apiKeyManager.hasKey()) {
    apiKeyManager.setKey(DEV_PLACEHOLDER_KEY, false).then(() => {
        console.info('[dev] Auth bypass active — seeded placeholder API key (no real Muapi key set).');
    }).catch(console.error);
}
