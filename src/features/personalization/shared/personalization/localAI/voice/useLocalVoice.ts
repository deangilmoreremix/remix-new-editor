import { useCallback, useEffect, useRef, useState } from 'react'
import { LocalVoiceEngine, type VoiceModelManager } from './LocalVoiceEngine'
import { idbStore } from './voiceCache'

export interface LocalVoiceModelState { status: string; consent: boolean; cached: boolean; progress: number; message: string; error?: string }

/**
 * Lazily creates the shared LocalVoiceEngine. Nothing is imported or downloaded until `ensure()` is called by a user action;
 * opening the modal never loads a model. The model manager is the app-wide one from CineGen (consent, cache, cancel, WebGPU->WASM fallback).
 */
export function useLocalVoice() {
  const engineRef = useRef<LocalVoiceEngine | null>(null)
  const [engine, setEngine] = useState<LocalVoiceEngine | null>(null)
  const [state, setState] = useState<LocalVoiceModelState | null>(null)

  const ensure = useCallback(async (): Promise<LocalVoiceEngine> => {
    if (engineRef.current) return engineRef.current
    const { getAudioModelManager } = await import('../../../../../../cinegen/lib/local-ai/audio-runtime')
    const manager = getAudioModelManager() as unknown as VoiceModelManager
    const e = new LocalVoiceEngine({ manager, cache: idbStore() })
    engineRef.current = e
    setEngine(e)
    setState(e.modelState())
    return e
  }, [])

  useEffect(() => {
    if (!engine) return
    return engine.subscribe(() => setState({ ...engine.modelState() }))
  }, [engine])

  useEffect(() => () => engineRef.current?.cancelAll(), [])

  return { engine, state, ensure }
}
