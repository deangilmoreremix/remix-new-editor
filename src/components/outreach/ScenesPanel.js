// apps/video-outreach/src/components/outreach/ScenesPanel.js
//
// Campaign-level settings for the pictures in the video (opening / closing frame, product / service / location scenes, brand overlay) and for what
// each prospect's video page shows (brand colour and logo, galleries, background, introduction, proposal, offer). Plus "Prepare pictures" (fill empty
// picture slots from the scan's own labels, only when you press it), counts of who will get what, and saved, reusable profiles.
// It changes nothing by itself and sends nothing.
import { SCENE_KINDS, normalizeScenes } from '../../lib/outreach/scenes.js';
import { GALLERY_KINDS, normalizePage, pageCoverage, saveProfile, removeProfile, loadProfile } from '../../lib/outreach/pageProfile.js';

const LS_KEY = 'outreach.pageProfiles.v1';
const readSaved = () => { try { const v = JSON.parse(globalThis.localStorage?.getItem(LS_KEY) || '[]'); return Array.isArray(v) ? v.filter((p) => p && typeof p.name === 'string') : []; } catch { return []; } };
const writeSaved = (list) => { try { globalThis.localStorage?.setItem(LS_KEY, JSON.stringify(list.slice(0, 30))); } catch { /* private window: the campaign copy still works */ } };

/** @param {{ getDraft:()=>object, persist:()=>void, rerender:()=>void, ui:object, prepare:(ids:string[])=>number, valuesFor:(c:object)=>object, selected:Set<string> }} o */
export function createScenesPanel({ getDraft, persist, rerender, ui, prepare, valuesFor, selected }) {
  const { el, button, card, field, textInput } = ui;
  const state = { open: false, message: '', name: '' };
  const draft = () => getDraft();
  const set = (patch) => { const d = draft(); Object.assign(d, patch.pageSettings ? { ...patch, pageSettings: normalizePage(patch.pageSettings) } : patch, patch.scenes ? { scenes: normalizeScenes(patch.scenes) } : {}); d.campaign = null; persist(); rerender(); };
  const scenes = () => normalizeScenes(draft().scenes); const page = () => normalizePage(draft().pageSettings);
  const check = (label, on, fn, attr) => { const l = el('label', 'flex items-center gap-2 text-xs text-white/80'); const b = el('input'); b.type = 'checkbox'; b.checked = !!on; if (attr) b.setAttribute(attr, ''); b.addEventListener('change', () => fn(b.checked)); l.append(b, el('span', '', label)); return l; };
  const number = (label, value, min, max, step, fn, attr) => { const i = el('input', 'w-16 rounded-lg border border-white/10 bg-white/[0.04] px-2 py-1 text-xs text-white'); i.type = 'number'; i.min = min; i.max = max; i.step = step; i.value = value; i.setAttribute('aria-label', label); if (attr) i.setAttribute(attr, ''); i.addEventListener('change', () => fn(Number(i.value))); return i; };
  const select = (label, value, options, fn, attr) => { const s = el('select', 'rounded-lg border border-white/10 bg-white/[0.04] px-2 py-1 text-xs text-white'); s.setAttribute('aria-label', label); if (attr) s.setAttribute(attr, ''); for (const [v, t] of options) { const o = el('option', '', t); o.value = v; o.selected = v === value; s.appendChild(o); } s.addEventListener('change', () => fn(s.value)); return s; };

  function render() {
    const d = draft(); const sc = scenes(); const pg = page();
    const root = card('Pictures in the video and on the page'); root.setAttribute('data-outreach-scenes', '');
    const toggle = button(state.open ? 'Hide' : 'Show', { small: true }); toggle.setAttribute('data-outreach-scenes-toggle', ''); toggle.addEventListener('click', () => { state.open = !state.open; rerender(); });
    root.appendChild(el('p', 'text-xs text-white/60', 'Add the pictures you chose for each prospect (on the research card) to their video and to their page. A prospect without that picture simply does not get it. Nothing is sent.'));
    root.appendChild(toggle); if (!state.open) return root;

    // ---- video scenes
    const vid = el('div', 'flex flex-col gap-2'); vid.appendChild(el('h4', 'text-sm font-bold', 'In the video'));
    for (const k of SCENE_KINDS) {
      const row = el('div', 'flex flex-wrap items-center gap-2'); row.setAttribute(`data-outreach-scene-${k.key}`, '');
      row.appendChild(check(k.label, sc[k.key].on, (on) => set({ scenes: { ...sc, [k.key]: { ...sc[k.key], on } } }), `data-outreach-scene-on-${k.key}`));
      if (sc[k.key].on) {
        if (!['opening', 'closing'].includes(k.key)) { row.appendChild(el('span', 'text-[11px] text-white/50', 'from')); row.appendChild(number(`${k.label} start seconds`, sc[k.key].start, 0, 600, 0.5, (n) => set({ scenes: { ...sc, [k.key]: { ...sc[k.key], start: n } } }))); }
        row.appendChild(el('span', 'text-[11px] text-white/50', 'for')); row.appendChild(number(`${k.label} seconds`, sc[k.key].seconds, 0.5, 30, 0.5, (n) => set({ scenes: { ...sc, [k.key]: { ...sc[k.key], seconds: n } } })));
        row.appendChild(el('span', 'text-[11px] text-white/50', 's'));
        if (!['opening', 'closing'].includes(k.key)) row.appendChild(select(`${k.label} layout`, sc[k.key].mode, [['pip', 'In a corner'], ['full', 'Whole screen (a new background for a while)']], (mode) => set({ scenes: { ...sc, [k.key]: { ...sc[k.key], mode } } })));
      }
      vid.appendChild(row);
    }
    const ov = el('div', 'flex flex-wrap items-center gap-2'); ov.appendChild(check('Brand overlay: their logo in a corner', sc.overlay.on, (on) => set({ scenes: { ...sc, overlay: { ...sc.overlay, on } } }), 'data-outreach-scene-on-overlay'));
    if (sc.overlay.on) ov.appendChild(select('Overlay corner', sc.overlay.position, [['bl', 'Bottom left'], ['br', 'Bottom right'], ['tl', 'Top left']], (position) => set({ scenes: { ...sc, overlay: { ...sc.overlay, position } } })));
    vid.appendChild(ov); root.appendChild(vid);

    // ---- page
    const pgBox = el('div', 'flex flex-col gap-2'); pgBox.appendChild(el('h4', 'text-sm font-bold', 'On their video page'));
    pgBox.appendChild(check('Show these on each prospect’s page', pg.on, (on) => set({ pageSettings: { ...pg, on } }), 'data-outreach-page-on'));
    if (pg.on) {
      pgBox.appendChild(check('Their brand colour and logo', pg.brand, (brand) => set({ pageSettings: { ...pg, brand } }), 'data-outreach-page-brand'));
      pgBox.appendChild(check('A background picture', pg.background, (background) => set({ pageSettings: { ...pg, background } }), 'data-outreach-page-background'));
      for (const g of GALLERY_KINDS) pgBox.appendChild(check(`${g.label} pictures`, pg.gallery[g.key], (on) => set({ pageSettings: { ...pg, gallery: { ...pg.gallery, [g.key]: on } } }), `data-outreach-page-gallery-${g.key}`));
      const mk = (key, label, hint) => { const i = textInput(pg[key], label); i.setAttribute('aria-label', label); i.setAttribute(`data-outreach-page-${key}`, ''); i.addEventListener('change', () => set({ pageSettings: { ...pg, [key]: i.value } })); return field(label, i, hint); };
      pgBox.appendChild(mk('intro', 'Introduction (you may use {{firstName}}, {{company}} …)', 'A short hello above the video.'));
      pgBox.appendChild(mk('proposal', 'Proposal', 'What you suggest doing together, in your words.'));
      pgBox.appendChild(mk('offer', 'Your offer', 'Your own offer. A prospect’s advertised offer is never shown as yours.'));
    }
    root.appendChild(pgBox);

    // ---- who gets what
    const contacts = d.contacts || []; const values = Object.fromEntries(contacts.map((c) => [String(c.id), valuesFor(c)]));
    const cov = pageCoverage(pg, values);
    const have = (key) => contacts.filter((c) => values[String(c.id)]?.[key]).length;
    const lines = [];
    for (const k of SCENE_KINDS) if (sc[k.key].on) lines.push(`${k.label}: ${have(k.token)} of ${contacts.length}`);
    if (sc.overlay.on) lines.push(`Logo overlay: ${have('logoUrl')} of ${contacts.length}`);
    if (pg.on) { if (pg.brand) lines.push(`Brand colour or logo on page: ${cov.brand} of ${cov.total}`); if (pg.background) lines.push(`Page background: ${cov.background} of ${cov.total}`); for (const g of GALLERY_KINDS) if (pg.gallery[g.key]) lines.push(`${g.label} gallery: ${cov[g.key]} of ${cov.total}`); }
    if (lines.length) { const cv = el('p', 'text-xs text-white/70', lines.join(' · ')); cv.setAttribute('data-outreach-scenes-coverage', ''); root.appendChild(cv); }

    // ---- prepare pictures (only on click, only empty slots, only for the prospects selected above)
    const prep = button('Prepare pictures for selected', { small: true }); prep.setAttribute('data-outreach-scenes-prepare', ''); prep.disabled = !selected.size;
    prep.addEventListener('click', () => { const n = prepare([...selected]); state.message = n ? `Suggested ${n} picture${n === 1 ? '' : 's'} from the scan’s labels. Look at them on each prospect’s details, and change or clear any.` : 'Nothing to suggest: every slot is filled, or the scan has no labelled picture for it.'; rerender(); });
    root.appendChild(prep); if (state.message) root.appendChild(el('p', 'text-xs text-white/70', state.message));

    // ---- reusable profiles
    const saved = [...(Array.isArray(d.pageProfiles) ? d.pageProfiles : []), ...readSaved().filter((p) => !(d.pageProfiles || []).some((x) => x.name === p.name))];
    const prof = el('div', 'flex flex-wrap items-center gap-2'); prof.setAttribute('data-outreach-profiles', '');
    const nameIn = el('input', 'rounded-lg border border-white/10 bg-white/[0.04] px-2 py-1 text-xs text-white'); nameIn.placeholder = 'Name this setup'; nameIn.value = state.name; nameIn.setAttribute('aria-label', 'Name this setup'); nameIn.setAttribute('data-outreach-profile-name', ''); nameIn.addEventListener('input', () => { state.name = nameIn.value; });
    const save = button('Save setup', { small: true }); save.setAttribute('data-outreach-profile-save', '');
    save.addEventListener('click', () => { if (!state.name.trim()) { state.message = 'Give the setup a name first.'; rerender(); return; } const list = saveProfile(d.pageProfiles, state.name, { scenes: sc, page: pg }, normalizeScenes); d.pageProfiles = list; writeSaved(saveProfile(readSaved(), state.name, { scenes: sc, page: pg }, normalizeScenes)); state.message = `Saved “${state.name.trim()}”.`; state.name = ''; persist(); rerender(); });
    prof.append(nameIn, save);
    if (saved.length) {
      const pick = select('Saved setups', '', [['', 'Use a saved setup…'], ...saved.map((p) => [p.name, p.name])], (name) => { if (!name) return; const got = loadProfile(saved, name, normalizeScenes); if (got) { set({ scenes: got.scenes, pageSettings: got.page }); state.message = `Loaded “${name}”. Pictures are still each prospect’s own.`; rerender(); } }, 'data-outreach-profile-load');
      const del = button('Delete…', { small: true }); del.setAttribute('data-outreach-profile-delete', '');
      del.addEventListener('click', () => { const name = pick.value; if (!name) { state.message = 'Pick a saved setup first, then Delete.'; rerender(); return; } d.pageProfiles = removeProfile(d.pageProfiles, name); writeSaved(removeProfile(readSaved(), name)); state.message = `Deleted “${name}”.`; persist(); rerender(); });
      prof.append(pick, del);
    }
    root.appendChild(prof);
    return root;
  }
  return { render, state };
}
