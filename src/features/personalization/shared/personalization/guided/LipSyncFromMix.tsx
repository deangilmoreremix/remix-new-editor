import { useEffect, useState } from 'react'
import { useDemoPersonalize } from '../DemoPersonalizeProvider'
import { LipSyncPanel } from './LipSyncPanel'
import { hintStyle, selectStyleSafe } from './lipSyncMixStyle'

/**
 * Lip sync for the speech already in the audio mix. Smart Speech adds a spoken line to the mix as a voiceover track; this lets the person pick one
 * of those tracks and match the video's lips to it. Nothing runs until they start it in the panel below (it shows the cost first).
 */
export function LipSyncFromMix(): React.JSX.Element | null {
  const { previewSettings } = useDemoPersonalize()
  const voiceovers = (previewSettings?.audioTracks ?? []).filter((t) => t.kind === 'voiceover' && !!t.url)
  const [id, setId] = useState('')
  const track = voiceovers.find((t) => t.id === id) ?? voiceovers[0]
  const [audio, setAudio] = useState<Blob | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  useEffect(() => {
    setAudio(null); setProblem(null)
    if (!track?.url) return
    let live = true
    void fetch(track.url).then((r) => (r.ok ? r.blob() : Promise.reject(new Error('not ok')))).then((b) => { if (live) setAudio(b) }).catch(() => { if (live) setProblem('This speech could not be read. Add it to the video again, then retry.') })
    return () => { live = false }
  }, [track?.url])
  if (voiceovers.length === 0) return null
  return (
    <div data-testid="lipsync-from-mix" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      {voiceovers.length > 1 && (
        <label style={{ ...hintStyle, display: 'flex', gap: 6, alignItems: 'center' }}>Speech to match
          <select data-testid="lipsync-track" value={track?.id ?? ''} onChange={(e) => setId(e.target.value)} style={selectStyleSafe}>
            {voiceovers.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </label>
      )}
      {problem && <div role="alert" data-testid="lipsync-track-error" style={{ color: '#fca5a5', fontSize: 11 }}>{problem}</div>}
      <LipSyncPanel audio={audio} sampleAudio={false} stale={false} speechSec={track?.length ?? null} videoSec={null} />
    </div>
  )
}
