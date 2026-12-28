import { useEffect, useMemo, useState } from 'react'
import { Mic } from 'lucide-react'
import { useDemoPersonalize } from '../DemoPersonalizeProvider'
import { C, badgeStyle, hintStyle, panelStyle, primaryButtonStyle, secondaryButtonStyle } from './tokens'
import { profileFromClient } from '../registry/variableRegistry'
import { TranscriptVariableEditor } from './TranscriptVariableEditor'
import { useSpokenLine } from './useSpokenLine'
import { registerSpokenPanel, registerWordEditor } from './spokenWordsBridge'
import { discoveredVariables } from '../profileSuggestions'
import { suggestSpeechScripts } from '../speechScripts'
import { usePlanTone } from '../planUiStore'
import { LipSyncFromMix } from './LipSyncFromMix'
import { DubPanel } from './DubPanel'
import { DubLocalPanel } from './DubLocalPanel'
import { DubFromMix } from './DubFromMix'
import { clearSalesHandoff, peekSalesHandoff, subscribeSalesHandoff, type VideoScriptHandoff } from '../../../../../lib/smartsales/handoffs'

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
  const [tone] = usePlanTone()
  // Business details found on the website (product, service, offer, call to action, location) join the variables, never overriding what was typed.
  const profile = useMemo(() => profileFromClient(clientForm as never, discoveredVariables(discoveredProfile, clientForm as never)), [clientForm, discoveredProfile])
  useEffect(() => {
    const on = (e: Event) => { const t = (e as CustomEvent<string>).detail; if (typeof t === 'string') { setOpen(true); openSpeech(t) } }
    window.addEventListener('spoken-script-draft', on)
    return () => window.removeEventListener('spoken-script-draft', on)
  }, [openSpeech])
  useEffect(() => registerWordEditor(), [])
  useEffect(() => registerSpokenPanel('dub'), [])
  useEffect(() => {
    const on = (e: Event) => {
      if ((e as CustomEvent<string>).detail !== 'dub') return
      setOpen(true)
      window.setTimeout(() => {
        const t = document.querySelector<HTMLElement>('[data-testid="dub-local-toggle"]')
        if (t && t.getAttribute('aria-expanded') !== 'true') t.click()
        document.querySelector('[data-testid="dub-local-panel"]')?.scrollIntoView?.({ block: 'center' })
      }, 80)
    }
    window.addEventListener('spoken-open-panel', on)
    return () => window.removeEventListener('spoken-open-panel', on)
  }, [])
  useEffect(() => {
    const on = () => { setOpen(true); window.setTimeout(() => document.querySelector('[data-testid="transcript-editor"]')?.scrollIntoView?.({ block: 'center' }), 50) }
    window.addEventListener('spoken-words-editor', on)
    return () => window.removeEventListener('spoken-words-editor', on)
  }, [])
  // "Use as personalized video script" from SmartSales AI: offered here, applied only when the person presses the button.
  const [salesScript, setSalesScript] = useState<VideoScriptHandoff | null>(() => peekSalesHandoff('video-script'))
  useEffect(() => subscribeSalesHandoff(() => setSalesScript(peekSalesHandoff('video-script'))), [])
  const businessName = String((clientForm as { businessName?: string }).businessName ?? '').trim()
  // Reviewable lines from the website's own facts, in the tone a person chose. Plain text: nothing is spoken until Generate in Smart Speech.
  const suggested = useMemo(() => {
    const c = clientForm as { businessName?: string; productService?: string; offer?: string; website?: string; location?: string; phone?: string }
    return suggestSpeechScripts({
      business: c.businessName || discoveredProfile?.name || undefined,
      item: c.productService?.split(',')[0]?.trim() || discoveredProfile?.services?.[0]?.name || discoveredProfile?.products?.[0]?.name || undefined,
      offer: c.offer || (discoveredProfile?.offers ?? []).find((o) => !o.valid_until || Date.parse(o.valid_until) >= Date.now())?.text || undefined,
      website: c.website, location: c.location, phone: c.phone, slogan: discoveredProfile?.brand?.slogan ?? undefined, tone,
    })
  }, [clientForm, discoveredProfile, tone])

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
            {suggested.scripts.length > 0 && (
              <div data-testid="spoken-suggested" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <span style={hintStyle}>Lines from the website’s own facts. Pick one to open it in Smart Speech; nothing is spoken or charged until you press Generate there.</span>
                {suggested.scripts.map((line) => (
                  <button key={line.id} type="button" data-testid={`spoken-line-${line.id}`} onClick={() => setSpokenScriptDraft(line.text)} style={{ ...secondaryButtonStyle, minHeight: 28, fontSize: 11, padding: '4px 10px', textAlign: 'left', height: 'auto' }}>
                    <b>{line.label}:</b> {line.text}
                  </button>
                ))}
              </div>
            )}
            {salesScript && (
              <div data-testid="spoken-sales-script" style={{ border: `1px solid ${C.border}`, borderRadius: 8, padding: 8, display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div style={hintStyle}>From your SmartSales AI pitch for {salesScript.businessName}. It uses the {'{{first_name}}'} and {'{{business_name}}'} variables and states no fact about the business{salesScript.provenance.assumed.length ? '; the industry point in it is an assumption, so check it fits' : ''}.</div>
                <div data-testid="spoken-sales-script-text" style={{ fontSize: 11, color: C.text }}>{salesScript.script}</div>
                <button type="button" data-testid="spoken-use-sales-script" onClick={() => { setSpokenScriptDraft(salesScript.script); clearSalesHandoff('video-script'); setSalesScript(null) }} style={{ ...secondaryButtonStyle, minHeight: 28, fontSize: 11, alignSelf: 'flex-start' }}>Use script from SmartSales AI</button>
              </div>
            )}
            {status && <div role="status" data-testid="spoken-status" style={hintStyle}>{status}</div>}
          </div>
          <LipSyncFromMix />
          <DubLocalPanel />
          <DubPanel />
          <DubFromMix />
          <TranscriptVariableEditor profile={profile} />
        </div>
      )}
    </div>
  )
}
