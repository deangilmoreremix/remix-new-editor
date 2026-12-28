/** Recorder state machine + MIME selection (pure, unit-tested). */

export type RecorderStatus = 'idle' | 'requesting' | 'recording' | 'paused' | 'stopped' | 'error';
export interface RecorderState { status: RecorderStatus; error: string | null }
export type RecorderEvent =
  | { type: 'request' } | { type: 'granted' } | { type: 'pause' } | { type: 'resume' }
  | { type: 'stop' } | { type: 'finished' } | { type: 'fail'; message: string } | { type: 'reset' };

export const initialRecorderState: RecorderState = { status: 'idle', error: null };

const NEXT: Record<RecorderStatus, Partial<Record<RecorderEvent['type'], RecorderStatus>>> = {
  idle: { request: 'requesting', fail: 'error' }, // a microphone test (no recording started) can fail too
  requesting: { granted: 'recording', fail: 'error', stop: 'idle' },
  recording: { pause: 'paused', stop: 'recording', finished: 'stopped', fail: 'error' },
  paused: { resume: 'recording', stop: 'paused', finished: 'stopped', fail: 'error' },
  stopped: { request: 'requesting', reset: 'idle' },
  error: { request: 'requesting', reset: 'idle' },
};

/** Illegal transitions are ignored (e.g. pause while idle), so UI double-clicks cannot corrupt the state. */
export function recorderReducer(s: RecorderState, e: RecorderEvent): RecorderState {
  const next = NEXT[s.status][e.type];
  if (!next) return s;
  return { status: next, error: e.type === 'fail' ? e.message : e.type === 'request' || e.type === 'reset' ? null : s.error };
}

export const MIME_CANDIDATES = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/ogg', 'audio/mp4'] as const;
export function pickMimeType(isSupported?: (t: string) => boolean): string {
  if (!isSupported) return '';
  return MIME_CANDIDATES.find((t) => isSupported(t)) ?? '';
}

export function extensionFor(mime: string): string {
  if (mime.includes('ogg')) return 'ogg';
  if (mime.includes('mp4')) return 'm4a';
  if (mime.includes('wav')) return 'wav';
  return 'webm';
}

export const fmtDuration = (ms: number): string => {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
