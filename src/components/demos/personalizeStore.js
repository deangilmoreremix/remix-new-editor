// personalizeStore.js
//
// One shared set of personalization details for the whole page. Every card's
// sidebar reads and writes it, so typing in one card personalizes them all,
// and it is remembered across pages (localStorage, guarded by personalizeDraft).

import { SAMPLE_INPUTS, sanitizeField } from './personalizeLiveRecipes.js';
import { EMPTY_BRAND, readDraft, writeDraft } from './personalizeDraft.js';

export const VIEWS = ['before', 'after', 'split'];
const snapshotOf = (s) => JSON.stringify([s.inputs, s.brand?.accent || '', s.brand?.logo || '']);
/** True when the visitor approved, then changed something. */
export const isApprovalStale = (s) => s.approved === true && s.approvedSnapshot !== snapshotOf(s);

const BLANK = { firstName: '', company: '', title: '', painPoint: '' };

export function createPersonalizeStore({ load = readDraft, save = writeDraft } = {}) {
  let state = load();
  const subs = new Set();

  const commit = (next) => {
    state = next;
    save(state);
    subs.forEach((fn) => fn(state));
  };

  return {
    get: () => state,
    subscribe(fn) {
      subs.add(fn);
      return () => subs.delete(fn);
    },
    /** Typing a value turns the preview on. */
    setInput(key, value) {
      commit({ ...state, enabled: true, inputs: { ...state.inputs, [key]: sanitizeField(value) } });
    },
    setWebsite(website) {
      commit({ ...state, website: String(website ?? '').slice(0, 120) });
    },
    /** Result of the free website lookup. */
    applyBrand({ company, logo, accent, palette }) {
      commit({
        ...state,
        enabled: true,
        inputs: { ...state.inputs, company: company || state.inputs.company },
        brand: { logo: logo || '', accent: accent || '', palette: Array.isArray(palette) ? palette : [] },
      });
    },
    /** Pick one of the discovered brand colours for the overlays. */
    setAccent(hex) {
      if (!/^#[0-9a-f]{6}$/i.test(hex)) return;
      commit({ ...state, enabled: true, brand: { ...state.brand, accent: hex.toLowerCase() } });
    },
    useSample() {
      commit({ ...state, enabled: true, inputs: { ...SAMPLE_INPUTS }, brand: { ...EMPTY_BRAND } });
    },
    /** Empties the fields and removes the overlays. */
    clear() {
      commit({ ...state, enabled: false, inputs: { ...BLANK }, brand: { ...EMPTY_BRAND }, view: 'after', approved: false, approvedSnapshot: '' });
    },
    /** Before = the clip as is, After = with the personalization, Split = draggable divider. */
    setView(view) {
      if (VIEWS.includes(view)) commit({ ...state, view });
    },
    setSplit(pos) {
      const n = Number(pos);
      if (Number.isFinite(n)) commit({ ...state, splitPos: Math.max(5, Math.min(95, Math.round(n))) });
    },
    /** Pin the current details ("Approve and keep"). */
    approve() {
      commit({ ...state, approved: true, approvedSnapshot: snapshotOf(state) });
    },
    /** Make sure the preview is on (first time a sidebar is opened). */
    enable() {
      if (state.enabled !== true) commit({ ...state, enabled: true });
    },
  };
}

export const personalizeStore = createPersonalizeStore();
