'use client';
import { useEffect, useState } from 'react';
import type { SmartSalesStorage } from './Storage';
import { loadRecords, safeStorage } from './sessionData';
import type { SessionRecord } from '../../lib/smartsales/reports';

/** The storage for this customer, or null (with `error`) when the id is empty or the browser blocks storage. */
export function useSmartSalesStorage(customerId: string): { storage: SmartSalesStorage | null; error: string | null } {
  const [state, setState] = useState<{ storage: SmartSalesStorage | null; error: string | null }>(() => {
    const s = safeStorage(customerId);
    return { storage: s, error: s ? null : 'Sign in to save your practice on this device.' };
  });
  useEffect(() => {
    const s = safeStorage(customerId);
    setState({ storage: s, error: s ? null : 'Sign in to save your practice on this device.' });
  }, [customerId]);
  return state;
}

/** Saved sessions (newest first) for the dashboard and reports, with a `reload` for after a delete or import. */
export function useSessionRecords(storage: SmartSalesStorage | null) {
  const [records, setRecords] = useState<SessionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let cancelled = false;
    if (!storage) { setRecords([]); setLoading(false); return; }
    setLoading(true);
    loadRecords(storage).then((r) => { if (!cancelled) { setRecords(r); setError(null); setLoading(false); } })
      .catch(() => { if (!cancelled) { setError('Your saved sessions could not be read on this device.'); setLoading(false); } });
    return () => { cancelled = true; };
  }, [storage, tick]);
  return { records, loading, error, reload: () => setTick((t) => t + 1) };
}
