// src/lib/landingPages/businessPageModal.js
//
// "Create from a website" for Video Pages. It reuses what already exists:
//   research  -> createResearchClient / resultToProfile / createResearchStore (the shared public business profile)
//   page      -> buildPageFromBusiness (editable editor data from approved facts only)
//   design    -> recommendTemplates (deterministic scoring, reasons and warnings)
//   checks    -> prePublishChecks
//   save      -> createPage (a DRAFT; nothing is published here)
// The person approves each picture and quote and supplies the video link (a page needs a permanent https video).
import { createResearchClient, resultToProfile } from '../outreach/research/client.js';
import { createResearchStore } from '../outreach/research/store.js';
import { safeUrl } from '../outreach/research/profile.js';
import { buildPageFromBusiness } from './businessPage.js';
import { recommendTemplates } from './templateMatch.js';
import { prePublishChecks } from './pageChecks.js';
import { defaultConfig, getTemplate } from './templates.js';
import { createPage } from './client.js';
import { showToast } from '../loading.js';
import { supabase, primeSupabaseIdentity } from '../supabase.js';

const INPUT = 'w-full rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm text-white placeholder:text-muted focus:outline-none focus:border-primary/50';
const BTN = 'inline-flex items-center justify-center gap-2 rounded-xl border border-white/15 px-4 py-2 text-sm font-bold text-white hover:border-primary/60 hover:text-primary disabled:opacity-50';

const el = (tag, cls = '', text = '') => { const n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; };

/** Pure: the key a website is saved under in the research store (same as the Video Outreach cache uses its identity). */
export function websiteKey(url) {
  try { const u = new URL(/^https?:\/\//i.test(url) ? url : `https://${url}`); return u.hostname.replace(/^www\./, '').toLowerCase(); } catch { return ''; }
}

/** Pure: the facts a person can approve, flattened for checkboxes. */
export function approvalOptions(profile) {
  // Only https pictures can go on a page, so only those are offered.
  const https = (a) => { const u = safeUrl(a.url || a.value?.url); return /^https:\/\//i.test(u || '') ? u : ''; };
  const pics = (profile?.assets || []).filter((a) => https(a)).slice(0, 24)
    .map((a, i) => ({ id: `pic${i}`, url: https(a), label: a.role || a.category || 'picture' }));
  const quotes = (profile?.testimonials || []).map((t, i) => ({ id: `q${i}`, index: i, text: String(t.value?.quote || t.value?.text || (typeof t.value === 'string' ? t.value : '') || '').slice(0, 160), permission: t.value?.permission || 'unknown' }))
    .filter((q) => q.text);
  return { pictures: pics, quotes };
}

/** Pure: assemble everything the page builder, matcher and checker need from the modal's choices. */
export function planFromChoices({ profile, videoUrl, posterUrl = '', approvedUrls = [], approvedQuotes = [], bookingUrl = '', purchaseUrl = '', designId = '', now = Date.now() }) {
  const built = buildPageFromBusiness(profile, { videoUrl, posterUrl, approved: { assetUrls: approvedUrls, testimonials: approvedQuotes }, bookingUrl, purchaseUrl, now });
  const matches = recommendTemplates(profile, { hasVideo: !!videoUrl, testimonialsAvailable: approvedQuotes.length > 0 });
  const chosen = designId && matches.some((m) => m.id === designId) ? designId : matches[0]?.id || 'clean';
  // The chosen look sets the page's design and its colours; the business's own brand colour (when one was found) and fonts are kept.
  const rp = getTemplate(chosen)?.editorData?.root?.props;
  const editorData = rp?.design
    ? { ...built.editorData, root: { props: { ...built.editorData.root.props, design: rp.design, background: rp.background ?? built.editorData.root.props.background, text: rp.text ?? built.editorData.root.props.text, surface: rp.surface ?? '', accent: built.brandAccent ? built.editorData.root.props.accent : (rp.accent || built.editorData.root.props.accent) } } }
    : built.editorData;
  const checks = prePublishChecks(editorData, {});
  return { ...built, editorData, matches, chosen, checks };
}

export function openBusinessPageModal({ zIndex = 2300, onCreated, client = createResearchClient(), store = createResearchStore(), getSupabase = async () => { await primeSupabaseIdentity(); return supabase; } } = {}) {
  const overlay = el('div', 'fixed inset-0 flex items-center justify-center bg-black/70 p-4');
  overlay.style.zIndex = String(zIndex);
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-label', 'Create a page from a website');
  const box = el('div', 'w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl border border-white/10 bg-panel-bg p-5 flex flex-col gap-4');
  overlay.appendChild(box);
  const controller = new AbortController();
  const close = () => { controller.abort(); overlay.remove(); };
  overlay.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
  overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });

  const state = { profile: null, chosenDesign: '', picks: new Set(), quotes: new Set() };
  const status = el('p', 'text-sm text-secondary');
  status.setAttribute('role', 'status');

  const head = el('div', 'flex items-start justify-between gap-3');
  head.append(el('h2', 'text-lg font-black', 'Create a page from a website'), Object.assign(el('button', BTN, 'Close'), { type: 'button', onclick: close }));

  const site = Object.assign(el('input', INPUT), { type: 'url', placeholder: 'https://their-website.com', ariaLabel: 'Business website' });
  const video = Object.assign(el('input', INPUT), { type: 'url', placeholder: 'https:// link to your video (required)', ariaLabel: 'Video link' });
  const scanBtn = Object.assign(el('button', BTN, 'Read the website'), { type: 'button' });
  const scanRow = el('div', 'flex flex-col gap-2');
  scanRow.append(
    el('p', 'text-sm text-secondary', 'Reads only the business’s public pages with the free quick scan. Nothing is published, and you approve every picture and quote before it is used.'),
    site, video, scanBtn,
  );
  const review = el('div', 'flex flex-col gap-4');

  function renderReview() {
    review.replaceChildren();
    const opts = approvalOptions(state.profile);
    const plan = planFromChoices({
      profile: state.profile, videoUrl: safeUrl(video.value) || '', approvedUrls: opts.pictures.filter((p) => state.picks.has(p.id)).map((p) => p.url),
      approvedQuotes: opts.quotes.filter((q) => state.quotes.has(q.id)).map((q) => q.index), designId: state.chosenDesign,
    });
    state.chosenDesign = plan.chosen;

    const designs = el('div', 'flex flex-col gap-2');
    designs.appendChild(el('h3', 'text-sm font-extrabold', 'Recommended look'));
    plan.matches.slice(0, 4).forEach((m) => {
      const row = el('label', 'flex items-start gap-2 rounded-lg border border-white/10 p-2 text-sm cursor-pointer');
      const r = Object.assign(document.createElement('input'), { type: 'radio', name: 'bp-design', checked: m.id === plan.chosen });
      r.addEventListener('change', () => { state.chosenDesign = m.id; renderReview(); });
      const t = el('span', 'flex flex-col');
      t.append(el('span', 'font-bold', getTemplate(m.id)?.name || m.id), el('span', 'text-xs text-secondary', [...m.reasons, ...m.warnings].join(' · ')));
      row.append(r, t); designs.appendChild(row);
    });
    review.appendChild(designs);

    const approveBox = (title, items, set, draw) => {
      const wrap = el('div', 'flex flex-col gap-2');
      wrap.appendChild(el('h3', 'text-sm font-extrabold', title));
      if (!items.length) wrap.appendChild(el('p', 'text-xs text-secondary', 'None found on the website.'));
      items.forEach((it) => {
        const row = el('label', 'flex items-center gap-2 text-sm');
        const cb = Object.assign(document.createElement('input'), { type: 'checkbox', checked: set.has(it.id) });
        cb.addEventListener('change', () => { cb.checked ? set.add(it.id) : set.delete(it.id); renderReview(); });
        row.append(cb, draw(it)); wrap.appendChild(row);
      });
      return wrap;
    };
    review.appendChild(approveBox('Pictures you have the right to use', opts.pictures, state.picks, (p) => {
      const img = Object.assign(el('img', 'h-10 w-16 rounded object-cover'), { src: p.url, alt: p.label, loading: 'lazy' });
      const w = el('span', 'flex items-center gap-2'); w.append(img, el('span', 'text-xs text-secondary', p.label)); return w;
    }));
    review.appendChild(approveBox('Quotes you have permission to show', opts.quotes, state.quotes, (q) => el('span', 'text-xs', `“${q.text}”${q.permission === 'granted' ? '' : ' (permission not recorded: tick only if you have it)'}`)));

    const notes = el('div', 'flex flex-col gap-1 text-xs text-secondary');
    notes.appendChild(el('div', 'font-bold text-white', `Built: ${plan.used.join(', ') || 'nothing yet'}`));
    plan.skipped.forEach((s) => notes.appendChild(el('div', '', `Left out: ${s}`)));
    plan.warnings.forEach((w) => notes.appendChild(el('div', '', `Note: ${w}`)));
    review.appendChild(notes);

    const issues = plan.checks.issues;
    const checks = el('div', 'flex flex-col gap-1 text-xs');
    checks.appendChild(el('div', `font-bold ${plan.checks.errors ? 'text-red-300' : 'text-white'}`, plan.checks.ok ? 'Checks before publishing: no blocking problems' : `Checks before publishing: ${plan.checks.errors} to fix`));
    issues.slice(0, 8).forEach((i) => checks.appendChild(el('div', i.severity === 'error' ? 'text-red-300' : 'text-secondary', `${i.severity === 'error' ? 'Fix' : 'Note'}: ${i.message}`)));
    review.appendChild(checks);

    const make = Object.assign(el('button', BTN, 'Create draft page'), { type: 'button', disabled: !plan.editorData.content.length });
    make.addEventListener('click', async () => {
      const videoUrl = safeUrl(video.value);
      if (!/^https:\/\//i.test(videoUrl || '')) { showToast('Add a link to your video that starts with https://', 'warning', 4000); return; }
      make.disabled = true; status.textContent = 'Creating the draft…';
      try {
        const base = defaultConfig(plan.chosen, { title: state.profile.businessName?.value || 'Your page' });
        const config = { ...base, template: plan.chosen, editor: plan.editorData };
        const page = await createPage(await getSupabase(), { title: state.profile.businessName?.value || 'New page', videoUrl, source: { from: 'website', website: state.profile.website || site.value }, config });
        showToast('Draft created. Review it, then publish when you are ready.', 'success', 3500);
        onCreated?.(page); close();
      } catch (e) { status.textContent = e?.message || 'Could not create the page.'; make.disabled = false; }
    });
    review.appendChild(make);
  }

  async function scan() {
    const url = safeUrl(/^https?:\/\//i.test(site.value) ? site.value : `https://${site.value}`);
    if (!url) { status.textContent = 'Enter the business website, for example https://example.com'; return; }
    scanBtn.disabled = true; status.textContent = 'Reading the website…';
    try {
      const key = websiteKey(url);
      const saved = store.get(key);
      if (saved?.profile) { state.profile = saved.profile; status.textContent = 'Using the saved research for this business.'; }
      else {
        const started = await client.start({ website: url, depth: 'quick', signal: controller.signal });
        if (!started.ok) throw new Error(started.error || 'The website could not be read.');
        const done = started.immediate ? { state: 'complete', body: started.immediate } : await client.follow(started.jobId, { signal: controller.signal });
        if (done.state !== 'complete') throw new Error(done.state === 'cancelled' ? 'Cancelled.' : 'The website could not be read. Try again in a moment.');
        // The same best-effort enrichment the outreach runner uses: the name, contact details and services come from it, not from the pictures.
        const quick = typeof client.enrich === 'function' ? await Promise.resolve().then(() => client.enrich(url, { signal: controller.signal })).catch(() => null) : null;
        const { profile } = resultToProfile(done.body, { website: url, depth: 'quick', quick });
        state.profile = profile;
        store.set(key, { website: url, depth: 'quick', categories: [], fetchedAt: new Date().toISOString(), profile, degraded: '' });
        status.textContent = 'Done reading the website.';
      }
      state.picks = new Set(); state.quotes = new Set(); state.chosenDesign = '';
      renderReview();
    } catch (e) { status.textContent = e?.message || 'The website could not be read.'; review.replaceChildren(); }
    finally { scanBtn.disabled = false; }
  }
  scanBtn.addEventListener('click', scan);
  video.addEventListener('input', () => { if (state.profile) renderReview(); });

  box.append(head, scanRow, status, review);
  document.body.appendChild(overlay);
  site.focus();
  return { close, overlay };
}

