// apps/video-outreach/src/components/outreach/ResearchPanel.js
//
// The Research card on the Prospects step: research selected or all prospects, see what was found and where each fact came from, approve what a
// script may say, pick backgrounds and images, and see which prospects are ready. It only reads and stores; it never generates paid media and never sends.
//
// Built with the studio's own helpers (el, button, card, field, textInput), passed in so this file adds no second look or second renderer.
import { createResearchClient } from '../../lib/outreach/research/client.js';
import { createRunner } from '../../lib/outreach/research/runner.js';
import { CONTENT } from '../../lib/outreach/research/categories.js';
import { itemChoices, selectItem, clearItem, itemDrift, chosenItem } from '../../lib/outreach/research/selectedItem.js';
import { createResearchStore } from '../../lib/outreach/research/store.js';
import { summarize, suggestOpportunities } from '../../lib/outreach/research/opportunities.js';
import { offerEndFromInput, buildText, researchValues, readiness, readinessCounts, SCRIPT_TEMPLATES, TESTIMONIAL_MAX, CLOSINGS, subjectSuggestions, ctaSuggestions, suggestScriptId } from '../../lib/outreach/research/personalize.js';
import { INTRO_EMAIL, prepareDrafts, draftCounts } from '../../lib/outreach/research/messages.js';
import { rankAssets, backgroundOptions, logoChoices, brandCard, brandColors, PITCHES } from '../../lib/outreach/research/recommend.js';
import { approve, setOverride, rejectAsset, selectBackground, statusCounts, dismissChanges, needsResearchAgain, ENABLED_BATCH, QUICK_BATCH } from '../../lib/outreach/research/state.js';
import { registerTokenSource, registerVariableSource, backgroundNote, GREETING_LIMIT } from '../../lib/outreach/draft.js';
import { picturesFor, itemForPicture, categoryLabel, logoFormat } from '../../lib/outreach/research/pictures.js';
import { thumbFontFamily } from '../../lib/outreach/thumbnail.js';
import { publishedPageUrl, publishedLinkLookup } from '../../lib/outreach/pageShare.js';
import { googleFontName } from '../../lib/outreach/webFonts.js';
import { SLOTS, slotKey, chosenSlots, sceneValues, suggestSlots } from '../../lib/outreach/research/scenes.js';
import { createScenesPanel } from './ScenesPanel.js';
import { followUpTopics } from '../../lib/outreach/research/followup.js';
import { FACETS, facetOptions, filterContacts } from '../../lib/outreach/research/segment.js';
import { brandDetails, withPermission, brandProfileFrom, saveBrandProfile, removeBrandProfile, brandOverridesFrom } from '../../lib/outreach/research/brand.js';
import { thumbExtras } from '../../lib/outreach/research/thumbs.js';
import { campaignReview, exceptionsCsv } from '../../lib/outreach/research/review.js';
import { buildProspectPage, prospectPageEntry, prospectPageLink, posterFor } from '../../lib/outreach/prospectPage.js';
import { recordingNotes } from '../../lib/outreach/research/notes.js';
import { safeUrl } from '../../lib/outreach/research/profile.js';
import { createApprovedVarsCard } from './ApprovedVarsCard.js';
import { contactFillProposals, applyProposal, undoProposal, applyBackground, applyBrandCard, branchChoices } from '../../lib/outreach/research/apply.js';


// ENABLED_BATCH (30) and QUICK_BATCH (50) live in research/state.js so the campaign tiers read the same numbers; re-exported here.
export { ENABLED_BATCH, QUICK_BATCH };
export const batchLimit = (depth) => (depth === 'quick' ? QUICK_BATCH : ENABLED_BATCH);
export const DEPTH_LABELS = Object.freeze({
  quick: ['Quick', 'Reads the home page and a few key pages in your browser’s own request. Fast.'],
  deep: ['Deep', 'Reads many more pages through the research service. Takes longer.'],
  complete_profile: ['Complete profile', 'Reads the most pages and collects products, services, offers and reviews. Takes longest.'],
});
const STATUS_TEXT = { idle: 'Not researched', queued: 'Waiting', running: 'Reading the website', partial: 'Partly done', complete: 'Done', needsAgain: 'Needs research again', blocked: 'Blocked', failed: 'Failed', cancelled: 'Stopped', resumable: 'Can be resumed' };

/**
 * @param {{ getDraft:()=>object, persist:()=>void, rerender:()=>void, ui:{el:Function,button:Function,card:Function,field:Function,textInput:Function},
 *           client?:object, store?:object, now?:()=>number }} ctx
 */
export function createResearchPanel({ getDraft, persist, rerender, ui, client = createResearchClient(), store = createResearchStore(), now = () => Date.now(), makeBrandCard = null, savePage = null, checkPage = null, syncNote = null }) {
  const { el, button, card, field, textInput } = ui;
  const selected = new Set();
  const state = { finding: {}, found: {}, drafts: false, intro: false, refresh: false, filter: {}, depth: 'quick', content: new Set(), kindsOpen: false, planContent: [], open: '', pitch: 'brand', template: 'intro', closing: 'simple', plan: null, plannedFor: null, message: '', busy: false };
  const draft = () => getDraft();
  let timer = null;
  const soon = () => { if (timer) return; timer = setTimeout(() => { timer = null; rerender(); }, 250); };

  const runner = createRunner({
    client, cache: store, now, onChange: () => { persist(); soon(); },
    getResearch: () => draft().research || {}, setResearch: (r) => { draft().research = r; },
    getContacts: () => draft().contacts || [],
  });
  // Approved facts reach every {{token}} (greeting, email, thumbnail) so the written and the spoken text agree.
  registerTokenSource((c) => researchValues(draft().research?.[String(c?.id)], { now: now() }).values);
  // The pictures and colour you chose for each prospect travel in that prospect's own link (used by the video scenes and the page).
  registerVariableSource((c) => sceneValues(rec(c?.id), { logo: approvedLogoFor(c) }));
  // Work that was running when the page closed is "can be resumed", not "running". Deferred one tick so the studio finishes setting itself up before this saves.
  Promise.resolve().then(() => runner.onReload());

  const rec = (id) => draft().research?.[String(id)];
  /** Fill EMPTY picture slots from the scan's own labels, for these prospects, when you ask. Returns how many pictures were suggested. */
  const prepareSlots = (ids) => { let n = 0; update((all) => { let cur = all; for (const id of ids) { const sug = suggestSlots(cur[String(id)], runner.profileOf(cur[String(id)])); for (const [k, url] of Object.entries(sug)) { cur = setOverride(cur, id, slotKey(k), url); n += 1; } } return cur; }); return n; };
  const profileOf = (id) => runner.profileOf(rec(id));
  // VO-10: approve price, headline, call-to-action text, booking / purchase links, contact details and brand colour for pages and messages.
  const varsCard = createApprovedVarsCard({ getDraft, persist, rerender, ui: { el, button, field, textInput }, profileOf, now });
  const setContact = (id, fn) => { draft().contacts = (draft().contacts || []).map((x) => (String(x.id) === String(id) ? fn(x) : x)); draft().campaign = null; persist(); rerender(); };
  const update = (fn) => { draft().research = fn(draft().research || {}); persist(); rerender(); };
  const scenesPanel = createScenesPanel({ getDraft, persist, rerender, ui, prepare: (ids) => prepareSlots(ids), valuesFor: (c) => sceneValuesFor(c), selected });
  const chip = (text, tone = '') => el('span', `rounded-full border px-2 py-0.5 text-[11px] font-semibold ${tone || 'border-white/15 text-white/70'}`, text);
  const source = (fact) => { const a = el('a', 'text-[11px] text-primary/80 underline'); a.href = safeUrl(fact.sourceUrl) || '#'; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.textContent = (() => { try { return new URL(fact.sourceUrl).pathname || '/'; } catch { return 'source'; } })(); return a; };

  // ---------------------------------------------------------------- plan, run, stop
  function showPlan(ids, refresh = false, content = []) {
    const depth = state.depth; state.refresh = !!refresh || content.length > 0; state.planContent = content;
    state.plan = runner.plan({ selectedIds: ids, depth, maxBatch: batchLimit(state.depth), refresh: state.refresh, content }); state.plannedFor = ids; state.message = ''; rerender();
  }
  async function start() {
    const ids = state.plannedFor; state.plan = null; state.busy = true; state.message = ''; rerender();
    try { const r = await runner.run({ selectedIds: ids, depth: state.depth, maxBatch: batchLimit(state.depth), refresh: state.refresh, content: state.planContent }); if (!r.ran) state.message = `That is more than ${ENABLED_BATCH} new websites at once. Research fewer prospects at a time.`; }
    catch (e) { state.message = e?.message || 'Research could not start.'; }
    state.busy = false; persist(); rerender();
  }

  function planBox() {
    const p = state.plan; const box = el('div', 'rounded-xl border border-primary/30 bg-primary/5 p-4 flex flex-col gap-2 text-sm');
    box.setAttribute('data-outreach-research-plan', '');
    const c = p.counts;
    box.appendChild(el('p', 'font-bold', `${c.considered} prospect${c.considered === 1 ? '' : 's'} chosen: ${c.sites} website${c.sites === 1 ? '' : 's'} to read`));
    box.appendChild(el('p', 'text-white/70', `${c.newCrawls} new, ${c.cached} already stored (not read again). ${c.skipped} skipped. Contacts at the same business share one read.`));
    if (p.overLimit) box.appendChild(el('p', 'text-amber-200', `That is more than ${batchLimit(state.depth)} new websites. ${state.depth === 'quick' ? 'Choose fewer prospects and run the rest after.' : 'Deep and Complete profile scans use paid worker time, so larger batches are switched on after they have been measured. Choose fewer prospects, or use the quick read for a long list.'}`));
    for (const s of p.skipped.slice(0, 6)) { const c2 = (draft().contacts || []).find((x) => String(x.id) === s.contactId); box.appendChild(el('p', 'text-xs text-white/55', `Skipped ${[c2?.firstName, c2?.lastName].filter(Boolean).join(' ') || c2?.email || s.contactId}: ${s.reason}`)); }
    if (c.newCrawls > ENABLED_BATCH && !p.overLimit) box.appendChild(el('p', 'text-xs text-amber-200', `A long run: ${c.newCrawls} websites, a few at a time. This size has not been timed on a real list yet. You can stop it at any time, and anything that fails can be retried.`));
    box.appendChild(el('p', 'text-xs text-white/45', 'No cost is shown because none has been measured yet. Reading websites does not generate any paid video or voice.'));
    const row = el('div', 'flex gap-2'); const go = button('Start', { primary: true, small: true }); go.disabled = p.overLimit || !c.sites; go.setAttribute('data-outreach-research-start', '');
    go.addEventListener('click', start); const no = button('Cancel', { small: true }); no.addEventListener('click', () => { state.plan = null; rerender(); });
    row.append(go, no); box.appendChild(row); return box;
  }

  // ---------------------------------------------------------------- a Video Page for one prospect
  // Built from this prospect's research and the pictures you chose; saved as a DRAFT in Video Pages. You publish it there, then "Check" brings back their personal link.
  function pageBlock(c, p, r) {
    const box = el('div', 'flex flex-col gap-2'); box.setAttribute('data-outreach-prospect-page', String(c.id));
    box.appendChild(el('h4', 'text-sm font-bold', 'A page for this prospect'));
    const entry = draft().prospectPages?.[c.id];
    const note = (t) => box.appendChild(el('p', 'text-xs text-white/60', t));
    const save = (e) => { draft().prospectPages = { ...(draft().prospectPages || {}), [c.id]: e }; persist(); rerender(); };
    const watch = () => (draft().campaign?.links || []).find((l) => String(l.contactId) === String(c.id))?.link || '';
    if (!entry) {
      note('A draft Video Page with their own video, built only from what was found about them and the pictures you chose. It is not published until you publish it in Video Pages.');
      const make = button('Make a page draft', { small: true }); make.setAttribute('data-outreach-prospect-page-make', '');
      make.addEventListener('click', async () => {
        const built = buildProspectPage({ profile: p, record: r, campaignUrl: draft().campaign?.url, logo: approvedLogoFor(c), posterUrl: posterFor((draft().campaign?.links || []).find((l) => String(l.contactId) === String(c.id))) });
        if (!built.ok) { state.message = built.reason; rerender(); return; }
        make.disabled = true; state.message = 'Making the page draft…'; rerender();
        try {
          const row = await savePage({ title: built.title, design: built.design, editorData: built.editorData, videoUrl: draft().campaign.url, contactId: c.id });
          if (row) { save(prospectPageEntry({ id: row.id, url: row.url })); state.message = `Draft page made (${built.used.join(', ')}). Open it in Video Pages to review and publish.`; }
          else state.message = '';
        } catch (e) { state.message = `The page could not be made: ${e?.message || 'try again'}.`; }
        rerender();
      });
      box.appendChild(make);
    } else if (!entry.published) {
      note('Draft page made. Open Video Pages, review it and publish, then press Check to bring their personal link back here.');
      const chk = button('Check if published', { small: true }); chk.setAttribute('data-outreach-prospect-page-check', '');
      chk.addEventListener('click', async () => {
        chk.disabled = true;
        try {
          const live = checkPage ? await checkPage(entry.id) : false;
          // the link carries the same approved city and industry the campaign page's links carry
          if (live) { const link = prospectPageLink({ ...entry, published: true }, watch(), c, landingTokensFor(c)); save({ ...entry, published: true, link }); state.message = 'Published. Their personal link is saved on this prospect.'; }
          else state.message = 'Not published yet. Publish it in Video Pages, then check again.';
        } catch { state.message = 'Could not check just now. Try again.'; }
        rerender();
      });
      box.appendChild(chk);
    } else {
      note('Published. This prospect now gets their own page.');
      const a = el('a', 'text-xs text-primary underline break-all', entry.link || entry.url); a.href = entry.link || entry.url; a.target = '_blank'; a.rel = 'noopener noreferrer'; box.appendChild(a);
    }
    return box;
  }

  // ---------------------------------------------------------------- per-prospect detail
  function detail(c) {
    const r = rec(c.id); const p = profileOf(c.id); const box = el('div', 'rounded-xl border border-white/10 bg-white/[0.03] p-4 flex flex-col gap-4');
    box.setAttribute('data-outreach-research-detail', String(c.id));
    if (needsResearchAgain(r, p)) { box.appendChild(el('p', 'text-sm text-amber-200', 'The saved research for this business is no longer on this device, so it has to be read again. Tick this prospect and press Research. What you approved or typed is kept.')); return box; }
    if (!r || !p) { box.appendChild(el('p', 'text-sm text-white/60', r?.error ? `This prospect failed: ${r.error}` : 'Nothing has been researched for this prospect yet.')); return box; }
    const cov = p.coverage || {};
    box.appendChild(el('p', 'text-xs text-white/60', `${cov.known ? `Read ${cov.visited?.length || cov.pagesCrawled || 0} page(s).` : `The service read ${cov.pagesCrawled || 0} page(s); how complete that was is not known.`} Something not found was not found on those pages; it may still exist elsewhere on the site.${r.snapshot?.fromCache ? ' Shown from a stored result.' : ''}`));
    if (r.snapshot?.degraded) box.appendChild(el('p', 'text-xs text-amber-200', r.snapshot.degraded));

    // What was found, each with its page.
    const facts = el('div', 'flex flex-col gap-1'); facts.appendChild(el('h4', 'text-sm font-bold', 'What was found'));
    const lines = summarize(p); if (!lines.length) facts.appendChild(el('p', 'text-xs text-white/50', 'No business details were found on the pages that were read.'));
    for (const l of lines) { const row = el('div', 'flex flex-wrap items-center gap-2 text-xs'); row.append(el('span', 'text-white/50 w-28', l.label), el('span', 'text-white/90', l.text)); if (l.inferred) row.appendChild(chip('inferred')); row.appendChild(source(l)); facts.appendChild(row); }
    box.appendChild(facts);

    // What a script may say: only what is approved or typed.
    const ap = el('div', 'flex flex-col gap-2'); ap.appendChild(el('h4', 'text-sm font-bold', 'What your script may say'));
    ap.appendChild(el('p', 'text-xs text-white/50', 'Only values you approve or type are used. Anything else is left out, never guessed.'));
    const grid = el('div', 'grid gap-2 sm:grid-cols-2');
    const val = (k) => r.overrides?.[k] ?? r.approved?.[k] ?? '';
    const options = { businessName: p.businessName ? [p.businessName.value] : [], product: (p.products || []).map((x) => x.value.name), service: (p.services || []).map((x) => x.value.name), offer: (p.offers || []).map((x) => x.value.title) };
    for (const [k, label] of [['businessName', 'Business name'], ['product', 'Product'], ['service', 'Service'], ['city', 'City'], ['industry', 'Industry'], ['offer', 'Offer']]) {
      const input = textInput(val(k), label); input.setAttribute('aria-label', label); input.setAttribute('data-outreach-research-field', k);
      if (options[k]?.length) { const dl = el('datalist'); dl.id = `rs-${c.id}-${k}`; for (const o of new Set(options[k])) { const op = el('option'); op.value = o; dl.appendChild(op); } input.setAttribute('list', dl.id); grid.appendChild(dl); }
      input.addEventListener('change', () => update((all) => setOverride(all, c.id, k, input.value.trim())));
      grid.appendChild(field(label, input, k === 'offer' ? 'Their published offer, only after you check it is still running.' : undefined));
    }
    ap.appendChild(grid);
    const exp = textInput(r.approved?.offerExpiresAt || '', 'Offer end date (YYYY-MM-DD)'); exp.setAttribute('aria-label', 'Offer end date');
    exp.addEventListener('change', () => { update((all) => approve(all, c.id, { offerExpiresAt: offerEndFromInput(exp.value), ...(r.overrides?.offer ? { offer: r.overrides.offer } : {}) })); });
    ap.appendChild(field('Offer end date', exp, 'An offer with no end date is left out unless you confirm it today.'));
    // The product or service this video is about. Choosing one approves it WITH the details its own page published (description, price as printed, buy or booking link).
    for (const kind of ['product', 'service']) {
      const choices = itemChoices(p, kind); const chosen = chosenItem(r, kind);
      if (!choices.length && !chosen) continue;
      const wrap = el('div', 'flex flex-col gap-1 rounded-lg border border-white/10 p-2'); wrap.setAttribute('data-outreach-research-item', kind);
      const sel2 = el('select', 'rounded-lg border border-white/10 bg-white/[0.04] px-2 py-1.5 text-xs text-white'); sel2.setAttribute('aria-label', `The ${kind} this video is about`); sel2.setAttribute('data-outreach-research-item-select', kind);
      const none = el('option', '', `Choose a ${kind}…`); none.value = ''; sel2.appendChild(none);
      for (const ch of choices) { const o = el('option', '', ch.price ? `${ch.name} — ${ch.price}` : ch.name); o.value = ch.id; o.selected = chosen?.id === ch.id; sel2.appendChild(o); }
      sel2.addEventListener('change', () => { const ch = choices.find((x) => x.id === sel2.value); update((all) => (ch ? selectItem(all, c.id, kind, ch, { now: new Date(now()).toISOString() }) : clearItem(all, c.id, kind))); });
      wrap.appendChild(field(`The ${kind} this video is about`, sel2, 'Choosing it approves it with the details its own page published. Nothing else about it is used.'));
      if (chosen) {
        const d2 = el('div', 'flex flex-col gap-0.5 text-xs text-white/70'); d2.setAttribute('data-outreach-research-item-details', kind);
        for (const [lab, v] of [['Description', chosen.description], ['Price (as printed)', chosen.price], [kind === 'product' ? 'Buy link' : 'Page', chosen.link], ['Booking link', chosen.bookingLink]]) if (v) d2.appendChild(el('span', '', `${lab}: ${v}`));
        if (!chosen.description && !chosen.price && !chosen.link && !chosen.bookingLink) d2.appendChild(el('span', 'text-white/50', 'Their page published only the name, so only the name is used.'));
        const sa = el('a', 'text-[11px] text-primary/80 underline', 'source page'); sa.href = safeUrl(chosen.sourceUrl) || '#'; sa.target = '_blank'; sa.rel = 'noopener noreferrer'; d2.appendChild(sa);
        const drift = itemDrift(r, p, kind); if (drift) { const dn = el('span', 'text-amber-200', drift.gone ? 'The latest scan no longer lists this item. Its saved details are unchanged.' : `The latest scan shows a different ${drift.changed.join(', ')}. Choose the item again to use the new details.`); dn.setAttribute('data-outreach-research-item-drift', kind); d2.appendChild(dn); }
        wrap.appendChild(d2);
      }
      ap.appendChild(wrap);
    }
    box.appendChild(ap);
    const varsBox = varsCard.render(c); if (varsBox) box.appendChild(varsBox);

    // Contact details the research found. Empty fields can be filled; a field that already has a value is never replaced unless you choose to.
    const branches = branchChoices(p);
    if (branches.length) { const bsel = el('select', 'rounded-lg border border-white/10 bg-white/[0.04] px-2 py-1.5 text-xs text-white'); bsel.setAttribute('aria-label', 'Which branch is this prospect'); bsel.setAttribute('data-outreach-research-branch', ''); for (const b of branches) { const o = el('option', '', b.label); o.value = String(b.index); o.selected = String(b.index) === String(r.overrides?.branch ?? 0); bsel.appendChild(o); } bsel.addEventListener('change', () => update((all) => setOverride(all, c.id, 'branch', bsel.value === '0' ? '' : bsel.value))); ap.appendChild(field('Which branch is this prospect?', bsel, `${branches.length} locations were found on the site. Pick the one that is theirs; the address you can fill follows your choice.`)); }
    const props = contactFillProposals(c, p, { branch: r.overrides?.branch ?? 0 }); const filled = Object.entries(c.researchFilled || {});
    if (props.length || filled.length) {
      const cf = el('div', 'flex flex-col gap-2'); cf.setAttribute('data-outreach-research-contact-fill', ''); cf.appendChild(el('h4', 'text-sm font-bold', 'Contact details found'));
      for (const pr of props) { const row = el('div', 'flex flex-wrap items-center gap-2 text-xs'); row.append(el('span', 'text-white/50 w-20', pr.field), el('span', 'text-white/90', pr.value), source(pr));
        if (pr.note) row.appendChild(el('span', 'text-white/45', pr.note));
        if (pr.conflict) row.appendChild(el('span', 'text-amber-200', `Differs from yours (${pr.current}); yours is kept.`));
        const b = button(pr.conflict ? 'Replace mine' : 'Fill in', { small: true }); b.addEventListener('click', () => setContact(c.id, (x) => applyProposal(x, pr, { replace: pr.conflict }).contact)); row.appendChild(b); cf.appendChild(row); }
      for (const [field, f] of filled) { const row = el('div', 'flex flex-wrap items-center gap-2 text-xs text-white/60'); row.append(el('span', '', `${field} came from research`)); const u = button('Undo', { small: true }); u.addEventListener('click', () => setContact(c.id, (x) => undoProposal(x, field))); row.appendChild(u); cf.appendChild(row); }
      box.appendChild(cf);
    }

    // Opportunities.
    const opp = suggestOpportunities(p, { now: now() });
    const ob = el('div', 'flex flex-col gap-2'); ob.appendChild(el('h4', 'text-sm font-bold', 'Ideas for what to offer'));
    if (!opp.length) ob.appendChild(el('p', 'text-xs text-white/50', 'Nothing in what was read points to a clear idea.'));
    for (const o of opp) { const row = el('div', 'rounded-lg border border-white/10 p-3 text-xs flex flex-col gap-1'); row.setAttribute('data-outreach-opportunity', o.id);
      const head = el('div', 'flex items-center gap-2'); head.append(el('span', 'font-bold text-white', o.title), chip(o.status === 'unknown' ? 'not checked' : 'evidence found', o.status === 'unknown' ? 'border-amber-300/40 text-amber-200' : 'border-primary/40 text-primary'));
      row.append(head, el('p', 'text-white/70', o.reason || ''));
      for (const e of o.evidence.slice(0, 2)) { const l = el('div', 'flex gap-2 text-white/60'); l.append(el('span', '', e.text), source(e)); row.appendChild(l); }
      for (const lim of o.limitations) row.appendChild(el('p', 'text-white/45', `Limit: ${lim}`)); ob.appendChild(row); }
    ob.appendChild(el('p', 'text-[11px] text-white/40', 'These are suggestions from what was read. They are not a diagnosis and promise no result.'));
    box.appendChild(ob);

    // After a refresh: what changed on their website. Your approvals and typed values were not touched.
    if (r.changes) {
      const ch = el('div', 'rounded-lg border border-amber-300/30 bg-amber-300/5 p-3 text-xs text-white/80 flex flex-col gap-1'); ch.setAttribute('data-outreach-research-changes', String(c.id));
      ch.appendChild(el('p', 'font-semibold', `Since the last look: ${r.changes.added.length} new, ${r.changes.removed.length} gone, ${r.changes.same} unchanged. Your approvals and typed values were kept.`));
      for (const x of r.changes.added.slice(0, 6)) ch.appendChild(el('p', '', `+ ${x.kind}: ${x.text}`));
      for (const x of r.changes.removed.slice(0, 6)) ch.appendChild(el('p', 'text-white/60', `\u2212 ${x.kind}: ${x.text}`));
      const ok = button('Got it', { small: true }); ok.addEventListener('click', () => update((all) => dismissChanges(all, c.id))); ch.appendChild(ok); box.appendChild(ch);
    }

    // Brand details: colours, fonts, wording, social links, testimonials and a suggested tone, each with its source. What you type wins.
    const bd = brandDetails(p, r); const brand = el('div', 'flex flex-col gap-2'); brand.setAttribute('data-outreach-research-brand', String(c.id));
    brand.appendChild(el('h4', 'text-sm font-bold', 'Brand details'));
    const typedField = (label, key, current, hint) => { const input = textInput(r.overrides?.[key] || '', current || hint); input.setAttribute('data-outreach-research-brand-field', key); input.addEventListener('change', () => update((all) => setOverride(all, c.id, key, input.value.trim()))); return field(label, input); };
    if (bd.colors.palette.length || r.overrides?.color) {
      const sw = el('div', 'flex flex-wrap items-center gap-2'); sw.setAttribute('data-outreach-research-colors', '');
      for (const col of bd.colors.palette.slice(0, 6)) { const chip2 = el('span', 'inline-flex items-center gap-1 text-[11px] text-white/70'); const dot = el('span', 'inline-block h-4 w-4 rounded border border-white/20'); dot.style.background = col.hex; chip2.append(dot, `${col.hex}${col.explicit ? '' : ' (guessed)'}`); sw.appendChild(chip2); }
      brand.appendChild(sw); brand.appendChild(el('p', 'text-[11px] text-white/50', bd.colors.primary ? `Main colour ${bd.colors.primary} (${bd.colors.source === 'you' ? 'your choice' : 'from their website'}); readable text on it is ${bd.colors.text}.` : ''));
    }
    brand.appendChild(typedField('Main colour for thumbnails (optional, like #0a5cff)', 'color', bd.colors.primary, '#0a5cff'));
    if (bd.fonts.length) {
      const fl = el('div', 'flex flex-col gap-1'); fl.setAttribute('data-outreach-research-fonts', ''); fl.appendChild(el('p', 'text-xs font-semibold text-white/70', 'Fonts seen on their site'));
      for (const f of bd.fonts.slice(0, 6)) {
        const ok = thumbFontFamily(f.name); const row = el('div', 'flex flex-wrap items-center gap-2 text-xs text-white/70'); row.appendChild(el('span', '', f.name));
        if (ok) { const on = r.overrides?.font === ok; const b = button(on ? 'On thumbnail text' : 'Use on thumbnail text', { small: true, selected: on }); b.setAttribute('data-outreach-research-font', ok); b.addEventListener('click', () => update((all) => setOverride(all, c.id, 'font', on ? '' : ok))); row.appendChild(b); }
        else row.appendChild(el('span', 'text-white/40', 'A custom font: not used, because it needs a font file and licence we do not have'));
        if (ok && googleFontName(f.name)) row.appendChild(el('span', 'text-white/40', 'A Google Font: loaded from Google (only its name is sent) when the thumbnails are made'));
        fl.appendChild(row);
      }
      brand.appendChild(fl);
    }
    for (const [label, key, v] of [['Slogan', 'slogan', bd.slogan], ['Headline', 'headline', bd.headline], ['Description', 'description', bd.description]]) {
      if (v?.sourceUrl) { const line = el('p', 'text-xs text-white/70', `${label}: ${v.text} `); line.appendChild(source({ sourceUrl: v.sourceUrl })); brand.appendChild(line); }
      else if (v) brand.appendChild(el('p', 'text-xs text-white/70', `${label}: ${v.text} (yours)`));
      brand.appendChild(typedField(`Your ${label.toLowerCase()} (optional)`, key, v?.text, ''));
    }
    if (bd.socials.length) { const so = el('p', 'text-xs text-white/70', 'Social pages: '); for (const sx of bd.socials) { const a2 = el('a', 'text-primary/80 underline mr-2', sx.network); a2.href = sx.url; a2.target = '_blank'; a2.rel = 'noopener noreferrer'; so.appendChild(a2); } brand.appendChild(so); }
    if (bd.tone) brand.appendChild(el('p', 'text-xs text-white/70', `Suggested tone: ${bd.tone.label}${bd.tone.inferred ? ` (inferred from words like ${bd.tone.because.join(', ')}; not something they state)` : ' (yours)'}`));
    brand.appendChild(typedField('Your tone (optional)', 'tone', '', 'Friendly and local'));
    // Reusable brand profiles (VO-B11): keep what YOU typed or approved for this prospect under a name, and apply it to another prospect (a branch, a franchise, the same group).
    const bp = el('div', 'flex flex-wrap items-center gap-2'); bp.setAttribute('data-outreach-research-brand-profiles', '');
    const bpName = textInput('', 'Name this brand'); bpName.setAttribute('aria-label', 'Name this brand'); bpName.setAttribute('data-outreach-brand-profile-name', '');
    const bpSave = button('Save this brand', { small: true }); bpSave.setAttribute('data-outreach-brand-profile-save', '');
    bpSave.addEventListener('click', () => { const prof = brandProfileFrom(rec(c.id), bpName.value); if (!prof) { state.message = 'Type a name, and give this prospect at least one brand value of your own (a colour, slogan, headline, description, tone or an approved logo) first.'; rerender(); return; } draft().brandProfiles = saveBrandProfile(draft().brandProfiles, prof); state.message = `Saved the brand “${prof.name}”.`; persist(); rerender(); });
    bp.append(bpName, bpSave);
    const savedBrands = Array.isArray(draft().brandProfiles) ? draft().brandProfiles : [];
    if (savedBrands.length) {
      const bpPick = el('select', 'rounded-lg border border-white/10 bg-white/[0.04] px-2 py-1.5 text-xs text-white'); bpPick.setAttribute('aria-label', 'Saved brands'); bpPick.setAttribute('data-outreach-brand-profile-pick', '');
      const first = el('option', '', 'Apply a saved brand…'); first.value = ''; bpPick.appendChild(first); for (const sb of savedBrands) { const o = el('option', '', sb.name); o.value = sb.name; bpPick.appendChild(o); }
      bpPick.addEventListener('change', () => { const sb = savedBrands.find((x) => x.name === bpPick.value); if (!sb) return; const ov = brandOverridesFrom(sb); update((all) => Object.entries(ov).reduce((acc, [k, v]) => setOverride(acc, c.id, k, v), all)); state.message = `Applied “${sb.name}” to this prospect. Change any value above.`; });
      const bpDel = button('Delete…', { small: true }); bpDel.setAttribute('data-outreach-brand-profile-delete', ''); bpDel.addEventListener('click', () => { if (!bpPick.value) { state.message = 'Pick a saved brand first, then Delete.'; rerender(); return; } draft().brandProfiles = removeBrandProfile(draft().brandProfiles, bpPick.value); persist(); rerender(); });
      bp.append(bpPick, bpDel);
    }
    brand.appendChild(bp);
    if (bd.testimonials.length) {
      const tl = el('div', 'flex flex-col gap-1'); tl.appendChild(el('p', 'text-xs font-semibold text-white/70', 'Testimonials on their site (a customer\u2019s words: tick only if you have permission to use them)'));
      for (const t of bd.testimonials.slice(0, 5)) { const lab = el('label', 'flex items-start gap-2 text-xs text-white/70'); const cb = el('input'); cb.type = 'checkbox'; cb.checked = t.permission; cb.setAttribute('data-outreach-research-testimonial', t.id);
        cb.addEventListener('change', () => update((all) => approve(all, c.id, { testimonialPermission: withPermission(all[String(c.id)]?.approved, t.id, cb.checked) })));
        const body = el('span', '', `\u201c${t.quote}\u201d${t.attribution ? ` \u2014 ${t.attribution}` : ''} `); body.appendChild(source({ sourceUrl: t.sourceUrl })); lab.append(cb, body);
        const using = r.approved?.testimonialQuoteId === t.id; const use = button(using ? 'Using in my text' : 'Use in my text', { small: true, selected: using }); use.setAttribute('data-outreach-research-testimonial-use', t.id); const tooLong = t.quote.length > TESTIMONIAL_MAX; use.disabled = !t.permission || tooLong;
        use.title = tooLong ? `Longer than ${TESTIMONIAL_MAX} characters, so it cannot be used whole` : t.permission ? 'Adds this quote to scripts that use {{testimonial}}' : 'Tick permission for this quote first';
        use.addEventListener('click', () => update((all) => approve(all, c.id, using ? { testimonialQuote: '', testimonialQuoteId: '' } : { testimonialQuote: t.quote, testimonialQuoteId: t.id })));
        const qrow = el('div', 'flex flex-col gap-1'); qrow.append(lab, use); tl.appendChild(qrow); }
      brand.appendChild(tl);
    }
    box.appendChild(brand);

    // Images and backgrounds.
    const pitchSel = el('select', 'rounded-lg border border-white/10 bg-white/[0.04] px-2 py-1.5 text-sm text-white'); pitchSel.setAttribute('aria-label', 'What the video is about');
    for (const pitch of PITCHES) { const o = el('option', '', pitch[0].toUpperCase() + pitch.slice(1)); o.value = pitch; o.selected = pitch === state.pitch; pitchSel.appendChild(o); }
    pitchSel.addEventListener('change', () => { state.pitch = pitchSel.value; rerender(); });
    const imgs = el('div', 'flex flex-col gap-2'); imgs.appendChild(el('h4', 'text-sm font-bold', 'Images and background')); imgs.appendChild(field('The video is about', pitchSel));
    const pickRow = el('div', 'flex flex-wrap items-center gap-2 text-xs');
    for (const kind of ['product', 'service']) {
      const best = picturesFor(p, r, kind)[0]; const b = button(`Use a ${kind} picture on the thumbnail`, { small: true }); b.setAttribute(`data-outreach-research-pick-${kind}`, ''); b.disabled = !best;
      b.title = best ? 'The best picture the scan labelled for this' : `The scan found no picture labelled ${kind}`;
      b.addEventListener('click', () => { if (best) update((all) => setOverride(all, c.id, 'thumbImage', best.url)); }); pickRow.appendChild(b);
    }
    imgs.appendChild(pickRow);
    const bgNote = backgroundNote(draft(), c);
    if (bgNote.text) { const bn = el('p', `text-xs ${bgNote.state === 'error' ? 'text-red-300' : bgNote.state === 'fallback' || bgNote.state === 'none' ? 'text-amber-300' : 'text-white/60'}`, `Background: ${bgNote.text}`); bn.setAttribute('data-outreach-research-background-note', bgNote.state); imgs.appendChild(bn); }
    const ranked = rankAssets(p.assets, { pitch: state.pitch, rejected: r.rejectedAssets, manual: r.selectedBackground?.assetId || null }).slice(0, 8);
    const bar = el('div', 'grid gap-2 sm:grid-cols-4');
    for (const a of ranked) { const cell = el('div', 'flex flex-col gap-1 text-[11px]'); const img = el('img', 'h-20 w-full rounded-lg object-cover border border-white/10'); img.src = a.url; img.alt = a.altText || a.category; img.loading = 'lazy'; img.referrerPolicy = 'no-referrer';
      cell.appendChild(img); cell.appendChild(el('span', 'text-white/70', a.chosenByUser ? 'Your choice' : a.recommended ? 'Recommended' : categoryLabel(a.category))); cell.appendChild(el('span', 'text-white/40', a.reasons[a.chosenByUser ? 1 : 0] || ''));
      const owner = itemForPicture(p, a); if (owner) { const ow = el('span', 'text-white/50', `${owner.kind === 'product' ? 'Product' : 'Service'}: ${owner.name}`); ow.setAttribute('data-outreach-research-picture-item', a.id); cell.appendChild(ow); }
      const use = button('Use', { small: true, selected: a.chosenByUser }); use.addEventListener('click', () => update((all) => selectBackground(all, c.id, { assetId: a.id, url: a.url })));
      const onThumb = r.overrides?.thumbImage === a.url; const th = button(onThumb ? 'On thumbnail' : 'Use on thumbnail', { small: true, selected: onThumb }); th.setAttribute('data-outreach-research-thumb-image', a.id);
      th.addEventListener('click', () => update((all) => setOverride(all, c.id, 'thumbImage', onThumb ? '' : a.url))); th.disabled = !/^https:\/\//.test(a.url);
      const slotSel = el('select', 'rounded-lg border border-white/10 bg-white/[0.04] px-1 py-1 text-[11px] text-white'); slotSel.setAttribute('aria-label', 'Use this picture as'); slotSel.setAttribute('data-outreach-research-slot', a.id); slotSel.disabled = !/^https:\/\//.test(a.url);
      const here = SLOTS.find((x) => r.overrides?.[slotKey(x.key)] === a.url); const none = el('option', '', here ? `As: ${here.label}` : 'Use as…'); none.value = ''; slotSel.appendChild(none);
      for (const x of SLOTS) { const op = el('option', '', x.label); op.value = x.key; slotSel.appendChild(op); }
      if (here) { const clr = el('option', '', 'Clear'); clr.value = '__clear'; slotSel.appendChild(clr); }
      slotSel.addEventListener('change', () => { const v = slotSel.value; if (!v) return; update((all) => (v === '__clear' ? setOverride(all, c.id, slotKey(here.key), '') : setOverride(all, c.id, slotKey(v), a.url))); });
      const rej = button('Not this', { small: true }); rej.addEventListener('click', () => update((all) => rejectAsset(all, c.id, a.url))); const br = el('div', 'flex flex-wrap gap-1'); br.append(use, th, slotSel, rej); cell.appendChild(br); bar.appendChild(cell); }
    if (!ranked.length) bar.appendChild(el('p', 'text-xs text-white/50', 'No usable images were found. The brand card or the homepage can be the background.'));
    imgs.appendChild(bar);
    // Logo: a recommended logo is only a suggestion; the thumbnail uses it once you pick it ("Use this logo").
    const logos = logoChoices(p, { selected: r.overrides?.logo || r.approved?.logo || '', rejected: r.rejectedAssets }).slice(0, 6);
    if (logos.length) {
      const lrow = el('div', 'flex flex-wrap gap-2'); lrow.setAttribute('data-outreach-research-logos', String(c.id));
      for (const l of logos) { const cell = el('div', 'flex flex-col gap-1 text-[11px] w-24'); const im = el('img', 'h-12 w-full rounded-lg object-contain border border-white/10 bg-white/90 p-1'); im.src = l.url; im.alt = 'Logo option'; im.loading = 'lazy'; im.referrerPolicy = 'no-referrer';
        const use = button(l.selected ? 'Chosen' : 'Use this logo', { small: true, selected: l.selected }); use.addEventListener('click', () => update((all) => setOverride(all, c.id, 'logo', l.selected ? '' : l.url)));
        cell.append(im, el('span', 'text-white/60', l.selected ? 'Your choice' : l.recommended ? 'Recommended' : 'Other version'), el('span', 'text-white/40', logoFormat(l.url).note), use); lrow.appendChild(cell); }
      imgs.appendChild(el('p', 'text-xs text-white/60', 'Logo for this prospect\u2019s thumbnail')); imgs.appendChild(lrow);
    }
    // The brand card is drawn in the browser and uploaded with the studio's own uploader, then used as this prospect's background picture.
    const makeCardFor = async (c0, p0, r0) => {
      const o0 = r0.overrides || {}; const details = brandDetails(p0, r0);
      const logo = safeUrl(o0.logo) || logoChoices(p0)[0]?.url || '';
      const scene = brandCard({ name: o0.businessName || r0.approved?.businessName || p0.businessName?.value || c0.company || '', logoUrl: /^https:/i.test(logo || '') ? logo : '', colors: brandColors(p0, { manual: o0.color || '' }), message: details.slogan?.text || details.headline?.text || '' });
      state.message = 'Drawing the brand card…'; rerender();
      try {
        const url = await makeBrandCard(scene);
        // The prospect may have changed while the card uploaded: it is applied to their CURRENT details, and a screenshot they uploaded meanwhile is kept.
        const cur = (draft().contacts || []).find((x) => String(x.id) === String(c0.id));
        const res = cur ? applyBrandCard(cur, url) : { applied: false, reason: 'that prospect is no longer in the list' };
        if (res.applied) { setContact(c0.id, (x) => applyBrandCard(x, url).contact); state.message = 'The brand card is now this prospect\u2019s background.'; } else state.message = `Not applied: ${res.reason}.`;
      } catch (e) { state.message = `The brand card could not be made: ${e?.message || 'try again'}.`; }
      rerender();
    };
    const bgs = backgroundOptions(p, { pitch: state.pitch, rejected: r.rejectedAssets, manual: r.selectedBackground?.optionId || null, now: now() });
    const bl = el('div', 'flex flex-col gap-1');
    for (const o of bgs) { const row = el('label', 'flex flex-wrap items-center gap-2 text-xs'); const radio = el('input'); radio.type = 'radio'; radio.name = `bg-${c.id}`; radio.checked = o.chosenByUser || (o.recommended && !r.selectedBackground?.optionId);
      radio.addEventListener('change', () => {
        const res = applyBackground(c, o);
        if (res.applied) setContact(c.id, () => res.contact); else if (res.needsMaking && makeBrandCard) makeCardFor(c, p, r); else state.message = res.reason ? `Not applied: ${res.reason}.` : '';
        update((all) => selectBackground(all, c.id, { optionId: o.id, url: o.url || '', kind: o.kind }));
      });
      row.append(radio, el('span', 'text-white/90', o.label), el('span', 'text-white/50', o.reason)); if (o.recommended) row.appendChild(chip('recommended', 'border-primary/40 text-primary')); if (o.warning) row.appendChild(el('span', 'text-amber-200', o.warning)); bl.appendChild(row); }
    imgs.appendChild(bl); box.appendChild(imgs);

    // Script.
    const sc = el('div', 'flex flex-col gap-2'); sc.appendChild(el('h4', 'text-sm font-bold', 'Script from what you approved'));
    const tsel = el('select', 'rounded-lg border border-white/10 bg-white/[0.04] px-2 py-1.5 text-sm text-white'); tsel.setAttribute('aria-label', 'Script type');
    for (const t of Object.values(SCRIPT_TEMPLATES)) { const o = el('option', '', t.label); o.value = t.id; o.selected = t.id === state.template; tsel.appendChild(o); }
    tsel.addEventListener('change', () => { state.template = tsel.value; rerender(); }); sc.appendChild(field('Type', tsel));
    const tpl = SCRIPT_TEMPLATES[state.template] || SCRIPT_TEMPLATES.intro; const built = buildText(tpl.text, c, r, { fallbacks: draft().fallbacks, now: now() });
    const prev = el('p', 'rounded-lg bg-white/[0.04] p-3 text-sm text-white/90', built.text || '(nothing can be said yet)'); prev.setAttribute('data-outreach-research-script', ''); sc.appendChild(prev);
    for (const l of built.left) sc.appendChild(el('p', 'text-[11px] text-amber-200', `Left out: ${l.token} (${l.reason})`));
    const sugId = suggestScriptId(researchValues(r, { now: now() }).values.industry);
    if (sugId && SCRIPT_TEMPLATES[sugId] && state.template !== sugId) { const hint = el('p', 'flex flex-wrap items-center gap-2 text-xs text-white/70'); hint.setAttribute('data-outreach-research-industry-script', sugId); hint.appendChild(el('span', '', `Suggested for their industry: ${SCRIPT_TEMPLATES[sugId].label}`)); const useIt = button('Use this script', { small: true }); useIt.addEventListener('click', () => { state.template = sugId; rerender(); }); hint.appendChild(useIt); sc.appendChild(hint); }
    const rd = readiness(tpl.text, c, r, { now: now(), needsBackground: draft().background?.mode !== 'recording' });
    sc.appendChild(el('p', 'text-xs text-white/60', `Ready: ${rd.score}% of what this script needs is available${rd.missing.length ? `. Missing: ${rd.missing.map((m) => m.field).join(', ')}` : ''}. This measures completeness only.`));
    const csel = el('select', 'rounded-lg border border-white/10 bg-white/[0.04] px-2 py-1.5 text-sm text-white'); csel.setAttribute('aria-label', 'Closing');
    for (const cl of CLOSINGS) { const o = el('option', '', cl.text); o.value = cl.id; o.selected = cl.id === state.closing; csel.appendChild(o); } csel.addEventListener('change', () => { state.closing = csel.value; });
    sc.appendChild(field('Closing line', csel));
    const tooLong = tpl.text.length > GREETING_LIMIT;
    const use = button(tooLong ? 'Use as my recording script' : 'Use as my greeting', { small: true }); use.setAttribute('data-outreach-research-use-greeting', '');
    use.addEventListener('click', () => {
      // The spoken greeting is limited to GREETING_LIMIT characters; a longer script goes to the recording script (the teleprompter) instead of breaking Generate.
      if (tooLong) {
        // The teleprompter shows text as it is and fills no {{tokens}}, so the script is saved already filled in for THIS prospect (what the preview shows).
        const now0 = buildText(tpl.text, c, r, { fallbacks: draft().fallbacks, now: now() });
        if (!now0.text) state.message = 'Nothing can be said for this prospect yet, so there is no script to save.';
        else { draft().script = now0.text; state.message = `This script is ${tpl.text.length} characters and the spoken greeting is limited to ${GREETING_LIMIT}, so it is your recording script now, written for ${c.firstName || c.email || 'this prospect'} (the teleprompter). Your greeting is unchanged.`; }
      }
      else { draft().greeting = tpl.text; state.message = 'The greeting now uses this script. Each prospect hears it with their own approved details; anything missing uses your fallback.'; }
      persist(); rerender();
    });
    sc.appendChild(use);
    const subs = subjectSuggestions(c, r, { now: now(), fallbacks: draft().fallbacks }); sc.appendChild(el('p', 'text-xs text-white/60', `Subject ideas: ${subs.join(' · ')}`));
    const cta = ctaSuggestions({ ctaUrl: draft().cta?.url, ctaLabel: draft().cta?.label }); sc.appendChild(el('p', 'text-xs text-white/50', cta.primary ? `Your call to action stays “${cta.primary.label}” to your own link.` : cta.note));
    box.appendChild(sc);
    if (savePage) box.appendChild(pageBlock(c, p, r));
    return box;
  }

  // ---------------------------------------------------------------- the card
  function render() {
    const d = draft(); const contacts = d.contacts || [];
    const root = card('Research prospects', 'Read each prospect’s own website, see what was found and where, and approve what your script may say. Nothing is sent or made automatically.');
    root.setAttribute('data-outreach-research', '');
    const note = syncNote?.(); if (note) { const n = el('p', 'text-xs text-white/50', note); n.setAttribute('data-outreach-research-sync', ''); root.appendChild(n); }
    if (!contacts.length) return root;

    const controls = el('div', 'flex flex-wrap items-end gap-3');
    const dsel = el('select', 'rounded-lg border border-white/10 bg-white/[0.04] px-2 py-1.5 text-sm text-white'); dsel.setAttribute('aria-label', 'How deep to read'); dsel.setAttribute('data-outreach-research-depth', '');
    for (const [id, [label]] of Object.entries(DEPTH_LABELS)) { const o = el('option', '', label); o.value = id; o.selected = id === state.depth; dsel.appendChild(o); }
    dsel.addEventListener('change', () => { state.depth = dsel.value; state.plan = null; rerender(); });
    controls.appendChild(field('How deep', dsel, DEPTH_LABELS[state.depth][1]));
    const sel = button(`Research selected (${selected.size})`, { primary: true, small: true }); sel.disabled = !selected.size || state.busy; sel.setAttribute('data-outreach-research-selected', '');
    sel.addEventListener('click', () => showPlan([...selected]));
    const all = button('Research all', { small: true }); all.disabled = state.busy; all.setAttribute('data-outreach-research-all', ''); all.addEventListener('click', () => showPlan(null));
    const fresh = button(`Refresh selected (${selected.size})`, { small: true }); fresh.disabled = !selected.size || state.busy; fresh.setAttribute('data-outreach-research-refresh', ''); fresh.title = 'Read the website again and show what changed. Your approvals and typed values are kept.';
    fresh.addEventListener('click', () => showPlan([...selected], true));
    controls.append(sel, all, fresh);
    // Look again at only the kinds you tick (products, offers, ...). The rest of what was found, and everything you approved or typed, stays as it is.
    const kinds = el('details', 'text-xs text-white/70'); kinds.setAttribute('data-outreach-research-kinds', ''); kinds.open = state.kindsOpen; kinds.addEventListener('toggle', () => { state.kindsOpen = kinds.open; }); /* the card is redrawn on every tick: remember it is open */ kinds.appendChild(el('summary', 'cursor-pointer', `Look again at only some kinds of content${state.content.size ? ` (${state.content.size} ticked)` : ''}`));
    const kindRow = el('div', 'flex flex-wrap gap-3 pt-2');
    for (const k of CONTENT) { const lab = el('label', 'flex items-center gap-1'); const cb = el('input'); cb.type = 'checkbox'; cb.checked = state.content.has(k.id); cb.setAttribute('data-outreach-research-kind', k.id); cb.addEventListener('change', () => { if (cb.checked) state.content.add(k.id); else state.content.delete(k.id); rerender(); }); lab.append(cb, el('span', '', k.label)); kindRow.appendChild(lab); }
    const again = button(`Look again (${selected.size})`, { small: true }); again.disabled = !selected.size || !state.content.size || state.busy; again.setAttribute('data-outreach-research-again', ''); again.title = 'Reads the website again for the ticked kinds only. Your approvals, typed values, chosen product or service and rejected pictures are kept.';
    again.addEventListener('click', () => showPlan([...selected], true, [...state.content]));
    kinds.appendChild(kindRow); controls.append(kinds, again);
    const counts = statusCounts(d.research, contacts.map((c) => c.id));
    const stop = button('Stop', { small: true }); stop.disabled = !(counts.queued + counts.running + counts.resumable + counts.partial); stop.setAttribute('data-outreach-research-stop', '');
    stop.addEventListener('click', async () => { await runner.stop(); persist(); rerender(); });
    const retry = button(`Retry failed (${counts.failed})`, { small: true }); retry.disabled = !counts.failed || state.busy; retry.setAttribute('data-outreach-research-retry', '');
    retry.addEventListener('click', async () => { state.busy = true; rerender(); await runner.retryFailed({ depth: state.depth }); state.busy = false; persist(); rerender(); });
    const resume = button(`Resume (${counts.resumable})`, { small: true }); resume.disabled = !counts.resumable || state.busy; resume.setAttribute('data-outreach-research-resume', '');
    resume.addEventListener('click', async () => { state.busy = true; rerender(); await runner.resume(null, state.depth); state.busy = false; persist(); rerender(); });
    controls.append(stop, retry, resume); root.appendChild(controls);
    if (state.plan) root.appendChild(planBox());
    if (state.message) root.appendChild(el('p', 'text-xs text-amber-200', state.message));

    // Readiness for the chosen script (real counts from the records).
    const tpl = SCRIPT_TEMPLATES[state.template] || SCRIPT_TEMPLATES.intro; const needIds = new Set(contacts.filter((c) => needsResearchAgain(rec(c.id), profileOf(c.id))).map((c) => String(c.id))); const rc = readinessCounts(contacts.filter((c) => !needIds.has(String(c.id))), d.research, tpl.text, { now: now() }); // a prospect is counted once: needing research again is its own group
    const dash = el('p', 'text-xs text-white/60', `${rc.ready} ready · ${rc.partial} missing something · ${rc.notStarted} not researched · ${rc.blocked} failed or blocked${needIds.size ? ` · ${needIds.size} need research again (the saved copy is no longer on this device)` : ''} (for the “${tpl.label}” script). ${counts.running + counts.queued} reading now.`);
    dash.setAttribute('data-outreach-research-counts', ''); root.appendChild(dash);
    // A review of the whole campaign: who is ready, who needs what, and the exceptions to download. It changes nothing.
    const rev = button(state.review ? 'Hide campaign review' : 'Campaign review', { small: true }); rev.setAttribute('data-outreach-research-review', ''); rev.addEventListener('click', () => { state.review = !state.review; rerender(); }); root.appendChild(rev);
    if (state.review) {
      const rv = campaignReview(contacts, d.research, tpl.text, { now: now(), prospectPages: d.prospectPages, profileOf });
      const box = el('div', 'flex flex-col gap-2 rounded-xl border border-white/10 p-3 text-xs'); box.setAttribute('data-outreach-research-review-box', '');
      box.appendChild(el('p', 'text-white/80', `${rv.counts.ready} ready · ${rv.counts.needs} missing something · ${rv.counts.blocked} failed or blocked · ${rv.counts['not-started']} not researched. Nothing is approved, published or sent from here.`));
      for (const r2 of rv.rows.filter((x) => x.state !== 'ready').slice(0, 10)) box.appendChild(el('p', 'text-white/60', `${r2.name || r2.id}${r2.company ? ` (${r2.company})` : ''}: ${r2.reasons.slice(0, 3).join('; ')}`));
      const dl = button('Download exceptions (CSV)', { small: true }); dl.setAttribute('data-outreach-research-review-csv', ''); dl.disabled = rv.counts.ready === rv.rows.length;
      dl.addEventListener('click', () => { try { const url = URL.createObjectURL(new Blob([exceptionsCsv(rv.rows)], { type: 'text/csv' })); const a = el('a'); a.href = url; a.download = 'research-exceptions.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); } catch { state.message = 'The file could not be made.'; rerender(); } });
      box.appendChild(dl); root.appendChild(box);
    }
    // Preview every prospect's message (nothing is sent, nothing is changed): lines that need a missing detail are left out for that prospect.
    const prev = button(state.drafts ? 'Hide message preview' : 'Preview all messages', { small: true }); prev.setAttribute('data-outreach-research-drafts', ''); prev.addEventListener('click', () => { state.drafts = !state.drafts; rerender(); }); root.appendChild(prev);
    if (state.drafts) { const published = publishedLinkLookup(d); const links = new Map((d.campaign?.links || []).map((l) => [String(l.contactId), publishedPageUrl(d, l, published) || l.pageLink || l.link])); const rows = prepareDrafts({ draft: d, linkFor: (c) => links.get(String(c.id)) || '', template: state.intro ? INTRO_EMAIL : null }); const cnt = draftCounts(rows);
      const box = el('div', 'flex flex-col gap-2 rounded-xl border border-white/10 p-3 text-xs'); box.setAttribute('data-outreach-research-drafts-box', '');
      box.appendChild(el('p', 'text-white/70', `${cnt.total} messages: ${cnt.ready} could be sent now · ${cnt.blocked} missing an address or link · ${cnt.withLeftOut} with a line left out because a detail is unknown. Nothing is sent from here.`));
      const useIntro = button(state.intro ? 'Previewing the introduction email' : 'Preview the introduction email', { small: true }); useIntro.setAttribute('data-outreach-research-intro-email', ''); useIntro.addEventListener('click', () => { state.intro = !state.intro; rerender(); }); box.appendChild(useIntro);
      if (state.intro) { const keep = button('Use it as my email', { small: true }); keep.setAttribute('data-outreach-research-intro-use', ''); keep.addEventListener('click', () => { d.email = { ...(d.email || {}), subject: INTRO_EMAIL.subject, body: INTRO_EMAIL.body }; d.campaign = null; persist(); state.message = 'Your email now uses the introduction wording. Prospects without a detail get that line left out.'; rerender(); }); box.appendChild(keep); }
      for (const r2 of rows.slice(0, 8)) { const one = el('div', 'flex flex-col gap-1 border-t border-white/5 pt-2'); one.setAttribute('data-outreach-research-draft-row', r2.contactId); one.append(el('div', 'font-semibold', `${r2.name} — ${r2.subject}`), el('pre', 'whitespace-pre-wrap text-white/70', r2.text)); if (r2.dropped.length) one.appendChild(el('div', 'text-amber-200', `Left out: ${r2.dropped.map((x) => `“${x.line}” (no ${x.missing.join(', ')})`).join('; ')}`)); if (r2.problems.length) one.appendChild(el('div', 'text-white/50', `Not ready: ${r2.problems.join(', ')}`)); box.appendChild(one); }
      if (rows.length > 8) box.appendChild(el('p', 'text-white/50', `…and ${rows.length - 8} more`)); root.appendChild(box); }

    root.appendChild(scenesPanel.render());

    // Group by what you approved (never by a guess): industry, city, service.
    const opts = facetOptions(contacts, d.research, { now: now() }); const shown = filterContacts(contacts, d.research, state.filter, { now: now() });
    const seg = el('div', 'flex flex-wrap items-end gap-2'); seg.setAttribute('data-outreach-research-segment', '');
    for (const f of FACETS) {
      const choices = opts[f.key]; if (choices.length < 2 && !state.filter[f.key]) continue;
      const sel2 = el('select', 'rounded-lg border border-white/10 bg-white/[0.04] px-2 py-1.5 text-xs text-white'); sel2.setAttribute('aria-label', `Show by ${f.label}`); sel2.setAttribute('data-outreach-research-filter', f.key);
      const any = el('option', '', `Any ${f.label.toLowerCase()}`); any.value = ''; sel2.appendChild(any);
      for (const ch of choices) { const o2 = el('option', '', `${ch.value} (${ch.n})`); o2.value = ch.value; o2.selected = state.filter[f.key] === ch.value; sel2.appendChild(o2); }
      sel2.addEventListener('change', () => { state.filter = { ...state.filter, [f.key]: sel2.value }; rerender(); });
      seg.appendChild(sel2);
    }
    if (seg.childNodes.length) { if (shown.length !== contacts.length) seg.appendChild(el('span', 'text-xs text-white/60', `Showing ${shown.length} of ${contacts.length}`)); root.appendChild(seg); }
    const head = el('label', 'flex items-center gap-2 text-xs text-white/60'); const allBox = el('input'); allBox.type = 'checkbox'; allBox.checked = shown.length > 0 && shown.every((c) => selected.has(String(c.id))); allBox.setAttribute('aria-label', 'Select every prospect');
    allBox.addEventListener('change', () => { for (const c of shown) { if (allBox.checked) selected.add(String(c.id)); else selected.delete(String(c.id)); } rerender(); }); head.append(allBox, el('span', '', shown.length === contacts.length ? 'Select all' : 'Select all shown'));
    root.appendChild(head);
    const list = el('div', 'flex flex-col divide-y divide-white/5 max-h-[380px] overflow-y-auto');
    for (const c of shown) {
      const r = rec(c.id); const again = needsResearchAgain(r, profileOf(c.id)); const status = again ? 'needsAgain' : r?.status || 'idle'; const row = el('div', 'flex flex-col gap-2 py-2 text-sm'); row.setAttribute('data-outreach-research-row', String(c.id));
      const line = el('div', 'flex items-center gap-3'); const box = el('input'); box.type = 'checkbox'; box.checked = selected.has(String(c.id)); box.setAttribute('aria-label', `Select ${c.firstName || c.email || c.id}`);
      box.addEventListener('change', () => { if (box.checked) selected.add(String(c.id)); else selected.delete(String(c.id)); rerender(); });
      const who = el('div', 'min-w-0 flex-1'); who.append(el('div', 'truncate font-semibold', [c.firstName, c.lastName].filter(Boolean).join(' ') || c.email || '(no name)'), el('div', 'truncate text-xs text-white/50', c.website || 'no website'));
      const pg = r?.progress?.pagesCompleted ? ` · ${r.progress.pagesCompleted} pages` : '';
      const tone = status === 'complete' ? 'border-primary/40 text-primary' : status === 'failed' || status === 'blocked' ? 'border-red-400/40 text-red-300' : again ? 'border-amber-300/40 text-amber-200' : '';
      const st = chip(`${STATUS_TEXT[status]}${pg}`, tone); st.setAttribute('data-outreach-research-status', status);
      const open = button(state.open === String(c.id) ? 'Hide' : 'Details', { small: true }); open.disabled = !r;
      open.addEventListener('click', () => { state.open = state.open === String(c.id) ? '' : String(c.id); rerender(); });
      const noSite = !safeUrl(c.website); const finder = noSite && typeof client.resolveWebsite === 'function';
      if (finder) { const find = button(state.finding[String(c.id)] ? 'Looking…' : 'Find website', { small: true }); find.setAttribute('data-outreach-research-find-site', String(c.id)); find.disabled = !!state.finding[String(c.id)] || !(c.company || c.firstName || c.lastName);
        find.addEventListener('click', async () => { const id = String(c.id); state.finding[id] = true; rerender(); const hit = await client.resolveWebsite({ name: c.company || [c.firstName, c.lastName].filter(Boolean).join(' '), city: '', email: c.email }); delete state.finding[id]; state.found[id] = hit || { none: true }; rerender(); });
        line.append(box, who, st, find, open); } else line.append(box, who, st, open);
      row.appendChild(line);
      const fnd = state.found[String(c.id)];
      if (fnd) { const fb = el('div', 'flex flex-wrap items-center gap-2 pl-7 text-xs'); fb.setAttribute('data-outreach-research-found-site', String(c.id));
        if (fnd.none) { fb.appendChild(el('span', 'text-white/60', 'No website could be confirmed for this business. Type one in the contact list if you know it.')); const okb = button('OK', { small: true }); okb.addEventListener('click', () => { delete state.found[String(c.id)]; rerender(); }); fb.appendChild(okb); }
        else { fb.appendChild(el('span', 'text-white/80', `Possible website: ${fnd.website}${fnd.confidence != null ? ` (match ${Math.round(fnd.confidence * 100)}%)` : ''}${fnd.evidence?.length ? ` — ${fnd.evidence.join('; ')}` : ''}`)); const useb = button('Use this website', { small: true }); useb.setAttribute('data-outreach-research-use-site', String(c.id)); useb.addEventListener('click', () => { delete state.found[String(c.id)]; setContact(c.id, (x) => ({ ...x, website: fnd.website })); }); const nob = button('Not theirs', { small: true }); nob.addEventListener('click', () => { delete state.found[String(c.id)]; rerender(); }); fb.append(useb, nob); }
        row.appendChild(fb); }
      if (r?.error && (status === 'failed' || status === 'resumable')) row.appendChild(el('p', 'text-xs text-red-300 pl-7', r.error));
      if (state.open === String(c.id)) row.appendChild(detail(c));
      list.appendChild(row);
    }
    root.appendChild(list); return root;
  }

  /** The logo you chose for this contact (never the merely recommended one): used first by the thumbnail step. */
  const approvedLogoFor = (c) => { const r = rec(c?.id); return (r?.overrides?.logo || r?.approved?.logo || '') && safeUrl(r.overrides?.logo || r.approved?.logo) || ''; };
  /** The approved researched values a landing page can read from a contact's link (city, industry; never the prospect's own offer). */
  const landingTokensFor = (c) => { const v = researchValues(rec(c?.id), { now: now() }).values; return { city: v.city || '', industry: v.industry || '' }; };
  /** Reviewed talking points for a follow-up (never changes the measured score). */
  const followUpTopicsFor = (c) => followUpTopics(rec(c?.id), profileOf(c?.id), { now: now() });
  /** Thumbnail styling you chose for this prospect (a colour and/or a product or service picture). */
  const thumbExtrasFor = (c, settings) => thumbExtras(rec(c?.id), settings);
  /** Facts to glance at while recording: for the first selected prospect (or the first researched one). Approved and typed values only. */
  const recordingNotesFor = () => { const list = draft().contacts || []; const pick = list.find((c) => selected.has(String(c.id)) && rec(c.id)) || list.find((c) => rec(c.id)); return pick ? recordingNotes(rec(pick.id), { now: now() }) : []; };
  const sceneValuesFor = (c) => sceneValues(rec(c?.id), { logo: approvedLogoFor(c) });
  return { render, runner, selected, state, store, scenesPanel, sceneValuesFor, chosenSlots: (c) => chosenSlots(rec(c?.id)), approvedLogoFor, landingTokensFor, followUpTopicsFor, thumbExtrasFor, recordingNotesFor };
}
