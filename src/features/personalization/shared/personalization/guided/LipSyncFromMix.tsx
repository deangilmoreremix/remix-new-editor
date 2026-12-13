import { LipSyncPanel } from './LipSyncPanel'
import { hintStyle, selectStyleSafe } from './lipSyncMixStyle'
import { useMixSpeech } from './useMixSpeech'

/**
 * Lip sync for the speech already in the audio mix. Smart Speech adds a spoken line to the mix as a voiceover track; this lets the person pick one
 * of those tracks and match the video's lips to it. Nothing runs until they start it in the panel below (it shows the cost first).
 * The speech is prepared as the video PLAYS it (see `useMixSpeech`).
 */
export function LipSyncFromMix(): React.JSX.Element | null {
  const { voiceovers, track, setId, audio, problem } = useMixSpeech()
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
