'use client'

import { useMemo, useState } from 'react'
import { Plus } from 'lucide-react'
import { availableSounds, soundEffectSrc } from '../../../../../cinegen/lib/occ/sound-library'
import { SOUND_GROUPS } from '../../../../../openchatcut/audio/soundLibrary'
import { useDemoPersonalize } from '../DemoPersonalizeProvider'
import { MAX_AUDIO_TRACKS } from '../preview/audioMix'
import { C, chipStyle, hintStyle, inputStyle, secondaryButtonStyle } from './tokens'

/**
 * The Timeline Editor's built-in sound effects (39 short clips shipped with the app), offered in the Audio mix. Picking one adds it
 * as a track through the same path as an uploaded file, so it is mixed into the preview and the exported video. Free: the clips are
 * static files from the app itself, no credits and no account.
 */
export function SoundEffectsPicker(): React.JSX.Element {
  const { previewSettings, addAudioTrack, getSessionEpoch } = useDemoPersonalize()
  const [group, setGroup] = useState<string>('all')
  const [query, setQuery] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const sounds = useMemo(() => availableSounds(), [])
  const full = (previewSettings.audioTracks ?? []).length >= MAX_AUDIO_TRACKS
  const q = query.trim().toLowerCase()
  const shown = sounds.filter((s) => (group === 'all' || s.group === group) && (!q || `${s.name} ${s.keywords.join(' ')}`.toLowerCase().includes(q)))

  const add = async (id: string, name: string) => {
    setBusy(id)
    setError(null)
    // The project this click belongs to: if it is closed or replaced while the sound downloads, the sound is dropped.
    const epoch = getSessionEpoch?.()
    try {
      const res = await fetch(soundEffectSrc(id))
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const blob = await res.blob()
      if (getSessionEpoch && getSessionEpoch() !== epoch) return
      // Another add can take the last slot while this sound downloads: the provider refuses it, and the picker says so.
      if ((await addAudioTrack(new File([blob], `${name}.mp3`, { type: 'audio/mpeg' }), 'music')) === false) {
        setError(`A video holds up to ${MAX_AUDIO_TRACKS} audio tracks. Remove one to add "${name}".`)
      }
    } catch {
      setError(`Could not add "${name}". Check your connection and try again.`)
    } finally {
      setBusy(null)
    }
  }

  return (
    <div data-testid="sound-effects-picker" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <div style={{ color: C.text, fontSize: 11, fontWeight: 700 }}>Sound effects ({sounds.length})</div>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        <button type="button" aria-pressed={group === 'all'} onClick={() => setGroup('all')} style={{ ...chipStyle(group === 'all'), minHeight: 24, fontSize: 10 }}>All</button>
        {SOUND_GROUPS.map((g) => (
          <button key={g.id} type="button" aria-pressed={group === g.id} onClick={() => setGroup(g.id)} style={{ ...chipStyle(group === g.id), minHeight: 24, fontSize: 10 }}>{g.nameEn}</button>
        ))}
      </div>
      <input type="search" aria-label="Search sound effects" placeholder="Search sound effects" value={query} onChange={(e) => setQuery(e.target.value)} style={{ ...inputStyle, minHeight: 28, fontSize: 11 }} />
      <ul style={{ listStyle: 'none', margin: 0, padding: 0, maxHeight: 180, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 4 }}>
        {shown.map((s) => (
          <li key={s.id} data-testid={`sound-${s.id}`} style={{ display: 'flex', alignItems: 'center', gap: 8, border: `1px solid ${C.border}`, borderRadius: 8, padding: '4px 8px' }}>
            <span style={{ color: C.text, fontSize: 11, flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s.name}</span>
            <span style={{ color: C.muted2, fontSize: 9 }}>{s.seconds.toFixed(1)}s</span>
            <audio controls preload="none" src={soundEffectSrc(s.id)} aria-label={`Hear ${s.name}`} style={{ height: 24, width: 110 }} />
            <button type="button" data-testid={`sound-add-${s.id}`} disabled={full || busy !== null} aria-label={`Add ${s.name}`} onClick={() => void add(s.id, s.name)} style={{ ...secondaryButtonStyle, minHeight: 24, padding: '0 8px', color: C.cyan, borderColor: C.cyan }}>
              <Plus size={12} aria-hidden />
            </button>
          </li>
        ))}
        {shown.length === 0 && <li style={{ ...hintStyle, margin: 0 }}>No sound effects match.</li>}
      </ul>
      {error && <div role="alert" data-testid="sound-error" style={{ color: '#fca5a5', fontSize: 11 }}>{error}</div>}
      <p style={{ ...hintStyle, margin: 0 }}>Free, no credits. Each one is added as a track you can move, trim and fade above.</p>
    </div>
  )
}
