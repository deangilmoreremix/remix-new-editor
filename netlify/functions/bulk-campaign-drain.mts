/**
 * Netlify scheduled function: bulk-campaign-drain (every minute, service role, server only).
 *
 * Works the server-side queue behind "Prepare many businesses" (30 / 100 / 250 / 500): it polls the websites that
 * are being read, saves each finished profile as the user's saved business, and starts the next queued ones, never
 * more than three at once across all users because the Beam discovery worker is shared.
 *
 * It only gathers information. It never makes a video and never spends an AI credit. The logic lives in
 * _personalization/src/server/finderContinuity/bulkCampaign.ts (unit-tested with fakes); this file only wires it
 * to Supabase and the worker. With the worker not configured it leaves the queue untouched.
 */
import { rest, supabaseConfig } from './_shared/supabaseRest.js'
import { drainTick } from './_personalization/src/server/finderContinuity/bulkCampaign'
import { cancelBeamJob, getBeamJobStatus, isBeamConfigured, startBeamDiscovery } from './_personalization/src/server/discoveryBeamClient'

export const config = { schedule: '* * * * *' }

const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } })

export default async () => {
  const cfg = supabaseConfig()
  if (!cfg.url || !cfg.key) return json({ ok: false, error: 'not_configured' })
  if (!isBeamConfigured()) return json({ ok: true, skipped: 'discovery_worker_not_configured' })
  const call = rest(cfg, fetch)
  try {
    const summary = await drainTick({
      rpc: (name, args) => call(`rpc/${name}`, { method: 'POST', body: args }),
      select: async (path) => (await call(path)) ?? [],
      startBeam: (req, correlationId) => startBeamDiscovery(req, correlationId),
      beamStatus: (jobId, correlationId) => getBeamJobStatus(jobId, correlationId),
      cancelBeam: (jobId) => cancelBeamJob(jobId),
      now: () => new Date(),
      newId: () => crypto.randomUUID().replace(/-/g, ''),
    })
    console.log('[bulk-campaign-drain]', JSON.stringify(summary))
    return json({ ok: true, ...summary })
  } catch (e) {
    // Never include row data. The next tick picks up where this one stopped.
    console.error('[bulk-campaign-drain] failed', e instanceof Error ? e.message : 'unknown')
    return json({ ok: false, error: 'tick_failed' })
  }
}
