/**
 * Authorization and labelling for synthetic voices.
 *
 * - Cloning a voice requires an explicit, recorded attestation from the user that they own the voice or hold the speaker's permission.
 * - Cloning is refused outright when the engine does not support it (no engine currently does; see modelCapabilityRegistry).
 * - Every generated clip carries an "AI generated" label so exports and players can disclose it.
 * - Reference voice samples are processed locally and are never uploaded by this module.
 */
export interface VoiceConsentRecord {
  /** What the sample is called (file name or a label the user typed). */
  sampleLabel: string
  /** Who the speaker is, as stated by the user. */
  speaker: string
  /** The attestation text the user accepted. */
  attestation: string
  grantedAt: number
}

export const VOICE_ATTESTATION =
  'I own this voice, or the speaker has given me permission to create synthetic speech in their voice for this use.'

export class VoiceAuthorizationError extends Error {
  constructor(public code: 'cloning-unsupported' | 'consent-required' | 'consent-invalid', message: string) {
    super(message)
    this.name = 'VoiceAuthorizationError'
  }
}

export function recordConsent(input: { sampleLabel: string; speaker: string; accepted: boolean }, now = Date.now()): VoiceConsentRecord {
  if (!input.accepted) throw new VoiceAuthorizationError('consent-required', 'Confirm you have permission to use this voice before cloning it.')
  if (!input.sampleLabel.trim() || !input.speaker.trim()) throw new VoiceAuthorizationError('consent-invalid', 'Name the voice sample and the speaker.')
  return { sampleLabel: input.sampleLabel.trim(), speaker: input.speaker.trim(), attestation: VOICE_ATTESTATION, grantedAt: now }
}

/** Throws unless this engine can clone AND the user has recorded consent for the sample. */
export function assertCanClone(engineSupportsCloning: boolean, consent: VoiceConsentRecord | null | undefined): void {
  if (!engineSupportsCloning) {
    throw new VoiceAuthorizationError('cloning-unsupported', 'Voice cloning is not available with the current local voice engine.')
  }
  if (!consent || consent.attestation !== VOICE_ATTESTATION) {
    throw new VoiceAuthorizationError('consent-required', 'Confirm you have permission to use this voice before cloning it.')
  }
}

export interface AiAudioLabel { aiGenerated: true; engine: string; model: string; voice: string; generatedAt: number }

export const aiAudioLabel = (engine: string, model: string, voice: string, now = Date.now()): AiAudioLabel => ({
  aiGenerated: true, engine, model, voice, generatedAt: now,
})
