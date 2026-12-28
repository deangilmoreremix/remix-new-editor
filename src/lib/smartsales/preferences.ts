// SmartSales AI user preferences, kept per customer in IndexedDB (the studio's own `settings` store, so they follow the same
// customer isolation as sessions and progress: another account on this browser never reads them).
//
//   voiceId       the customer voice Free Practice speaks with (null = the provider's default)
//   difficulty    the difficulty Free Practice starts at when nothing else (an Academy module, a deep link) chooses one
//   speechMode    'voice' = the customer speaks their lines aloud by default; 'text' = silent (the reply can still be dictated)
//   reducedMotion 'system' follows the operating system; 'on' / 'off' override it for this studio only
export type PracticeDifficulty = 'easy' | 'medium' | 'hard';
export type SpeechMode = 'text' | 'voice';
export type MotionPreference = 'system' | 'on' | 'off';

export interface SmartSalesPreferences {
  voiceId: string | null;
  difficulty: PracticeDifficulty;
  speechMode: SpeechMode;
  reducedMotion: MotionPreference;
}

export const PREFERENCES_KEY = 'preferences';
export const DEFAULT_PREFERENCES: SmartSalesPreferences = { voiceId: null, difficulty: 'medium', speechMode: 'text', reducedMotion: 'system' };

const DIFFICULTIES: readonly PracticeDifficulty[] = ['easy', 'medium', 'hard'];

/** Anything read back from storage: unknown keys dropped, bad values replaced by the default. */
export function sanitizePreferences(raw: unknown): SmartSalesPreferences {
  const r = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const voice = typeof r.voiceId === 'string' && /^[\w.:-]{1,120}$/.test(r.voiceId) ? r.voiceId : null;
  return {
    voiceId: voice,
    difficulty: DIFFICULTIES.includes(r.difficulty as PracticeDifficulty) ? (r.difficulty as PracticeDifficulty) : DEFAULT_PREFERENCES.difficulty,
    speechMode: r.speechMode === 'voice' ? 'voice' : 'text',
    reducedMotion: r.reducedMotion === 'on' || r.reducedMotion === 'off' ? r.reducedMotion : 'system',
  };
}

interface SettingsStore {
  getSetting<T = unknown>(key: string, fallback?: T): Promise<T | undefined>;
  setSetting(key: string, value: unknown): Promise<void>;
}

export async function loadPreferences(storage: SettingsStore | null | undefined): Promise<SmartSalesPreferences> {
  if (!storage) return { ...DEFAULT_PREFERENCES };
  try { return sanitizePreferences(await storage.getSetting(PREFERENCES_KEY)); } catch { return { ...DEFAULT_PREFERENCES }; }
}

export async function savePreferences(storage: SettingsStore, prefs: SmartSalesPreferences): Promise<SmartSalesPreferences> {
  const clean = sanitizePreferences(prefs);
  await storage.setSetting(PREFERENCES_KEY, clean);
  return clean;
}

/** Whether motion should be removed: the explicit choice, else the operating system's. */
export function motionReduced(pref: MotionPreference, systemPrefersReduced: boolean): boolean {
  return pref === 'on' ? true : pref === 'off' ? false : systemPrefersReduced;
}
