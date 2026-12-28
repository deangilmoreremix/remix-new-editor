/**
 * Dialog-gaps QA host page. Mounts the REAL durable host engine (postmillHostEngine.ts: bridge runner + buildFactoryProjects +
 * createBulkRenderQueue + exportPersonalizedVideo + the bulkBatchStore in IndexedDB), exactly as pm17-host-main.ts does. The only substitutes:
 *   - `upload`: a LOCAL same-origin sink (PUT /pm17/sink/<file>) instead of uploadPersonalizationAsset. Which URL comes back depends on
 *     `__gaps.setSinkMode(...)`, so one run can show the three storage behaviours the Download button has to cope with:
 *       'cors'  -> https://<host>/pm17/sink/<file>   (the sink answers with Access-Control-Allow-Origin: *; set by /pm17/cors?on=1)
 *       'supa'  -> https://<host>/storage/v1/object/public/personalization-assets/<file>  (looks like a Supabase public object URL: no CORS,
 *                  `?download=` answers as an attachment; the RUNNER derives the download URL, nothing here does)
 *       'plain' -> https://<host>/pm17/sink/<file>   (no CORS, no attachment: Download cannot work, Open video must)
 *   - the bridge token comes from the throwaway in-memory key of the dev server;  `extraAllowedOrigins` is the existing QA-only option.
 *   - `?resume=1` (default 0 here) resumes an unfinished batch after a reload, `?resume=0` leaves it (the dialog then has to cope).
 */
import { createPostmillHostEngine } from '../../src/features/personalization/shared/personalization/postmillHostEngine'
import { createIndexedDbBatchStore, countBatch, type BatchRecord } from '../../src/features/personalization/shared/personalization/bulkBatchStore'
import { exportPersonalizedVideo } from '../../src/features/personalization/shared/personalization/webExport'
import { applyLayoutPreset, createDefaultPreviewSettings } from '../../src/features/personalization/shared/personalization/preview/presets'
import type { PreviewInputProps } from '../../src/features/personalization/shared/personalization/preview/types'

const w = window as unknown as Record<string, unknown>
const params = new URLSearchParams(location.search)
const POSTMILL_WINDOW_NAME = 'gaps-postmill'

let paidCalls = 0
const realFetch = window.fetch.bind(window)
window.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
  if (/muapi|openai\.com|api\.beam\.cloud|\/api\/timeline-ai|\/api\/muapi/i.test(url)) paidCalls++
  return realFetch(input, init)
}) as typeof fetch

const traffic: Array<{ t: number; dir: 'in' | 'out'; type: string; state?: string; status?: string; row?: number; code?: string }> = []
window.addEventListener('message', (e) => {
  const d = e.data as { type?: string; v?: number; payload?: { rowIndex?: number } } | null
  if (d && typeof d === 'object' && typeof d.type === 'string' && 'v' in d) traffic.push({ t: Date.now(), dir: 'in', type: d.type, row: d.payload?.rowIndex })
})

interface Metric { label: string; ok: boolean; ms: number; at: number; attempt: number }
const metrics: Metric[] = []
const attempts = new Map<string, number>()
let sinkMode: 'cors' | 'supa' | 'plain' = 'supa'
const OWNER = `tab-${Math.random().toString(36).slice(2, 8)}`
const store = createIndexedDbBatchStore({ dbName: 'gaps-remix-batches' })

async function main() {
  const cfg = await (await realFetch('/pm17/config')).json() as { publicKeyPem: string; postmillOrigin: string }
  const origin = location.origin
  const master: PreviewInputProps = {
    videoUrl: `${origin}/pm17-assets/master-16x9.mp4`, posterUrl: null, isImageSource: false, audioUrl: null,
    settings: applyLayoutPreset(createDefaultPreviewSettings({ aspectRatio: '16:9', durationInFrames: 150 }), 'product-showcase'),
    brand: { businessName: '', headline: '', offer: '', cta: '', phone: '', website: '', logoUrl: null, productUrl: null, serviceUrl: null },
  }
  const engine = createPostmillHostEngine({
    verifier: { apps: { smartvid: { origins: [cfg.postmillOrigin], key: { alg: 'EdDSA', publicKey: cfg.publicKeyPem } } } },
    issueToken: async (req) => {
      const r = await realFetch('/pm17/token', { method: 'POST', body: JSON.stringify(req) })
      if (!r.ok) throw new Error(`token endpoint ${r.status}`)
      return await r.json() as { token: string; expiresAt: number }
    },
    masters: [{ id: 'qa-master', label: 'QA master (product showcase, 16:9)' }],
    resolveMaster: async (id) => (id === 'qa-master' ? master : null),
    store, ownerId: OWNER, extraAllowedOrigins: [origin],
    exportVideo: async (o) => {
      const label = o.inputProps.brand.businessName
      const attempt = (attempts.get(label) ?? 0) + 1
      attempts.set(label, attempt)
      const t0 = performance.now()
      const r = await exportPersonalizedVideo(o)
      metrics.push({ label, attempt, ok: r.ok, ms: Math.round(performance.now() - t0), at: Date.now() })
      return r
    },
    upload: async (blob, meta) => {
      const name = `${meta.batchId}-row${String(meta.rowIndex + 1).padStart(2, '0')}-${meta.aspect.replace(':', 'x')}.${meta.extension}`
      const r = await realFetch(`/pm17/sink/${name}`, { method: 'PUT', body: blob })
      if (!r.ok) throw new Error(`sink answered ${r.status}`)
      return { url: sinkMode === 'supa' ? `${origin}/storage/v1/object/public/personalization-assets/${name}` : `${origin}/pm17/sink/${name}` }
    },
    postTo: (source, message, to) => {
      const m = message as unknown as { type: string; payload?: { state?: string; status?: string; rowIndex?: number; code?: string } }
      traffic.push({ t: Date.now(), dir: 'out', type: m.type, state: m.payload?.state, status: m.payload?.status, row: m.payload?.rowIndex, code: m.payload?.code })
      ;(source as Window).postMessage(message, to)
    },
    onEvent: (e) => { (w.__events ||= []) as unknown[]; (w.__events as unknown[]).push(e) },
    onStoreError: (m) => { (w.__storeErrors ||= []) as string[]; (w.__storeErrors as string[]).push(m) },
    heartbeatMs: 3000,
  })
  engine.attach(window)

  w.__gaps = {
    owner: OWNER, origin,
    openPostmill(url: string) { return !!window.open(url, POSTMILL_WINDOW_NAME) },
    async setSinkMode(mode: 'cors' | 'supa' | 'plain') {
      sinkMode = mode
      await realFetch(`/pm17/cors?on=${mode === 'cors' ? 1 : 0}`)
    },
    async resume() {
      return engine.resumeUnfinished({ reattach: () => { const win = window.open('', POSTMILL_WINDOW_NAME); return win ? { source: win, origin: cfg.postmillOrigin } : null } })
    },
    async batches() {
      const out: Array<{ batchId: string; counts: ReturnType<typeof countBatch>; items: Array<{ row: number; label: string; status: string; attempts: number; interruptions: number; hasOutput: boolean; sha256: string | null }> }> = []
      for (const s of (await store.listBatches()).sort((a, b) => a.createdAt - b.createdAt)) {
        const b = await store.loadBatch(s.batchId) as BatchRecord
        out.push({ batchId: b.batchId, counts: countBatch(b), items: b.items.map((i) => ({ row: i.rowIndex + 1, label: i.label, status: i.status, attempts: i.attempts, interruptions: i.interruptions, hasOutput: !!i.output, sha256: i.output?.sha256 ?? null })) })
      }
      return out
    },
    async flush() { await engine.flush(); return engine.persistenceErrors() },
    paidCalls: () => paidCalls,
    metrics: () => metrics.slice(),
    traffic: () => traffic.slice(),
    events: () => (w.__events as unknown[]) ?? [],
    storeErrors: () => (w.__storeErrors as string[]) ?? [],
  }
  if (params.get('resume') === '1') (w.__gaps as { resume: () => Promise<unknown> }).resume().then((r) => { w.__resumeReport = r }).catch((e) => { w.__resumeReport = { error: String(e) } })
  else w.__resumeReport = { resumed: 'disabled for this page (?resume=0)' }
  document.getElementById('log')!.textContent = 'ready'
}
main().catch((e) => { document.getElementById('log')!.textContent = `FAILED ${String(e)}` })
