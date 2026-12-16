// personalizeDraft.js
//
// What the visitor typed, remembered across pages in this browser only.
// localStorage is a convenience: every call is guarded and the feature works
// (just without memory) when storage is blocked or full.

import { SAMPLE_INPUTS, sanitizeInputs } from './personalizeLiveRecipes.js';

const KEY = 'sv:personalize-sidebar:v1';

export const EMPTY_BRAND = Object.freeze({ logo: '', accent: '', palette: [], photos: [] });

export function defaultDraft() {
  return { inputs: { ...SAMPLE_INPUTS }, sample: true, brand: { ...EMPTY_BRAND }, website: '', enabled: null, view: 'after', splitPos: 50, approved: false, approvedSnapshot: '' };
}

/** `enabled`: null = never chosen (opening the drawer turns it on), true/false = the visitor's choice. */
export function readDraft() {
  const base = defaultDraft();
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (!raw || typeof raw !== 'object') return base;
    const inputs = { ...base.inputs, ...sanitizeInputs(raw.inputs || {}) };
    return {
      inputs,
      // Drafts saved before the flag existed fall back to comparing the values once.
      sample: typeof raw.sample === 'boolean' ? raw.sample : Object.keys(SAMPLE_INPUTS).every((k) => (inputs[k] ?? '') === SAMPLE_INPUTS[k]),
      brand: {
        logo: typeof raw.brand?.logo === 'string' ? raw.brand.logo : '',
        accent: typeof raw.brand?.accent === 'string' ? raw.brand.accent : '',
        palette: Array.isArray(raw.brand?.palette) ? raw.brand.palette.filter((c) => /^#[0-9a-f]{6}$/i.test(c)).slice(0, 6) : [],
        photos: Array.isArray(raw.brand?.photos)
          ? raw.brand.photos.filter((p) => p && typeof p.url === 'string' && /^https:\/\//i.test(p.url) && p.url.length <= 600).slice(0, 12).map((p) => ({ url: p.url, kind: typeof p.kind === 'string' ? p.kind : 'photo' }))
          : [],
      },
      website: typeof raw.website === 'string' ? raw.website.slice(0, 120) : '',
      enabled: typeof raw.enabled === 'boolean' ? raw.enabled : null,
      view: 'after',
      // The compare view always starts on After; the divider position and the approval (with what was approved) are remembered.
      splitPos: Number.isFinite(raw.splitPos) ? Math.max(5, Math.min(95, Math.round(raw.splitPos))) : base.splitPos,
      approved: raw.approved === true && typeof raw.approvedSnapshot === 'string',
      approvedSnapshot: typeof raw.approvedSnapshot === 'string' ? raw.approvedSnapshot.slice(0, 8000) : '',
    };
  } catch {
    return base;
  }
}

export function writeDraft(draft) {
  try {
    localStorage.setItem(KEY, JSON.stringify(draft));
  } catch { /* storage is a convenience only */ }
}
