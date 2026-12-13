import { DubPanel } from './DubPanel'
import { useMixSpeech } from './useMixSpeech'

/**
 * Dubbing next to the speech in the audio mix. With a voiceover in the mix the panel offers "with my personalized speech on it" (the speech is put on the
 * video in the browser, then the video is dubbed); with none it is the plain "dub this video" panel. Nothing runs until Start, after the cost note.
 */
export function DubFromMix(): React.JSX.Element {
  const { track, audio } = useMixSpeech()
  return <DubPanel audio={audio} sampleAudio={false} stale={false} speechSec={track?.length ?? null} />
}
