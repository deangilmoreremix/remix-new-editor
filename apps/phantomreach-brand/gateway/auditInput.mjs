// Checks the addresses a person types into "New audit" before the request reaches Phantom Reach.
//
// Upstream fetches the business website (and reads a Google Maps address) from inside the pod, and checks only that the text looks like a URL. On a
// shared pod that would let a signed-in person point it at things only the pod can reach: its own services on 127.0.0.1, the host's metadata
// service, machines on the private network. So the gateway refuses such an address here, with the same rules the free site audit uses
// (../free-audit/src/safeFetch.mjs). Redirects and addresses found later inside an audit are covered by the guard patched into the service itself
// (../patches/files/public-only-fetch.ts).
import { WEB_PORTS, isPrivateAddress, resolveHost } from '../free-audit/src/safeFetch.mjs';

export const MAX_AUDIT_BODY = 64 * 1024;
const FIELDS = ['url', 'googleMapsUrl'];

/** null when the address is acceptable (or empty), otherwise a short message for the person. */
export async function publicUrlProblem(raw, { lookup } = {}) {
  if (raw === undefined || raw === null || raw === '') return null;
  if (typeof raw !== 'string') return 'Enter a web address.';
  let u;
  try { u = new URL(raw); } catch { return 'Enter a full web address, starting with https://'; }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return 'Only http and https addresses can be audited.';
  if (u.username || u.password) return 'Addresses with a user name or password are not allowed.';
  const port = Number(u.port || (u.protocol === 'https:' ? 443 : 80));
  if (!WEB_PORTS.has(port)) return 'Only ordinary web ports are allowed.';
  try { await resolveHost(u.hostname, { lookup }); } catch (e) {
    return e && e.code === 'DNS_FAILED' ? 'That website could not be found.' : 'That address is not a public website.';
  }
  return null;
}

/** For the JSON body of POST /api/audit: { ok: true } or { ok: false, status, body } to answer with. Anything unparsable is left for upstream to reject. */
export async function checkAuditBody(text, { lookup } = {}) {
  let data;
  try { data = JSON.parse(text); } catch { return { ok: true }; }
  if (!data || typeof data !== 'object' || Array.isArray(data)) return { ok: true };
  const fieldErrors = {};
  for (const k of FIELDS) {
    const problem = await publicUrlProblem(data[k], { lookup });
    if (problem) fieldErrors[k] = [problem];
  }
  if (!Object.keys(fieldErrors).length) return { ok: true };
  return { ok: false, status: 400, body: { error: 'Invalid input', details: { formErrors: [], fieldErrors } } };
}

export { isPrivateAddress };
