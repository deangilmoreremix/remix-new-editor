/**
 * Practice view: draws the visitor's details onto THIS demo clip with the personalization modal's own
 * preview engine (the same composition the free export renders), over the card's video frame.
 * Loaded lazily the first time a visitor asks for it, so the landing page does not carry Remotion.
 */
import React, { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { createRoot } from 'react-dom/client'
import { PersonalizationPlayer } from '../shared/personalization/preview/PersonalizationPlayer'
import { buildBeforeInputProps } from '../shared/personalization/preview/BeforeAfterPreview'
import { buildPracticeInput } from './practiceInput.js'
import { assetForFrame } from '../../../components/demos/personalizeHandoff.js'

const live = new WeakMap() // frame -> { root, host }

const segBtn = (on) => ({
  padding: '4px 10px', border: '1px solid rgba(217,255,0,.5)', cursor: 'pointer', font: '600 11px system-ui',
  background: on ? '#d9ff00' : 'rgba(13,13,16,.9)', color: on ? '#05070b' : '#fff',
})

function PracticeOverlay({ clip, store, onClose }) {
  const state = useSyncExternalStore(store.subscribe, store.get, store.get)
  const [view, setView] = useState('after')
  const after = useMemo(() => buildPracticeInput(clip, state), [clip, state.inputs, state.brand, state.website])
  const inputProps = useMemo(() => (view === 'before' ? buildBeforeInputProps(after) : after), [view, after])
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])
  return (
    <div style={{ position: 'absolute', inset: 0, background: '#05070b' }}>
      <div style={{ position: 'absolute', inset: 0 }}>
        <PersonalizationPlayer inputProps={inputProps} autoPlay loop ariaLabel={view === 'before' ? 'Original demo' : 'Your personalized version'} />
      </div>
      {/* Pinned to the frame, below the card's own badge and duration pill. */}
      <div style={{ position: 'absolute', top: 34, left: 8, right: 8, display: 'flex', justifyContent: 'space-between', alignItems: 'center', zIndex: 5, pointerEvents: 'none' }}>
        <div role="group" aria-label="Compare" style={{ display: 'inline-flex', borderRadius: 999, overflow: 'hidden', pointerEvents: 'auto' }}>
          <button type="button" aria-pressed={view === 'before'} onClick={() => setView('before')} style={segBtn(view === 'before')}>Before</button>
          <button type="button" aria-pressed={view === 'after'} onClick={() => setView('after')} style={segBtn(view === 'after')}>After</button>
        </div>
        <button type="button" onClick={onClose} aria-label="Back to the demo" style={{ ...segBtn(false), borderRadius: 999, pointerEvents: 'auto' }}>Back to demo</button>
      </div>
    </div>
  )
}

export function closePractice(frame) {
  const entry = live.get(frame)
  if (!entry) return
  live.delete(frame)
  entry.root.unmount()
  entry.host.remove()
  const video = frame.querySelector('video')
  if (video && video.dataset.pzPaused) { delete video.dataset.pzPaused; video.play?.().catch(() => {}) }
}

export async function openPractice(frame, store) {
  if (live.has(frame)) return
  const found = await assetForFrame(frame)
  if (!found) return
  const { asset } = found
  const video = frame.querySelector('video')
  const clip = {
    videoUrl: asset.videoSrc, poster: asset.posterSrc || null, title: asset.title,
    width: video?.videoWidth || 0, height: video?.videoHeight || 0,
  }
  if (video && !video.paused) { video.dataset.pzPaused = '1'; video.pause() }
  const host = document.createElement('div')
  host.setAttribute('data-pz-practice', '')
  Object.assign(host.style, { position: 'absolute', inset: '0', zIndex: '40' })
  for (const ev of ['click', 'dblclick', 'pointerdown', 'mousedown', 'touchstart', 'keydown', 'keyup', 'focusin']) host.addEventListener(ev, (e) => e.stopPropagation())
  frame.appendChild(host)
  const root = createRoot(host)
  live.set(frame, { root, host })
  root.render(<PracticeOverlay clip={clip} store={store} onClose={() => closePractice(frame)} />)
}
