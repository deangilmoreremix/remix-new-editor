'use client';

import React from 'react';
import { KOKORO_VOICE_OPTIONS } from './VoiceProvider';
import { DEFAULT_PREFERENCES, type SmartSalesPreferences } from '../../lib/smartsales/preferences';

export interface SmartSalesPreferencesPanelProps {
  prefs: SmartSalesPreferences;
  onChange: (patch: Partial<SmartSalesPreferences>) => void | Promise<void>;
  error?: string | null;
}

const field = 'w-full rounded-xl border border-white/15 bg-[#12131a] px-3 py-2 text-sm text-white focus:border-primary focus:outline-none';
const DIFFS: Array<[SmartSalesPreferences['difficulty'], string]> = [['easy', 'Easy'], ['medium', 'Medium'], ['hard', 'Hard']];

/** User preferences for the studio: saved per customer on this device (IndexedDB) and applied by Free Practice and the page itself. */
export function SmartSalesPreferencesPanel({ prefs, onChange, error }: SmartSalesPreferencesPanelProps) {
  return (
    <section aria-labelledby="ss-prefs" data-testid="preferences" className="space-y-3">
      <h2 id="ss-prefs" className="text-base font-bold">Your preferences</h2>
      <p className="text-white/60">Saved on this device for your account. Free Practice starts with them; you can still change a call&apos;s setup each time.</p>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="pref-voice" className="mb-1 block text-xs font-semibold text-white/70">Customer voice</label>
          <select id="pref-voice" value={prefs.voiceId ?? ''} onChange={(e) => void onChange({ voiceId: e.target.value || null })} className={field}>
            <option value="">Default voice</option>
            {KOKORO_VOICE_OPTIONS.map((v) => <option key={v.id} value={v.id}>{v.name}, {v.gender}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="pref-motion" className="mb-1 block text-xs font-semibold text-white/70">Animations</label>
          <select id="pref-motion" value={prefs.reducedMotion} onChange={(e) => void onChange({ reducedMotion: e.target.value as SmartSalesPreferences['reducedMotion'] })} className={field}>
            <option value="system">Follow my device setting</option>
            <option value="on">Reduce motion</option>
            <option value="off">Allow motion</option>
          </select>
        </div>
        <fieldset>
          <legend className="mb-1 text-xs font-semibold text-white/70">Default difficulty</legend>
          <div className="flex flex-wrap gap-2">
            {DIFFS.map(([id, label]) => (
              <label key={id} className={`cursor-pointer rounded-full border px-4 py-1.5 text-sm font-semibold ${prefs.difficulty === id ? 'border-primary bg-primary/15 text-primary' : 'border-white/15 text-white/70'}`}>
                <input type="radio" name="pref-difficulty" value={id} checked={prefs.difficulty === id} onChange={() => void onChange({ difficulty: id })} className="sr-only" />
                {label}
              </label>
            ))}
          </div>
        </fieldset>
        <fieldset>
          <legend className="mb-1 text-xs font-semibold text-white/70">Speech mode</legend>
          <div className="flex flex-wrap gap-2">
            {([['text', 'Read the customer'], ['voice', 'Customer speaks aloud']] as const).map(([id, label]) => (
              <label key={id} className={`cursor-pointer rounded-full border px-4 py-1.5 text-sm font-semibold ${prefs.speechMode === id ? 'border-primary bg-primary/15 text-primary' : 'border-white/15 text-white/70'}`}>
                <input type="radio" name="pref-speech" value={id} checked={prefs.speechMode === id} onChange={() => void onChange({ speechMode: id })} className="sr-only" />
                {label}
              </label>
            ))}
          </div>
        </fieldset>
      </div>
      <div className="flex items-center gap-3">
        <button type="button" onClick={() => void onChange({ ...DEFAULT_PREFERENCES })} className="rounded-lg border border-white/10 px-3 py-1.5 text-xs font-semibold hover:bg-white/10">Reset preferences</button>
        {error ? <span role="alert" className="text-xs text-amber-300">{error}</span> : <span className="text-xs text-white/40">Saved automatically.</span>}
      </div>
    </section>
  );
}

export default SmartSalesPreferencesPanel;
