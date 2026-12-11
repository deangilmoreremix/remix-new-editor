import { discoveredVariables } from '../profileSuggestions'
import { useCallback, useMemo, useState } from 'react'
import { useDemoPersonalize } from '../DemoPersonalizeProvider'
import { profileFromClient } from '../registry/variableRegistry'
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
 * Opens Smart Speech for THIS business and adds what is voiced to the audio mix as a voiceover (the free local voice first; MiniMax and
 * OpenAI voices stay one explicit click away, and nothing falls back from local to a paid voice). `initialText` pre-fills the line, so a
 * script written elsewhere (the free content panel) can be spoken without retyping it. One implementation: the Spoken personalization
 * panel and the script generator both use it.
 */
export function useSpokenLine() {
  const { clientForm = {}, discoveredProfile = null, addAudioTrack, previewSettings, previewVideo } = useDemoPersonalize()
  const [status, setStatus] = useState<string | null>(null)
  const profile = useMemo(() => profileFromClient(clientForm as never, discoveredVariables(discoveredProfile, clientForm as never)), [clientForm, discoveredProfile])
  const businessName = String((clientForm as { businessName?: string }).businessName ?? '').trim()

  const openSpeech = useCallback((initialText?: string) => {
    setStatus(null)
    openSmartSpeechModal({
      initialProvider: 'local', // free, in-browser voice first; paid voices are one explicit click away
      ...(initialText ? { initialText } : {}),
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
  }, [addAudioTrack, businessName, previewSettings?.audioTracks, previewVideo?.audioUrl, profile])

  return { openSpeech, status }
}
