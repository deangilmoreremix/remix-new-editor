// [remix] Contacts for the new editor: the Personalize window's clients (synced into the contact store), the "Preview as" choice,
// and the active profile the overlay renderer resolves {{tokens}} against. Plain JS core shared with the classic editor.
import { useCallback, useEffect, useMemo, useState } from 'react';
// @ts-expect-error plain JS contact store
import * as store from '../../lib/contactStore.js';
// @ts-expect-error plain JS studio -> contact sync
import { createContactSync } from '../../lib/editor/personalize/clientSync.js';

export interface PersonalizationContact { id: string; name: string }
export type Profile = Record<string, unknown>;

const readContacts = (): PersonalizationContact[] =>
  (store.listContacts() as Array<{ id: string; name?: string; firstName?: string; company?: string }>).map((c) => ({ id: String(c.id), name: c.name || [c.firstName, c.company].filter(Boolean).join(' · ') || String(c.id) }));

let sync: ReturnType<typeof createContactSync> | null = null;
const getSync = () => (sync ??= createContactSync({ store, onChange: () => window.dispatchEvent(new CustomEvent('remix:contact-changed', { detail: { synced: true } })) }));

export function usePersonalization() {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const bump = () => setTick((n) => n + 1);
    void getSync().run().then(bump);
    window.addEventListener('remix:contact-changed', bump);
    window.addEventListener('storage', bump);
    // the Personalize window saves into its own storage: re-sync cheaply while it may be open
    const timer = window.setInterval(() => getSync().check(), 2000);
    return () => { window.removeEventListener('remix:contact-changed', bump); window.removeEventListener('storage', bump); window.clearInterval(timer); };
  }, []);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const contacts = useMemo(readContacts, [tick]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const activeId = useMemo<string | null>(() => store.getSelectedContactId(), [tick]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const profile = useMemo<Profile | null>(() => (activeId ? (store.getProfile(activeId) as Profile | null) : null), [activeId, tick]);
  const selectContact = useCallback((id: string | null) => { store.selectContact(id); }, []);
  return { contacts, activeId, profile, selectContact };
}
