/**
 * The Director pass for the videoagent backend (the agents the /director and /video-agent pages run).
 *
 * That backend only runs agents for SmartVideo buyers. When a buyer starts an agent, this asks Netlify's
 * /api/director-pass (which checks the Clerk session and the purchase; it never wakes Beam) for a 5-minute pass and
 * sends it as `Authorization: Bearer <pass>`. Nothing is fetched until a buyer acts, so a visitor's page load costs
 * nothing. A pass is reused until a minute before it expires; concurrent callers share one request.
 */
import { clerkAuthHeaders, isUpgradeResponse, openUpgradePrompt } from './clerkEntitlements.js';

const PASS_URL = '/api/director-pass';
const REFRESH_MARGIN_MS = 60_000;

let cached = null; // { token, until }
let pending = null;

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

async function fetchPass({ fetchImpl, authHeaders, now, onUpgrade }) {
  const res = await fetchImpl(PASS_URL, { method: 'POST', headers: await authHeaders(), cache: 'no-store' });
  if (await isUpgradeResponse(res)) {
    onUpgrade();
    throw new DirectorPassError('Director needs SmartVideo full access.', res.status, true);
  }
  if (!res.ok) throw new DirectorPassError(`Could not start the agents just now (${res.status}).`, res.status);
  const { token, expires_in: ttl } = await res.json();
  if (!token) throw new DirectorPassError('Could not start the agents just now.', 502);
  cached = { token, until: now() + Math.max(0, Number(ttl) || 0) * 1000 };
  return cached.token;
}

/** `{ Authorization: 'Bearer <pass>' }` for a buyer; throws DirectorPassError (upgrade: true for a non-buyer) otherwise. */
export async function directorPassHeaders({
  fetchImpl = globalThis.fetch, authHeaders = clerkAuthHeaders, now = Date.now,
  onUpgrade = () => { openUpgradePrompt('Director'); },
} = {}) {
  if (cached && cached.until - REFRESH_MARGIN_MS > now()) return { Authorization: `Bearer ${cached.token}` };
  if (!pending) {
    pending = fetchPass({ fetchImpl, authHeaders, now, onUpgrade }).finally(() => { pending = null; });
  }
  return { Authorization: `Bearer ${await pending}` };
}
