/** Pure state machine for the on-device (Kokoro / Whisper) model download lifecycle, plus engine selection. */

export type ModelStatus = 'idle' | 'consent-needed' | 'downloading' | 'ready' | 'error' | 'unsupported';
export interface ModelState { status: ModelStatus; progress: number; cached: boolean; error: string | null }

export type ModelEvent =
  | { type: 'probe'; supported: boolean; cached: boolean }
  | { type: 'request-download' }
  | { type: 'confirm' }
  | { type: 'decline' }
  | { type: 'progress'; fraction: number }
  | { type: 'ready' }
  | { type: 'fail'; message: string }
  | { type: 'cancel' }
  | { type: 'removed' };

export const initialModelState: ModelState = { status: 'idle', progress: 0, cached: false, error: null };

export function modelReducer(s: ModelState, e: ModelEvent): ModelState {
  if (s.status === 'unsupported' && e.type !== 'probe') return s;
  switch (e.type) {
    case 'probe': return e.supported ? { ...s, status: s.status === 'ready' ? 'ready' : 'idle', cached: e.cached } : { ...s, status: 'unsupported', cached: false };
    case 'request-download':
      // a model that is already stored needs no consent and no download; anything else must ask first
      if (s.status === 'downloading' || s.status === 'ready') return s;
      return s.cached ? { ...s, status: 'downloading', progress: 0, error: null } : { ...s, status: 'consent-needed', error: null };
    case 'confirm': return s.status === 'consent-needed' ? { ...s, status: 'downloading', progress: 0, error: null } : s;
    case 'decline': return s.status === 'consent-needed' ? { ...s, status: 'idle' } : s;
    case 'progress': return s.status === 'downloading' ? { ...s, progress: Math.max(s.progress, Math.min(1, e.fraction)) } : s;
    case 'ready': return { status: 'ready', progress: 1, cached: true, error: null };
    case 'fail': return { ...s, status: 'error', error: e.message };
    case 'cancel': return s.status === 'downloading' ? { ...s, status: 'idle', progress: 0 } : s;
    case 'removed': return { status: 'idle', progress: 0, cached: false, error: null };
  }
}

export type SpeechEngine = 'kokoro' | 'browser' | 'none';
/** A Kokoro voice only plays when Kokoro is loaded; otherwise the browser voice of the same gender is used. */
export function chooseSpeechEngine(o: { voiceEngine: 'kokoro' | 'browser' | undefined; kokoroReady: boolean; hasSynthesis: boolean }): SpeechEngine {
  if (o.voiceEngine === 'kokoro' && o.kokoroReady) return 'kokoro';
  return o.hasSynthesis ? 'browser' : 'none';
}
