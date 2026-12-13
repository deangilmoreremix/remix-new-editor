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

const DEMO_PEOPLE = [
  { firstName: 'Alex', company: 'Acme Co', title: 'Founder', painPoint: 'Cut your editing time in half' },
  { firstName: 'Sam', company: 'Globex', title: 'Marketing lead', painPoint: 'Book 3x more demos' },
  { firstName: 'Priya', company: 'Northwind', title: 'CEO', painPoint: 'Your next launch, personalized' },
];

const BLANK = { firstName: '', company: '', title: '', painPoint: '' };

/** Still the untouched sample data (nothing the visitor typed). */
const isSample = (state) => state.sample === true;

export function createPersonalizeStore({ load = readDraft, save = writeDraft } = {}) {
  let state = load();
  const subs = new Set();

  const commit = (next, { persist = true } = {}) => {
    state = next;
    if (persist) save(state);
    subs.forEach((fn) => fn(state));
  };

  // First-touch auto-demo: cycles a few sample people over the videos so a visitor sees the effect
  // before typing anything. Nothing is saved, and any real action restores the visitor's state first.
  let epoch = 0;
  let demoTimer = 0;
  let before = null;
  const stopDemo = () => {
    clearTimeout(demoTimer);
    demoTimer = 0;
    if (before) {
      const s = before;
      before = null;
      commit({ ...s, demoing: false }, { persist: false });
    }
  };
  const act = (fn) => (...args) => { stopDemo(); return fn(...args); };

  const api = {
    get: () => state,
    subscribe(fn) {
      subs.add(fn);
      return () => subs.delete(fn);
    },
    /** Typing a value turns the preview on. */
    setInput(key, value) {
      // Until the visitor has typed, the fields hold sample data (Alex, Acme Co). Their first real input starts
      // from a blank form, so the video never mixes their name with someone else's company and offer.
      const base = isSample(state) ? BLANK : state.inputs;
      commit({ ...state, enabled: true, sample: false, inputs: { ...base, [key]: sanitizeField(value) } });
    },
    setWebsite(website) {
      if (String(website ?? '').slice(0, 120) !== state.website) epoch += 1;
      commit({ ...state, website: String(website ?? '').slice(0, 120) });
    },
    /** Result of the free website lookup. */
    applyBrand({ company, logo, accent, palette, photos }) {
      commit({
        ...state,
        enabled: true,
        sample: false,
        inputs: { ...(isSample(state) ? BLANK : state.inputs), company: company || (isSample(state) ? '' : state.inputs.company) },
        brand: { logo: logo || '', accent: accent || '', palette: Array.isArray(palette) ? palette : [], photos: Array.isArray(photos) ? photos : [] },
      });
    },
    /** Pick one of the discovered brand colours for the overlays. */
    setAccent(hex) {
      if (!/^#[0-9a-f]{6}$/i.test(hex)) return;
      commit({ ...state, enabled: true, brand: { ...state.brand, accent: hex.toLowerCase() } });
    },
    useSample() {
      epoch += 1;
      commit({ ...state, enabled: true, sample: true, inputs: { ...SAMPLE_INPUTS }, brand: { ...EMPTY_BRAND } });
    },
    /** Empties the fields and removes the overlays. */
    clear() {
      epoch += 1;
      commit({ ...state, enabled: false, sample: false, inputs: { ...BLANK }, brand: { ...EMPTY_BRAND }, view: 'after', approved: false, approvedSnapshot: '' });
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
  for (const k of ['setInput', 'setWebsite', 'applyBrand', 'setAccent', 'useSample', 'clear', 'setView', 'setSplit', 'approve', 'enable']) api[k] = act(api[k]);
  api.stopDemo = stopDemo;
  /** Bumps on Clear, sample data, a new website or a new lookup, so a slow lookup that finishes afterwards can tell it is stale. */
  api.epoch = () => epoch;
  /** Starts a website lookup: returns a token, and any earlier or later change (another lookup, a new website, Clear) makes it stale. */
  api.beginLookup = () => { epoch += 1; return epoch; };
  api.startDemo = () => {
    if (demoTimer || before || state.enabled !== null) return;
    before = state;
    let i = 0;
    const step = () => {
      if (i >= DEMO_PEOPLE.length * 2) { stopDemo(); return; }
      commit({ ...before, enabled: true, demoing: true, inputs: { ...DEMO_PEOPLE[i % DEMO_PEOPLE.length] } }, { persist: false });
      i += 1;
      demoTimer = setTimeout(step, 1500);
    };
    step();
  };
  return api;
}

export const personalizeStore = createPersonalizeStore();
