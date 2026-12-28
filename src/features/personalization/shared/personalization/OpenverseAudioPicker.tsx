/**
 * Openverse audio picker (music, sound effects, ambient). Searches through our own /api/openverse/picker proxy (commercial-use
 * licences only) and plays previews with an HTMLAudioElement. Import copies the file and hands back the provenance.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { searchOpenverse, usableInOutput, type OpenverseItem } from './openverseMedia'
import { provenanceFromOpenverse, usageVerdict, type AssetProvenance } from './assetProvenance'
import {
  AUDIO_CATEGORIES, AUDIO_LENGTHS, audioSearchParams, decodeWaveform, filterAudio, formatClock, loadFavorites, placeholderBars,
  toggleFavorite, type AudioCategory, type AudioLength,
} from './audioPickerModel'

export interface AudioImport {
  file: File
  item: OpenverseItem
  provenance: AssetProvenance
}

interface Props {
  onClose: () => void
  /** Called with a copied audio file and its provenance. Reject (throw) to show the message in the picker. */
  onImport: (result: AudioImport) => void | Promise<void>
  /** The workflow edits the audio (trim, fade, mix): no-derivatives tracks are refused. Default true. */
  willEdit?: boolean
  /** Unattended/bulk use: only CC0 / public-domain tracks are importable. */
  automated?: boolean
  /** Seconds. Hides tracks longer than this. */
  maxSeconds?: number
}

const box: CSSProperties = { background: '#0c1118', color: '#fff', border: '1px solid rgba(255,255,255,.1)', borderRadius: 14, padding: 14, width: 'min(560px, 94vw)', maxHeight: '86vh', overflow: 'auto', fontSize: 12 }
const btn = (on = false): CSSProperties => ({ minHeight: 28, padding: '0 10px', borderRadius: 8, fontSize: 11, fontWeight: 800, border: `1px solid ${on ? '#d9ff00' : 'rgba(255,255,255,.2)'}`, background: on ? 'rgba(217,255,0,.16)' : 'transparent', color: '#fff', cursor: 'pointer' })

function Waveform({ bars, real, progress, onSeek, label }: { bars: number[]; real: boolean; progress: number; onSeek: (frac: number) => void; label: string }) {
  return (
    <div>
      <div role="img" aria-label={label} data-testid="oa-wave" data-real={real ? 'true' : 'false'} onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); if (r.width > 0) onSeek(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width))) }}
        style={{ display: 'flex', alignItems: 'center', gap: 1, height: 36, cursor: 'pointer' }}>
        {bars.map((b, i) => <span key={i} style={{ flex: 1, height: `${Math.max(8, b * 100)}%`, borderRadius: 1, background: i / bars.length <= progress ? '#d9ff00' : 'rgba(255,255,255,.3)', opacity: real ? 1 : 0.6 }} />)}
      </div>
      {!real && <div style={{ fontSize: 9, color: 'rgba(255,255,255,.5)' }}>Preview shape only, not the actual audio.</div>}
    </div>
  )
}

export function OpenverseAudioPicker({ onClose, onImport, willEdit = true, automated = false, maxSeconds }: Props) {
  const [category, setCategory] = useState<AudioCategory>('music')
  const [length, setLength] = useState<AudioLength>('any')
  const [editableOnly, setEditableOnly] = useState(false)
  const [draft, setDraft] = useState('')
  const [submitted, setSubmitted] = useState('')
  const [items, setItems] = useState<OpenverseItem[]>([])
  const [page, setPage] = useState(1)
  const [more, setMore] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [cooldownUntil, setCooldownUntil] = useState(0)
  const [now, setNow] = useState(() => Date.now())
  const [favorites, setFavorites] = useState<OpenverseItem[]>(() => loadFavorites())
  const [showFavs, setShowFavs] = useState(false)
  const [activeId, setActiveId] = useState<string | null>(null)
  const [playing, setPlaying] = useState(false)
  const [time, setTime] = useState({ cur: 0, dur: 0 })
  const [waves, setWaves] = useState<Record<string, { bars: number[]; real: boolean }>>({})
  const [busyId, setBusyId] = useState<string | null>(null)
  const [importError, setImportError] = useState<string | null>(null)
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const cooldownRef = useRef(0)
  const abortRef = useRef<AbortController | null>(null)
  const seq = useRef(0)

  const remaining = Math.max(0, Math.ceil((cooldownUntil - now) / 1000))
  const limited = remaining > 0
  useEffect(() => {
    if (!limited) return
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [limited])

  // One audio element for the whole picker; it is torn down with it so nothing keeps playing after close.
  useEffect(() => {
    const a = new Audio()
    a.preload = 'none'
    audioRef.current = a
    const onTime = () => setTime({ cur: a.currentTime || 0, dur: Number.isFinite(a.duration) ? a.duration : 0 })
    const onEnd = () => setPlaying(false)
    a.addEventListener('timeupdate', onTime); a.addEventListener('loadedmetadata', onTime); a.addEventListener('ended', onEnd)
    a.addEventListener('pause', () => setPlaying(false)); a.addEventListener('play', () => setPlaying(true))
    a.addEventListener('error', () => { setPlaying(false); setImportError('This preview could not be played. Try another result.') })
    return () => { a.pause(); a.removeAttribute('src'); audioRef.current = null; abortRef.current?.abort() }
  }, [])

  const run = useCallback(async (q: string, pageNo: number, append: boolean) => {
    if (Date.now() < cooldownRef.current) return // rate-limited: do not call again until the wait is over
    abortRef.current?.abort()
    const ac = new AbortController(); abortRef.current = ac
    const mine = ++seq.current
    setLoading(true); setError(null)
    const { q: query, params } = audioSearchParams(category, length, editableOnly, q)
    try {
      const r = await searchOpenverse('audio', query, { page: pageNo, params, signal: ac.signal })
      if (mine !== seq.current) return
      if (r.ok) {
        const next = filterAudio(r.items, { commercialOnly: true, maxSeconds })
        setItems((prev) => (append ? [...prev, ...next.filter((n) => !prev.some((p) => p.id === n.id))] : next))
        setPage(pageNo); setMore(r.hasMore)
      } else {
        if (r.rateLimited) {
          const until = Date.now() + (r.retryAfterSec ?? 60) * 1000
          cooldownRef.current = until; setCooldownUntil(until); setNow(Date.now())
        }
        setError(r.error)
      }
    } catch (e) {
      if ((e as Error)?.name !== 'AbortError') setError('Could not reach Openverse')
    } finally {
      if (mine === seq.current) setLoading(false)
    }
  }, [category, length, editableOnly, maxSeconds])

  const submit = () => { const q = draft.trim(); setShowFavs(false); setSubmitted(q); setItems([]); if (q || category === 'ambient') void run(q, 1, false) }

  const shown = useMemo(() => (showFavs ? favorites : items), [showFavs, favorites, items])

  const select = (it: OpenverseItem) => {
    const a = audioRef.current
    if (!a) return
    if (activeId === it.id) { if (a.paused) void a.play?.()?.catch?.(() => {}); else a.pause(); return }
    setActiveId(it.id); setTime({ cur: 0, dur: it.duration ?? 0 }); setImportError(null)
    a.src = it.src
    void a.play?.()?.catch?.(() => { setPlaying(false) })
    if (!waves[it.id]) {
      setWaves((w) => ({ ...w, [it.id]: { bars: placeholderBars(it.id), real: false } }))
      void decodeWaveform(it.src).then((bars) => { if (bars) setWaves((w) => ({ ...w, [it.id]: { bars, real: true } })) })
    }
  }
  const seek = (frac: number) => {
    const a = audioRef.current; const dur = time.dur || a?.duration || 0
    if (a && dur > 0) { a.currentTime = frac * dur; setTime({ cur: a.currentTime, dur }) }
  }

  const importItem = async (it: OpenverseItem) => {
    setImportError(null)
    const verdict = usageVerdict(provenanceFromOpenverse(it), { willEdit, automated })
    if (!usableInOutput(it, { willEdit }) || !verdict.allowed) { setImportError(verdict.reason ?? 'This track cannot be used here.'); return }
    setBusyId(it.id)
    try {
      let blob: Blob
      try {
        const res = await fetch(it.src, { signal: AbortSignal.timeout(60_000) })
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        blob = await res.blob()
      } catch {
        throw new Error("This track's host doesn't allow a copy to be saved, so it can't be linked into a project. Pick another result.")
      }
      const ext = (it.filetype || blob.type.split('/')[1] || 'mp3').replace(/[^a-z0-9]/gi, '').slice(0, 5) || 'mp3'
      const base = it.name.replace(/[^\w-]+/g, '-').slice(0, 60) || `openverse-${it.id}`
      const file = new File([blob], `${base}.${ext}`, { type: blob.type.startsWith('audio/') ? blob.type : `audio/${ext === 'mp3' ? 'mpeg' : ext}` })
      await onImport({ file, item: it, provenance: provenanceFromOpenverse(it) })
      audioRef.current?.pause()
      onClose()
    } catch (e) {
      setImportError(e instanceof Error ? e.message : 'Could not import this track.')
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div role="dialog" aria-label="Openverse audio" data-testid="oa-picker" style={box}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
        <strong style={{ flex: 1, fontSize: 13 }}>Openly licensed audio from Openverse</strong>
        <button type="button" style={btn(showFavs)} data-testid="oa-favs-toggle" aria-pressed={showFavs} onClick={() => setShowFavs((v) => !v)}>★ Favourites ({favorites.length})</button>
        <button type="button" style={btn()} aria-label="Close" onClick={onClose}>✕</button>
      </div>
      <div role="tablist" style={{ display: 'flex', gap: 6, marginBottom: 8 }}>
        {AUDIO_CATEGORIES.map((c) => <button key={c.id} type="button" role="tab" aria-selected={category === c.id} data-testid={`oa-cat-${c.id}`} style={btn(category === c.id)} onClick={() => { setCategory(c.id); setItems([]); setSubmitted('') }}>{c.label}</button>)}
      </div>
      <form onSubmit={(e) => { e.preventDefault(); submit() }} style={{ display: 'flex', gap: 6, marginBottom: 6 }}>
        <input aria-label="Search audio" data-testid="oa-query" value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Search, e.g. calm piano" style={{ flex: 1, minHeight: 30, borderRadius: 8, border: '1px solid rgba(255,255,255,.2)', background: '#0a0e15', color: '#fff', padding: '0 8px' }} />
        <button type="submit" data-testid="oa-search" style={btn(true)} disabled={loading || limited}>Search</button>
      </form>
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', marginBottom: 8, color: 'rgba(255,255,255,.7)' }}>
        <label>Length <select aria-label="Length" data-testid="oa-length" value={length} onChange={(e) => setLength(e.target.value as AudioLength)} style={{ background: '#0a0e15', color: '#fff', borderRadius: 6 }}>
          {AUDIO_LENGTHS.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
        </select></label>
        <label title="Commercial use is always required here"><input type="checkbox" checked disabled readOnly data-testid="oa-commercial" /> Commercial use only</label>
        <label><input type="checkbox" checked={editableOnly} data-testid="oa-editable" onChange={(e) => setEditableOnly(e.target.checked)} /> Allows edits (no-derivatives excluded)</label>
      </div>
      {limited && <div role="status" data-testid="oa-ratelimit" style={{ padding: 8, borderRadius: 8, background: 'rgba(255,180,0,.15)', marginBottom: 8 }}>Openverse is busy. Searching is paused for {remaining}s to stay within its limits; nothing is lost.</div>}
      {error && !limited && <div role="alert" data-testid="oa-error" style={{ color: '#ff9a9a', marginBottom: 8 }}>{error}</div>}
      {importError && <div role="alert" data-testid="oa-import-error" style={{ color: '#ff9a9a', marginBottom: 8 }}>{importError}</div>}
      {loading && <div data-testid="oa-loading">Searching…</div>}
      {!loading && !error && shown.length === 0 && <div style={{ color: 'rgba(255,255,255,.5)' }}>{showFavs ? 'No favourites yet. Tap the star on a track.' : submitted ? 'No tracks found for this search.' : 'Search for music, sound effects or ambient sound.'}</div>}
      <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 6 }}>
        {shown.map((it) => {
          const active = activeId === it.id
          const wave = waves[it.id] ?? { bars: placeholderBars(it.id), real: false }
          const prov = provenanceFromOpenverse(it)
          const verdict = usageVerdict(prov, { willEdit, automated })
          const fav = favorites.some((f) => f.id === it.id)
          const dur = active && time.dur ? time.dur : it.duration ?? 0
          return (
            <li key={it.id} data-testid="oa-item" style={{ border: '1px solid rgba(255,255,255,.1)', borderRadius: 10, padding: 8, background: active ? 'rgba(255,255,255,.05)' : 'transparent' }}>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <button type="button" style={btn(active && playing)} data-testid="oa-play" aria-label={active && playing ? `Pause ${it.name}` : `Play ${it.name}`} onClick={() => select(it)}>{active && playing ? '❚❚' : '▶'}</button>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 800, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{it.name}</div>
                  <div style={{ fontSize: 10, color: 'rgba(255,255,255,.6)' }}>{it.credit} · {it.license.toUpperCase()} · {it.provider} · {dur ? formatClock(dur) : '--:--'}</div>
                </div>
                <button type="button" style={btn(fav)} data-testid="oa-fav" aria-pressed={fav} aria-label={fav ? `Remove ${it.name} from favourites` : `Favourite ${it.name}`} onClick={() => setFavorites((f) => toggleFavorite(f, it))}>{fav ? '★' : '☆'}</button>
                <button type="button" style={btn(true)} data-testid="oa-import" disabled={!verdict.allowed || busyId !== null} title={verdict.reason} onClick={() => void importItem(it)}>{busyId === it.id ? 'Importing…' : 'Use'}</button>
              </div>
              {!verdict.allowed && <div style={{ fontSize: 10, color: '#ffb36b', marginTop: 4 }}>{verdict.reason}</div>}
              {verdict.allowed && verdict.warnings.filter((w) => /Share-alike/.test(w)).map((w) => <div key={w} data-testid="oa-sa" style={{ fontSize: 10, color: '#ffd37a', marginTop: 4 }}>{w}</div>)}
              {active && (
                <div style={{ marginTop: 6 }}>
                  <Waveform bars={wave.bars} real={wave.real} progress={dur > 0 ? time.cur / dur : 0} onSeek={seek} label={wave.real ? `Waveform of ${it.name}` : `Placeholder shape for ${it.name}`} />
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                    <span data-testid="oa-time" style={{ fontVariantNumeric: 'tabular-nums' }}>{formatClock(time.cur)} / {formatClock(dur)}</span>
                    <input type="range" aria-label="Seek" data-testid="oa-seek" min={0} max={1000} value={dur > 0 ? Math.round((time.cur / dur) * 1000) : 0} onChange={(e) => seek(Number(e.target.value) / 1000)} style={{ flex: 1 }} />
                  </div>
                </div>
              )}
            </li>
          )
        })}
      </ul>
      {!showFavs && more && !loading && <button type="button" data-testid="oa-more" style={{ ...btn(), marginTop: 8 }} disabled={limited} onClick={() => void run(submitted, page + 1, true)}>Load more</button>}
      <div style={{ fontSize: 10, color: 'rgba(255,255,255,.5)', marginTop: 8 }}>Only commercial-use licences are shown. The credit is saved with the project when the licence requires one.</div>
    </div>
  )
}
