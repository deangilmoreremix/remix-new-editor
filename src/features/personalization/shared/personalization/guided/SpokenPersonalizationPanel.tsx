import { useEffect, useMemo, useState } from 'react'
import { Mic } from 'lucide-react'
import { useDemoPersonalize } from '../DemoPersonalizeProvider'
import { C, badgeStyle, hintStyle, panelStyle, primaryButtonStyle, secondaryButtonStyle } from './tokens'
import { profileFromClient } from '../registry/variableRegistry'
import { TranscriptVariableEditor } from './TranscriptVariableEditor'
import { useSpokenLine } from './useSpokenLine'
import { discoveredVariables } from '../profileSuggestions'

export { CURRENT_BUSINESS_ID, type SpeechRequest } from './useSpokenLine'

/**
 * Spoken personalization: opens Smart Speech (the Timeline Editor's speech window) with this modal's business as its contact, so a line
 * like "Hi {{firstName}}, welcome {{businessName}}" is voiced for THIS business and added to the audio mix as a voiceover. The window offers
 * the free Local voice (in-browser, no key) next to the existing MiniMax and OpenAI voices (your own keys, unchanged).
 * Provider choice stays with the person: nothing falls back from local to a paid voice.
 */
/**
 * Puts a reviewed line into Smart Speech. Text only: nothing is spoken or generated until the person presses Generate there.
 * The mounted panel listens for this and opens the speech window with the text.
 */
export function setSpokenScriptDraft(text: string): void {
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('spoken-script-draft', { detail: text }))
}

export function SpokenPersonalizationPanel({ defaultOpen = false }: { defaultOpen?: boolean } = {}): React.JSX.Element {
  const { clientForm = {}, discoveredProfile = null } = useDemoPersonalize()
  const [open, setOpen] = useState(defaultOpen)
  const { openSpeech, status } = useSpokenLine()
  // Business details found on the website (product, service, offer, call to action, location) join the variables, never overriding what was typed.
  const profile = useMemo(() => profileFromClient(clientForm as never, discoveredVariables(discoveredProfile, clientForm as never)), [clientForm, discoveredProfile])
  useEffect(() => {
    const on = (e: Event) => { const t = (e as CustomEvent<string>).detail; if (typeof t === 'string') { setOpen(true); openSpeech(t) } }
    window.addEventListener('spoken-script-draft', on)
    return () => window.removeEventListener('spoken-script-draft', on)
  }, [openSpeech])
  const businessName = String((clientForm as { businessName?: string }).businessName ?? '').trim()

  return (
    <div data-testid="spoken-panel" style={{ ...panelStyle, padding: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <Mic size={14} color={C.cyan} aria-hidden />
        <button type="button" data-testid="spoken-toggle" aria-expanded={open} onClick={() => setOpen((v) => !v)} style={{ ...secondaryButtonStyle, minHeight: 28, fontSize: 11, padding: '0 10px', flex: 1, textAlign: 'left' }}>
          Spoken personalization
        </button>
        <span style={badgeStyle('green')} title="The Local voice runs in your browser: no credits. Audio is only saved to the project when you add it to the video.">Free local voice</span>
      </div>

      {open && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <button type="button" data-testid="spoken-open" onClick={() => openSpeech()} style={{ ...primaryButtonStyle, minHeight: 32, fontSize: 12 }}>Write a spoken line…</button>
            <p style={{ ...hintStyle, margin: 0 }}>
              Opens Smart Speech, the same window as in the Timeline Editor. Use {'{{first_name}}'}, {'{{business_name}}'} and the other variables; the line is voiced for {businessName || 'this business'}.
              Pick “Local voice” for a free, in-browser voice (a one-time download that asks first), or keep your MiniMax / OpenAI voices.
            </p>
            {status && <div role="status" data-testid="spoken-status" style={hintStyle}>{status}</div>}
          </div>
          <TranscriptVariableEditor profile={profile} />
        </div>
      )}
    </div>
  )
}
