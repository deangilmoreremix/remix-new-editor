/**
 * Practice view: draws the visitor's details onto THIS demo clip with the personalization modal's own
 * preview engine (the same composition the free export renders), over the card's video frame.
 * Loaded lazily the first time a visitor asks for it, so the landing page does not carry Remotion.
 */
import React, { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { CAPTION_MODEL_SIZE, VOICE_MODEL_SIZE, makeCaptionCues, makeVoiceTrack, voiceScript } from './soundExtras.js'
import { validateAudioFile } from '../shared/personalization/guided/audioTrack'
import { createRoot } from 'react-dom/client'
import { createPortal } from 'react-dom'
import { BeforeAfterPreview } from '../shared/personalization/preview/BeforeAfterPreview'
import { PREVIEW_LAYOUTS, PREVIEW_ANIMATIONS } from '../shared/personalization/preview/presets'
import { LOOK_PRESETS } from '../shared/personalization/preview/effects'
import { PREVIEW_ASPECT_RATIOS } from '../shared/personalization/preview/types'
import { buildPracticeInput, MAX_PRACTICE_SECONDS } from './practiceInput.js'
import { STYLE_KINDS, EMPTY_STYLE, REEL_RECIPES, designChoices, styleFromRecipe, IMAGE_STYLE_CHOICES, CAPTION_CHOICES } from './reelStyle.js'
import { maxOutputSeconds } from '../shared/personalization/preview/videoTiming'
import { readClipMetadata } from '../shared/personalization/preview/fitSettingsToClip'
import { assetForFrame } from '../../../components/demos/personalizeHandoff.js'

const live = new WeakMap() // frame -> { root, host }
const pending = new WeakSet() // frames whose studio is still opening (metadata is awaited)

const segBtn = (on) => ({
  padding: '4px 10px', border: '1px solid rgba(217,255,0,.5)', cursor: 'pointer', font: '600 11px system-ui',
  background: on ? '#d9ff00' : 'rgba(13,13,16,.9)', color: on ? '#05070b' : '#fff',
})
const chip = (on) => ({ ...segBtn(on), borderRadius: 999, padding: '5px 11px', marginRight: 6, marginBottom: 6 })
const label = { font: '700 11px system-ui', letterSpacing: '.06em', textTransform: 'uppercase', color: 'rgba(255,255,255,.6)', margin: '14px 0 6px' }

function Chips({ items, value, onPick, name }) {
  return (
    <div role="group" aria-label={name} style={{ display: 'flex', flexWrap: 'wrap' }}>
      {items.map((it) => (
        <button key={it.id} type="button" aria-pressed={value === it.id} onClick={() => onPick(it.id)} style={chip(value === it.id)}>{it.label}</button>
      ))}
    </div>
  )
}

const LAYOUT_ITEMS = PREVIEW_LAYOUTS.map((l) => ({ id: l.id, label: l.name }))
const LOOK_ITEMS = [{ id: 'none', label: 'Original' }, ...LOOK_PRESETS.map((l) => ({ id: l.id, label: l.label }))]
const SHAPE_ITEMS = PREVIEW_ASPECT_RATIOS.map((a) => ({ id: a, label: a }))

/** Free in-browser render of exactly what the visitor sees, then a normal file download. */
function MakeTab({ inputProps, clipTitle, onFullEditor }) {
  const seconds = inputProps.settings.durationInFrames / (inputProps.settings.fps || 30)
  const [status, setStatus] = useState({ phase: 'idle', pct: 0, message: '' })
  const abortRef = useRef(null)
  // Leaving the Make tab (or closing the studio) stops a render in progress instead of letting it download later.
  useEffect(() => () => abortRef.current?.abort(), [])
  const run = async () => {
    const ctl = new AbortController()
    abortRef.current = ctl
    setStatus({ phase: 'working', pct: 0, message: '' })
    try {
      const m = await import('../shared/personalization/webExport')
      const result = await m.exportPersonalizedVideo({ inputProps, signal: ctl.signal, onProgress: (p) => setStatus((s) => ({ ...s, pct: Math.round((p || 0) * 100) })) })
      if (!result.ok) {
        setStatus({ phase: result.reason === 'cancelled' ? 'idle' : 'error', pct: 0, message: result.reason === 'cancelled' ? '' : result.error })
        return
      }
      const base = (clipTitle || 'demo').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'demo'
      m.downloadWebExportBlob(result.blob, `my-${base}.${result.extension || 'mp4'}`)
      setStatus({ phase: 'done', pct: 100, message: result.warning || '' })
    } catch (e) {
      if (e?.name === 'AbortError' || ctl.signal.aborted) return
      setStatus({ phase: 'error', pct: 0, message: 'Could not render in this browser. Try Chrome or Edge on desktop.' })
    }
  }
  const working = status.phase === 'working'
  return (
    <div>
      <p style={{ margin: '0 0 10px', color: 'rgba(255,255,255,.75)', font: '13px/1.45 system-ui' }}>
        Your video is {seconds.toFixed(1)}s. Renders in your browser. Free, no account, nothing is uploaded.
      </p>
      <button type="button" disabled={working} onClick={run} style={{ ...segBtn(true), borderRadius: 10, padding: '10px 16px', width: '100%', opacity: working ? 0.7 : 1 }}>
        {working ? `Rendering ${status.pct}%` : 'Download my video'}
      </button>
      {working && <button type="button" onClick={() => abortRef.current?.abort()} style={{ ...segBtn(false), borderRadius: 10, padding: '8px 16px', width: '100%', marginTop: 8 }}>Cancel</button>}
      <div role="status" style={{ marginTop: 8, font: '12px/1.4 system-ui', color: status.phase === 'error' ? '#ff9a9a' : 'rgba(255,255,255,.7)' }}>
        {status.phase === 'done' ? `Saved. ${status.message}` : status.message}
      </div>
      <button type="button" onClick={onFullEditor} style={{ ...segBtn(false), borderRadius: 10, padding: '8px 16px', width: '100%', marginTop: 12 }}>Open the full editor with my details</button>
      <div style={{ marginTop: 6, color: 'rgba(255,255,255,.6)', font: '11px/1.4 system-ui' }}>The full editor starts from your name, company, offer and brand. Download here first to keep this version's edits.</div>
    </div>
  )
}

const RATE_ITEMS = [0.5, 1, 1.5, 2].map((r) => ({ id: r, label: `${r}x` }))

/** Trim, length and speed of the demo clip. Needs the clip's real length. */
function EditTab({ clip, opts, set }) {
  const dur = clip.duration || 0
  if (!(dur > 0)) return <p style={{ color: 'rgba(255,255,255,.7)' }}>This clip's length could not be read, so trimming is unavailable.</p>
  const rate = opts.rate || 1
  const start = Math.min(opts.trimStart || 0, Math.max(0, dur - 0.5))
  const cap = Math.min(MAX_PRACTICE_SECONDS, maxOutputSeconds(dur, start, rate))
  const length = Math.min(cap, opts.length ?? cap)
  const fmt = (n) => `${n.toFixed(1)}s`
  return (
    <div>
      <div style={label}>Start at: {fmt(start)}</div>
      <input aria-label="Start at" type="range" min="0" max={Math.max(0, dur - 0.5)} step="0.1" value={start} onChange={(e) => set({ trimStart: Number(e.target.value), length: null })} style={{ width: '100%' }} />
      <div style={label}>Length: {fmt(length)} (max {fmt(cap)})</div>
      <input aria-label="Length" type="range" min="0.5" max={Math.max(0.5, cap)} step="0.1" value={length} onChange={(e) => set({ length: Number(e.target.value) })} style={{ width: '100%' }} />
      <div style={label}>Speed</div>
      <Chips name="Speed" items={RATE_ITEMS} value={rate} onPick={(id) => set({ rate: id, length: null })} />
      <button type="button" onClick={() => set({ trimStart: 0, length: null, rate: 1 })} style={{ ...segBtn(false), borderRadius: 999, marginTop: 8 }}>Reset</button>
    </div>
  )
}


const NONE = { id: null, label: 'None' }
const reelName = (id) => id.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())

/** One picker per feature kind the before/after reels showcase, plus photo style and captions. */
function ScenesTab({ opts, set, photoUrl, onPhoto }) {
  const kinds = useMemo(() => STYLE_KINDS.map((k) => ({ ...k, items: [NONE, ...designChoices(k.key)] })), [])
  const setStyle = (key, id) => set({ style: { ...opts.style, [key]: id } })
  const fileRef = useRef(null)
  const surprise = () => {
    const pick = (list) => list[Math.floor(Math.random() * list.length)]
    const next = { ...opts.style }
    for (const k of kinds) next[k.key] = pick(k.items.slice(1)).id
    next.image = pick(IMAGE_STYLE_CHOICES).id
    next.captions = pick(CAPTION_CHOICES).id
    set({ style: next })
  }
  const fromReel = (id) => {
    const rec = REEL_RECIPES.find((r) => r.id === id)
    if (!rec) return
    const { style, look } = styleFromRecipe(rec)
    set({ style, look })
  }
  return (
    <div>
      <div style={label}>Start from a reel</div>
      <select aria-label="Start from a reel" defaultValue="" onChange={(e) => fromReel(e.target.value)}
        style={{ width: '100%', padding: '8px 10px', borderRadius: 8, background: 'rgba(255,255,255,.06)', color: '#fff', border: '1px solid rgba(255,255,255,.25)', font: '13px system-ui' }}>
        <option value="" disabled>Pick a finished reel to copy its look</option>
        {REEL_RECIPES.map((r) => <option key={r.id} value={r.id} style={{ color: '#000' }}>{reelName(r.id)}</option>)}
      </select>
      <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
        <button type="button" onClick={surprise} style={{ ...segBtn(false), borderRadius: 999 }}>Surprise me</button>
        <button type="button" onClick={() => set({ style: { ...EMPTY_STYLE } })} style={{ ...segBtn(false), borderRadius: 999 }}>Clear all</button>
      </div>
      {kinds.map((k) => (
        <div key={k.key}>
          <div style={label}>{k.label}</div>
          <Chips name={k.label} items={k.items} value={opts.style[k.key] ?? null} onPick={(id) => setStyle(k.key, id)} />
        </div>
      ))}
      <div style={label}>Business photo style</div>
      <Chips name="Business photo style" items={[NONE, ...IMAGE_STYLE_CHOICES]} value={opts.style.image ?? null} onPick={(id) => setStyle('image', id)} />
      <button type="button" onClick={() => fileRef.current?.click()} style={{ ...segBtn(false), borderRadius: 999, marginTop: 4 }}>{photoUrl ? 'Change my photo' : 'Add my photo'}</button>
      <input ref={fileRef} type="file" accept="image/*" aria-label="Business photo" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) onPhoto(URL.createObjectURL(f)) }} />
      {opts.style.image && !photoUrl && <div style={{ marginTop: 6, font: '12px system-ui', color: 'rgba(255,255,255,.65)' }}>Add a photo to see this style.</div>}
      <div style={label}>Captions</div>
      <Chips name="Captions" items={[NONE, ...CAPTION_CHOICES]} value={opts.style.captions ?? null} onPick={(id) => setStyle('captions', id)} />
    </div>
  )
}

/** Sound: the visitor's own music (stays in their browser), volume, muting the demo's sound, and a speech preview. */
function SoundTab({ opts, set, clip, state }) {
  const fileRef = useRef(null)
  const [error, setError] = useState('')
  const [speaking, setSpeaking] = useState(false)
  const [capBusy, setCapBusy] = useState(false)
  const [capNote, setCapNote] = useState('')
  const [voiceStage, setVoiceStage] = useState('idle')
  const [voiceNote, setVoiceNote] = useState('')
  const inputs = state?.inputs || {}
  const script = voiceScript({ firstName: inputs.firstName, company: inputs.company, offer: inputs.painPoint, headline: opts.headline })
  // Leaving the Sound tab (or closing the studio) stops the transcription instead of leaving it running unseen.
  const capCtl = useRef(null)
  useEffect(() => () => { capCtl.current?.abort(); capCtl.current = null }, [])
  const makeCaptions = async () => {
    if (capCtl.current) return
    const ctl = new AbortController()
    capCtl.current = ctl
    setCapBusy(true); setCapNote('')
    try {
      const words = await makeCaptionCues(clip.videoUrl, { signal: ctl.signal })
      if (ctl.signal.aborted) return
      set({ captionWords: words })
      setCapNote(words.length ? `${words.length} words found in the demo.` : 'No speech was found in this demo, so there are no captions.')
    } catch (e) {
      setCapNote(e?.name === 'AbortError' ? 'Cancelled. Nothing was downloaded.' : `Could not make captions: ${e?.message || 'unknown error'}`)
    } finally { if (capCtl.current === ctl) capCtl.current = null; if (!ctl.signal.aborted) setCapBusy(false) }
  }
  // The local voice engine cannot be interrupted, so a run that outlives its tab (or is replaced) is discarded and its audio released.
  const voiceRun = useRef(0)
  const voiceBusy = useRef(false)
  useEffect(() => () => { voiceRun.current += 1 }, [])
  const makeVoice = async () => {
    if (voiceBusy.current) return
    voiceBusy.current = true
    const mine = ++voiceRun.current
    setVoiceStage('working'); setVoiceNote('')
    try {
      const v = await makeVoiceTrack(script, { onProgress: (m) => { if (voiceRun.current === mine) setVoiceNote(typeof m === 'string' ? m : '') } })
      if (voiceRun.current !== mine) { URL.revokeObjectURL(v.url); return }
      if (opts.voice?.url) URL.revokeObjectURL(opts.voice.url)
      set({ voice: { url: v.url, seconds: v.seconds } })
      setVoiceNote(`Voice ready (${v.seconds.toFixed(1)}s).`)
    } catch (e) {
      if (voiceRun.current === mine) setVoiceNote(`Could not make the voice: ${e?.message || 'unknown error'}`)
    } finally {
      voiceBusy.current = false
      if (voiceRun.current === mine) setVoiceStage('idle')
    }
  }
  const canSpeak = typeof window !== 'undefined' && 'speechSynthesis' in window
  const line = opts.headline || ''
  useEffect(() => () => { try { window.speechSynthesis?.cancel() } catch { /* ignore */ } }, [])
  const pick = (e) => {
    const f = e.target.files?.[0]
    e.target.value = ''
    if (!f) return
    const problem = validateAudioFile(f)
    if (problem) { setError(problem); return }
    setError('')
    if (opts.music?.url) URL.revokeObjectURL(opts.music.url)
    set({ music: { url: URL.createObjectURL(f), name: f.name, volume: opts.music?.volume ?? 0.5 } })
  }
  const clear = () => { if (opts.music?.url) URL.revokeObjectURL(opts.music.url); set({ music: null }) }
  const speak = () => {
    try {
      window.speechSynthesis.cancel()
      const u = new SpeechSynthesisUtterance(line || 'Welcome. This is your personalized video.')
      u.onend = () => setSpeaking(false)
      u.onerror = () => setSpeaking(false)
      setSpeaking(true)
      window.speechSynthesis.speak(u)
    } catch { setSpeaking(false) }
  }
  return (
    <div>
      <div style={label}>Your music</div>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        <button type="button" onClick={() => fileRef.current?.click()} style={{ ...segBtn(false), borderRadius: 999 }}>{opts.music ? 'Change music' : 'Add music'}</button>
        {opts.music && <button type="button" onClick={clear} style={{ ...segBtn(false), borderRadius: 999 }}>Remove</button>}
      </div>
      <input ref={fileRef} type="file" accept="audio/*,.mp3,.m4a,.wav,.ogg,.aac" aria-label="Music file" hidden onChange={pick} />
      <div style={{ marginTop: 6, font: '12px system-ui', color: 'rgba(255,255,255,.65)' }}>MP3, M4A, WAV, OGG or AAC up to 25 MB. It stays in your browser and is never uploaded.</div>
      {error && <div role="alert" style={{ marginTop: 6, font: '12px system-ui', color: '#fca5a5' }}>{error}</div>}
      {opts.music && (
        <div>
          <div style={{ ...label }}>{opts.music.name} · volume</div>
          <input aria-label="Music volume" type="range" min="0" max="1" step="0.05" value={opts.music.volume} onChange={(e) => set({ music: { ...opts.music, volume: Number(e.target.value) } })} style={{ width: '100%' }} />
        </div>
      )}
      <label style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 12 }}>
        <input type="checkbox" checked={!!opts.videoMuted} onChange={(e) => set({ videoMuted: e.target.checked })} /> Mute the demo&apos;s own sound
      </label>
      {canSpeak && (
        <div>
          <div style={label}>Hear it</div>
          <button type="button" onClick={speak} disabled={speaking} style={{ ...segBtn(false), borderRadius: 999 }}>{speaking ? 'Speaking...' : 'Hear my headline'}</button>
          <div style={{ marginTop: 6, font: '12px system-ui', color: 'rgba(255,255,255,.65)' }}>Preview only, with your browser&apos;s voice. It is not added to the downloaded video.</div>
        </div>
      )}

      <div style={label}>Captions from the demo&apos;s speech</div>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        <button type="button" disabled={capBusy} onClick={makeCaptions} style={{ ...segBtn(false), borderRadius: 999 }}>{capBusy ? 'Working...' : opts.captionWords?.length ? 'Make them again' : `Make captions (one-time ${CAPTION_MODEL_SIZE} download)`}</button>
        {opts.captionWords?.length > 0 && <button type="button" onClick={() => set({ captionWords: null })} style={{ ...segBtn(false), borderRadius: 999 }}>Remove</button>}
      </div>
      <div style={{ marginTop: 6, font: '12px system-ui', color: 'rgba(255,255,255,.65)' }}>Runs on your computer. You are asked before anything downloads, and it is saved for next time.</div>
      {capNote && <div role="status" style={{ marginTop: 6, font: '12px system-ui', color: 'rgba(255,255,255,.85)' }}>{capNote}</div>}

      <div style={label}>Natural voice-over</div>
      {voiceStage === 'consent' ? (
        <div role="group" aria-label="Voice download" style={{ padding: 10, borderRadius: 8, border: '1px solid rgba(255,255,255,.25)', font: '12px system-ui' }}>
          <div>This downloads a voice model (about {VOICE_MODEL_SIZE}) from huggingface.co once, then it runs on your computer and is saved for next time. Nothing you type is sent anywhere.</div>
          <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
            <button type="button" onClick={makeVoice} style={{ ...segBtn(true), borderRadius: 999 }}>Download and use</button>
            <button type="button" onClick={() => setVoiceStage('idle')} style={{ ...segBtn(false), borderRadius: 999 }}>Cancel</button>
          </div>
        </div>
      ) : (
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <button type="button" disabled={voiceStage === 'working' || !script} onClick={() => setVoiceStage('consent')} style={{ ...segBtn(false), borderRadius: 999 }}>
            {voiceStage === 'working' ? 'Making the voice...' : opts.voice ? 'Make it again' : `Add a voice (one-time ${VOICE_MODEL_SIZE} download)`}
          </button>
          {opts.voice && <button type="button" onClick={() => set({ voice: null })} style={{ ...segBtn(false), borderRadius: 999 }}>Remove</button>}
        </div>
      )}
      <div style={{ marginTop: 6, font: '12px system-ui', color: 'rgba(255,255,255,.65)' }}>{script ? `It will say: “${script}”` : 'Type your name, business or offer in the sidebar first.'}</div>
      {voiceNote && <div role="status" style={{ marginTop: 6, font: '12px system-ui', color: voiceNote.startsWith('Could not') ? '#fca5a5' : 'rgba(255,255,255,.85)' }}>{voiceNote}</div>}
    </div>
  )
}

function PracticeOverlay({ clip, store, onClose, onFullEditor }) {
  const state = useSyncExternalStore(store.subscribe, store.get, store.get)
  const [photoUrl, setPhotoUrl] = useState('')
  // The card is too small for the advanced viewer's chrome, so the practice view opens the full-size studio.
  const studio = true
  const [tab, setTab] = useState('style')
  const [opts, setOpts] = useState({ layout: 'business-introduction', look: 'none', aspect: null, shade: 0.18, animation: null, headline: '', showEndCard: true, trimStart: 0, length: null, rate: 1, music: null, videoMuted: false, voice: null, captionWords: null, style: { ...EMPTY_STYLE } })
  const set = (patch) => setOpts((o) => ({ ...o, ...patch }))
  // Object URLs outlive the React root, so the studio releases the music, voice and photo it created when it closes.
  const owned = useRef({})
  useEffect(() => { owned.current = { music: opts.music?.url, voice: opts.voice?.url, photo: photoUrl } })
  useEffect(() => () => { for (const u of Object.values(owned.current)) if (u) URL.revokeObjectURL(u) }, [])
  const choosePhoto = (url) => { setPhotoUrl((old) => { if (old) URL.revokeObjectURL(old); return url }) }
  const after = useMemo(() => buildPracticeInput(clip, state, { ...opts, photoUrl }), [clip, state.inputs, state.brand, state.website, opts, photoUrl])
  const inputProps = after
  const dialogRef = useRef(null)
  // Focus moves into the dialog on open, Tab stays inside it, and focus returns to the opener on close.
  useEffect(() => {
    const opener = document.activeElement
    const root = dialogRef.current
    if (root) { const first = root.querySelector('button, input, [tabindex]:not([tabindex="-1"])'); (first || root).focus?.() }
    const onKey = (e) => {
      if (e.key === 'Escape') { onClose(); return }
      if (e.key !== 'Tab' || !root) return
      const items = [...root.querySelectorAll('button:not([disabled]), input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])')].filter((n) => n.offsetParent !== null || n === document.activeElement)
      if (!items.length) { e.preventDefault(); root.focus?.(); return }
      const firstEl = items[0]; const lastEl = items[items.length - 1]
      if (!root.contains(document.activeElement)) { e.preventDefault(); firstEl.focus(); return }
      if (e.shiftKey && document.activeElement === firstEl) { e.preventDefault(); lastEl.focus() }
      else if (!e.shiftKey && document.activeElement === lastEl) { e.preventDefault(); firstEl.focus() }
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      if (opener && opener.isConnected && typeof opener.focus === 'function') opener.focus()
    }
  }, [onClose])
  // The studio is a large view over the page; the card itself is too small to edit in.
  const rootStyle = studio
    ? { position: 'fixed', inset: 0, zIndex: 2147483000, background: 'rgba(3,5,8,.96)', display: 'flex', flexWrap: 'wrap', gap: 16, padding: 16, overflow: 'auto', alignItems: 'flex-start', justifyContent: 'center' }
    : { position: 'absolute', inset: 0, background: '#05070b' }
  const stageStyle = studio
    ? { position: 'relative', flex: '1 1 560px', maxWidth: 'min(960px, 100%)', paddingTop: 34 }
    : { position: 'absolute', inset: 0 }
  // A transformed card traps `position: fixed`, so the studio is drawn on the page body, not inside the card.
  const wrap = (node) => (studio ? createPortal(node, document.body) : node)
  return wrap(
    <div ref={dialogRef} tabIndex={-1} style={{ ...rootStyle, outline: 'none' }} role={studio ? 'dialog' : undefined} aria-modal={studio ? 'true' : undefined} aria-label={studio ? 'Practice studio' : undefined}>
      <div style={stageStyle}>
        {/* The modal's own Before/After viewer: Compare (synced split) or Switch, no provider needed. */}
        <div style={studio ? undefined : { position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '30px 6px 6px', boxSizing: 'border-box' }}>
          <div style={{ width: '100%' }}>
            <BeforeAfterPreview key={studio ? 'studio' : 'card'} inputProps={inputProps} defaultMode={typeof window !== 'undefined' && window.innerWidth < 700 ? 'toggle' : 'split'} initialSide="after" />
          </div>
        </div>
        <div style={{ position: 'absolute', top: studio ? 8 : 4, right: 8, display: 'flex', gap: 6, zIndex: 5 }}>
                    <button type="button" onClick={onClose} aria-label="Close the studio" style={{ ...segBtn(false), borderRadius: 999 }}>Close</button>
        </div>
      </div>
      {studio && (
        <div style={{ flex: '0 1 340px', minWidth: 260, color: '#fff', font: '13px system-ui' }}>
          <div role="tablist" style={{ display: 'flex', gap: 6, marginBottom: 4 }}>
            {[['style', 'Style'], ['scenes', 'Scenes and effects'], ['edit', 'Edit'], ['sound', 'Sound'], ['make', 'Make']].map(([id, name]) => (
              <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)} style={chip(tab === id)}>{name}</button>
            ))}
          </div>
          {tab === 'style' && (
            <div>
              <div style={label}>Layout</div>
              <Chips name="Layout" items={LAYOUT_ITEMS} value={opts.layout} onPick={(id) => set({ layout: id })} />
              <div style={label}>Look</div>
              <Chips name="Look" items={LOOK_ITEMS} value={opts.look} onPick={(id) => set({ look: id })} />
              <div style={label}>Shape</div>
              <Chips name="Shape" items={SHAPE_ITEMS} value={opts.aspect || (inputProps.settings.aspectRatio)} onPick={(id) => set({ aspect: id })} />
              <div style={label}>Text animation</div>
              <Chips name="Text animation" items={PREVIEW_ANIMATIONS} value={opts.animation || 'none'} onPick={(id) => set({ animation: id })} />
              <div style={label}>Headline</div>
              <input aria-label="Headline" value={opts.headline} maxLength={80} placeholder="Your headline" onChange={(e) => set({ headline: e.target.value })}
                style={{ width: '100%', boxSizing: 'border-box', padding: '8px 10px', borderRadius: 8, border: '1px solid rgba(255,255,255,.25)', background: 'rgba(255,255,255,.06)', color: '#fff', font: '13px system-ui' }} />
              <div style={label}>Shade behind text</div>
              <input aria-label="Shade behind text" type="range" min="0" max="0.7" step="0.02" value={opts.shade} onChange={(e) => set({ shade: Number(e.target.value) })} style={{ width: '100%' }} />
              <label style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 12 }}>
                <input type="checkbox" checked={opts.showEndCard} onChange={(e) => set({ showEndCard: e.target.checked })} /> Branded end card
              </label>
            </div>
          )}
          {tab === 'scenes' && <ScenesTab opts={opts} set={set} photoUrl={photoUrl} onPhoto={choosePhoto} />}
          {tab === 'edit' && <EditTab clip={clip} opts={opts} set={set} />}
          {tab === 'sound' && <SoundTab opts={opts} set={set} clip={clip} state={state} />}
          {tab === 'make' && <MakeTab inputProps={after} clipTitle={clip.title} onFullEditor={onFullEditor} />}
        </div>
      )}
    </div>,
  )
}

export function closePractice(frame) {
  const entry = live.get(frame)
  if (!entry) return
  live.delete(frame)
  clearInterval(entry.watch)
  entry.root.unmount()
  entry.host.remove()
  const video = frame.querySelector('video')
  if (video && video.dataset.pzPaused) { delete video.dataset.pzPaused; video.play?.().catch(() => {}) }
}

export async function openPractice(frame, store) {
  if (live.has(frame) || pending.has(frame)) return
  pending.add(frame)
  try {
    await openPracticeNow(frame, store)
  } finally {
    pending.delete(frame)
  }
}

async function openPracticeNow(frame, store) {
  const found = await assetForFrame(frame)
  if (!found) return
  const { asset } = found
  const video = frame.querySelector('video')
  // The clip's real length and shape come from its metadata (the card's own <video> may not be loaded yet).
  const meta = await readClipMetadata(asset.videoSrc).catch(() => null)
  const clip = {
    videoUrl: asset.videoSrc, poster: asset.posterSrc || null, title: asset.title,
    width: meta?.width || video?.videoWidth || 0, height: meta?.height || video?.videoHeight || 0,
    duration: meta?.durationSeconds || (Number.isFinite(video?.duration) ? video.duration : 0),
  }
  if (!frame.isConnected) return
  if (video && !video.paused) { video.dataset.pzPaused = '1'; video.pause() }
  const host = document.createElement('div')
  host.setAttribute('data-pz-practice', '')
  Object.assign(host.style, { position: 'absolute', inset: '0', zIndex: '40' })
  for (const ev of ['click', 'dblclick', 'pointerdown', 'mousedown', 'touchstart', 'keydown', 'keyup', 'focusin']) host.addEventListener(ev, (e) => e.stopPropagation())
  frame.appendChild(host)
  // The studio is drawn on <body>, so it would outlive its page (Back button, route change). Close it when its frame leaves the page.
  if (!frame.isConnected) { host.remove(); return }
  const root = createRoot(host)
  const watch = setInterval(() => { if (!frame.isConnected) closePractice(frame) }, 500)
  live.set(frame, { root, host, watch })
  root.render(<PracticeOverlay clip={clip} store={store} onClose={() => closePractice(frame)} onFullEditor={() => { closePractice(frame); import('../../../components/demos/personalizeHandoff.js').then((m) => m.openPreviewAndApprove(frame, store.get(), null)) }} />)
}
