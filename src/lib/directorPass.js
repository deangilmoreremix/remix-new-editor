/**
 * The Director pass for the videoagent backend (the agents the /director and /video-agent pages run).
 *
 * That backend only runs agents for SmartVideo buyers. When a buyer starts an agent, this asks Netlify's
 * /api/director-pass (which checks the Clerk session and the purchase; it never wakes Beam) for a 5-minute pass and
 * sends it as `Authorization: Bearer <pass>`. Nothing is fetched until a buyer acts, so a visitor's page load costs
 * nothing. A pass is reused until a minute before it expires; concurrent callers share one request.
 *
 * A pass belongs to the Clerk session that asked for it. Each call compares the current Clerk session with the pass's,
 * so after a sign-out or an account switch (no reload) the old pass, or a request still in flight for it, is dropped
 * and never sent for the new account.
 */
import { clerkAuthHeaders, isUpgradeResponse, openUpgradePrompt } from './clerkEntitlements.js';

const PASS_URL = '/api/director-pass';
const REFRESH_MARGIN_MS = 60_000;

let cached = null; // { token, until, owner }
let pending = null; // { owner, promise }

/** The current Clerk session id, or null when signed out. */
const clerkSessionId = () => globalThis.window?.Clerk?.session?.id ?? null;

export class DirectorPassError extends Error {
  constructor(message, status, upgrade = false) {
    super(message);
    this.name = 'DirectorPassError';
    this.status = status;
    this.upgrade = upgrade;
  }
}

/** Forget the pass (sign-out, or the backend refused it). */
export function clearDirectorPass() {
  cached = null;
  pending = null;
}

async function fetchPass({ fetchImpl, authHeaders, now, onUpgrade, owner, isCurrent }) {
  const res = await fetchImpl(PASS_URL, { method: 'POST', headers: await authHeaders(), cache: 'no-store' });
  if (await isUpgradeResponse(res)) {
    onUpgrade();
    throw new DirectorPassError('Director needs SmartVideo full access.', res.status, true);
  }
  if (!res.ok) throw new DirectorPassError(`Could not start the agents just now (${res.status}).`, res.status);
  const { token, expires_in: ttl } = await res.json();
  if (!token) throw new DirectorPassError('Could not start the agents just now.', 502);
  // Keep it only if the same session is still signed in; a pass for an account that has since left is not cached.
  if (isCurrent()) cached = { token, until: now() + Math.max(0, Number(ttl) || 0) * 1000, owner };
  return token;
}

/** `{ Authorization: 'Bearer <pass>' }` for a buyer; throws DirectorPassError (upgrade: true for a non-buyer) otherwise. */
export async function directorPassHeaders({
  fetchImpl = globalThis.fetch, authHeaders = clerkAuthHeaders, now = Date.now,
  onUpgrade = () => { openUpgradePrompt('Director'); }, sessionId = clerkSessionId,
} = {}) {
  const owner = sessionId();
  if (cached && cached.owner !== owner) cached = null;
  if (pending && pending.owner !== owner) pending = null;
  if (cached && cached.until - REFRESH_MARGIN_MS > now()) return { Authorization: `Bearer ${cached.token}` };
  if (!pending) {
    const entry = { owner };
    entry.promise = fetchPass({ fetchImpl, authHeaders, now, onUpgrade, owner, isCurrent: () => sessionId() === owner })
      .finally(() => { if (pending === entry) pending = null; });
    pending = entry;
  }
  const token = await pending.promise;
  // The account changed while the pass was being fetched: this pass is not the current account's.
  if (sessionId() !== owner) throw new DirectorPassError('Your account changed; try again.', 409);
  return { Authorization: `Bearer ${token}` };
}
