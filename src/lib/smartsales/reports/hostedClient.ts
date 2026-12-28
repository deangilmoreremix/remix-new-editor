// Reads the hosted Advanced AI coaching summary (GET /api/host/training-summary on the pod) for the Progress tab.
//
// It only runs when the customer asks for it AND an Advanced AI session already exists (the pod origin is only known after the session
// endpoint answered), so reading it can never be the thing that wakes the hosted server. It needs the pod's own session cookie
// (credentials: 'include'); the pod answers CORS for the studio origin only. The payload is validated by normalizeHostedSummary and
// shown labelled as Advanced AI results, apart from the practice done on this device.
import { normalizeHostedSummary, type HostedSummary } from './hosted';

export type HostedSummaryResult =
  | { ok: true; summary: HostedSummary }
  | { ok: false; reason: 'no_session' | 'not_signed_in' | 'unreachable' | 'invalid' };

export const HOSTED_SUMMARY_PATH = '/api/host/training-summary';

export async function fetchHostedSummary(origin: string | null | undefined, fetchImpl: typeof fetch = fetch, timeoutMs = 15_000): Promise<HostedSummaryResult> {
  if (!origin) return { ok: false, reason: 'no_session' };
  let base: string;
  try {
    const u = new URL(origin);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return { ok: false, reason: 'no_session' };
    base = u.origin;
  } catch {
    return { ok: false, reason: 'no_session' };
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchImpl(`${base}${HOSTED_SUMMARY_PATH}`, { method: 'GET', mode: 'cors', credentials: 'include', headers: { Accept: 'application/json' }, signal: controller.signal });
    if (res.status === 401 || res.status === 403) return { ok: false, reason: 'not_signed_in' };
    if (!res.ok) return { ok: false, reason: 'unreachable' };
    const summary = normalizeHostedSummary(await res.json().catch(() => null));
    return summary ? { ok: true, summary } : { ok: false, reason: 'invalid' };
  } catch {
    return { ok: false, reason: 'unreachable' };
  } finally {
    clearTimeout(timer);
  }
}
