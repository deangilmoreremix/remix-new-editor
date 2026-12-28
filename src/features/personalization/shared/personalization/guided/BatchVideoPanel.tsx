import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Film } from 'lucide-react'
import { C, badgeStyle, hintStyle, inputStyle, labelStyle, panelStyle, primaryButtonStyle, secondaryButtonStyle } from './tokens'
import { useDemoPersonalize } from '../DemoPersonalizeProvider'
import { registerSpokenPanel } from './spokenWordsBridge'
import { buildPreviewInput } from './buildPreviewInput'
import { discoveredVariables } from '../profileSuggestions'
import { profileFromClient } from '../registry/variableRegistry'
import { memoryBlobStore } from '../localAI/batch/speechBatch'
import { memoryQueueStore, type BatchJob } from '../localAI/batch/BatchPersonalizationQueue'
import { CSV_LIMITS, parseCsv, readCsvFile, type ParsedCsv } from '../localAI/batch/csvSafe'
import {
  CONTROL_FIELDS, TEXT_TOKENS, autoMapColumns, checkRecipients, recipientsFromCsv, recipientsFromProfiles, recipientsSignature,
  type ColumnMapping, type Recipient,
} from '../localAI/batch/recipients'
import { FREE_PROVIDERS, type FreeProvider, type VideoBatchConfig, type VideoJobResult, type VisualTemplates } from '../localAI/batch/personalizedVideoBatch'
import { VideoBatchRun, lastRunId, loadRun, rememberLastRun, templateSignature, type RunSummary } from '../localAI/batch/videoBatchRun'
import { SpeechCache, memorySpeechKv } from '../localAI/batch/speechIsolationCache'
import { fileHandleSink } from '../localAI/batch/zipStore'
// @ts-ignore -- untyped JS modules
import { PROVIDER_SETTINGS, limitsFor } from '../../../../../lib/editor/agent/smartSpeech.js'
// @ts-ignore
import { providerDef, modelStatus, voicesFor } from '../../../../../lib/editor/agent/speechRegistry.js'
// @ts-ignore
import { listProfiles } from '../../../../../lib/contactStore.js'

// Engine names, languages, voices and download sizes come from the speech registry, the same list the Smart Speech window uses.
const PROVIDER_LABEL = new Proxy({}, { get: (_t, id) => (providerDef(String(id)) as { title: string } | null)?.title ?? String(id) }) as Record<FreeProvider, string>
const MODEL_MB = new Proxy({}, { get: (_t, id) => { const m = modelStatus(String(id), PROVIDER_SETTINGS[String(id)]?.defaultVoice) as { sizeMB: number }; return `${m.sizeMB} MB${id === 'piper' ? ' per voice' : ''}` } }) as Record<FreeProvider, string>
const STATUS_LABEL: Record<BatchJob['status'], string> = { queued: 'Waiting', running: 'Working', done: 'Done', failed: 'Failed', cancelled: 'Cancelled', duplicate: 'Duplicate (skipped)' }
const DEFAULT_SCRIPT = 'Hi {{firstName}}, this video is for {{businessName}}. {{offer}}. {{callToAction}}.'
const MAX_LIST = 120

const fmtMs = (ms: number | null) => (ms == null ? '–' : ms >= 60000 ? `${(ms / 60000).toFixed(1)} min` : `${(ms / 1000).toFixed(1)} s`)
const save = (blob: Blob, name: string) => { const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 4000) }

type SourceTab = 'csv' | 'clients' | 'contacts' | 'current'

/**
 * Batch personalized MP4 videos: one real video per recipient, rendered in this browser with a free local voice. Load recipients (CSV,
 * saved clients, saved contacts or the business found in step 2), map columns, see what is missing, approve, then every recipient gets
 * their own speech and their own MP4. Finished videos are kept in this browser, so a reload only repeats unfinished ones.
 */
export function BatchVideoPanel({ defaultOpen = false }: { defaultOpen?: boolean } = {}): React.JSX.Element {
  const ctx = useDemoPersonalize()
  const { source, previewSettings, previewVideo, clientForm, assets, clients, discoveredProfile } = ctx as unknown as {
    source: never; previewSettings: never; previewVideo: never; clientForm: Record<string, string>; assets: never
    clients?: Array<Record<string, unknown> & { id: string }>; discoveredProfile: never
  }
  const [open, setOpen] = useState(defaultOpen)
  useEffect(() => registerSpokenPanel('batch'), [])
  useEffect(() => {
    const on = (e: Event) => {
      if ((e as CustomEvent<string>).detail !== 'batch') return
      setOpen(true)
      window.setTimeout(() => document.querySelector('[data-testid="batchvid-panel"]')?.scrollIntoView?.({ block: 'center' }), 80)
    }
    window.addEventListener('spoken-open-panel', on)
    return () => window.removeEventListener('spoken-open-panel', on)
  }, [])
  const [tab, setTab] = useState<SourceTab>('csv')
  const [csvText, setCsvText] = useState('')
  const [csv, setCsv] = useState<ParsedCsv | null>(null)
  const [mapping, setMapping] = useState<ColumnMapping>({})
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [script, setScript] = useState(DEFAULT_SCRIPT)
  const [visual, setVisual] = useState<VisualTemplates>({ businessName: '{{businessName}}', offer: '{{offer}}', cta: '{{callToAction}}' })
  const [provider, setProvider] = useState<FreeProvider>('piper')
  const [language, setLanguage] = useState('en')
  const [voice, setVoice] = useState('en_US-lessac-medium')
  const [speed, setSpeed] = useState(1)
  const [concurrency, setConcurrency] = useState(2)
  const [outputHeight, setOutputHeight] = useState(0)
  const [consent, setConsent] = useState(false)
  // per-recipient language: translate each recipient's line and on-screen text into the CSV Language column (free, on this device; the model download is allowed here first)
  const [translate, setTranslate] = useState(false)
  const [translateConsent, setTranslateConsent] = useState(false)
  const [keepWords, setKeepWords] = useState('')
  const [approved, setApproved] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [note, setNote] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [sample, setSample] = useState<{ url: string; label: string; checks: string[] } | null>(null)
  const [recovered, setRecovered] = useState<{ done: number; total: number; problem?: string } | null>(null)
  const [, tick] = useState(0)
  const runRef = useRef<VideoBatchRun | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const sampleUrl = useRef<string | null>(null)

  const attach = useCallback((r: VideoBatchRun) => { runRef.current = r; r.queue.subscribe(() => tick((n) => n + 1)); tick((n) => n + 1) }, [])

  // ---- recipients ----
  const candidates: Recipient[] = useMemo(() => {
    if (!open) return []
    if (tab === 'csv') return csv && !csv.errors.length ? recipientsFromCsv(csv.headers, csv.rows, mapping).recipients : []
    if (tab === 'contacts') return recipientsFromProfiles(listProfiles() as Array<Record<string, unknown>>, 'contact')
    if (tab === 'clients') return (clients ?? []).map((c) => ({ id: String(c.id), label: String(c.businessName || c.name || c.id), variables: profileFromClient(c as never).variables as Record<string, string>, source: 'client' as const }))
    const vars = { ...(profileFromClient(clientForm as never, discoveredVariables(discoveredProfile, clientForm as never)).variables as Record<string, string>) }
    return Object.keys(vars).length ? [{ id: 'current-business', label: String(clientForm?.businessName || clientForm?.name || 'This business'), variables: vars, source: 'discovered' as const }] : []
  }, [open, tab, csv, mapping, clients, clientForm, discoveredProfile])
  const recipients = useMemo(() => (tab === 'csv' ? candidates : candidates.filter((r) => picked.has(r.id))), [tab, candidates, picked])

  const setting = (PROVIDER_SETTINGS as Record<string, { voices: Array<[string, string]>; languages?: Array<[string, string]>; defaultVoice: string; voiceLanguage?: (v: string) => string; speed: [number, number] }>)[provider]
  const languages = setting.languages ?? [['en', 'English']]
  const voices = voicesFor(provider, language) as Array<[string, string]>
  const lim = limitsFor(provider) as { limit: number; personalLimit: number }
  const visualList = useMemo(() => Object.values(visual).filter((v): v is string => !!v && !!v.trim()), [visual])
  const protectedTerms = keepWords.split(/[,\n;]+/).map((w) => w.trim()).filter(Boolean)
  const translating = translate && translateConsent
  const checks = useMemo(() => checkRecipients(recipients, { script, visualTemplates: visualList, maxChars: lim.personalLimit, languages: setting.languages ? languages.map(([c]) => c) : ['en'], defaultLanguage: language, provider, translate: translating }), [recipients, script, visualList, lim.personalLimit, setting.languages, languages, language, provider, translating])
  const ready = recipients.filter((_, i) => !checks[i].missing.length && !checks[i].problems.length && !checks[i].duplicateOf)
  const signature = useMemo(() => recipientsSignature(recipients, JSON.stringify([script, visual, provider, voice, language, speed, outputHeight, translating, keepWords])), [recipients, script, visual, provider, voice, language, speed, outputHeight, translating, keepWords])
  const isApproved = approved === signature
  useEffect(() => { if (approved && approved !== signature) setApproved(null) }, [approved, signature])

  // ---- an interrupted batch from before a reload ----
  useEffect(() => {
    if (!open || runRef.current) return
    const id = lastRunId()
    if (!id) return
    let live = true
    void (async () => {
      const saved = await loadRun(id)
      if (!saved || !live) return
      const current = (() => { try { return buildPreviewInput({ source, previewSettings, previewVideo, clientForm: clientForm as never, assets }) } catch { return null } })()
      const { run, problem } = await VideoBatchRun.restore(id, current)
      if (!live || !run) { if (problem) setRecovered({ done: 0, total: 0, problem }); return }
      const c = run.queue.counts()
      setRecovered({ done: c.done, total: c.total - c.duplicate, problem })
      attach(run)
    })()
    return () => { live = false }
  }, [open, attach, source, previewSettings, previewVideo, clientForm, assets])

  useEffect(() => () => { if (sampleUrl.current) URL.revokeObjectURL(sampleUrl.current) }, [])

  const guard = async (what: string, fn: () => Promise<void>) => { setError(null); setBusy(what); try { await fn() } catch (e) { setError(e instanceof Error ? e.message : String(e)) } finally { setBusy(null) } }

  // ---- CSV ----
  const loadCsv = (parsed: ParsedCsv) => { setCsv(parsed); setMapping(parsed.errors.length ? {} : autoMapColumns(parsed.headers)); setApproved(null) }
  const onFile = (f: File | undefined) => { if (f) void guard('csv', async () => loadCsv(await readCsvFile(f))) }

  // ---- config ----
  const config = (batchId: string): VideoBatchConfig => ({ batchId, provider, voice, language, speed, script, visual, startSec: 0.3, allowExtendSec: 15, ...(outputHeight ? { outputHeight } : {}), ...(translating ? { translate: true, ...(protectedTerms.length ? { protectedTerms } : {}) } : {}) })
  const template = () => buildPreviewInput({ source, previewSettings, previewVideo, clientForm: clientForm as never, assets })

  const startRun = () => guard('start', async () => {
    if (!consent) throw new Error('Tick the box to allow the free voice to download first.')
    if (!isApproved) throw new Error('Approve the recipients first.')
    if (!ready.length) throw new Error('No recipient is ready: fill in the missing values or fix the problems listed.')
    const batchId = `batch-${Date.now().toString(36)}`
    const { run, queued, duplicates } = await VideoBatchRun.create({ config: config(batchId), recipients: ready, template: template(), approvedSignature: signature, concurrency }, {})
    setNote(duplicates.length ? `${duplicates.length} duplicate recipient${duplicates.length > 1 ? 's' : ''} skipped.` : null)
    setRecovered(null)
    attach(run)
    if (queued) run.start()
  })

  const makeSample = () => guard('sample', async () => {
    if (!consent) throw new Error('Tick the box to allow the free voice to download first.')
    const first = ready[0]
    if (!first) throw new Error('No recipient is ready to try.')
    const batchId = `sample-${Date.now().toString(36)}`
    // A throwaway run: its own memory stores, so nothing of it stays in this browser or in the speech cache of the real batch.
    const { run } = await VideoBatchRun.create({ config: config(batchId), recipients: [first], template: template(), approvedSignature: 'sample', concurrency: 1 }, { blobs: memoryBlobStore(), store: memoryQueueStore<VideoJobResult>(), cache: new SpeechCache(memorySpeechKv()) })
    rememberLastRun(runRef.current ? runRef.current.persisted.batchId : null)
    run.start()
    await new Promise<void>((resolve) => { const off = run.queue.subscribe(() => { const s = run.queue.getState(); if (s === 'finished' || s === 'cancelled') { off(); resolve() } }) })
    const job = run.jobs()[0]
    if (job?.status !== 'done' || !job.result) { const e = job?.error ?? 'The sample could not be made.'; await run.clear(); throw new Error(e) }
    const blob = await run.videoOf(job)
    await run.clear()
    rememberLastRun(runRef.current ? runRef.current.persisted.batchId : null)
    if (!blob) throw new Error('The sample video was not kept.')
    if (sampleUrl.current) URL.revokeObjectURL(sampleUrl.current)
    sampleUrl.current = URL.createObjectURL(blob)
    setSample({ url: sampleUrl.current, label: first.label, checks: job.result.output.checks.map((c) => `${c.status}: ${c.detail}`) })
  })

  const run = runRef.current
  const jobs = run?.jobs() ?? []
  const sum: RunSummary | null = run ? run.summary() : null
  const st = run?.queue.getState()

  const downloadOne = (j: BatchJob<VideoJobResult>) => guard('dl', async () => { const b = run && (await run.videoOf(j)); if (!b || !j.result) throw new Error('That video is no longer stored in this browser.'); save(b, j.result.fileName) })
  const downloadManifest = () => guard('manifest', async () => { if (!run) return; save(new Blob([JSON.stringify(await run.buildManifest({ hashes: true }), null, 2)], { type: 'application/json' }), `${run.persisted.batchId}-manifest.json`) })
  const downloadZip = () => guard('zip', async () => {
    if (!run) return
    const w = window as unknown as { showSaveFilePicker?: (o: unknown) => Promise<{ createWritable(): Promise<{ write(c: Uint8Array): Promise<void>; close(): Promise<void> }> }> }
    if (w.showSaveFilePicker) {
      try {
        const handle = await w.showSaveFilePicker({ suggestedName: `${run.persisted.batchId}.zip`, types: [{ description: 'ZIP', accept: { 'application/zip': ['.zip'] } }] })
        const r = await run.downloadZip(fileHandleSink(await handle.createWritable()))
        setNote(`Saved ${r.files} files (${(r.bytes / 1048576).toFixed(1)} MB) straight to disk.`)
        return
      } catch (e) { if ((e as Error)?.name === 'AbortError') return /* the person closed the file dialog */ }
    }
    const r = await run.downloadZip()
    if (r.blob) save(r.blob, `${run.persisted.batchId}.zip`)
    setNote(`ZIP ready: ${r.files} files (${(r.bytes / 1048576).toFixed(1)} MB).`)
  })
  const discard = () => guard('clear', async () => { await run?.clear(); runRef.current = null; setRecovered(null); setNote(null); tick((n) => n + 1) })

  const stats = sum
  return (
    <div data-testid="batchvid-panel" style={{ ...panelStyle, padding: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <Film size={14} color={C.cyan} aria-hidden />
        <button type="button" data-testid="batchvid-toggle" aria-expanded={open} onClick={() => setOpen((v) => !v)} style={{ ...secondaryButtonStyle, minHeight: 28, fontSize: 11, padding: '0 10px', flex: 1, textAlign: 'left' }}>Batch personalized MP4 videos</button>
        <span style={badgeStyle('green')} title="Runs in your browser: no credits, nothing uploaded">Free local</span>
      </div>
      {open && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {recovered && (
            <div data-testid="batchvid-recover" style={{ border: `1px solid ${C.border}`, borderRadius: 8, padding: 8, fontSize: 11, color: C.text }}>
              {recovered.problem ? <div role="alert" style={{ color: '#fca5a5' }}>{recovered.problem}</div> : null}
              {!recovered.problem && <div>An earlier batch was found: {recovered.done} of {recovered.total} videos are finished and kept in this browser. Press Resume to make only the rest.</div>}
            </div>
          )}

          {!run && (
            <>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }} role="tablist" aria-label="Where the recipients come from">
                {([['csv', 'CSV'], ['clients', 'Saved clients'], ['contacts', 'Saved contacts'], ['current', 'Business from step 2']] as Array<[SourceTab, string]>).map(([k, label]) => (
                  <button key={k} type="button" role="tab" aria-selected={tab === k} data-testid={`batchvid-tab-${k}`} onClick={() => { setTab(k); setPicked(new Set()); setApproved(null) }} style={{ ...secondaryButtonStyle, minHeight: 26, fontSize: 10, padding: '0 10px', borderColor: tab === k ? C.cyan : C.border, color: tab === k ? C.cyan : C.text }}>{label}</button>
                ))}
              </div>

              {tab === 'csv' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <label style={labelStyle} htmlFor="batchvid-csv">Paste a CSV, or choose a file (up to {CSV_LIMITS.maxRows} rows, {CSV_LIMITS.maxBytes / 1048576} MB)</label>
                  <textarea id="batchvid-csv" data-testid="batchvid-csv-text" rows={4} value={csvText} onChange={(e) => setCsvText(e.target.value)} placeholder="First name,Business,Email,Offer,CTA,Language" style={{ ...inputStyle, padding: 8, fontFamily: 'monospace', resize: 'vertical' }} />
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    <button type="button" data-testid="batchvid-csv-read" disabled={!csvText.trim()} onClick={() => loadCsv(parseCsv(csvText))} style={{ ...secondaryButtonStyle, minHeight: 28, fontSize: 11 }}>Read pasted text</button>
                    <button type="button" data-testid="batchvid-csv-choose" onClick={() => fileRef.current?.click()} style={{ ...secondaryButtonStyle, minHeight: 28, fontSize: 11 }}>Choose a CSV file</button>
                    <input ref={fileRef} data-testid="batchvid-csv-file" type="file" accept=".csv,text/csv,text/plain" hidden onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = '' }} />
                  </div>
                  {csv?.errors.map((e) => <div key={e} role="alert" style={{ color: '#fca5a5', fontSize: 11 }}>{e}</div>)}
                  {csv?.warnings.map((w) => <div key={w} style={hintStyle}>{w}</div>)}
                  {csv && !csv.errors.length && (
                    <div data-testid="batchvid-mapping" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                      <div style={hintStyle}>Match each column to what it fills. Language, voice and pronunciation columns steer the speech; the rest fill {'{{tokens}}'}.</div>
                      {csv.headers.map((h, i) => (
                        <div key={i} style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 11 }}>
                          <span style={{ flex: '0 0 130px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={h}>{h}</span>
                          <select aria-label={`Column ${h}`} data-testid={`batchvid-map-${i}`} value={mapping[i] ?? ''} onChange={(e) => setMapping((m) => ({ ...m, [i]: e.target.value }))} style={{ ...inputStyle, minHeight: 26, fontSize: 11, flex: 1 }}>
                            <option value="">Not used</option>
                            {CONTROL_FIELDS.map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}
                            {TEXT_TOKENS.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}
                            {mapping[i]?.startsWith('custom_') && <option value={mapping[i]}>Custom: {mapping[i].slice(7)}</option>}
                          </select>
                          <span style={{ ...hintStyle, flex: '0 0 90px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{csv.rows[0]?.[i]}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {tab !== 'csv' && (
                <div data-testid="batchvid-pick" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  {!candidates.length && <div style={hintStyle}>{tab === 'contacts' ? 'No saved contacts yet. Add them with Lead Finder or the Personalizer.' : tab === 'clients' ? 'No saved clients yet.' : 'No business has been found or typed in step 2 yet.'}</div>}
                  {candidates.length > 0 && tab !== 'current' && (
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button type="button" data-testid="batchvid-pick-all" onClick={() => setPicked(new Set(candidates.map((c) => c.id)))} style={{ ...secondaryButtonStyle, minHeight: 24, fontSize: 10 }}>Select all</button>
                      <button type="button" data-testid="batchvid-pick-none" onClick={() => setPicked(new Set())} style={{ ...secondaryButtonStyle, minHeight: 24, fontSize: 10 }}>Select none</button>
                    </div>
                  )}
                  <div style={{ maxHeight: 130, overflow: 'auto', display: 'flex', flexDirection: 'column', gap: 2 }}>
                    {candidates.slice(0, 300).map((c) => (
                      <label key={c.id} style={{ display: 'flex', gap: 6, fontSize: 11, color: C.text, alignItems: 'center' }}>
                        <input type="checkbox" checked={tab === 'current' ? true : picked.has(c.id)} disabled={tab === 'current'} onChange={(e) => setPicked((p) => { const n = new Set(p); if (e.target.checked) n.add(c.id); else n.delete(c.id); return n })} />
                        {c.label}
                      </label>
                    ))}
                  </div>
                  {tab === 'current' && candidates.length > 0 && <button type="button" data-testid="batchvid-pick-current" onClick={() => setPicked(new Set(candidates.map((c) => c.id)))} style={{ ...secondaryButtonStyle, minHeight: 24, fontSize: 10 }}>Use this business</button>}
                </div>
              )}

              <label style={labelStyle} htmlFor="batchvid-script">Line spoken for each recipient</label>
              <textarea id="batchvid-script" data-testid="batchvid-script" rows={2} value={script} onChange={(e) => setScript(e.target.value)} style={{ ...inputStyle, padding: 8, resize: 'vertical' }} />
              <div style={hintStyle}>On the picture (leave blank to keep the design as it is):</div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                {(['businessName', 'headline', 'offer', 'cta'] as const).map((k) => (
                  <input key={k} data-testid={`batchvid-visual-${k}`} aria-label={`On-screen ${k}`} placeholder={k === 'cta' ? 'Call to action: {{callToAction}}' : k === 'businessName' ? 'Business: {{businessName}}' : k === 'offer' ? 'Offer: {{offer}}' : 'Headline'} value={visual[k] ?? ''} onChange={(e) => setVisual((v) => ({ ...v, [k]: e.target.value }))} style={{ ...inputStyle, minHeight: 28, fontSize: 11 }} />
                ))}
              </div>

              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                <select data-testid="batchvid-provider" aria-label="Voice engine" value={provider} onChange={(e) => { const p = e.target.value as FreeProvider; setProvider(p); const s = (PROVIDER_SETTINGS as Record<string, { defaultVoice: string; defaultLanguage?: string }>)[p]; setLanguage(s.defaultLanguage ?? 'en'); setVoice(s.defaultVoice); setConsent(false) }} style={{ ...inputStyle, minHeight: 28, width: 'auto', fontSize: 11 }}>
                  {FREE_PROVIDERS.map((p) => <option key={p} value={p}>{PROVIDER_LABEL[p]}</option>)}
                </select>
                {setting.languages && (
                  <select data-testid="batchvid-language" aria-label="Default language" value={language} onChange={(e) => { setLanguage(e.target.value); const v = setting.voices.find(([id]) => !setting.voiceLanguage || setting.voiceLanguage(id) === e.target.value); if (v) setVoice(v[0]) }} style={{ ...inputStyle, minHeight: 28, width: 'auto', fontSize: 11 }}>
                    {languages.map(([c, n]) => <option key={c} value={c}>{n}</option>)}
                  </select>
                )}
                <select data-testid="batchvid-voice" aria-label="Voice" value={voice} onChange={(e) => setVoice(e.target.value)} style={{ ...inputStyle, minHeight: 28, width: 'auto', maxWidth: 220, fontSize: 11 }}>
                  {voices.slice(0, 80).map(([id, n]) => <option key={id} value={id}>{n}</option>)}
                </select>
                <label style={{ ...hintStyle, display: 'flex', gap: 4, alignItems: 'center' }}>Speed
                  <input data-testid="batchvid-speed" type="number" min={setting.speed[0]} max={setting.speed[1]} step={0.1} value={speed} onChange={(e) => setSpeed(Math.max(setting.speed[0], Math.min(setting.speed[1], Number(e.target.value) || 1)))} style={{ ...inputStyle, minHeight: 26, width: 56, fontSize: 11 }} />
                </label>
                <label style={{ ...hintStyle, display: 'flex', gap: 4, alignItems: 'center' }}>Size
                  <select data-testid="batchvid-size" value={outputHeight} onChange={(e) => setOutputHeight(Number(e.target.value))} style={{ ...inputStyle, minHeight: 26, width: 'auto', fontSize: 11 }}>
                    <option value={0}>As designed</option><option value={720}>720p</option><option value={540}>540p (faster)</option><option value={360}>360p (fastest)</option>
                  </select>
                </label>
                <label style={{ ...hintStyle, display: 'flex', gap: 4, alignItems: 'center' }}>At once
                  <select data-testid="batchvid-concurrency" value={concurrency} onChange={(e) => setConcurrency(Number(e.target.value))} style={{ ...inputStyle, minHeight: 26, width: 'auto', fontSize: 11 }}>
                    <option value={1}>1 (least memory)</option><option value={2}>2 (voice while rendering)</option><option value={3}>3</option>
                  </select>
                </label>
              </div>
              <label style={{ display: 'flex', gap: 6, fontSize: 11, color: C.text, alignItems: 'flex-start' }}>
                <input type="checkbox" data-testid="batchvid-consent" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
                <span>Allow the free voice to download once to this browser ({MODEL_MB[provider]}). Text stays on this device; no paid voice is ever used.</span>
              </label>

              <label style={{ display: 'flex', gap: 6, fontSize: 11, color: C.text, alignItems: 'flex-start' }}>
                <input type="checkbox" data-testid="batchvid-translate" checked={translate} onChange={(e) => { setTranslate(e.target.checked); if (!e.target.checked) setTranslateConsent(false) }} />
                <span>Translate each recipient’s line and on-screen headline, offer and call to action into the language in their Language column, and speak it with a voice of that language. Names, business names, links and numbers are kept as written.</span>
              </label>
              {translate && (
                <div data-testid="batchvid-translate-options" style={{ display: 'flex', flexDirection: 'column', gap: 4, paddingLeft: 20 }}>
                  <input data-testid="batchvid-keep-words" aria-label="Words to keep as written" placeholder="Words to keep as written, e.g. product names: SmartBrace, Acme Plus" value={keepWords} onChange={(e) => setKeepWords(e.target.value)} style={{ ...inputStyle, minHeight: 28, fontSize: 11 }} />
                  <label style={{ display: 'flex', gap: 6, fontSize: 11, color: C.text, alignItems: 'flex-start' }}>
                    <input type="checkbox" data-testid="batchvid-translate-consent" checked={translateConsent} onChange={(e) => setTranslateConsent(e.target.checked)} />
                    <span>Allow the free translation model to download once per language pair (about 120 MB each). Text stays on this device; no paid translator is ever used.</span>
                  </label>
                  {!translateConsent && <div style={hintStyle}>Tick the box to turn translation on. Until then recipients are spoken in the language of the script.</div>}
                </div>
              )}

              <div data-testid="batchvid-summary-pre" style={{ fontSize: 11, color: C.text }}>
                {recipients.length} recipient{recipients.length === 1 ? '' : 's'} · {ready.length} ready{recipients.length - ready.length ? ` · ${recipients.length - ready.length} need attention` : ''}
              </div>
              {recipients.length > 0 && (
                <ul data-testid="batchvid-checks" style={{ listStyle: 'none', margin: 0, padding: 0, maxHeight: 170, overflow: 'auto', display: 'flex', flexDirection: 'column', gap: 3 }}>
                  {recipients.slice(0, MAX_LIST).map((r, i) => {
                    const c = checks[i]
                    const bad = c.missing.length || c.problems.length || c.duplicateOf
                    return (
                      <li key={r.id} data-testid="batchvid-check" data-ok={bad ? 'no' : 'yes'} style={{ fontSize: 11, color: C.text }}>
                        <strong>{r.label}</strong>{' '}
                        <span style={{ color: bad ? '#fca5a5' : C.muted2 }}>
                          {c.missing.length ? `Missing ${c.missing.join(', ')}` : c.duplicateOf ? `Duplicate of ${c.duplicateOf} (will be skipped)` : c.problems.length ? c.problems.join(' ') : 'Ready'}
                        </span>
                        {!bad && <div style={hintStyle}>“{c.spokenText}”{r.language ? ` · ${r.language}` : ''}</div>}
                      </li>
                    )
                  })}
                  {recipients.length > MAX_LIST && <li style={hintStyle}>…and {recipients.length - MAX_LIST} more (all are checked).</li>}
                </ul>
              )}

              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <button type="button" data-testid="batchvid-sample" disabled={!ready.length || !!busy} onClick={() => void makeSample()} style={{ ...secondaryButtonStyle, minHeight: 28, fontSize: 11 }}>{busy === 'sample' ? 'Making the sample…' : `Make a sample for ${ready[0]?.label ?? 'the first recipient'}`}</button>
              </div>
              {sample && (
                <div data-testid="batchvid-sample-result" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <video data-testid="batchvid-sample-video" src={sample.url} controls style={{ width: '100%', maxHeight: 180, background: '#000', borderRadius: 8 }} />
                  <div style={hintStyle}>Sample for {sample.label} (not kept). {sample.checks.join(' · ')}</div>
                </div>
              )}
              <label style={{ display: 'flex', gap: 6, fontSize: 11, color: C.text, alignItems: 'flex-start' }}>
                <input type="checkbox" data-testid="batchvid-approve" checked={isApproved} disabled={!ready.length} onChange={(e) => setApproved(e.target.checked ? signature : null)} />
                <span>I checked the recipients, the lines and the design. Make {ready.length} video{ready.length === 1 ? '' : 's'}.</span>
              </label>
              <button type="button" data-testid="batchvid-start" disabled={!ready.length || !isApproved || !consent || !!busy} onClick={() => void startRun()} style={{ ...primaryButtonStyle, minHeight: 30, fontSize: 12 }}>{busy === 'start' ? 'Starting…' : `Render ${ready.length} video${ready.length === 1 ? '' : 's'}`}</button>
            </>
          )}

          {run && sum && (
            <>
              <div data-testid="batchvid-summary" role="status" style={{ fontSize: 11, color: C.text }}>
                {st === 'finished' ? 'Finished' : st === 'paused' ? 'Paused' : st === 'cancelled' ? 'Cancelled' : st === 'idle' ? 'Ready' : 'Running'} · {sum.done} of {sum.total} done{sum.failed ? ` · ${sum.failed} failed` : ''}{sum.duplicate ? ` · ${sum.duplicate} duplicate skipped` : ''}
              </div>
              <div data-testid="batchvid-stats" style={hintStyle}>
                {sum.madeThisSession} made now · {fmtMs(sum.avgVideoMs)} per video · render {fmtMs(sum.avgRenderMs)} · speech {fmtMs(sum.avgSpeechMs)} · speech cache {sum.speechCacheHits}/{sum.speechCacheHits + sum.speechCacheHits === 0 && sum.speechCacheMisses === 0 ? 0 : sum.speechCacheHits + sum.speechCacheMisses} hits{sum.peakHeapMB ? ` · peak page memory ${sum.peakHeapMB} MB` : ''} · elapsed {fmtMs(sum.wallMs)}
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {st === 'running' && <button type="button" data-testid="batchvid-pause" onClick={() => run.pause()} style={{ ...secondaryButtonStyle, minHeight: 26, fontSize: 11 }}>Pause</button>}
                {(st === 'paused' || st === 'idle') && sum.queued > 0 && <button type="button" data-testid="batchvid-resume" onClick={() => { setRecovered(null); run.resume() }} style={{ ...primaryButtonStyle, minHeight: 26, fontSize: 11 }}>Resume</button>}
                {(st === 'running' || st === 'paused') && <button type="button" data-testid="batchvid-cancel" onClick={() => run.cancel()} style={{ ...secondaryButtonStyle, minHeight: 26, fontSize: 11 }}>Cancel</button>}
                {(sum.failed > 0 || sum.cancelled > 0) && st !== 'running' && <button type="button" data-testid="batchvid-retry" onClick={() => run.retryFailed()} style={{ ...secondaryButtonStyle, minHeight: 26, fontSize: 11 }}>Retry failed</button>}
                <button type="button" data-testid="batchvid-zip" disabled={!sum.done || !!busy} onClick={() => void downloadZip()} style={{ ...secondaryButtonStyle, minHeight: 26, fontSize: 11 }}>{busy === 'zip' ? 'Packing…' : 'Download ZIP'}</button>
                <button type="button" data-testid="batchvid-manifest" disabled={!sum.total || !!busy} onClick={() => void downloadManifest()} style={{ ...secondaryButtonStyle, minHeight: 26, fontSize: 11 }}>Download manifest</button>
                <button type="button" data-testid="batchvid-clear" onClick={() => void discard()} style={{ ...secondaryButtonStyle, minHeight: 26, fontSize: 11 }}>Clear batch</button>
              </div>
              <ul data-testid="batchvid-jobs" style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 4, maxHeight: 220, overflow: 'auto' }}>
                {jobs.slice(0, 300).map((j) => (
                  <li key={j.id} data-testid="batchvid-job" data-status={j.status} data-recipient={j.recordId} style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 11, color: C.text }}>
                    <span style={{ flex: 1, minWidth: 0 }}>
                      <strong>{j.label}</strong> <span style={{ color: j.status === 'failed' ? '#fca5a5' : C.muted2 }}>{STATUS_LABEL[j.status]}{j.error ? `: ${j.error}` : ''}{j.progress ? ` · ${j.progress}` : ''}</span>
                      {j.result && <div style={hintStyle}>{j.result.output.durationSec}s · {(j.result.bytes / 1048576).toFixed(2)} MB · {j.result.output.videoCodec}/{j.result.output.audioCodec}{j.result.speechCacheHit ? ' · speech from cache' : ''}</div>}
                      {j.result?.translation && <div data-testid="batchvid-job-translation" style={hintStyle}>Translated {j.result.translation.from} to {j.result.translation.to} on this device ({j.result.translation.engines.join(' + ') || 'translator'}) · {j.result.translation.onScreenTranslated} on-screen text{j.result.translation.onScreenTranslated === 1 ? '' : 's'} · voice {j.result.voice}{j.result.translation.warnings.length ? ` · ${j.result.translation.warnings[0]}` : ''}</div>}
                      {j.result?.qa && (
                        <details data-testid="batchvid-job-qa" data-ok={j.result.qa.ok ? 'true' : 'false'} style={{ ...hintStyle, color: j.result.qa.ok ? C.muted2 : '#fca5a5' }}>
                          <summary style={{ cursor: 'pointer' }}>Quality check: {j.result.qa.ok ? 'no failure' : 'something to fix'} · {j.result.qa.summary.pass} passed{j.result.qa.summary.fail ? ` · ${j.result.qa.summary.fail} to fix` : ''}{j.result.qa.summary.warn ? ` · ${j.result.qa.summary.warn} to look at` : ''}{j.result.qa.summary.review ? ` · ${j.result.qa.summary.review} to listen to` : ''}{j.result.qa.summary.notChecked ? ` · ${j.result.qa.summary.notChecked} not checked` : ''}</summary>
                          <ul style={{ margin: '3px 0 0', paddingLeft: 16 }}>{j.result.qa.checks.filter((c) => c.status !== 'pass').map((c) => <li key={c.id} data-testid={`batchvid-qa-${c.id}`} data-status={c.status}><strong>{c.label}.</strong> {c.detail}{c.fix ? ` ${c.fix}` : ''}</li>)}</ul>
                        </details>
                      )}
                    </span>
                    {j.status === 'done' && <button type="button" data-testid="batchvid-save" onClick={() => void downloadOne(j)} style={{ ...secondaryButtonStyle, minHeight: 22, fontSize: 10, padding: '0 8px' }}>Download MP4</button>}
                  </li>
                ))}
              </ul>
            </>
          )}
          {note && <div data-testid="batchvid-note" style={hintStyle}>{note}</div>}
          {error && <div role="alert" data-testid="batchvid-error" style={{ color: '#fca5a5', fontSize: 11 }}>{error}</div>}
          <p style={{ ...hintStyle, margin: 0 }}>Each recipient gets their own speech and their own MP4, made in this browser (no credits). Finished videos are kept here, so after a reload only the unfinished ones are made. Keep this tab open and visible while it runs. Pictures follow the design you approved; text and speech follow each recipient.</p>
        </div>
      )}
    </div>
  )
}

export { templateSignature }
