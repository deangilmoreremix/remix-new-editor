// src/components/outreach/GreetingCoverPanel.js
//
// VO-09: the settings for the name card and the greeting cover (voice step, under "Lip sync"). It only edits draft.greetingCover; the clips are
// made by lib/outreach/greetingCover.js when the campaign is generated. Nothing here is paid and nothing is sent. No lip-sync: the cover hides
// the mouth while the synthetic greeting plays instead of pretending it says the name.
import { usesBackground } from '../../lib/outreach/draft.js';
import { COVER_MODES, COVER_NOTE, CUTAWAY_ASSETS, CARD_SPOTS, CARD_TEMPLATES, DISCLOSURE_TEXT, coverProblem, normalizeGreetingCover } from '../../lib/outreach/greetingCover.js';

/** @param {{ getDraft:()=>object, persist:()=>void, rerender:()=>void, ui:{ el:Function, toggle:Function } }} o */
export function createGreetingCoverPanel({ getDraft, persist, rerender, ui }) {
  const { el, toggle } = ui;
  const cover = () => normalizeGreetingCover(getDraft().greetingCover);
  const set = (patch) => { const d = getDraft(); const c = cover(); d.greetingCover = normalizeGreetingCover({ ...c, ...patch }); d.campaign = null; persist(); rerender(); };
  const row = (label, control, attr) => { const r = el('div', 'flex flex-wrap items-center gap-2 text-[15px]'); if (attr) r.setAttribute(attr, ''); r.append(el('span', 'flex-1', label), control); return r; };
  const select = (label, value, options, fn, attr) => {
    const s = el('select', 'rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1.5 text-sm text-white'); s.setAttribute('aria-label', label); if (attr) s.setAttribute(attr, '');
    for (const [v, t] of options) { const o = el('option', 'bg-neutral-900', t); o.value = v; o.selected = v === value; s.appendChild(o); }
    s.addEventListener('change', () => fn(s.value)); return s;
  };
  const check = (label, on, fn, attr) => { const l = el('label', 'flex items-center gap-2 text-xs text-white/80'); const b = el('input'); b.type = 'checkbox'; b.checked = !!on; if (attr) b.setAttribute(attr, ''); b.addEventListener('change', () => fn(b.checked)); l.append(b, el('span', '', label)); return l; };

  function render() {
    const d = getDraft(); const c = cover();
    const root = el('div', 'flex flex-col gap-2 rounded-xl border border-white/10 bg-white/[0.03] p-3'); root.setAttribute('data-outreach-greeting-cover', '');
    if (d.kind === 'same') return el('div');
    root.append(el('h4', 'text-sm font-bold', 'Name card and greeting cover'), el('p', 'text-[11px] text-white/55', COVER_NOTE));

    root.appendChild(row('Name card', toggle(c.nameCard.on, (on) => set({ nameCard: { ...c.nameCard, on } }), { label: 'Name card' }), 'data-greeting-name-card'));
    if (c.nameCard.on) {
      const opts = el('div', 'flex flex-wrap items-center gap-3');
      opts.append(
        check('Add their company', c.nameCard.company, (company) => set({ nameCard: { ...c.nameCard, company } }), 'data-greeting-card-company'),
        select('Name card style', c.nameCard.template, CARD_TEMPLATES.map((t) => [t.id, t.label]), (template) => set({ nameCard: { ...c.nameCard, template } }), 'data-greeting-card-style'),
        select('Name card position', c.nameCard.position, Object.entries(CARD_SPOTS).map(([k, v]) => [k, v.label]), (position) => set({ nameCard: { ...c.nameCard, position } }), 'data-greeting-card-position'),
      );
      root.append(opts, el('p', 'text-[11px] text-white/45', 'Shown only while the greeting plays. A prospect without a first name does not get a card: a name is never made up.'));
    }

    root.appendChild(row('While the greeting plays', select('Greeting cover', c.mode, COVER_MODES, (mode) => set({ mode }), 'data-greeting-cover-mode')));
    if (c.mode === 'freeze') {
      root.append(check('Add a very slow push-in so the still does not look like a frozen video', c.drift, (drift) => set({ drift }), 'data-greeting-cover-drift'),
        el('p', 'text-[11px] text-white/45', 'A still of your recording is held on screen. Your recording is not changed. The still is made when you generate the videos.'));
    }
    if (c.mode === 'cutaway') {
      root.append(row('Picture', select('Cutaway picture', c.cutaway.asset, CUTAWAY_ASSETS.map((a) => [a.key, a.label]), (asset) => set({ cutaway: { asset } }), 'data-greeting-cover-asset')),
        el('p', 'text-[11px] text-white/45', 'Shows the picture you chose for each prospect on the research card, on a plain dark card, while the greeting plays. A prospect without one sees just the dark card. The cover does not show a name: turn the Name card on to show it. With a website background it also covers the camera bubble.'));
    }

    root.appendChild(row(`Caption “${DISCLOSURE_TEXT}”`, toggle(c.disclosure.on, (on) => set({ disclosure: { on } }), { label: 'Disclosure caption' }), 'data-greeting-disclosure'));
    if (c.disclosure.on) root.appendChild(el('p', 'text-[11px] text-white/45', 'A small line you can show viewers while the synthetic greeting plays. Off by default.'));

    const personal = d.kind !== 'same' && /\{\{/.test(String(d.greeting || ''));
    const problem = coverProblem(c, { synced: !!d.voice?.lipsync, website: usesBackground(d), personal, greetingSeconds: Number(d.voice?.fallbackDuration) || 0, videoSeconds: Number(d.video?.duration) || 0 });
    if (problem) { const p = el('p', 'text-xs text-amber-300/90', problem); p.setAttribute('data-greeting-cover-problem', ''); root.appendChild(p); }
    return root;
  }
  // Public actions for the Greeting-vs-mouth advice buttons (OutreachStudio wires them). Each changes only these settings and returns what it did.
  /** Turn the name card on (its other choices stay). */
  const enableNameCard = () => { if (!cover().nameCard.on) set({ nameCard: { ...cover().nameCard, on: true } }); return true; };
  /** Hold a still of the presenter; their picture instead when a website background does not let the recording fill the frame. Returns the mode now set. */
  const chooseCover = () => { const mode = usesBackground(getDraft()) ? 'cutaway' : 'freeze'; if (cover().mode !== mode) set({ mode }); return mode; };
  return { render, enableNameCard, chooseCover };
}
