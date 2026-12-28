import { useRef } from 'react'
import { useDemoPersonalize } from '../DemoPersonalizeProvider'
import { DubPanel } from './DubPanel'
import { useMixSpeech } from './useMixSpeech'
import { silenceTrack } from './mixMute'

/**
 * Dubbing next to the speech in the audio mix. With a voiceover in the mix the panel offers "with my personalized speech on it" (the speech is put on the
 * video in the browser, then the video is dubbed); with none it is the plain "dub this video" panel. Nothing runs until Start, after the cost note.
 *
 * Once a personalized dub is applied the speech is inside the new video, so the voiceover track in the mix is muted (not removed) to keep the original-language
 * speech from playing over the dubbed one. Going back to the original video un-mutes it.
 */
export function DubFromMix(): React.JSX.Element {
  const { track, audio } = useMixSpeech()
  const { previewSettings, updatePreviewComposition } = useDemoPersonalize()
  const latest = useRef(previewSettings?.audioTracks)
  latest.current = previewSettings?.audioTracks
  const silence = () => silenceTrack(() => latest.current, updatePreviewComposition, track?.id)
  return <DubPanel audio={audio} sampleAudio={false} stale={false} speechSec={track?.length ?? null} onPersonalizedApplied={silence} />
}
