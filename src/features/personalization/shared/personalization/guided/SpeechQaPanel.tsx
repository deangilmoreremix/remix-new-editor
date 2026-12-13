import { useContext } from 'react'
import { ProjectQaPanel, QaShownAbove } from './ProjectQaPanel'

/**
 * Smart Speech quality check inside the audio mix. It is the same panel the render step shows: the whole project's checks (text,
 * files, voiceover windows, captions, language, timing, paid services), recalculated after every change. Where the render step
 * already shows it, this renders nothing, so the list is never on screen twice.
 */
export function SpeechQaPanel(): React.JSX.Element | null {
  const shownAbove = useContext(QaShownAbove)
  return shownAbove ? null : <ProjectQaPanel title="Quality check" />
}
