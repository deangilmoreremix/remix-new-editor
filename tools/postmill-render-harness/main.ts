/**
 * QA harness: drives the REAL personalization renderer (exportPersonalizedVideo, via the bulk queue) from a browser page.
 * It adds no rendering code of its own: rows go through buildFactoryProjects -> createBulkRenderQueue -> webExport.
 * Served only by the dev server; it is not an entry of the production build.
 */
import { createBulkRenderQueue } from '../../src/features/personalization/shared/personalization/bulkRenderQueue'
import { buildFactoryProjects, inferFieldMap } from '../../src/features/personalization/shared/personalization/bulkVideoFactory'
import { applyLayoutPreset, createDefaultPreviewSettings } from '../../src/features/personalization/shared/personalization/preview/presets'
import { exportPersonalizedVideo } from '../../src/features/personalization/shared/personalization/webExport'
import type { PreviewAspectRatio, PreviewInputProps } from '../../src/features/personalization/shared/personalization/preview/types'

type Row = Record<string, string>

function parseCsv(text: string): Row[] {
  const rows: string[][] = []; let cur: string[] = []; let cell = ''; let q = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++ } else q = false } else cell += c }
    else if (c === '"') q = true
    else if (c === ',') { cur.push(cell); cell = '' }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; cur.push(cell); cell = ''; if (cur.length > 1 || cur[0] !== '') rows.push(cur); cur = [] }
    else cell += c
  }
  if (cell || cur.length) { cur.push(cell); rows.push(cur) }
  const head = rows[0]
  return rows.slice(1).map((r) => Object.fromEntries(head.map((h, k) => [h, r[k] ?? ''])))
}

function toB64(buf: ArrayBuffer): string {
  let s = ''; const b = new Uint8Array(buf)
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000))
  return btoa(s)
}

const w = window as unknown as Record<string, unknown>
const results = new Map<string, { blob: Blob, ms: number }>()
let paidCalls = 0
// Instrument the paid-generation boundary: any call to a MuAPI/OpenAI endpoint from this page is counted.
const realFetch = window.fetch.bind(window)
const requests: string[] = []
window.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
  requests.push(url)
  if (/muapi|openai\.com|api\.beam\.cloud|\/api\/timeline-ai|\/api\/muapi/i.test(url)) paidCalls++
  return realFetch(input, init)
}) as typeof fetch

w.__harness = {
  async capabilities() {
    return { videoEncoder: typeof VideoEncoder, audioEncoder: typeof AudioEncoder, secure: window.isSecureContext }
  },
  /** csvUrl: businesses CSV; masterUrl: master video; aspect: '16:9' | '9:16' | '1:1'. Returns per-row summary (no bytes). */
  async run(opts: { csvUrl: string, masterUrl: string, aspect: PreviewAspectRatio, limit?: number, base: string }) {
    const rows = parseCsv(await (await realFetch(opts.csvUrl)).text()).slice(0, opts.limit ?? 1000)
      .map((r) => ({ ...r, logo_url: r.logo_url.replace('__BASE__', opts.base), product_image_url: r.product_image_url.replace('__BASE__', opts.base) }))
    const settings = applyLayoutPreset(createDefaultPreviewSettings({ aspectRatio: opts.aspect, durationInFrames: 150 }), 'product-showcase')
    const master: PreviewInputProps = {
      videoUrl: opts.masterUrl, posterUrl: null, isImageSource: false, settings,
      brand: { businessName: '', headline: '', offer: '', cta: '', phone: '', website: '', logoUrl: null, productUrl: null, serviceUrl: null },
      audioUrl: null,
    }
    const map = inferFieldMap(Object.keys(rows[0]))
    const built = buildFactoryProjects('qa-master', master, rows, map, { extraAllowedOrigins: [new URL(opts.base).origin] })
    const queue = createBulkRenderQueue({
      render: async (o) => { const t0 = performance.now(); const r = await exportPersonalizedVideo(o); if (r.ok) results.set(currentId, { blob: r.blob, ms: Math.round(performance.now() - t0) }); return r },
    })
    let currentId = ''
    const ready = built.projects.filter((p) => p.ready)
    queue.add(ready.map((p) => ({ id: p.id, label: p.label, inputProps: p.inputProps })))
    const items = queue.items
    // Track which project is rendering so the blob is filed under the right id.
    const origRender = (queue as unknown as { _noop?: unknown })._noop
    void origRender
    const t0 = performance.now()
    for (const p of ready) {
      currentId = p.id
      await queue.start({ ids: [p.id], limit: 1 })
    }
    const counts = queue.counts()
    return {
      map, counts, buildCounts: built.counts, totalMs: Math.round(performance.now() - t0), paidCalls,
      issues: built.projects.filter((p) => !p.ready).map((p) => ({ row: p.rowIndex, issues: p.issues })),
      projects: ready.map((p) => ({ id: p.id, label: p.label, rowIndex: p.rowIndex, ms: results.get(p.id)?.ms ?? null, size: results.get(p.id)?.blob.size ?? 0, type: results.get(p.id)?.blob.type ?? null, state: queue.items().find((s) => s.id === p.id) })),
      memory: (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory?.usedJSHeapSize ?? null,
      itemsSample: typeof items,
    }
  },
  async getFile(id: string): Promise<string | null> {
    const r = results.get(id); return r ? toB64(await r.blob.arrayBuffer()) : null
  },
  paidCalls: () => paidCalls,
  requests: () => requests.filter((u) => !u.startsWith('data:')).slice(0, 200),
}
document.getElementById('log')!.textContent = 'ready'
