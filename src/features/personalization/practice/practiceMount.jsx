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
import { trapFocus } from '../../../lib/outreach/focusTrap.js'
import { collectBlobUrls, normalizeSeededPreviewSettings } from '../shared/personalization/preview/seedSettings'
import { MAX_FIELD_LENGTH } from '../../../components/demos/personalizeLiveRecipes.js'

const live = new WeakMap() // frame -> { root, host }
const pending = new WeakSet() // frames whose studio is still opening (metadata is awaited)

// Buttons wear the internal studios' own classes (outlined, 8px corners). A selected chip or tab turns neon through aria-pressed or aria-selected.
const BTN = 'btn-secondary-modern'
const MAIN = 'btn-primary-modern'
const full = { width: '100%', justifyContent: 'center' }
const label = { font: '700 11px system-ui', letterSpacing: '.06em', textTransform: 'uppercase', color: 'rgba(255,255,255,.6)', margin: '14px 0 6px' }

function Chips({ items, value, onPick, name }) {
  return (
    <div role="group" aria-label={name} style={{ display: 'flex', flexWrap: 'wrap' }}>
      {items.map((it) => (
        <button key={it.id} type="button" aria-pressed={value === it.id} onClick={() => onPick(it.id)} className={BTN} style={{ marginRight: 6, marginBottom: 6 }}>{it.label}</button>
      ))}
    </div>
  )
}

const LAYOUT_ITEMS = PREVIEW_LAYOUTS.map((l) => ({ id: l.id, label: l.name }))
const LOOK_ITEMS = [{ id: 'none', label: 'Original' }, ...LOOK_PRESETS.map((l) => ({ id: l.id, label: l.label }))]
const SHAPE_ITEMS = PREVIEW_ASPECT_RATIOS.map((a) => ({ id: a, label: a }))

/** Free in-browser render of exactly what the visitor sees, then a normal file download. */
function MakeTab({ inputProps, clipTitle, onFullEditor, handoffNote = '' }) {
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
      if (ctl.signal.aborted) { setStatus({ phase: 'idle', pct: 0, message: '' }); return }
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
      <button type="button" disabled={working} onClick={run} className={MAIN} style={{ ...full, padding: '10px 16px' }}>
        {working ? `Rendering ${status.pct}%` : 'Download my video'}
      </button>
      {working && <button type="button" onClick={() => abortRef.current?.abort()} className={BTN} style={{ ...full, marginTop: 8 }}>Cancel</button>}
      <div role="status" style={{ marginTop: 8, font: '12px/1.4 system-ui', color: status.phase === 'error' ? '#ff9a9a' : 'rgba(255,255,255,.7)' }}>
        {status.phase === 'done' ? `Saved. ${status.message}` : status.message}
      </div>
      <button type="button" onClick={onFullEditor} className={BTN} style={{ ...full, marginTop: 12 }}>Open the full editor with my details</button>
      <div style={{ marginTop: 6, color: 'rgba(255,255,255,.6)', font: '11px/1.4 system-ui' }}>Your edits here (headline, trim, speed, layout, look, scenes, music and captions) carry over to the full editor, along with your name, company, offer and brand.</div>
      {handoffNote && <div role="status" style={{ marginTop: 6, font: '12px/1.4 system-ui', color: '#ff9a9a' }}>{handoffNote}</div>}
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
      <button type="button" onClick={() => set({ trimStart: 0, length: null, rate: 1 })} className={BTN} style={{ marginTop: 8 }}>Reset</button>
    </div>
  )
}


const NONE = { id: null, label: 'None' }
const reelName = (id) => id.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())

/** One picker per feature kind the before/after reels showcase, plus photo style and captions. */
function ScenesTab({ opts, set, photoUrl, onPhoto, sitePhotos = [], onSitePhoto, photo = {}, onCutout }) {
  const kinds = useMemo(() => STYLE_KINDS.map((k) => ({ ...k, items: [NONE, ...designChoices(k.key)] })), [])
  const setStyle = (key, id) => set({ style: { ...opts.style, [key]: id } })
  const fileRef = useRef(null)
  const surprise = () => {
    const pick = (list) => list[Math.floor(Math.random() * list.length)]
    const next = { ...opts.style }
    for (const k of kinds) next[k.key] = pick(k.items.slice(1)).id
    next.image = pick(IMAGE_STYLE_CHOICES).id
    next.captions = pick(CAPTION_CHOICES).id
    set({ style: next, captionsOff: false })
  }
  const fromReel = (id) => {
    const rec = REEL_RECIPES.find((r) => r.id === id)
    if (!rec) return
    const { style, look } = styleFromRecipe(rec)
    set({ style, look, captionsOff: false })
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
        <button type="button" onClick={surprise} className={BTN}>Surprise me</button>
        <button type="button" onClick={() => set({ style: { ...EMPTY_STYLE } })} className={BTN}>Clear all</button>
      </div>
      {kinds.map((k) => (
        <div key={k.key}>
          <div style={label}>{k.label}</div>
          <Chips name={k.label} items={k.items} value={opts.style[k.key] ?? null} onPick={(id) => setStyle(k.key, id)} />
        </div>
      ))}
      <div style={label}>Business photo style</div>
      <Chips name="Business photo style" items={[NONE, ...IMAGE_STYLE_CHOICES]} value={opts.style.image ?? null} onPick={(id) => setStyle('image', id)} />
      <button type="button" onClick={() => fileRef.current?.click()} className={BTN} style={{ marginTop: 4 }}>{photoUrl ? 'Change my photo' : 'Add my photo'}</button>
      <input ref={fileRef} type="file" accept="image/*" aria-label="Business photo" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) onPhoto(URL.createObjectURL(f)) }} />
      {opts.style.image && !photoUrl && <div style={{ marginTop: 6, font: '12px system-ui', color: 'rgba(255,255,255,.65)' }}>Add a photo to see this style.</div>}
      {sitePhotos.length > 0 && (
        <div data-pz-site-photos>
          <div style={label}>Photos from your website</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(64px, 1fr))', gap: 6 }}>
            {sitePhotos.map((p, i) => (
              <button key={p.url} type="button" onClick={() => onSitePhoto(p.url)} disabled={photo.busy === 'loading'} aria-label={`Use website photo ${i + 1}`}
                style={{ padding: 0, border: '1px solid rgba(255,255,255,.25)', borderRadius: 6, overflow: 'hidden', background: '#111', cursor: 'pointer', aspectRatio: '1 / 1' }}>
                <img src={p.url} alt="" referrerPolicy="no-referrer" loading="lazy" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
              </button>
            ))}
          </div>
        </div>
      )}
      {photoUrl && (
        <div style={{ marginTop: 8 }}>
          {photo.ask ? (
            <div role="group" aria-label="Remove background" style={{ font: '12px system-ui', color: 'rgba(255,255,255,.8)' }}>
              Removing the background runs on your device and is free. It downloads a {photo.mb ? `${photo.mb} MB` : 'large'} model once.
              <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
                <button type="button" className={BTN} onClick={() => onCutout('go')}>Download and remove</button>
                <button type="button" className={BTN} onClick={() => onCutout('cancel')}>Cancel</button>
              </div>
            </div>
          ) : photo.busy === 'cutting' ? (
            <div role="status" style={{ font: '12px system-ui', color: 'rgba(255,255,255,.8)' }}>{photo.message || 'Removing the background…'} <button type="button" className={BTN} onClick={() => onCutout('cancel')}>Cancel</button></div>
          ) : (
            <button type="button" className={BTN} onClick={() => onCutout('ask')} disabled={photo.busy === 'loading'}>Remove background</button>
          )}
        </div>
      )}
      {photo.busy === 'loading' && <div role="status" style={{ marginTop: 6, font: '12px system-ui', color: 'rgba(255,255,255,.65)' }}>Loading photo…</div>}
      {photo.note && <div role="alert" style={{ marginTop: 6, font: '12px system-ui', color: '#ff8a8a' }}>{photo.note}</div>}
      <div style={label}>Captions</div>
      <Chips name="Captions" items={[NONE, ...CAPTION_CHOICES]} value={opts.style.captions ?? null} onPick={(id) => set({ style: { ...opts.style, captions: id }, captionsOff: id == null })} />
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
      set({ captionWords: words, captionsOff: false })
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
        <button type="button" onClick={() => fileRef.current?.click()} className={BTN}>{opts.music ? 'Change music' : 'Add music'}</button>
        {opts.music && <button type="button" onClick={clear} className={BTN}>Remove</button>}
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
          <button type="button" onClick={speak} disabled={speaking} className={BTN}>{speaking ? 'Speaking...' : 'Hear my headline'}</button>
          <div style={{ marginTop: 6, font: '12px system-ui', color: 'rgba(255,255,255,.65)' }}>Preview only, with your browser&apos;s voice. It is not added to the downloaded video.</div>
        </div>
      )}

      <div style={label}>Captions from the demo&apos;s speech</div>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        <button type="button" disabled={capBusy} onClick={makeCaptions} className={BTN}>{capBusy ? 'Working...' : opts.captionWords?.length ? 'Make them again' : `Make captions (one-time ${CAPTION_MODEL_SIZE} download)`}</button>
        {opts.captionWords?.length > 0 && <button type="button" onClick={() => set({ captionWords: null })} className={BTN}>Remove</button>}
      </div>
      <div style={{ marginTop: 6, font: '12px system-ui', color: 'rgba(255,255,255,.65)' }}>Runs on your computer. You are asked before anything downloads, and it is saved for next time.</div>
      {capNote && <div role="status" style={{ marginTop: 6, font: '12px system-ui', color: 'rgba(255,255,255,.85)' }}>{capNote}</div>}

      <div style={label}>Natural voice-over</div>
      {voiceStage === 'consent' ? (
        <div role="group" aria-label="Voice download" style={{ padding: 10, borderRadius: 8, border: '1px solid rgba(255,255,255,.25)', font: '12px system-ui' }}>
          <div>This downloads a voice model (about {VOICE_MODEL_SIZE}) from huggingface.co once, then it runs on your computer and is saved for next time. Nothing you type is sent anywhere.</div>
          <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
            <button type="button" onClick={makeVoice} className={MAIN}>Download and use</button>
            <button type="button" onClick={() => setVoiceStage('idle')} className={BTN}>Cancel</button>
          </div>
        </div>
      ) : (
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <button type="button" disabled={voiceStage === 'working' || !script} onClick={() => setVoiceStage('consent')} className={BTN}>
            {voiceStage === 'working' ? 'Making the voice...' : opts.voice ? 'Make it again' : `Add a voice (one-time ${VOICE_MODEL_SIZE} download)`}
          </button>
          {opts.voice && <button type="button" onClick={() => set({ voice: null })} className={BTN}>Remove</button>}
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
  const [opts, setOpts] = useState({ layout: 'business-introduction', look: 'none', aspect: null, shade: 0.18, animation: null, headline: '', showEndCard: true, trimStart: 0, length: null, rate: 1, music: null, videoMuted: false, voice: null, captionWords: null, captionsOff: false, style: { ...EMPTY_STYLE } })
  const set = (patch) => setOpts((o) => ({ ...o, ...patch }))
  // Object URLs outlive the React root, so the studio releases the music, voice and photo it created when it closes.
  const owned = useRef({})
  useEffect(() => { owned.current = { music: opts.music?.url, voice: opts.voice?.url, photo: photoUrl } })
  // After a successful hand-off the full editor's preview is using these same object URLs, so they are left alive.
  const handedOff = useRef(false)
  useEffect(() => () => { if (handedOff.current) return; for (const u of Object.values(owned.current)) if (u) URL.revokeObjectURL(u) }, [])
  const [handoffNote, setHandoffNote] = useState('')
  const choosePhoto = (url) => { if (photoUrl) URL.revokeObjectURL(photoUrl); setPhotoUrl(url) }
  // Photos found on the visitor's website, and the free on-device background removal. Only one job runs at a time.
  const [photo, setPhoto] = useState({ busy: '', note: '', ask: false, message: '' })
  const jobRef = useRef(null)
  useEffect(() => () => jobRef.current?.abort(), [])
  const startJob = () => { jobRef.current?.abort(); const ctl = new AbortController(); jobRef.current = ctl; return ctl }
  const pickSitePhoto = async (url) => {
    const ctl = startJob()
    setPhoto({ busy: 'loading', note: '', ask: false, message: '' })
    try {
      const { loadImageBlob } = await import('../shared/personalization/backgroundRemoval/loadImageBlob')
      const blob = await loadImageBlob(url, { anonymous: true, signal: ctl.signal })
      if (ctl.signal.aborted) return
      choosePhoto(URL.createObjectURL(blob))
      setPhoto({ busy: '', note: '', ask: false, message: '' })
    } catch {
      if (!ctl.signal.aborted) setPhoto({ busy: '', note: 'Could not load that photo. Try another, or add your own.', ask: false, message: '' })
    }
  }
  const cutout = async (step) => {
    if (step === 'ask') {
      setPhoto((p) => ({ ...p, ask: true, note: '' }))
      import('../shared/personalization/backgroundRemoval/backgroundRemovalClient').then((m) => setPhoto((p) => ({ ...p, mb: m.BACKGROUND_REMOVAL_MODEL_MB }))).catch(() => {})
      return
    }
    if (step === 'cancel') { jobRef.current?.abort(); setPhoto({ busy: '', note: '', ask: false, message: '' }); return }
    const ctl = startJob()
    setPhoto({ busy: 'cutting', note: '', ask: false, message: 'Getting ready…' })
    try {
      const { removeAssetBackground } = await import('../shared/personalization/backgroundRemoval/backgroundRemovalClient')
      const source = await (await fetch(photoUrl)).blob()
      const out = await removeAssetBackground(source, { signal: ctl.signal, onProgress: (p) => { if (!ctl.signal.aborted) setPhoto((s) => (s.busy === 'cutting' ? { ...s, message: p.message } : s)) } })
      if (ctl.signal.aborted) return
      choosePhoto(URL.createObjectURL(out.blob))
      setPhoto({ busy: '', note: '', ask: false, message: '' })
    } catch (err) {
      if (!ctl.signal.aborted) setPhoto({ busy: '', note: err?.message || 'Could not remove the background from this photo.', ask: false, message: '' })
    }
  }
  const after = useMemo(() => buildPracticeInput(clip, state, { ...opts, photoUrl }), [clip, state.inputs, state.brand, state.website, opts, photoUrl])
  const inputProps = after
  // Opens the full editor seeded with exactly what is on screen. The studio closes only once that worked; if not, it stays open with the edits intact.
  // While it is pending the media tabs are frozen (a swapped music or photo file would be freed under the pending seed), and closing the
  // studio cancels the hand-off so the editor can never open on files that were already released.
  const mounted = useRef(true)
  useEffect(() => { mounted.current = true; return () => { mounted.current = false } }, [])
  const pendingHandoff = useRef(false)
  const [handingOff, setHandingOff] = useState(false)
  const handOff = async () => {
    if (pendingHandoff.current) return
    pendingHandoff.current = true
    setHandingOff(true)
    setHandoffNote('')
    // A background-removal or photo download still running would swap the photo that is already captured for the seed, so it stops now.
    jobRef.current?.abort()
    setPhoto({ busy: '', note: '', ask: false, message: '' })
    try {
      const studioSeed = { previewSettings: inputProps.settings, isCancelled: () => !mounted.current }
      const opened = await onFullEditor(studioSeed)
      if (!mounted.current) return
      if (opened) {
        // Files the editor adopted stay alive; any other file this studio made (for example a voice-over the seed dropped) is released now.
        const adopted = new Set(collectBlobUrls(normalizeSeededPreviewSettings(inputProps.settings)))
        for (const u of Object.values(owned.current)) if (u && !adopted.has(u)) URL.revokeObjectURL(u)
        handedOff.current = true
        onClose({ resume: false })
        return
      }
    } catch { /* falls through to the note */ }
    finally {
      pendingHandoff.current = false
      if (mounted.current) setHandingOff(false)
    }
    if (mounted.current) setHandoffNote("Could not open the full editor. Your edits are still here: download your video first, then try again.")
  }
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])
  // Keyboard focus moves into the studio, Tab and Shift+Tab stay inside it, and closing gives focus back to what opened it.
  const dialogRef = useRef(null)
  useEffect(() => (studio && dialogRef.current ? trapFocus(dialogRef.current) : undefined), [studio])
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
    <div ref={dialogRef} style={rootStyle} role={studio ? 'dialog' : undefined} aria-modal={studio ? 'true' : undefined} aria-label={studio ? 'Practice studio' : undefined}>
      <div style={stageStyle}>
        {/* The modal's own Before/After viewer: Compare (synced split) or Switch, no provider needed. */}
        <div style={studio ? undefined : { position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '30px 6px 6px', boxSizing: 'border-box' }}>
          <div style={{ width: '100%' }}>
            <BeforeAfterPreview key={studio ? 'studio' : 'card'} inputProps={inputProps} defaultMode={typeof window !== 'undefined' && window.innerWidth < 700 ? 'toggle' : 'split'} initialSide="after" />
          </div>
        </div>
        <div style={{ position: 'absolute', top: studio ? 8 : 4, right: 8, display: 'flex', gap: 6, zIndex: 5 }}>
                    <button type="button" onClick={onClose} aria-label="Close the studio" className={BTN}>Close</button>
        </div>
      </div>
      {studio && (
        <div style={{ flex: '0 1 340px', minWidth: 260, color: '#fff', font: '13px system-ui' }}>
          <div role="tablist" style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 4 }}>
            {[['style', 'Style'], ['scenes', 'Scenes and effects'], ['edit', 'Edit'], ['sound', 'Sound'], ['make', 'Make']].map(([id, name]) => (
              <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)} className={BTN}>{name}</button>
            ))}
          </div>
          <div inert={handingOff || undefined}>
          {tab === 'style' && (
            <div>
              <div style={label}>Your details</div>
              {[['firstName', 'First name', 'Alex'], ['company', 'Company', 'Acme Co'], ['painPoint', 'Offer or message', 'Cut your editing time in half']].map(([key, name, ph]) => (
                <input key={key} aria-label={name} value={state.inputs?.[key] || ''} maxLength={MAX_FIELD_LENGTH} placeholder={name + ' (e.g. ' + ph + ')'} onChange={(e) => store.setInput(key, e.target.value)}
                  style={{ width: '100%', boxSizing: 'border-box', padding: '8px 10px', marginBottom: 6, borderRadius: 8, border: '1px solid rgba(255,255,255,.25)', background: 'rgba(255,255,255,.06)', color: '#fff', font: '13px system-ui' }} />
              ))}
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
          {tab === 'scenes' && <ScenesTab opts={opts} set={set} photoUrl={photoUrl} onPhoto={choosePhoto} sitePhotos={state.brand?.photos || []} onSitePhoto={pickSitePhoto} photo={photo} onCutout={cutout} />}
          {tab === 'edit' && <EditTab clip={clip} opts={opts} set={set} />}
          {tab === 'sound' && <SoundTab opts={opts} set={set} clip={clip} state={state} />}
          {tab === 'make' && <MakeTab inputProps={after} clipTitle={clip.title} onFullEditor={handOff} handoffNote={handoffNote} />}
          </div>
        </div>
      )}
    </div>,
  )
}

/** Hands the card video back after the studio closes. `resume: false` leaves it paused (used after a hand-off, when the full editor has just paused the page's videos). */
export function restoreCardVideo(video, resume = true) {
  if (!video || !video.dataset.pzPaused) return
  delete video.dataset.pzPaused
  if (resume) video.play?.().catch(() => {})
}

export function closePractice(frame, { resume = true } = {}) {
  const entry = live.get(frame)
  if (!entry) return
  live.delete(frame)
  clearInterval(entry.watch)
  entry.root.unmount()
  entry.host.remove()
  restoreCardVideo(frame.querySelector('video'), resume)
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
  root.render(<PracticeOverlay clip={clip} store={store} onClose={(opts) => closePractice(frame, opts?.resume === false ? { resume: false } : undefined)} onFullEditor={(studio) => import('../../../components/demos/personalizeHandoff.js').then((m) => m.openPreviewAndApprove(frame, store.get(), null, studio))} />)
}
