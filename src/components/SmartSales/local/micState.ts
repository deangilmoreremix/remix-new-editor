/** Pure helpers for microphone handling (unit-tested without a browser). */

export type MicPermission = 'prompt' | 'granted' | 'denied' | 'unsupported';
export type RecognitionEngine = 'web-speech' | 'whisper' | 'none';

/** 0..1 loudness from 8-bit time-domain analyser data (128 = silence). Speech sits around 0.05-0.4 RMS, so it is scaled up. */
export function levelFromTimeDomain(data: ArrayLike<number>): number {
  if (!data.length) return 0;
  let sum = 0;
  for (let i = 0; i < data.length; i++) { const v = (data[i] - 128) / 128; sum += v * v; }
  const rms = Math.sqrt(sum / data.length);
  return Math.min(1, rms * 3.2);
}

export interface MicErrorInfo { permission: MicPermission | null; message: string }
/** Maps getUserMedia / SpeechRecognition errors onto a permission state plus a human message. */
export function describeMicError(err: unknown): MicErrorInfo {
  const name = (err as { name?: string; error?: string } | null)?.name ?? (err as { error?: string } | null)?.error ?? '';
  switch (name) {
    case 'NotAllowedError': case 'SecurityError': case 'not-allowed': case 'service-not-allowed': case 'PermissionDeniedError':
      return { permission: 'denied', message: 'Microphone access is blocked. Allow it in your browser settings, or type your answer instead.' };
    case 'NotSupportedError':
      return { permission: null, message: 'The microphone cannot be used here (no permission prompt is available). Type your answer instead.' };
    case 'NotFoundError': case 'DevicesNotFoundError': case 'OverconstrainedError': case 'audio-capture':
      return { permission: null, message: 'No microphone was found (or the chosen one is unavailable). Plug one in, pick another device, or type your answer.' };
    case 'NotReadableError': case 'AbortError':
      return { permission: null, message: 'The microphone is busy in another app. Close it there and try again, or type your answer.' };
    case 'network':
      return { permission: null, message: 'Speech recognition needs a network connection in this browser. Download the on-device Whisper model, or type your answer.' };
    case 'no-speech':
      return { permission: null, message: 'No speech was detected. Check that the right microphone is selected and not muted, or type your answer.' };
    case 'language-not-supported':
      return { permission: null, message: 'This language is not supported by speech recognition. Type your answer instead.' };
    default:
      return { permission: null, message: `Microphone problem${name ? ` (${name})` : ''}. You can type your answer instead.` };
  }
}

/** Web Speech errors after which the browser's recogniser cannot be relied on right now (offline, speech service blocked, language missing). */
export const isWebSpeechOutage = (code: string): boolean => code === 'network' || code === 'service-not-allowed' || code === 'language-not-supported';

export function pickRecognitionEngine(o: { webSpeech: boolean; whisperReady: boolean; preferWhisper: boolean; hasMic: boolean }): RecognitionEngine {
  if (!o.hasMic) return 'none';
  if (o.whisperReady && (o.preferWhisper || !o.webSpeech)) return 'whisper';
  return o.webSpeech ? 'web-speech' : 'none';
}

/** Text input replaces the microphone when speech cannot work at all. */
export function needsTextFallback(o: { permission: MicPermission; supported: boolean }): boolean {
  return !o.supported || o.permission === 'denied' || o.permission === 'unsupported';
}

/** Barge-in: the user talks (sustained loud input) while the customer voice is playing. */
export function createBargeInDetector(threshold = 0.18, sustainTicks = 3) {
  let run = 0;
  return (level: number, speaking: boolean): boolean => {
    run = speaking && level >= threshold ? run + 1 : 0;
    if (run >= sustainTicks) { run = 0; return true; }
    return false;
  };
}

/** Joins final chunks without doubled spaces. */
export const joinText = (a: string, b: string): string => [a, b].map((s) => s.trim()).filter(Boolean).join(' ');
