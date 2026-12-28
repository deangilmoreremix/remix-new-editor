'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { SmartSalesStorage } from './Storage';
import { DEFAULT_PREFERENCES, loadPreferences, motionReduced, savePreferences, type SmartSalesPreferences } from '../../lib/smartsales/preferences';

/** The customer's saved preferences (IndexedDB) with an `update` that applies at once and saves in the background. */
export function useSmartSalesPreferences(storage: SmartSalesStorage | null) {
  const [prefs, setPrefs] = useState<SmartSalesPreferences>(DEFAULT_PREFERENCES);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const latest = useRef(prefs);
  latest.current = prefs;

  useEffect(() => {
    let off = false;
    setLoaded(false);
    loadPreferences(storage).then((p) => { if (!off) { setPrefs(p); setLoaded(true); } });
    return () => { off = true; };
  }, [storage]);

  const update = useCallback(async (patch: Partial<SmartSalesPreferences>) => {
    const next = { ...latest.current, ...patch };
    setPrefs(next);
    if (!storage) { setError('Sign in to keep your preferences between visits.'); return; }
    try { await savePreferences(storage, next); setError(null); } catch (e) { setError(e instanceof Error ? e.message : 'Could not save your preferences.'); }
  }, [storage]);

  const [systemReduced, setSystemReduced] = useState(false);
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setSystemReduced(mq.matches);
    const on = (e: MediaQueryListEvent) => setSystemReduced(e.matches);
    mq.addEventListener?.('change', on);
    return () => mq.removeEventListener?.('change', on);
  }, []);

  return { prefs, update, loaded, error, reduceMotion: motionReduced(prefs.reducedMotion, systemReduced) };
}
