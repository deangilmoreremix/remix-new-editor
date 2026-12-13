import { ProjectQaPanel } from './ProjectQaPanel'

/**
 * Smart Speech quality check inside the audio mix. It is the same panel the render step shows: the whole project's checks (text,
 * files, voiceover windows, captions, language, timing, paid services), recalculated after every change.
 */
export function SpeechQaPanel(): React.JSX.Element {
  return <ProjectQaPanel title="Quality check" />
}
