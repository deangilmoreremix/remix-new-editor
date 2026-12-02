// PersonalizeSidebar.jsx
//
// The drawer behind the "Personalize" edge tab. It is a NON-modal panel: no
// backdrop on desktop, so the page and its demo videos stay visible and the
// visitor watches them change as they type. On phones it is a bottom sheet.
//
// State flows one way: this component owns the form, writes the draft, and
// reports every change to `onChange` (the mount module forwards it to the
// overlay manager). It never touches the page's videos itself.

import { useEffect, useRef, useState } from 'react';
import { SAMPLE_INPUTS, MAX_FIELD_LENGTH, sanitizeField } from './personalizeLiveRecipes.js';
import { fetchBrandFromUrl, normalizeWebsiteUrl } from './brandDiscovery.js';
import { EMPTY_BRAND, readDraft, writeDraft } from './personalizeDraft.js';

const NO_INPUTS = { firstName: '', company: '', title: '', painPoint: '' };

function Field({ id, label, value, onChange, placeholder }) {
  return (
    <div>
      <label htmlFor={id} className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-white/50">{label}</label>
      <input
        id={id}
        type="text"
        value={value}
        maxLength={MAX_FIELD_LENGTH}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        autoComplete="off"
        className="mt-1 w-full rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-sm text-white placeholder:text-white/30 focus:border-[#d9ff00] focus:outline-none"
      />
    </div>
  );
}

export function PersonalizeSidebar({ open, onClose, onChange, onCta }) {
  const [draft] = useState(readDraft);
  const [inputs, setInputs] = useState(draft.inputs);
  const [brand, setBrand] = useState(draft.brand);
  const [website, setWebsite] = useState(draft.website);
  // First open turns the preview on; after that the visitor's choice sticks.
  const [enabled, setEnabled] = useState(draft.enabled !== false);
  const [lookup, setLookup] = useState({ status: 'idle', error: '' });

  const panelRef = useRef(null);
  const abortRef = useRef(null);

  // Report + remember every change.
  useEffect(() => {
    writeDraft({ inputs, brand, website, enabled });
    onChange({ inputs, brand, enabled });
  }, [inputs, brand, website, enabled, onChange]);

  useEffect(() => {
    if (open) panelRef.current?.querySelector('input')?.focus();
  }, [open]);

  useEffect(() => () => abortRef.current?.abort(), []);

  const setField = (key) => (value) => setInputs((prev) => ({ ...prev, [key]: sanitizeField(value) }));

  const autoFill = async () => {
    if (!normalizeWebsiteUrl(website)) {
      setLookup({ status: 'error', error: 'Enter a website like acme.com' });
      return;
    }
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setLookup({ status: 'loading', error: '' });
    try {
      const found = await fetchBrandFromUrl(website, { signal: controller.signal });
      setInputs((prev) => ({ ...prev, company: found.company || prev.company }));
      setBrand({ logo: found.logo, accent: found.accent });
      setEnabled(true);
      setLookup({ status: 'done', error: '' });
    } catch (err) {
      if (err?.name === 'AbortError') return;
      setLookup({ status: 'error', error: err?.message || 'Lookup failed. You can type your details instead.' });
    }
  };

  return (
    <aside
      ref={panelRef}
      id="sv-personalize-drawer"
      role="dialog"
      aria-modal="false"
      aria-label="Personalize the demos"
      aria-hidden={!open}
      inert={!open}
      className={`fixed z-[100] flex flex-col overflow-hidden border border-white/10 bg-[#0d0d10]/95 text-white shadow-2xl backdrop-blur transition-transform duration-200 motion-reduce:transition-none
        inset-x-0 bottom-0 max-h-[72vh] rounded-t-2xl
        sm:inset-y-0 sm:left-auto sm:right-0 sm:max-h-none sm:w-[360px] sm:rounded-none sm:rounded-l-2xl
        ${open ? 'translate-x-0 translate-y-0' : 'translate-y-full sm:translate-x-full sm:translate-y-0'}`}
    >
      <header className="flex items-start justify-between gap-3 border-b border-white/10 px-4 py-3">
        <div>
          <h2 className="text-base font-bold">See it personalized</h2>
          <p className="text-xs text-white/50">Watch the demos on this page update as you type. Free, no sign-up.</p>
        </div>
        <button type="button" onClick={onClose} aria-label="Close personalization panel" className="rounded-lg px-2.5 py-1 text-sm text-white/70 hover:bg-white/10">Close</button>
      </header>

      <form className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-4" onSubmit={(e) => e.preventDefault()}>
        <div>
          <label htmlFor="sv-pz-site" className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-white/50">Your website (optional)</label>
          <div className="mt-1 flex gap-2">
            <input
              id="sv-pz-site"
              type="text"
              inputMode="url"
              value={website}
              placeholder="acme.com"
              autoComplete="off"
              onChange={(e) => setWebsite(e.target.value.slice(0, 120))}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); autoFill(); } }}
              className="min-w-0 flex-1 rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-sm text-white placeholder:text-white/30 focus:border-[#d9ff00] focus:outline-none"
            />
            <button type="button" onClick={autoFill} disabled={lookup.status === 'loading'} className="shrink-0 rounded-lg border border-[#d9ff00] px-3 py-2 text-sm font-bold text-[#d9ff00] hover:bg-[#d9ff00]/10 disabled:opacity-60">
              {lookup.status === 'loading' ? 'Looking…' : 'Auto-fill'}
            </button>
          </div>
          <p className="mt-1 min-h-[1.25rem] text-xs" role="status" aria-live="polite">
            {lookup.status === 'error' && <span className="text-red-300">{lookup.error}</span>}
            {lookup.status === 'done' && <span className="text-[#d9ff00]">Pulled your brand from {website}</span>}
          </p>
        </div>

        <Field id="sv-pz-first" label="First name" value={inputs.firstName} onChange={setField('firstName')} placeholder="Alex" />
        <Field id="sv-pz-company" label="Company" value={inputs.company} onChange={setField('company')} placeholder="Acme Co" />
        <Field id="sv-pz-role" label="Role" value={inputs.title} onChange={setField('title')} placeholder="Founder" />
        <Field id="sv-pz-offer" label="Your offer or message" value={inputs.painPoint} onChange={setField('painPoint')} placeholder="Cut your editing time in half" />

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button type="button" onClick={() => { setInputs({ ...SAMPLE_INPUTS }); setBrand({ ...EMPTY_BRAND }); setEnabled(true); }} className="rounded-lg border border-white/15 px-3 py-1.5 text-xs text-white/70 hover:bg-white/10">Use sample data</button>
          <button type="button" onClick={() => { setInputs({ ...NO_INPUTS }); setBrand({ ...EMPTY_BRAND }); }} className="rounded-lg border border-white/15 px-3 py-1.5 text-xs text-white/70 hover:bg-white/10">Clear</button>
          <button type="button" role="switch" aria-checked={enabled} onClick={() => setEnabled((v) => !v)} className="ml-auto rounded-lg border border-white/15 px-3 py-1.5 text-xs text-white/80 hover:bg-white/10">
            Overlays: {enabled ? 'On' : 'Off'}
          </button>
        </div>
      </form>

      <footer className="border-t border-white/10 px-4 py-3">
        <p className="mb-2 text-xs text-white/50">Preview only. The full editor adds your own footage, voice and exports.</p>
        <button type="button" onClick={onCta} className="w-full rounded-lg border border-[#d9ff00] px-4 py-2 text-sm font-bold text-[#d9ff00] hover:bg-[#d9ff00]/10">
          Make this with my own video
        </button>
      </footer>
    </aside>
  );
}

export default PersonalizeSidebar;
