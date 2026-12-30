/**
 * "Page from a website (full profile)": URL -> Quick / Deep / Complete read with progress, cancel and retry -> review (approve / edit /
 * remove / reject) -> choose a design -> create a DRAFT page from the APPROVED part of the profile only (applySiteProfile).
 * Sits beside the older "From a website" quick modal (businessPageModal.js); neither replaces the other. Vanilla DOM.
 * Nothing is published here, and nothing unapproved reaches the page (approvedView is applied inside applySiteProfile).
 */
import { createWebsiteDiscovery, SCOPE_LABEL } from './controller.js';
import { renderDiscoveryReview } from './review.js';
import { DISCOVERY_MODES, PHASE_LABEL } from '../enhance/discoveryModes.js';
import { applySiteProfile } from '../enhance/applySiteProfile.js';
import { recommendDesigns } from '../enhance/templateRecommend.js';
import { suggestTone } from '../enhance/brand.js';
import { OBJECTIVE_KEYS, objectiveLabel, resolveObjective } from '../enhance/objectives.js';
import { approvedView } from '../enhance/approvedView.js';
import { TEMPLATES, defaultConfig } from '../templates.js';
import { createPage } from '../client.js';
import { showToast } from '../../loading.js';
import { createSavedProfilePicker } from './savedProfilePicker.js';
import { isEmptyProfile, pageTitleFor, EMPTY_PROFILE_WARNING } from './emptyProfile.js';

const INPUT = 'w-full rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm text-white placeholder:text-muted focus:outline-none focus:border-primary/50';
const BTN = 'inline-flex items-center justify-center gap-2 rounded-xl border border-white/15 px-4 py-2 text-sm font-bold text-white hover:border-primary/60 hover:text-primary disabled:opacity-50';
const MODE_ORDER = ['quick', 'deep', 'complete_profile'];

/** Pure: the page config built from the owner-reviewed profile. Only approved things are used; the config carries the whole private profile. */
export function buildPageConfig(profile, designId, { tone } = {}) {
  const base = defaultConfig(designId, { title: pageTitleFor(profile) });
  const cfg = applySiteProfile({ ...base, template: designId }, profile, tone || suggestTone(approvedView(profile)));
  // Made from a website: the design's made-up names, numbers and quotes (and placeholder words) must not reach the public until the owner confirms (publish gate).
  return { ...cfg, publish: { ...(cfg.publish || {}), samplesOk: false } };
}

/** Pure: designs to offer, best first (editable designs only). */
export function designChoices(profile, { objective = 'leads', videoPicked = false } = {}) {
  const editable = TEMPLATES.filter((t) => t.editable);
  return recommendDesigns(profile, editable, { top: 3, objective: resolveObjective(objective), videoPicked });
}

export function openWebsitePageModal({ zIndex = 2300, onCreated, ownerId = null, controller, create = createPage, getClient, doc = document } = {}) {
  const el = (tag, cls = '', text = '') => { const n = doc.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; };
  const d = controller || createWebsiteDiscovery({ ownerId });
  const overlay = el('div', 'fixed inset-0 flex items-center justify-center bg-black/70 p-4');
  overlay.style.zIndex = String(zIndex);
  overlay.setAttribute('role', 'dialog'); overlay.setAttribute('aria-modal', 'true'); overlay.setAttribute('aria-label', 'Create a page from a website (full profile)');
  const box = el('div', 'w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-2xl border border-white/10 bg-panel-bg p-5 flex flex-col gap-4');
  overlay.append(box);
  const close = () => { d.cancel(); d.destroy(); overlay.remove(); };
  overlay.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });

  // usingSaved: the owner chose a saved business, so a read that was still running must not replace it
  let mode = 'quick'; let design = ''; let objective = 'leads'; let usingSaved = false; let reviewUi = null; let reviewedFor = null;
  const head = el('div', 'flex items-start justify-between gap-3');
  const closeBtn = el('button', BTN, 'Close'); closeBtn.type = 'button'; closeBtn.addEventListener('click', close);
  head.append(el('h2', 'text-lg font-black', 'Create a page from a website (full profile)'), closeBtn);

  const site = el('input', INPUT); site.type = 'url'; site.placeholder = 'https://their-website.com'; site.setAttribute('aria-label', 'Business website');
  const video = el('input', INPUT); video.type = 'url'; video.placeholder = 'https:// link to your video (required)'; video.setAttribute('aria-label', 'Video link');
  const modes = el('div', 'flex flex-col gap-1'); modes.setAttribute('role', 'radiogroup'); modes.setAttribute('aria-label', 'How much of the website to read');
  MODE_ORDER.forEach((m) => {
    const info = DISCOVERY_MODES.find((x) => x.id === m) || {};
    const lab = el('label', 'flex items-start gap-2 rounded-lg border border-white/10 p-2 text-sm cursor-pointer');
    const r = el('input'); r.type = 'radio'; r.name = 'vp-mode'; r.value = m; r.checked = m === mode; r.addEventListener('change', () => { mode = m; });
    const t = el('span', 'flex flex-col'); t.append(el('span', 'font-bold', info.label || SCOPE_LABEL[m]), el('span', 'text-xs text-secondary', info.blurb || ''));
    lab.append(r, t); modes.append(lab);
  });
  const status = el('p', 'text-sm text-secondary'); status.setAttribute('role', 'status'); status.setAttribute('aria-live', 'polite');
  const bar = el('progress', 'w-full'); bar.max = 100; bar.hidden = true;
  const picker = createSavedProfilePicker({ ownerId, doc, onUse: (profile, note) => { usingSaved = true; d.cancel(); status.textContent = note; showReview(profile); } });
  const startBtn = el('button', BTN, 'Read the website'); startBtn.type = 'button';
  const cancelBtn = el('button', BTN, 'Cancel'); cancelBtn.type = 'button'; cancelBtn.hidden = true;
  const retryBtn = el('button', BTN, 'Try again'); retryBtn.type = 'button'; retryBtn.hidden = true;
  const keepBtn = el('button', BTN, 'Keep what was found'); keepBtn.type = 'button'; keepBtn.hidden = true;
  const recovered = el('div', 'rounded-lg border border-amber-400/40 p-2 text-sm flex flex-wrap gap-2 items-center'); recovered.hidden = true;
  const actions = el('div', 'flex flex-wrap gap-2'); actions.append(startBtn, cancelBtn, retryBtn, keepBtn);
  const reviewBox = el('div', 'flex flex-col gap-4');

  startBtn.addEventListener('click', () => { usingSaved = false; reviewBox.replaceChildren(); reviewUi = null; void d.start(site.value, mode); });
  cancelBtn.addEventListener('click', () => d.cancel());
  retryBtn.addEventListener('click', () => { usingSaved = false; void d.retry(); });

  const showReview = (profile) => {
    if (reviewUi && reviewedFor === profile) return;
    reviewedFor = profile;
    if (!reviewUi) {
      reviewUi = renderDiscoveryReview(profile, { onChange: (next) => { reviewedFor = next; d.update(next); }, doc });
      const designs = el('div', 'flex flex-col gap-2'); designs.dataset.designs = '';
      const makeBtn = el('button', BTN, 'Create draft page'); makeBtn.type = 'button';
      const note = el('p', 'text-xs text-secondary', 'Only what you approved goes on the page. Pictures and videos also need "I own it" or "I have a licence".');
      const goal = el('select', INPUT); goal.dataset.pickObjective = ''; goal.setAttribute('aria-label', 'What is this page for?');
      OBJECTIVE_KEYS.forEach((k) => { const o = el('option', '', objectiveLabel(k)); o.value = k; goal.append(o); });
      goal.value = objective;
      goal.addEventListener('change', () => { objective = goal.value; design = ''; drawDesigns(); });
      video.addEventListener('input', () => drawDesigns());
      const drawDesigns = () => {
        const rec = designChoices(reviewUi.getProfile(), { objective, videoPicked: /^https:\/\//i.test(String(video.value || '').trim()) });
        if (!design || !rec.all.some((r) => r.id === design)) design = rec.top[0]?.id || '';
        designs.replaceChildren(el('h3', 'text-sm font-extrabold', 'What is this page for?'), goal, el('h3', 'text-sm font-extrabold', 'Recommended look'));
        rec.top.forEach((m) => {
          const lab = el('label', 'flex items-start gap-2 rounded-lg border border-white/10 p-2 text-sm cursor-pointer');
          const r = el('input'); r.type = 'radio'; r.name = 'vp-design'; r.checked = m.id === design; r.addEventListener('change', () => { design = m.id; });
          const t = el('span', 'flex flex-col'); t.append(el('span', 'font-bold', m.name || m.id), el('span', 'text-xs text-secondary', [...m.reasons, ...m.warnings].join(' / ')));
          lab.append(r, t); designs.append(lab);
        });
        // Any other existing design can still be chosen.
        const more = el('select', INPUT); more.dataset.otherDesign = ''; more.setAttribute('aria-label', 'Choose another design');
        const none = el('option', '', 'Choose another design...'); none.value = ''; more.append(none);
        rec.all.filter((m) => !rec.top.some((tp) => tp.id === m.id)).forEach((m) => { const o = el('option', '', m.name || m.id); o.value = m.id; more.append(o); });
        if (!rec.top.some((tp) => tp.id === design)) more.value = design;
        more.addEventListener('change', () => { if (more.value) { design = more.value; designs.querySelectorAll('input[name="vp-design"]').forEach((i) => { i.checked = false; }); } });
        designs.append(more);
      };
      drawDesigns();
      reviewUi.el.addEventListener('change', () => { if (makeBtn.dataset.confirmEmpty) { delete makeBtn.dataset.confirmEmpty; makeBtn.textContent = 'Create draft page'; } });
      makeBtn.addEventListener('click', async () => {
        const videoUrl = String(video.value || '').trim();
        if (!/^https:\/\//i.test(videoUrl)) { showToast('Add a link to your video that starts with https://', 'warning', 4000); return; }
        const profile = reviewUi.getProfile();
        // Nothing approved: say so first. A second press creates it anyway (the owner may only want the design).
        if (isEmptyProfile(profile) && !makeBtn.dataset.confirmEmpty) { makeBtn.dataset.confirmEmpty = '1'; makeBtn.textContent = 'Create it anyway'; status.textContent = EMPTY_PROFILE_WARNING; showToast('Nothing is approved yet. Check the warning before creating the page.', 'warning', 4500); return; }
        makeBtn.disabled = true; status.textContent = 'Creating the draft...';
        try {
          const config = buildPageConfig(profile, design);
          const client = getClient ? await getClient() : (await import('../../supabase.js')).supabase;
          const page = await create(client, { title: pageTitleFor(profile, profile.website || site.value), videoUrl, source: { from: 'website', website: profile.website || site.value }, config });
          d.forget();
          showToast('Draft created. Review it, then publish when you are ready.', 'success', 3500);
          onCreated?.(page); close();
        } catch (e) { status.textContent = e?.message || 'Could not create the page.'; makeBtn.disabled = false; }
      });
      picker.saveBar.bindProfile(() => reviewUi.getProfile());
      reviewBox.replaceChildren(el('h3', 'text-sm font-extrabold', 'Review what was found'), reviewUi.el, designs, note, picker.saveBar, makeBtn);
    } else reviewUi.setProfile(profile);
  };

  const render = (s) => {
    const busy = d.isBusy();
    startBtn.disabled = busy || s.phase === 'canceling';
    cancelBtn.hidden = !busy; retryBtn.hidden = !['failed', 'canceled'].includes(s.phase); keepBtn.hidden = !(s.phase === 'canceled' && s.profile);
    bar.hidden = !busy;
    const pr = s.progress || {};
    if (busy && pr.pagesBudget) { bar.max = pr.pagesBudget; bar.value = Math.min(pr.pagesDone ?? 0, pr.pagesBudget); } else bar.removeAttribute('value');
    const parts = [PHASE_LABEL[s.phase] || ''];
    if (busy && pr.pagesDone != null) parts.push(`${pr.pagesDone} of ${pr.pagesBudget} pages`);
    if (busy && pr.assets != null) parts.push(`${pr.assets} pictures found`);
    if (s.error) parts.push(s.error); else if (s.notice) parts.push(s.notice);
    if (s.result?.kind === 'partial') parts.push(s.result.note);
    status.textContent = parts.filter(Boolean).join('. ');
    recovered.hidden = !s.recovered;
    if (s.recovered && !recovered.childElementCount) {
      const resume = el('button', BTN, 'Continue'); resume.type = 'button'; resume.addEventListener('click', () => { site.value = s.recovered.website || site.value; void d.resume(); });
      const drop = el('button', BTN, 'Start over'); drop.type = 'button'; drop.addEventListener('click', () => { d.forget(); recovered.replaceChildren(); });
      recovered.append(el('span', '', 'A read of your website was in progress when you left.'), resume, drop);
    }
    if (usingSaved) return;   // a late answer of a read the owner walked away from never replaces the chosen saved business
    if (s.profile && (s.phase === 'completed' || s.phase === 'partial' || s.phase === 'canceled' || s.phase === 'failed')) showReview(s.profile);
  };
  d.subscribe(render);
  keepBtn.addEventListener('click', () => { const s = d.getState(); if (s.profile) showReview(s.profile); });

  box.append(head, el('p', 'text-sm text-secondary', 'Reads the business public pages. Nothing is published, and you approve every picture, quote and fact before it is used.'), picker.el, site, modes, video, actions, bar, status, recovered, reviewBox);
  (doc.body || doc.documentElement).append(overlay);
  return { close, controller: d, el: overlay };
}
