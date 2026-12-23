/**
 * VP-017 / VP-018 in the editor: choose which approved products or services appear on the page, in what order, and "Refresh from approved profile".
 *
 *   catalogOverview(profile, puck, selections)   per kind: the approved items, the section that holds them, how many of how many show, its state
 *   applyCatalog(puck, profile, kind, sel, opts) write one kind into its section (an existing one, else a new ProfileCards) and mark it `autoFilled`
 *   undoCatalog(puck, change)                    put the section back, unless it was edited since
 *   refreshFromProfile(doc, profile, opts)       re-apply the approved profile ONLY to sections still marked auto-filled (products, services and descriptions)
 *   undoChanges(doc, changes)                    undo what a refresh or apply did, change by change
 *
 * `doc` is { puck, publish }. A section the owner edited by hand (its items no longer match the marker's fingerprint) is never touched without
 * `confirmIds` naming it. Unapproved items never get here: everything is read through approvedView. Pure; nothing is published.
 */
import { approvedView } from './approvedView.js';
import { componentsOf, findComponent } from './profilePatch.js';
import { applyFeatured } from './featuredItem.js';
import { CATALOG_KINDS, SECTION_KINDS, CATALOG_CAPS, CATALOG_LABEL, AUTO_KEY, approvedCatalog, buildSection, catalogTargets, readMarker, isStillAuto, selectionFromMarker, selectCatalog, sectionSig, catalogCard, catalogSelections } from './catalogItems.js';
import { refreshDescriptions, undoDescription } from './pageDescriptions.js';
import { plainText } from './profileBlocks.js';
import { extraOverview, applyExtra, undoExtra, refreshExtra } from './extraSections.js';
import { refreshLogos, undoLogos, planPublishLogos } from './logos.js';

const clone = (v) => JSON.parse(JSON.stringify(v ?? null));
const ANCHORS = ['ContactBand', 'CtaBar', 'Footer'];   // a new section goes before the first of these

function view(profile) { try { return approvedView(profile); } catch { return null; } }
const targetsFor = (puck, v, sels = {}) => catalogTargets(componentsOf(puck), { kinds: CATALOG_KINDS.filter((k) => approvedCatalog(v, k).length), cards: CATALOG_KINDS.filter((k) => sels?.[k]?.layout === 'cards') });
const uniqueId = (puck, base) => { let id = base; let n = 2; while (findComponent(puck, id)) { id = `${base}-${n}`; n += 1; } return id; };

/**
 * What the owner sees in the picker for each kind.
 * @param {object} profile  the reviewed profile
 * @param {object} puck     the page's Puck data
 * @param {Record<string,{ids?:string[],pin?:string[]|string,limit?:number}>} [selections]  the owner's open choices (default: what each section's marker remembers)
 */
export function catalogOverview(profile, puck, selections = {}, { prefer } = {}) {
  const v = view(profile);
  const targets = targetsFor(puck, v, selections);
  const catalog = CATALOG_KINDS.map((kind) => {
    const list = approvedCatalog(v, kind);
    const target = targets[kind] || null;
    const holder = target?.id ? findComponent(puck, target.id) : null;
    const remembered = holder ? selectionFromMarker(holder.props) : null;
    const sel = selections[kind] || remembered || {};
    const r = selectCatalog(list, sel);
    const mk = readMarker(holder?.props);
    const state = !list.length ? 'none' : !holder ? 'new' : !mk ? 'unmarked' : isStillAuto(holder.props) ? 'auto' : 'edited';
    return {
      kind, label: CATALOG_LABEL[kind], total: list.length, target, state, selection: sel, mode: r.mode, limit: r.limit,
      items: list.map((s) => ({ id: s.id, name: plainText(s.name, 100), hasPicture: !!catalogCard(v, kind, s).image, price: catalogCard(v, kind, s).meta, hasDescription: !!plainText(s.description, 10), shown: r.shown.some((x) => x.id === s.id), pinned: r.pinned.includes(s.id) })),
      shownIds: r.shown.map((s) => s.id), hiddenCount: Math.max(0, list.length - r.shown.length), maxLimit: CATALOG_CAPS.max,
    };
  });
  // Pictures, questions and offers (VP-019..021) use the same picker rows.
  return [...catalog, ...SECTION_KINDS.map((kind) => extraOverview(v, puck, kind, selections, { prefer }))];
}

/**
 * Write one kind into its section. Returns { data, applied, reason?, change }.
 * reason 'edited' (the section was changed by hand) and 'unmarked' (a section the page already had, not filled by this tool) need `confirmed: true`.
 */
export function applyCatalog(puck, profile, kind, sel = {}, { now = Date.now(), confirmed = false, prefer } = {}) {
  if (SECTION_KINDS.includes(kind)) return applyExtra(puck, view(profile), kind, sel, { now, confirmed, prefer });
  if (!CATALOG_KINDS.includes(kind)) return { data: puck, applied: false, reason: 'kind', previous: puck };
  const v = view(profile);
  if (!approvedCatalog(v, kind).length) return { data: puck, applied: false, reason: 'no-items', previous: puck };
  const target = targetsFor(puck, v, { [kind]: sel })[kind];
  const holder = target?.id ? findComponent(puck, target.id) : null;
  if (holder && !confirmed) {
    const mk = readMarker(holder.props);
    if (mk && !isStillAuto(holder.props)) return { data: puck, applied: false, reason: 'edited', previous: puck };
    if (!mk && Array.isArray(holder.props.items) && holder.props.items.length) return { data: puck, applied: false, reason: 'unmarked', previous: puck };
  }
  const sec = buildSection(v, kind, target, sel, { now });
  if (!sec.items.length) return { data: puck, applied: false, reason: 'no-items', previous: puck };
  const data = clone(puck);
  let id; let inserted = false; let old;
  if (holder) {
    const h = findComponent(data, holder.props.id); id = h.props.id;
    old = { items: clone(h.props.items), [AUTO_KEY]: clone(h.props[AUTO_KEY]) };
    h.props.items = sec.items; h.props[AUTO_KEY] = sec.marker;
  } else {
    id = uniqueId(data, `pc-${kind}`); inserted = true;
    const block = { type: 'ProfileCards', props: { id, role: kind, title: kind === 'products' ? 'Our products' : 'Our services', text: '', items: sec.items, [AUTO_KEY]: sec.marker } };
    data.content = Array.isArray(data.content) ? data.content : [];
    const at = data.content.findIndex((c) => ANCHORS.includes(c?.type));
    data.content.splice(at < 0 ? data.content.length : at, 0, block);
  }
  return { data, applied: true, previous: puck, change: { kind: 'catalog', catalog: kind, id, inserted, old, sig: sec.marker.sig, label: `${CATALOG_LABEL[kind]} section`, shown: sec.shown, total: sec.total, names: sec.names, mode: sec.mode } };
}

/** Undo one catalog change. A section edited by hand since is left alone (restored:false). */
export function undoCatalog(puck, change) {
  if (change?.kind === 'extra') return undoExtra(puck, change);
  if (!change || change.kind !== 'catalog') return { data: puck, restored: false };
  const holder = findComponent(puck, change.id);
  if (!holder || sectionSig(holder.props.items) !== change.sig) return { data: puck, restored: false };
  const data = clone(puck);
  if (change.inserted) { data.content = (data.content || []).filter((c) => c?.props?.id !== change.id); return { data, restored: true }; }
  const h = findComponent(data, change.id);
  h.props.items = change.old?.items ?? [];
  if (change.old?.[AUTO_KEY]) h.props[AUTO_KEY] = change.old[AUTO_KEY]; else delete h.props[AUTO_KEY];
  return { data, restored: true };
}

/**
 * "Refresh from approved profile": re-build every section still marked auto-filled from what is approved NOW (an item the owner un-approved or removed leaves the
 * section; a newly approved one joins a section whose pick was automatic, never one the owner picked by hand), and re-write descriptions that are still automatic.
 * @param {{puck:object, publish?:object}} doc
 * @param {{now?:number, confirmIds?:string[], confirmPaths?:string[], prefer?:object, objective?:string}} [opts]  `confirmIds`: edited sections the owner agreed to replace
 * @returns {{doc:object, refreshed:object[], kept:object[], unchanged:object[], emptied:object[], gone:object[], changes:object[]}}
 */
export function refreshFromProfile(doc, profile, { now = Date.now(), confirmIds = [], confirmPaths = [], prefer, objective } = {}) {
  const v = view(profile);
  let puck = doc?.puck;
  const out = { refreshed: [], kept: [], unchanged: [], emptied: [], gone: [], changes: [] };
  componentsOf(puck).filter((c) => (c.type === 'FeaturesCard' || c.type === 'ProfileCards') && CATALOG_KINDS.includes(readMarker(c.props)?.kind)).forEach((c) => {
    const id = c.props.id; const mk = readMarker(c.props);
    const cur = findComponent(puck, id); if (!cur) return;
    const label = `${CATALOG_LABEL[mk.kind]} section`;
    if (!isStillAuto(cur.props) && !confirmIds.includes(id)) { out.kept.push({ id, kind: mk.kind, label, why: 'You changed this section by hand; it was left as it is.' }); return; }
    const sec = buildSection(v, mk.kind, { type: cur.type }, selectionFromMarker(cur.props) || {}, { now });
    if (!sec.items.length) {
      if (!Array.isArray(cur.props.items) || !cur.props.items.length) { out.unchanged.push({ id, kind: mk.kind, label }); return; }
      const data = clone(puck); const h = findComponent(data, id);
      const old = { items: clone(h.props.items), [AUTO_KEY]: clone(h.props[AUTO_KEY]) };
      h.props.items = []; h.props[AUTO_KEY] = { ...mk, ids: [], sig: sectionSig([]) };
      puck = data; out.emptied.push({ id, kind: mk.kind, label, why: 'None of its items are approved any more, so the section is empty. Approve items again, or delete the section.' });
      out.changes.push({ kind: 'catalog', catalog: mk.kind, id, inserted: false, old, sig: sectionSig([]), label, shown: 0, total: sec.total, names: [] });
      return;
    }
    if (sec.marker.sig === mk.sig && sectionSig(cur.props.items) === sec.marker.sig) { out.unchanged.push({ id, kind: mk.kind, label }); return; }
    const data = clone(puck); const h = findComponent(data, id);
    const old = { items: clone(h.props.items), [AUTO_KEY]: clone(h.props[AUTO_KEY]) };
    h.props.items = sec.items; h.props[AUTO_KEY] = sec.marker;
    puck = data;
    out.refreshed.push({ id, kind: mk.kind, label, shown: sec.shown, total: sec.total, names: sec.names });
    out.changes.push({ kind: 'catalog', catalog: mk.kind, id, inserted: false, old, sig: sec.marker.sig, label, shown: sec.shown, total: sec.total, names: sec.names });
  });
  const x = refreshExtra(puck, v, { now, confirmIds, prefer });
  puck = x.puck;
  out.refreshed.push(...x.refreshed); out.kept.push(...x.kept); out.unchanged.push(...x.unchanged); out.emptied.push(...x.emptied); out.changes.push(...x.changes);
  const lg = refreshLogos(puck, v, { confirmIds, brandColour: (v?.brand?.colors || []).find((c) => /^#[0-9a-f]{6}$/i.test(c)) });
  puck = lg.puck;
  out.refreshed.push(...lg.refreshed); out.kept.push(...lg.kept); out.unchanged.push(...lg.unchanged); out.emptied.push(...lg.emptied); out.changes.push(...lg.changes);
  // Task 05: the customer's featured item and video, re-applied only to the hero fields it wrote (a hand-edited field is kept; an item no longer approved is taken out).
  { const ft = applyFeatured(puck, profile, profile?.featured, { now }); puck = ft.puck; 
    if (ft.changed.length) out.refreshed.push({ id: 'featured', kind: 'featured', label: 'Featured item', shown: 1, total: 1, names: [] });
    ft.kept.forEach((k) => out.kept.push({ id: `featured-${k}`, kind: 'featured', label: 'Featured item', why: 'You changed this by hand; it was left as it is.' })); }
  const d = refreshDescriptions({ puck, publish: doc?.publish }, profile, { now, prefer, objective, confirmPaths });
  out.refreshed.push(...d.refreshed.map((r) => ({ ...r, kind: 'text' })));
  out.kept.push(...d.kept.map((r) => ({ ...r, kind: 'text' })));
  out.unchanged.push(...d.unchanged.map((r) => ({ ...r, kind: 'text' })));
  out.gone.push(...d.gone.map((r) => ({ ...r, kind: 'text' })));
  out.changes.push(...d.changes);
  // The browser tab icon and the share image, only from the owner's own assignment (brand.logoSlots) and only into an empty field or the one this fill wrote.
  let outDoc = d.doc;
  planPublishLogos(v, outDoc?.publish || {}).forEach((x) => {
    if (x.state === 'kept') { out.kept.push({ id: `publish-${x.key}`, kind: 'logo', label: x.label, why: x.why, path: `publish#${x.key}` }); return; }
    outDoc = { ...outDoc, publish: { ...(outDoc.publish || {}), [x.key]: x.url } };
    out.refreshed.push({ id: `publish-${x.key}`, kind: 'logo', label: x.label, shown: 1, total: 1, names: [] });
    out.changes.push({ kind: 'publishLogo', key: x.key, old: doc?.publish?.[x.key] ?? '', next: x.url, label: x.label });
  });
  return { doc: outDoc, ...out };
}

/** Undo changes (newest first), each one only if its box is still exactly what was written. Returns the document and how many were put back. */
export function undoChanges(doc, changes) {
  let cur = doc; let restored = 0; let skipped = 0;
  [...(changes || [])].reverse().forEach((c) => {
    if (c.kind === 'logo') { const r = undoLogos(cur.puck, c); if (r.restored) { cur = { ...cur, puck: r.data }; restored += 1; } else skipped += 1; return; }
    if (c.kind === 'publishLogo') { if ((cur.publish || {})[c.key] === c.next) { const next = { ...(cur.publish || {}) }; if (c.old) next[c.key] = c.old; else delete next[c.key]; cur = { ...cur, publish: next }; restored += 1; } else skipped += 1; return; }
    if (c.kind === 'catalog' || c.kind === 'extra') { const r = undoCatalog(cur.puck, c); if (r.restored) { cur = { ...cur, puck: r.data }; restored += 1; } else skipped += 1; return; }
    if (c.kind === 'text') {
      const r = undoDescription(cur, c); if (r.restored) { cur = r.doc; restored += 1; } else skipped += 1;
    }
  });
  return { doc: cur, restored, skipped };
}

/** Convenience for the creation summary and tests: the selection a fresh page would use for each kind. */
export const defaultCatalogSelections = (profile, chosen) => catalogSelections(view(profile), chosen);
