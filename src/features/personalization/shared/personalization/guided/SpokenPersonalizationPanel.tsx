import { useMemo, useState } from 'react'
import { Mic } from 'lucide-react'
import { useDemoPersonalize } from '../DemoPersonalizeProvider'
import { C, badgeStyle, hintStyle, panelStyle, primaryButtonStyle, secondaryButtonStyle } from './tokens'
import { profileFromClient } from '../registry/variableRegistry'
import { TranscriptVariableEditor } from './TranscriptVariableEditor'
import { MAX_AUDIO_TRACKS } from '../preview/audioMix'
// The same Smart Speech window the Timeline Editor uses (plain-DOM modal, styled by timeline-addons.css).
// @ts-ignore -- untyped JS modules
import { openSmartSpeechModal } from '../../../../../lib/editor/agent/smartSpeechModal.js'
// @ts-ignore
import { generateAudio, probeDuration } from '../../../../../lib/editor/agent/audioGen.js'
// @ts-ignore
import { apiKeyManager } from '../../../../../lib/apiKeyManager.js'
// @ts-ignore
import { TOKEN_DEFS, resolveTokensInText } from '../../../../../components/personalize/tokenSchema.js'
import '../../../../../../styles/timeline-addons.css'

/** The business currently being personalized acts as the one "contact" Smart Speech voices the line for. */
export const CURRENT_BUSINESS_ID = 'current_business'

export interface SpeechRequest { provider: string; text: string; voice: string; speed: number }

/**
 * Spoken personalization: opens Smart Speech (the Timeline Editor's speech window) with this modal's business as its contact, so a line
 * like "Hi {{firstName}}, welcome {{businessName}}" is voiced for THIS business and added to the audio mix as a voiceover. The window offers
 * the free Local voice (in-browser, no key) next to the existing MiniMax and OpenAI voices (your own keys, unchanged).
 * Provider choice stays with the person: nothing falls back from local to a paid voice.
 */
export function SpokenPersonalizationPanel({ defaultOpen = false }: { defaultOpen?: boolean } = {}): React.JSX.Element {
  const { clientForm = {}, addAudioTrack, previewSettings, previewVideo } = useDemoPersonalize()
  const [open, setOpen] = useState(defaultOpen)
  const [status, setStatus] = useState<string | null>(null)
  const profile = useMemo(() => profileFromClient(clientForm), [clientForm])
  const businessName = String((clientForm as { businessName?: string }).businessName ?? '').trim()

  const openSpeech = () => {
    setStatus(null)
    openSmartSpeechModal({
      initialProvider: 'local', // free, in-browser voice first; paid voices are one explicit click away
      hasKey: (provider: string) => {
        const key = provider === 'openai' ? apiKeyManager.getOpenAIKey?.() : apiKeyManager.getMuapiKey?.()
        return !!key && key !== 'dev'
      },
      listClips: () => [],
      listContacts: () => [{ id: CURRENT_BUSINESS_ID, name: businessName || 'This business', variables: profile.variables }],
      tokens: (TOKEN_DEFS as Array<{ key: string; label: string; kind?: string }>).filter((d) => d.kind !== 'image').map((d) => [d.key, d.label]),
      resolveTokens: (text: string) => resolveTokensInText(text, profile),
      async generate(request: SpeechRequest) {
        const url: string = await generateAudio('tts', request)
        return { url, duration: (await probeDuration(url)) || 3 }
      },
      async add({ url, tts, name }: { url: string; tts: { variants?: Record<string, { url: string }> }; name: string }) {
        // A personalized line was voiced for this business: that variant is the one to add, not the generic fallback.
        const chosen = tts?.variants?.[CURRENT_BUSINESS_ID]?.url ?? url
        const existing = previewSettings?.audioTracks ?? []
        const separate = previewVideo?.audioUrl
        const needsSoundtrackTrack = !!separate && existing.length === 0
        if (existing.length + (needsSoundtrackTrack ? 1 : 0) >= MAX_AUDIO_TRACKS) { setStatus(`The audio mix is full (${MAX_AUDIO_TRACKS} tracks). Remove one in the Audio mix first.`); return }
        if (!globalThis.confirm?.('Adding this speech to the video saves a copy of the audio to this project\'s storage. Continue?')) { setStatus('Not added: the speech was kept in this browser only.'); return }
        try {
          // a Recast's own soundtrack lives outside the audio mix and stops playing once any mix track exists, so bring it into the mix first
          if (needsSoundtrackTrack && separate) {
            let own: Blob
            try { own = await (await fetch(separate)).blob() } catch { setStatus('Could not read the video\'s own soundtrack, so the speech was not added (it would have silenced it).'); return }
            await addAudioTrack(new File([own], 'Video soundtrack', { type: own.type || 'audio/mpeg' }), 'music')
          }
          const blob = await (await fetch(chosen)).blob()
          await addAudioTrack(new File([blob], `${name.slice(0, 60) || 'Speech'}.${/wav/.test(blob.type) ? 'wav' : /ogg/.test(blob.type) ? 'ogg' : 'mp3'}`, { type: blob.type || 'audio/mpeg' }), 'voiceover')
          setStatus('Added to the audio mix as a voiceover.')
        } catch (e) {
          setStatus(`Could not add the speech: ${e instanceof Error ? e.message : String(e)}`)
        }
      },
    })
  }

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
            <button type="button" data-testid="spoken-open" onClick={openSpeech} style={{ ...primaryButtonStyle, minHeight: 32, fontSize: 12 }}>Write a spoken line…</button>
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
