import { goTo } from '../lib/routeUrl.js';
import { peekPitch, takePitch } from '../lib/smartsalesHandoff.js';
import { practiceFromStudio } from '../lib/smartsalesStudioPractice.js';
// src/components/OutreachStudio.js
//
// Video Outreach studio (route: #/outreach), a standalone studio: record one
// video, greet each contact by name in your own (cloned) voice, write the
// landing page, add contacts, generate every contact's personal link, and
// track who watched. Nothing here opens the Timeline Editor.
//
// A campaign is one published video played by the public page /watch/<id>;
// each contact's link (?c=<id>&firstName=…) picks their voiced greeting and
// fills the landing text. The logic lives in src/lib/outreach/draft.js.

import { createEditorBanner, demoteBannerHeading } from '../lib/thumbnails.js';
import { mountStudioChrome } from '../lib/studioChrome.js';
import { thumbnailTag } from '../lib/outreach/thumbnailTrack.js';
import { publishedPageUrl, publishedLinkLookup, withPreviewThumb } from '../lib/outreach/pageShare.js';
import { emailFor, mailtoUrl, mailMergeCsv, gmailUrl, outlookUrl, linkedinMessage, csvCell } from '../lib/outreach/email.js';
import { WRITER_LANGUAGES } from '../lib/outreach/aiWriter.js';
import { renderProspectTable } from './outreach/ProspectTable.js';
import { sharedPayloadFor } from '../shared/profileBridge/savedProfileStore.ts';
import { hasPaidAccess } from '../lib/clerkEntitlements.js';
import { createTabGuard } from '../lib/outreach/tabGuard.js';
import { validateContacts, dedupeContacts, restoreDuplicates, mergeFieldReport } from '../lib/outreach/contactQa.js';
import { rankProspects, carryFollowUps } from '../lib/outreach/followUp.js';
import { searchLines, firstPlayableMatch } from '../lib/outreach/transcriptSearch.js';
import { suggestHeaders, suggestMessages, suggestCtas } from '../lib/outreach/copySuggest.js';
import { detectCapabilities, summarizeCapabilities, compatWarnings } from '../lib/outreach/capabilities.js';
import { withRetry } from '../lib/outreach/retry.js';
import { onOwnerNotification, isOutreachAlertFor } from '../lib/liveAlerts.js';
import { createHostLine, liveCallSupported } from '../lib/outreach/liveCall.js';
import { summarizeLoaded, combineMeasured, measuredText, totalText, NO_CAMPAIGNS, NOT_MEASURED, QUARTILES } from '../lib/outreach/campaignStats.js';
import { createEngagementReport } from './outreach/EngagementReport.js';
import { campaignsForReport } from '../lib/outreach/engagementReport.js';
import { createEyeCheck } from './outreach/EyeContactReport.js';
import { buildAdviceOptions } from '../lib/outreach/mouthCheck.js'; // VO-09 C
import { CARD_THEMES } from '../lib/outreach/profileCard.js';
import { finishWanted, finishedDuration, finishSegments, stepTime, frameReadout, cleanFps } from '../lib/outreach/finishFilters.js';
import { shiftLines, shiftWords } from '../lib/outreach/captionTiming.js';
import { analyzeAudio, soundCheckFor, volumeConsistency, encodeWav } from '../lib/outreach/audioQuality.js';
import { preflight, summarizePreflight, lookupFacts } from '../lib/outreach/preflight.js';
import { chosenModel, chooseModel, modelStates, clearSpeechModel, storageSummary } from '../lib/outreach/modelManager.js';
import { createExportRetry, webmFallbackNote } from '../lib/outreach/exportRecovery.js';
import { checkRoom } from '../lib/outreach/storageGuard.js';
import { createEditHistory } from '../lib/outreach/editHistory.js';
import { savedClip } from '../lib/outreach/savedClip.js';
import { normalizeOutput, isDefaultOutput, detectExportSupport, pickFormat, estimateOutput, exportWarnings, readEnvironment, createJobGuard, exportFileName, saveExport, frameFor } from '../lib/outreach/exportPlan.js';
import { downloadTracker, interruptedDownloads, forgetDownload, checkRoomForModel, describeDownloadError } from '../lib/outreach/modelRecovery.js';
import { createCallWindow, showIncomingCall } from './outreach/LiveCallPanel.js';
import { createResearchPanel } from './outreach/ResearchPanel.js';
import { createSpeechCoachPanel } from './outreach/SpeechCoachPanel.js';
import { createLocalVoicePanel } from './outreach/LocalVoicePanel.js';
import { createNameClipPanel } from './outreach/NameClipPanel.js'; // VO-09 B
import { createGreetingCoverPanel } from './outreach/GreetingCoverPanel.js'; // VO-09 A
import { greetingsStamp, publishedVideo } from '../lib/outreach/mouthGreetings.js';
import { hasUsableClip, usableClips, ineligibleClips, silentWav, nameLine } from '../lib/outreach/nameClips.js';
import { createLocalWriterPanel } from './outreach/LocalWriterPanel.js';
import { createResearchStore } from '../lib/outreach/research/store.js';
import { researchRefs } from '../lib/outreach/research/state.js';
import { createCloudSync } from '../lib/outreach/research/cloudSync.js';
import { createCampaignReviewPanel } from './outreach/CampaignReviewPanel.js';
import { createPageReviewPanel } from './outreach/PageReviewPanel.js'; // VO-10 slice C: draft personal pages, Publish and sharing
import { planAddContacts, buildReview } from '../lib/outreach/campaignReview.js';
import { createPresenterCheck, arrowGlyph } from './outreach/PresenterCheck.js';
import { cleanTrack } from '../lib/outreach/reframe.js';
import { renderBrandCard } from '../lib/outreach/brandCardImage.js';
import { createStudioVideoPagesButton } from './studio/studioVideoPagesButton.js';
import { createStudioPromoButton } from './studio/studioPromoButton.js';

// Caption translation languages (src/lib/editor/ml/modelRegistry.js TRANSLATE_LANGUAGES).
const TRANSLATE_LANGS = [['es', 'Spanish'], ['fr', 'French'], ['de', 'German'], ['it', 'Italian'], ['pt', 'Portuguese'], ['nl', 'Dutch'], ['pl', 'Polish'], ['ru', 'Russian'], ['tr', 'Turkish'], ['ar', 'Arabic'], ['hi', 'Hindi'], ['ja', 'Japanese'], ['ko', 'Korean'], ['zh', 'Chinese'], ['vi', 'Vietnamese'], ['id', 'Indonesian'], ['sv', 'Swedish'], ['en', 'English']];
import {
  STEPS, SETUP_STEPS, STOCK_VOICES, FIRST_NAME_FALLBACKS, CONTACT_FIELDS, CSV_TEMPLATE, MAX_CONTACTS,
  loadDraft, saveDraft, voiceSummary, contactPickerSupported, contactsFromPicker, liveCampaigns, stepErrors, fillTemplate, speakRequest, tokensIn,
  parseCsv, guessMapping, contactsFromRows, contactsFromLeads, makeContact, mergeContacts, contactProfile, contactValues,
  buildCampaignProject, campaignLinks, siteKey, sitesToCapture, calendarEmbedUrl,
  SITE_ERROR, siteErrorFor, MISSING_MODES, onMissingOf, siteStatus, backgroundProblems,
  usesBackground, fallbackShotFor, backgroundShotFor, contactProfileFor, addressesToCapture, mapKey,
  saveToLibrary, listLibrary, libraryDraft, newDynamicVideo, cleanPage, DYNAMIC_KINDS, voiceFromCache, cachedVoice,
  BUBBLE_CORNERS, bubbleOf, cardSide, cardTheme,
} from '../lib/outreach/draft.js';
import { failedProspects, retryPlan, regeneratePlan, mergeRetriedLinks, retryCostMessage } from '../lib/outreach/prospectRetry.js';
import {
  generationScope, summarizeReasons, newBatch, restartItems, setStep as batchSetStep, setState as batchSetState, rowState, rowText, batchCounts, pendingIds, scopeIds, isResumable, interrupted,
  saveBatch, loadBatch, clearBatch, voiceEach, carryVariants, publishedVariantsOf, needsSpeechRequest, createDoneFlusher, scopeContacts, subsetNeedsSnapshot, composedFailed, droppedClips, windowChanged,
} from '../lib/outreach/batchRun.js';

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

// Buttons are never filled, like the prompt bar in the studios (src/styles/global.css .btn-action-secondary,
// .btn-personalize, .btn-primary-modern): outlined; the main action has a lime left edge (like Generate) and a
// selected option a light lime tint (like Personalize).
const BTN_LOOK = {
  plain: 'border border-white/[0.08] bg-transparent text-white/70 hover:text-white hover:bg-white/[0.06] hover:border-white/[0.18]',
  primary: 'border border-white/[0.12] border-l-2 border-l-primary bg-transparent text-white/90 hover:text-white hover:bg-white/[0.06] hover:border-white/[0.2] hover:border-l-primary',
  selected: 'border border-primary/25 bg-primary/[0.08] text-white/90 hover:text-white hover:bg-primary/[0.14] hover:border-primary/45',
};
function button(label, { primary = false, selected = false, small = false } = {}) {
  const b = el('button', [
    'inline-flex items-center justify-center gap-2 rounded-full font-bold transition-colors disabled:opacity-40 disabled:cursor-not-allowed',
    small ? 'px-3 py-1.5 text-xs' : 'px-4 py-2.5 text-sm',
    BTN_LOOK[selected ? 'selected' : primary ? 'primary' : 'plain'],
  ].join(' '), label);
  b.type = 'button';
  return b;
}

function field(labelText, input, hint) {
  const wrap = el('label', 'flex flex-col gap-1.5');
  wrap.appendChild(el('span', 'text-xs font-semibold text-secondary', labelText));
  wrap.appendChild(input);
  if (hint) wrap.appendChild(el('span', 'text-[11px] text-white/45', hint));
  return wrap;
}

function textInput(value, placeholder = '') {
  const i = el('input', 'w-full rounded-full border border-white/10 bg-white/[0.04] px-5 py-3 text-sm text-white placeholder:text-white/35 focus:border-primary/60 outline-none');
  i.value = value ?? '';
  i.placeholder = placeholder;
  return i;
}

// Variable chips (Sendspark's "dynamic variables"): click one to insert it where the cursor is.
const VARIABLES = [['{{firstname}}', 'First name'], ['{{company}}', 'Company'], ['{{jobtitle}}', 'Job title'], ['{{lastname}}', 'Last name']];
function variableChips(input, { onInsert, only } = {}) {
  const row = el('div', 'flex flex-wrap items-center gap-1.5');
  row.appendChild(el('span', 'text-[11px] text-white/45', 'Insert:'));
  for (const [token, label] of VARIABLES.filter(([t]) => !only || only.includes(t))) {
    const b = el('button', 'rounded-full border border-primary/40 bg-primary/10 px-2 py-0.5 text-[11px] font-bold text-primary hover:bg-primary/20', label);
    b.type = 'button';
    b.setAttribute('data-variable', token);
    // mousedown keeps the input's cursor position.
    b.addEventListener('mousedown', (e) => e.preventDefault());
    b.addEventListener('click', () => {
      const at = input.selectionStart ?? input.value.length;
      const end = input.selectionEnd ?? at;
      input.value = `${input.value.slice(0, at)}${token}${input.value.slice(end)}`;
      input.focus();
      input.setSelectionRange?.(at + token.length, at + token.length);
      input.dispatchEvent(new Event('input', { bubbles: true }));
      onInsert?.();
    });
    row.appendChild(b);
  }
  return row;
}

function card(title, sub, n) {
  const c = el('section', 'rounded-3xl border border-white/10 bg-panel-bg p-6 flex flex-col gap-5 shadow-[0_24px_60px_-28px_rgba(0,0,0,0.9)]');
  if (title) {
    const h = el('h2', 'flex items-center gap-3 text-lg font-semibold text-white');
    if (n) h.appendChild(el('span', 'grid h-7 w-7 shrink-0 place-items-center rounded-full border border-primary/40 bg-primary/10 text-xs font-bold text-primary', String(n)));
    h.appendChild(el('span', '', title));
    c.appendChild(h);
  }
  if (sub) c.appendChild(el('p', 'rounded-2xl bg-white/[0.04] px-4 py-2.5 text-sm text-white/60 -mt-2', sub));
  return c;
}

const fmtTime = (s) => `${Math.floor((s || 0) / 60)}:${String(Math.round(s || 0) % 60).padStart(2, '0')}`;
const userId = () => globalThis.window?.Clerk?.user?.id || null;
// VO-09 / VO-10 A: the prospects whose greeting is voiced: everyone, except (without lip-sync) those whose own recorded name clip plays.
const voicedContactsOf = (d) => (d.contacts || []).filter((c) => d.voice?.lipsync || !hasUsableClip(d, c));

// An upload that survives a dropped connection: up to 3 tries with a growing pause. A refusal (sign-in, a 4xx
// other than 429) or a cancel is never retried. `onRetry` lets the studio say so.
// Tradeoff: if a try reached storage but its reply was lost, the retry uploads to a new path and the first copy stays
// unused (a little wasted storage, no lost data). Making it idempotent needs a stable path from the shared helper.
async function uploadToStorage(file, { onRetry, signal } = {}) {
  const { uploadFileToStorage } = await import('../lib/hybrid-supabase.js');
  return withRetry(async () => {
    const out = await uploadFileToStorage(file);
    const url = typeof out === 'string' ? out : out?.url;
    if (!url || url.startsWith('blob:')) throw new Error('Upload failed. Sign in and try again.');
    return url;
  }, { onRetry, signal });
}

function videoDuration(url) {
  return videoMeta(url).then((m) => m.duration);
}

/** Length and picture size of a video (0s when it can't be read). */
function videoMeta(url) {
  return new Promise((resolve) => {
    const v = document.createElement('video');
    v.preload = 'metadata';
    v.onloadedmetadata = () => resolve({ duration: Number.isFinite(v.duration) ? v.duration : 0, width: v.videoWidth || 0, height: v.videoHeight || 0 });
    v.onerror = () => resolve({ duration: 0, width: 0, height: 0 });
    v.src = url;
  });
}

// The clip's real frame rate, read from the frames the browser shows while it plays a moment (muted). 30 when it cannot be told.
function measureFps(url) {
  return new Promise((resolve) => {
    const v = document.createElement('video');
    v.muted = true; v.playsInline = true; v.preload = 'auto';
    let first = null; let done = false;
    const end = (fps) => { if (done) return; done = true; clearTimeout(timer); try { v.pause(); v.removeAttribute('src'); v.load(); } catch { /* gone */ } resolve(fps); };
    const timer = setTimeout(() => end(30), 4000);
    if (typeof v.requestVideoFrameCallback !== 'function') { end(30); return; }
    const tick = (_now, m) => {
      if (!first) first = { t: m.mediaTime, n: m.presentedFrames };
      else if (m.presentedFrames - first.n >= 8 && m.mediaTime > first.t) { const fps = (m.presentedFrames - first.n) / (m.mediaTime - first.t); end(Math.round(fps * 100) / 100); return; }
      v.requestVideoFrameCallback(tick);
    };
    v.onloadeddata = () => { v.requestVideoFrameCallback(tick); v.play().catch(() => end(30)); };
    v.onerror = () => end(30);
    v.src = url;
  });
}

function ensureStepTransitionStyle(doc = globalThis.document) {
  if (!doc || doc.getElementById('outreach-step-transition')) return;
  const style = doc.createElement('style');
  style.id = 'outreach-step-transition';
  style.textContent = `
::view-transition-old(outreach-step) { animation: 160ms ease-in both outreach-step-out; }
::view-transition-new(outreach-step) { animation: 220ms ease-out both outreach-step-in; }
@keyframes outreach-step-out { to { opacity: 0; transform: translateY(-6px); } }
@keyframes outreach-step-in { from { opacity: 0; transform: translateY(10px); } }
@media (prefers-reduced-motion: reduce) { ::view-transition-old(outreach-step), ::view-transition-new(outreach-step) { animation: none; } }`;
  doc.head.appendChild(style);
}

export function OutreachStudio() {
  const container = el('div', 'studio-short-scroll relative w-full h-full flex flex-col overflow-hidden bg-app-bg text-white');
  mountStudioChrome(container, { currentRoute: 'outreach' });

  const draft = loadDraft();
  // The last recording stays in memory so its sound can become the voice sample.
  let recordingBlob = null;
  let busy = '';
  let notice = '';
  const contactSig = (list) => (list || []).map((c) => c.id).join('|');
  let dedupeUndo = null; // { removed, count } from "Remove duplicates", so it can be put back
  let captionQuery = '';
  let suggestGoal = 'intro';
  // Like Sendspark, the studio opens on the Videos library; a draft in progress is one click away.
  let step = STEPS.length;
  // Change step. Each change is a history entry, so the browser's Back and Forward move between
  // steps (popstate below); user clicks animate with a View Transition where the browser has it.
  function goStep(n, msg = '', { push = true, animate = false } = {}) {
    const changed = n !== step;
    if (changed && step === 5) stopListeningLiveAlerts();
    step = n; notice = msg; if (n !== 4) dedupeUndo = null;
    if (changed && push) { try { globalThis.history.pushState({ ...(globalThis.history.state || {}), outreachStep: n }, '', location.href); } catch { /* sandboxed */ } }
    const motion = animate && changed && typeof document.startViewTransition === 'function' && container.isConnected
      && !globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (!motion) { render(); return; }
    // A quick second click skips the running transition; that's fine (the page still updates).
    const t = document.startViewTransition(() => render());
    t.ready?.catch?.(() => {}); t.finished?.catch?.(() => {}); t.updateCallbackDone?.catch?.(() => {});
  }
  const resumeStep = () => { for (let s = 1; s <= SETUP_STEPS + 1; s++) if (stepErrors(draft, s).length) return s; return SETUP_STEPS + 1; };
  // Generation progress per prospect: { total, done, phase }.
  let progress = null;
  // VO-10 A: the run record (one row per prospect: ids and step states only, kept in this browser so a reload can offer Resume) and Pause.
  let batch = null;
  let pauseReq = false; // Pause was pressed: the run holds before its next prospect
  let resumeWaiters = [];
  let progressTimer = null;
  const batchKeyId = () => draft.campaign?.id || draft.reviewKey || 'draft';
  const batchSave = () => { if (batch) saveBatch(globalThis.localStorage, userId(), { ...batch, campaignId: batchKeyId() }); };
  // Live updates repaint only the progress card (not the whole step), at most about ten times a second.
  const refreshProgress = () => {
    if (progressTimer) return;
    progressTimer = setTimeout(() => {
      progressTimer = null;
      const old = container.querySelector('[data-outreach-progress]');
      if (old && batch) old.replaceWith(renderProgress());
    }, 100);
  };
  const batchUpdate = (fn) => { if (!batch) return; batch = fn(batch); batchSave(); refreshProgress(); };
  const stepOf = (id, step, status, error) => batchUpdate((b) => batchSetStep(b, id, step, status, error));
  // Pause: the run finishes the prospect it is on, then holds here until Resume (or Stop).
  async function holdIfPaused(signal = abort?.signal) {
    if (!pauseReq) return;
    if (signal?.aborted) throw Object.assign(new Error('Stopped'), { name: 'AbortError' });
    batchUpdate((b) => batchSetState(b, 'paused'));
    const c = batch ? batchCounts(batch) : null;
    setBusy(`Paused${c ? `: ${c.ready + c.cached} of ${c.total - c.skipped} ready` : ''}. Resume when you are ready.`);
    await new Promise((resolve, reject) => {
      const stop = () => reject(Object.assign(new Error('Stopped'), { name: 'AbortError' }));
      signal?.addEventListener?.('abort', stop, { once: true });
      resumeWaiters.push(() => { signal?.removeEventListener?.('abort', stop); resolve(); });
    });
  }
  function pauseRun() { if (!busy || pauseReq) return; pauseReq = true; notice = 'Pausing after the prospect it is on\u2026'; render(); }
  function resumeWaitingRun() { pauseReq = false; notice = ''; batchUpdate((b) => batchSetState(b, 'running')); const w = resumeWaiters; resumeWaiters = []; w.forEach((f) => f()); render(); }
  // A run saved by an earlier visit (paused, or cut short by a reload): shown with a Resume button, never restarted by itself.
  const reloadBatch = () => { const saved = loadBatch(globalThis.localStorage, userId(), batchKeyId()); batch = saved ? interrupted(saved) : null; };
  reloadBatch();
  let localVoiceNotice = ''; // set when some prospects could not be voiced with the free local voice
  // CSV waiting for its columns to be matched, the running generation, and the campaigns list.
  let pendingCsv = null;
  let pendingLeads = null; // { loading, error, leads, picked:Set }
  let captureTab = null; // "Capture with my browser": the tab we opened, waiting for Start capturing
  // Who opened, watched and clicked, per contact, for the links list: { id, loading, byContact }.
  let linkStats = { id: null, loading: false, byContact: null };
  let abort = null;
  const campaigns = { loaded: false, loading: false, rows: [], error: '', openId: null, stats: Object.create(null) };

  const stepper = el('div', 'flex flex-wrap gap-2 px-4 md:px-8 pt-5');
  // Video Pages sits in the step bar, after the steps (renderStepper re-adds it on every render).
  // This campaign's own recording goes into Video Pages (not the newest thing in the history), with the campaign's contacts listed first.
  const videoPagesBtn = createStudioVideoPagesButton({
    studioId: 'outreach',
    getAsset: () => ({ type: 'video' }),
    getResult: () => draft.video?.url || '',
    getExtra: async () => {
      const { normalizeCustomer } = await import('../lib/landingPages/customerProfile.js');
      const customers = (draft.contacts || []).map((c) => normalizeCustomer({ ...c, title: c.jobTitle || c.title, ...research.landingTokensFor(c) }, 'contact')).filter(Boolean);
      return customers.length ? { customers } : {};
    },
  });
  const scroll = el('div', 'studio-short-body flex-1 overflow-y-auto');
  // Bottom padding keeps the footer buttons clear of the floating Ask SmartVideo button.
  const inner = el('div', 'max-w-[1400px] mx-auto w-full px-4 md:px-8 pt-5 pb-4 flex flex-col gap-5');
  scroll.appendChild(inner);
  const banner = demoteBannerHeading(createEditorBanner('outreach', 'Video Outreach', 'Personalized videos for every prospect'));
  container.append(banner, stepper, scroll);
  // The step's content slides in when the step changes (View Transitions; see goStep).
  inner.style.viewTransitionName = 'outreach-step';
  ensureStepTransitionStyle();

  // A generated campaign is also kept in the Videos library, so it can be opened again later.
  // The edit recipe (src/lib/outreach/editTools.js) is saved with the draft; clips added before/after are local files,
  // kept for this session only.
  const persist = () => {
    if (!guard.active()) return false; // another tab is editing this campaign: don't overwrite its work
    // savedClip is a static import, so uploaded clips are kept even before the editor tools (loaded lazily) are there.
    draft.edit = { ...edit, before: savedClip(edit.before), after: savedClip(edit.after) }; const saved = saveDraft(draft); if (draft.campaign) saveToLibrary(draft);
    guard.saved();
    backupSoon();
    syncSoon();
    return saved !== false; // false: nothing reached storage (full or blocked), so a caller that records progress must not
  };
  // A second copy of the draft in this browser's IndexedDB (src/lib/outreach/draftBackup.js), local to this device.
  let backupTimer = null;
  let restoreOffer = null;
  let restoreStillValid = null; // draftBackup's shouldOfferRestore, once loaded
  const backupSoon = () => {
    clearTimeout(backupTimer);
    backupTimer = setTimeout(() => { import('../lib/outreach/draftBackup.js').then((m) => m.backupDraft(draft)).catch(() => {}); }, 1500);
  };
  // Saving research to the account: a few seconds after the last change, and once when the studio opens. A failure only changes the status line; nothing is lost locally.
  let syncTimer = null; let syncing = false;
  const applySynced = (r) => {
    if (r.taken?.research && Object.keys(r.taken.research).length) draft.research = { ...draft.research, ...Object.fromEntries(Object.entries(r.taken.research).map(([k, v]) => [k, { ...(draft.research[k] || {}), ...v }])) };
    if (r.taken?.prospectPages && Object.keys(r.taken.prospectPages).length) draft.prospectPages = { ...draft.prospectPages, ...r.taken.prospectPages };
  };
  async function syncNow({ pull = false } = {}) {
    if (syncing || !globalThis.window?.Clerk?.user) return;
    syncing = true;
    try {
      if (!draft.syncId) draft.syncId = `c${Math.random().toString(36).slice(2, 12)}${Date.now().toString(36)}`.slice(0, 40);
      if (pull) {
        await cloud.pullProfiles(researchStore);
        // Edits made while the account answers must not be replaced by the older snapshot: if the draft changed during the request, merge again against the current draft.
        let got = null;
        for (let tries = 0; tries < 3; tries += 1) {
          const sent = { research: draft.research, prospectPages: draft.prospectPages, revisions: draft.syncRevisions };
          got = await cloud.pullApprovals(draft.syncId, sent);
          if (draft.research === sent.research && draft.prospectPages === sent.prospectPages && draft.syncRevisions === sent.revisions) break;
          got = null;
        }
        if (got) { draft.research = got.research; draft.prospectPages = got.prospectPages; draft.syncRevisions = got.revisions; }
      }
      await cloud.pushProfiles(researchStore);
      const r = await cloud.pushApprovals(draft.syncId, { research: draft.research, prospectPages: draft.prospectPages, revisions: draft.syncRevisions });
      draft.syncRevisions = r.revisions; applySynced(r);
      saveDraft(draft); // saved directly, not through persist, so a sync never schedules another sync
    } catch { /* the status line already says what failed */ }
    finally { syncing = false; if (!busy) render(); }
  }
  const syncSoon = () => {
    if (!Object.keys(draft.research || {}).length || !globalThis.window?.Clerk?.user) return;
    clearTimeout(syncTimer); syncTimer = setTimeout(() => syncNow(), 3000);
  };
  // Load the draft another tab saved (without saving it back).
  const adoptDraft = (fresh) => {
    for (const k of Object.keys(draft)) delete draft[k];
    Object.assign(draft, fresh);
    edit = startEdit(draft.edit); editHistory?.clear?.(); dropExport(); stopPreview(); pendingCsv = null; pendingLeads = null;
  };
  const reloadDraft = () => adoptDraft(loadDraft());
  // One tab edits at a time (src/lib/outreach/tabGuard.js). The other shows a banner and follows the
  // editing tab's saves; "Edit here instead" takes over.
  let changedElsewhere = false;
  const guard = createTabGuard({
    onChange: (on) => { if (on) reloadDraft(); render(); }, // may arrive before the studio is on the page
    onRemoteSave: () => {
      if (!guard.supported) { changedElsewhere = true; render(); return; }
      if (!guard.active()) { reloadDraft(); if (!busy) render(); }
    },
  });
  // Prospect research (Research card on the Prospects step): reads each prospect's own website through the same discovery service as the personalization modal.
  // The account keeps the authoritative copy of research (supabase/migrations/20261211100000_outreach_research_sync.sql); the browser is a fast local cache.
  // Speech coach (Captions panel): pace, "um" sounds, repeats and long pauses from the words Whisper heard. Cuts go into the same cut list as "Remove pauses".
  const speechCoach = createSpeechCoachPanel({
    getWords: () => draft.speechWords || [],
    getCuts: () => edit.cuts || [],
    getDuration: () => source().duration || 0,
    // The cut tools load the first time they are needed, so wait for them before using them.
    addCuts: async (cuts) => { await ensureEditTools(); edit.cuts = editModule.normalizeCuts([...edit.cuts, ...cuts], source().duration); persist(); },
    restoreCuts: async (list) => { await ensureEditTools(); edit.cuts = editModule.normalizeCuts(list, source().duration); persist(); },
    // The preview plays the edited video, so a moment in the recording is mapped onto it; a moment that was cut cannot be played.
    seekMs: (ms) => {
      const hit = outLines([{ startMs: ms, endMs: ms + 1, text: '.' }])[0];
      const v = container.querySelector('[data-editor-video] video');
      if (hit && v) { v.currentTime = hit.startMs / 1000; v.play?.().catch(() => {}); }
      return !!(hit && v);
    },
    rerender: () => render(), ui: { el, button },
  });
  // Free local voice (Voice step): Kokoro in the browser, with respellings, a batch that can be stopped and retried, and segment replacement.
  let openingPause; // seconds of silence at the start of the recording, measured once for the placement note
  const localVoicePanel = createLocalVoicePanel({
    getDraft: () => draft, persist, rerender: () => render(), ui: { el, button },
    previewContact: () => previewContact(),
    previewLine: () => { const pc = previewContact(); return fillTemplate(draft.greeting, contactValues(pc || {}), draft.fallbacks); },
    synth: async (text) => { const m = await import('../lib/outreach/localVoiceover.js'); return m.speakLocal({ text, voice: draft.voice.localVoice, speed: draft.voice.speed }); },
    saveGreeting: async ({ spoken, samples, sampleRate, durationSec }) => {
      const [{ encodeWav }, { persistAudio }] = await Promise.all([import('../cinegen/lib/local-ai/wav'), import('../lib/editor/agent/audioGen.js')]);
      const url = await persistAudio(URL.createObjectURL(encodeWav(samples, sampleRate)), { upload: uploadToStorage, name: 'greeting' });
      if (url.startsWith('blob:')) throw new Error('The edited greeting could not be saved. Check your connection and try again.');
      // The campaign looks greetings up by (text as spoken, voice, speed): this one is now that prospect's greeting.
      draft.voiceCache = { ...(draft.voiceCache || {}), [JSON.stringify(speakRequest(draft, spoken))]: { url, duration: durationSec } };
      persist();
    },
    insertLine: (text) => { draft.greeting = `${String(draft.greeting || '').trim()} ${text}`.trim(); draft.voice = { ...draft.voice, fallbackUrl: '', fallbackDuration: 0 }; persist(); render(); },
    videoSeconds: () => Number(draft.video?.duration) || 0,
    speechStartSec: () => openingPause,
  });
  // VO-09 A: name card and greeting cover (Voice step, under "Lip sync"). It only edits draft.greetingCover; the clips are made when the campaign is generated.
  const greetingCoverPanel = createGreetingCoverPanel({ getDraft: () => draft, persist, rerender: () => render(), ui: { el, toggle: (...a) => toggle(...a) } });
  // VO-09 B: "Record the name yourself": a short "Hi name," clip per prospect, recorded with the existing recorder. src/lib/outreach/nameClips.js
  const nameClipPanel = createNameClipPanel({
    getDraft: () => draft, persist, rerender: () => render(), ui: { el, button },
    openRecorder: async ({ contact, line, note, onComplete }) => {
      if (!(await gate('Video Outreach'))) return;
      const { RecorderModal } = await import('./modals/RecorderModal.jsx');
      const modal = new RecorderModal({ script: line, prospects: [contact], notes: note ? [note] : [], fallbacks: draft.fallbacks, studio: 'outreach', onComplete });
      modal.recordingType = 'camera';
      modal.open();
    },
    upload: (file) => uploadToStorage(file),
    publish: () => generateCampaign({ confirmed: true }),
    openingPause: () => openingPause,
  });
  // The browser keeps up to 500 business profiles; the ones this campaign points at are dropped last, so a prospect of the open campaign is never left without its profile.
  const researchStore = createResearchStore(undefined, { protect: () => researchRefs(draft?.research) });
  const cloud = createCloudSync({ getClient: ownerClient, getUserId: () => globalThis.window?.Clerk?.user?.id || '' });
  // A business saved on another device lives on the account; Video Pages pulls it when it opens, so the studio does too, once (the first time a prospect
  // list is drawn and the owner is known), and repaints if the list changed, so a prospect whose website matches a saved business shows its saved profile.
  // Best effort: offline or signed out changes nothing.
  let profilesPulled = false;
  const pullSavedProfilesOnce = () => {
    if (profilesPulled || !userId()) return;
    profilesPulled = true;
    import('../shared/profileBridge/profileServerSync.ts').then(({ pullSavedClients }) => pullSavedClients(userId())).then((r) => { if (r?.changed) render(); }).catch(() => {});
  };
  // Campaign tiers (Prospects step) and the campaign-wide review (Generate step). Decisions are saved inside each prospect's research record, so they reach the account through the same sync.
  let overflowContacts = []; // contacts an import did not have room for: kept aside, never dropped (campaignReview.planAddContacts)
  const campaignReview = createCampaignReviewPanel({
    getDraft: () => draft, persist, rerender: () => render(), ui: { el, button, card },
    getOverflow: () => overflowContacts, clearOverflow: () => { overflowContacts = []; }, syncNote: () => cloud.status().message,
  });
  const research = createResearchPanel({
    store: researchStore, syncNote: () => cloud.status().message,
    getDraft: () => draft, persist, rerender: () => render(), ui: { el, button, card, field, textInput },
    // A brand card is drawn in this browser and uploaded like any other background picture (uploadWithRetry is defined further down, used only when a card is made).
    // A Video Page for one prospect (their research, the campaign's personal player as its video). Always a draft; the person publishes it in Video Pages.
    savePage: async ({ title, design, editorData, videoUrl, contactId }) => {
      if (!(await gate('landing pages'))) return null;
      const [{ createPage, pageUrl }, templates] = await Promise.all([import('../lib/landingPages/client.js'), import('../lib/landingPages/templates.js')]);
      const config = { ...templates.defaultConfig(design, { title }), template: design, editor: editorData };
      const row = await createPage(await ownerClient(), { title, videoUrl, source: { kind: 'outreach-prospect', studio: 'outreach', id: draft.campaign?.id || null, contactId: String(contactId) }, config }, { linkVideo: false });
      return { id: row.id, url: pageUrl(row.id) };
    },
    checkPage: async (id) => {
      const { data } = await (await ownerClient()).from('landing_pages').select('id,published').eq('id', id).maybeSingle();
      return data?.published === true;
    },
    makeBrandCard: async (scene) => {
      // The retry notice uses the studio's busy line; put it back as it was so Continue and Save stay usable afterwards.
      const before = busy;
      try { const blob = await renderBrandCard(scene); return await uploadWithRetry(new File([blob], 'brand-card.jpg', { type: 'image/jpeg' })); }
      finally { busy = before; render(); }
    },
  });
  // Draft personal pages: review, Publish and share (VO-10 slice C). Reads the approvals the Research card keeps; the app never sends anything.
  // Shares the Studio's operation lock (no campaign can be opened while Publish or Make drafts runs) and its campaign epoch (raised each time the open draft is refilled by another campaign).
  let pagesEpoch = 0;
  const pageReview = createPageReviewPanel({ getDraft: () => draft, persist, rerender: () => render(), ui: { card }, ownerClient, lock: { isBusy: () => !!busy, set: (label) => { busy = label; }, epoch: () => pagesEpoch }, profileOf: (rec) => research.runner.profileOf(rec), download: downloadText });
  // Run when the studio is left (src/lib/router.js calls container.cleanup).
  const cleanups = [() => guard.destroy(), () => clearTimeout(backupTimer), () => clearTimeout(syncTimer), () => pushCardHandle?.destroy?.()];
  container.cleanup = () => { while (cleanups.length) { try { cleanups.pop()(); } catch { /* keep going */ } } };
  setTimeout(() => syncNow({ pull: true }), 0); // bring the account's saved research onto this device (does nothing when signed out)

  // "Talk live" (src/lib/outreach/liveCall.js): while "Available for live calls" is on, this tab answers
  // calls from the pages of campaigns that allow them. Only the editing tab answers.
  const LIVE_KEY = 'outreach-live-available';
  let liveAvailable = (() => { try { return globalThis.localStorage?.getItem(LIVE_KEY) === '1'; } catch { return false; } })();
  let hostLine = null; let hostKey = ''; let ringBox = null; let callWin = null; let callWho = '';
  const liveList = () => { try { return liveCampaigns(globalThis.localStorage, draft); } catch { return []; } };
  function onHostUpdate(st) {
    if (st.incoming && !ringBox) {
      const camp = liveList().find((c) => c.videoId === st.incoming.videoId);
      callWho = st.incoming.name;
      ringBox = showIncomingCall({
        name: st.incoming.name, campaign: camp?.name || '',
        onAccept: () => { ringBox = null; hostLine?.accept(); },
        onDecline: () => { ringBox = null; hostLine?.decline(); },
      });
      globalThis.dispatchEvent?.(new CustomEvent('remix:notifications-changed'));
    }
    if (!st.incoming && ringBox) { ringBox.close(); ringBox = null; } // they hung up, or answered in another tab
    if (!callWin && (st.phase === 'connecting' || st.phase === 'live')) {
      callWin = createCallWindow({ who: callWho, onHangup: () => hostLine?.hangup(), onClose: () => { callWin = null; } });
    }
    callWin?.update(st);
    if (st.error && container.isConnected) { notice = st.error; render(); }
  }
  function syncHostLine() {
    const list = liveAvailable && guard.active() && liveCallSupported() ? liveList() : [];
    const key = list.map((c) => c.videoId).join(',');
    if (key === hostKey) return;
    hostKey = key;
    hostLine?.destroy(); hostLine = null;
    ringBox?.close(); ringBox = null;
    if (list.length) hostLine = createHostLine({ campaigns: list, hostName: String(draft.sender?.name || '').trim().split(/\s+/)[0], onUpdate: onHostUpdate, onCallLog: saveLiveCall });
  }
  cleanups.push(() => { hostKey = ''; hostLine?.destroy(); hostLine = null; ringBox?.close(); ringBox = null; callWin?.destroy(); callWin = null; });
  const replaceDraft = (next) => { pagesEpoch += 1; for (const k of Object.keys(draft)) delete draft[k]; Object.assign(draft, next); edit = startEdit(draft.edit); editHistory?.clear?.(); dropExport(); stopPreview(); linkStats = { id: null, loading: false, byContact: null }; pendingCsv = null; pendingLeads = null; if (!busy) reloadBatch(); persist(); };
  const setBusy = (label) => { busy = label; render(); };
  const fail = (err) => { busy = ''; notice = err?.message || String(err); render(); };
  // Everyone can look around Video Outreach; recording, generating and sharing need SmartVideo full access.
  // Without it the upgrade screen (Clerk's pricing table) opens; a purchase there carries on with the action.
  const paid = () => hasPaidAccess();
  async function gate(what) {
    if (paid()) return true;
    const { default: UpgradePrompt } = await import('./UpgradePrompt.js');
    const ok = await UpgradePrompt({ feature: what });
    render();
    return ok;
  }

  // ---- Step 1: Record ----------------------------------------------------
  // A new recording (or upload, or a video picked from the library) becomes the original that every edit is made
  // from (draft.sourceVideo) and, until edits are applied, the campaign video itself (draft.video).
  async function addVideo(blob, { duration, hasAudio = true, type = 'upload', name = 'outreach.webm', marks = [] } = {}) {
    if (!(await gate('Video Outreach'))) return false;
    notice = '';
    setBusy('Uploading your video…');
    try {
      recordingBlob = blob;
      const file = blob instanceof File ? blob : new File([blob], name, { type: blob.type || 'video/webm' });
      const url = await uploadWithRetry(file);
      const meta = await videoMeta(url);
      const seconds = duration || meta.duration;
      draft.video = { url, duration: Math.round(seconds), hasAudio, type };
      // Parts marked by hand gesture while recording (seconds into this video): kept so the Cut tab can jump to them.
      const cleanMarks = (Array.isArray(marks) ? marks : []).filter((m) => m && Number.isFinite(m.t) && m.t >= 0 && (m.kind === 'good' || m.kind === 'edit')).slice(0, 100).map((m) => ({ t: Math.round(m.t * 10) / 10, kind: m.kind }));
      if (cleanMarks.length) draft.video.marks = cleanMarks;
      draft.video = { ...draft.video, width: meta.width, height: meta.height };
      draft.sourceVideo = { ...draft.video };
      draft.videoSegs = null; draft.appliedKey = null; draft.bgCache = null;
      // A new recording means new captions, a new voice sample and greeting. Your look, text and graphics stay;
      // trims and cuts belonged to the old recording.
      draft.captions = null; draft.chapters = []; draft.speechWords = []; speechCoach.reset();
      edit = { ...edit, trimStart: 0, trimEnd: null, cuts: [] };
      editHistory.clear(); lastRemember = 0; dropExport(); // the old recording's undo steps and finished export do not belong to the new one
      waveCache = null;
      draft.voice = { ...draft.voice, fallbackUrl: '', fallbackDuration: 0 };
      persist();
      busy = '';
      render();
      return true;
    } catch (err) { fail(err); return false; }
  }

  async function openRecorder(type = 'both') {
    if (!(await gate('Video Outreach'))) return;
    const { RecorderModal } = await import('./modals/RecorderModal.jsx');
    const modal = new RecorderModal({
      // The Script card's script shows in the recorder's teleprompter; edits there come back.
      script: draft.script || '',
      onScriptChange: (script) => { draft.script = script; persist(); },
      notes: research.recordingNotesFor(),
      // The script's {{firstname}} and {{company}} are filled in with the chosen prospect while you read (the recording is the same for all).
      prospects: draft.contacts || [],
      fallbacks: draft.fallbacks, // the campaign's own fallback words, so {{firstname}} reads the same as in the campaign
      studio: 'outreach', // the presenter window's place is remembered per studio
      recovery: true, // every piece is also kept in IndexedDB, so an interrupted take can be recovered (recordingRecovery.js)
      onComplete: async (result) => {
        const saved = result?.type === 'audio'
          ? await voiceSampleFrom(result.blob)
          : await addVideo(result.blob, { duration: result.duration, hasAudio: result.hasAudio, type: result.type, marks: result.marks });
        // The take is saved: its recovery copy is no longer needed. When saving failed it stays, and is offered next time.
        if (saved && result?.recoveryIds?.length) import('../lib/outreach/recordingRecovery.js').then((m) => Promise.all(result.recoveryIds.map((id) => m.discardJournal(id)))).catch(() => {});
      },
    });
    modal.recordingType = type;
    modal.open();
  }

  // The full Remotion Recorder (multi-camera, captions, scenes, B-roll, end card), exported in
  // the browser and brought back as this campaign's video.
  async function openFullRecorder() {
    if (!(await gate('Video Outreach'))) return;
    const { openRecorderStudio } = await import('../features/recorder/mount.tsx');
    openRecorderStudio({
      onUseVideo: (v) => addVideo(v.blob, { duration: v.durationInFrames / v.fps, hasAudio: true, type: 'recorder', name: v.name }),
    });
  }

  // ---- Edit: trim, cut, add a clip before/after (src/lib/outreach/videoEdit.jsx) -------------
  let tools = null; // src/lib/outreach/editTools.js, loaded with the editor
  let toolsUi = null; // src/components/outreach/EditorTools.js
  // An intro or outro clip comes back after a reload only if it was uploaded (https); a local file (blob:) is session-only.
  const uploadedClip = (c) => (c && /^https:\/\/[^\s/]+/i.test(String(c.src || '')) ? c : null);
  const startEdit = (saved) => (tools ? { ...tools.normalizeEdit(saved || {}), before: uploadedClip(saved?.before), after: uploadedClip(saved?.after) } : { ...{ trimStart: 0, trimEnd: null, cuts: [], before: null, after: null }, ...(saved || {}), before: uploadedClip(saved?.before), after: uploadedClip(saved?.after) });
  let edit = startEdit(draft.edit);
  // Undo / redo of the recipe (src/lib/outreach/editHistory.js). A slider drag is one step: the state before the drag is remembered once.
  const editHistory = createEditHistory();
  // remember(soft): call BEFORE changing `edit`. Slider drags (soft) within 0.7 s of each other are one step.
  let lastRemember = 0;
  const remember = (soft = false) => { const t = Date.now(); if (!soft || t - lastRemember > 700) editHistory.push(edit); lastRemember = soft ? t : 0; };
  const restoreEdit = (snap) => {
    if (!snap) return;
    edit = { ...tools.normalizeEdit(snap), before: edit.before, after: edit.after };
    persist(); render();
  };
  const editHistoryApi = { canUndo: () => editHistory.canUndo(), canRedo: () => editHistory.canRedo(), undo: () => restoreEdit(editHistory.undo(edit)), redo: () => restoreEdit(editHistory.redo(edit)) };
  const exportGuard = createJobGuard(); // one render at a time
  // Stop: aborts the running work AND releases the render guard, so Retry works even if the stopped render takes a moment to unwind (or never reports back).
  const stopWork = () => { exportGuard.cancel(); abort?.abort(); };
  // The finished edit, kept in memory (until the next render or "Back to the original") so it can be downloaded. It belongs to ONE campaign and
  // ONE source recording (exportOwner): opening another campaign or draft, or replacing the recording, drops it (dropExport) and a download is
  // only offered while the owner still matches, so campaign B can never download campaign A's video.
  let lastExport = null; // { blob, name, owner }
  let draftEpoch = 0;
  const exportOwner = () => `${draftEpoch}|${draft.campaign?.id || ''}|${draft.syncId || ''}|${(draft.sourceVideo || draft.video)?.url || ''}`;
  const currentExport = () => (lastExport && lastExport.owner === exportOwner() ? lastExport : null);
  function dropExport() { const rendering = !!exportGuard.active; draftEpoch += 1; lastExport = null; if (rendering) busy = ''; exportGuard.cancel(); abort?.abort?.(); exportRetry?.succeed?.(); }
  // Drafts from before editing kept the original: their video is the original.
  if (draft.video?.url && !draft.sourceVideo?.url) draft.sourceVideo = { ...draft.video };
  const source = () => draft.sourceVideo || draft.video;
  let finishNote = ''; // something the finishing pass skipped (for example noise removal), told to the user after Apply
  const sourceMain = () => { const v = source(); return { src: v.url, duration: v.duration, width: v.width, height: v.height }; };
  // Captions and chapters are kept on the original's timeline; what prospects see follows the applied cuts.
  const outLines = (lines) => (draft.videoSegs && tools ? tools.remapLines(lines || [], draft.videoSegs, 'source') : (lines || []));
  const outputCaptions = () => {
    const c = draft.captions;
    if (!c?.lines?.length || !draft.videoSegs || !tools) return c;
    return { ...c, lines: outLines(c.lines), translations: Object.fromEntries(Object.entries(c.translations || {}).map(([k, v]) => [k, outLines(v)])) };
  };
  const outputChapters = () => (draft.chapters || []).map((c) => {
    if (!draft.videoSegs || !tools) return c;
    const t = tools.toOutputTime(c.startMs / 1000, draft.videoSegs, 'source');
    return t == null ? null : { ...c, startMs: Math.round(t * 1000) };
  }).filter(Boolean);
  let editTab = 'cut';
  let waveCache = null;
  const fmtS = (n) => `${Math.floor(n / 60)}:${(n % 60).toFixed(1).padStart(4, '0')}`;

  function renderEditPanel() {
    const box = el('div', 'flex flex-col gap-3 rounded-xl border border-white/10 p-4');
    box.setAttribute('data-outreach-edit', '');
    box.appendChild(el('div', 'text-sm font-bold', 'Trim and cut'));
    const dur = source().duration || 0;
    const end = edit.trimEnd ?? dur;
    const slider = (label, value, onInput, attr) => {
      const row = el('label', 'flex items-center gap-3 text-xs');
      const r = el('input', 'flex-1 accent-[#d9ff00]'); r.type = 'range'; r.min = '0'; r.max = String(dur); r.step = '0.1'; r.value = String(value);
      r.setAttribute(attr, '');
      const v = el('span', 'w-14 text-right tabular-nums text-white/60', fmtS(value));
      r.addEventListener('input', () => { v.textContent = fmtS(Number(r.value)); onInput(Number(r.value)); });
      row.append(el('span', 'w-24 text-secondary', label), r, v);
      return row;
    };
    const seekPreview = (t) => { if (preview?.engine) { persist(); refreshPreview(); return; } const v = container.querySelector('[data-editor-video] video'); if (v) v.currentTime = t; };
    box.append(
      slider('Start at', edit.trimStart, (t) => { remember(true); edit.trimStart = Math.min(t, (edit.trimEnd ?? dur) - 0.5); seekPreview(t); }, 'data-edit-start'),
      slider('End at', end, (t) => { remember(true); edit.trimEnd = Math.max(t, edit.trimStart + 0.5); seekPreview(t); }, 'data-edit-end'),
    );
    // Cuts from the middle.
    const cutRow = el('div', 'flex flex-wrap items-center gap-2 text-xs');
    const from = el('input', 'w-20 rounded-lg border border-white/10 bg-white/[0.04] px-2 py-1 text-white'); from.type = 'number'; from.step = '0.1'; from.min = '0'; from.placeholder = 'from (s)';
    const to = el('input', 'w-20 rounded-lg border border-white/10 bg-white/[0.04] px-2 py-1 text-white'); to.type = 'number'; to.step = '0.1'; to.min = '0'; to.placeholder = 'to (s)';
    from.setAttribute('data-cut-from', ''); to.setAttribute('data-cut-to', '');
    const addCut = button('Cut this part out', { small: true });
    addCut.setAttribute('data-cut-add', '');
    addCut.addEventListener('click', () => {
      const a = Number(from.value); const b = Number(to.value);
      if (!(b > a)) { notice = 'Set where the cut starts and ends (seconds).'; render(); return; }
      remember(); edit.cuts = [...edit.cuts, [a, Math.min(b, dur)]]; persist(); render();
    });
    cutRow.append(el('span', 'w-24 text-secondary', 'Cut a section'), from, to, addCut);
    box.appendChild(cutRow);
    // Parts marked by hand gesture while recording.
    const marks = source().marks || [];
    if (marks.length) {
      const list = el('div', 'flex flex-col gap-1 text-xs'); list.setAttribute('data-recording-marks', '');
      list.appendChild(el('div', 'font-bold text-white/80', 'Marked while you recorded'));
      marks.forEach((m) => {
        const r = el('div', 'flex flex-wrap items-center gap-2 text-white/70');
        r.appendChild(el('span', m.kind === 'edit' ? 'text-amber-300' : 'text-emerald-300', `${fmtS(m.t)} · ${m.kind === 'edit' ? 'to edit' : 'good part'}`));
        const go = button('Go there', { small: true }); go.setAttribute('data-mark-go', String(m.t));
        go.addEventListener('click', () => seekPreview(m.t));
        r.appendChild(go);
        if (m.kind === 'edit') {
          const cut = button('Cut the next 3 seconds', { small: true }); cut.setAttribute('data-mark-cut', String(m.t));
          cut.addEventListener('click', () => { remember(); edit.cuts = [...edit.cuts, [m.t, Math.min(m.t + 3, dur)]]; persist(); render(); });
          r.appendChild(cut);
        }
        list.appendChild(r);
      });
      box.appendChild(list);
    }
    edit.cuts.forEach(([a, b], i) => {
      const r = el('div', 'flex items-center gap-2 text-xs text-white/70');
      const rm = button('Undo', { small: true });
      rm.addEventListener('click', () => { remember(); edit.cuts = edit.cuts.filter((_, j) => j !== i); persist(); render(); });
      r.append(el('span', '', `Cut ${fmtS(a)} – ${fmtS(b)}`), rm);
      box.appendChild(r);
    });
    // Combine: a clip before (intro) or after (demo).
    const clipRow = el('div', 'flex flex-wrap items-center gap-2 text-xs');
    clipRow.appendChild(el('span', 'w-24 text-secondary', 'Combine'));
    for (const where of ['before', 'after']) {
      const f = el('input'); f.type = 'file'; f.accept = 'video/*'; f.hidden = true;
      f.addEventListener('change', async () => {
        const file = f.files?.[0]; f.value = '';
        if (!file) return;
        const local = URL.createObjectURL(file);
        const duration = await videoDuration(local);
        // Upload it with the same uploader as the recording so the clip is still there after a reload (and a render does not depend on a local file).
        // If the upload cannot be made, the local file is used for this session and the user is told it will not be saved.
        try { setBusy(`Uploading ${file.name}…`); const url = await uploadWithRetry(file); URL.revokeObjectURL(local); edit[where] = { src: url, duration, name: file.name }; busy = ''; persist(); } catch (err) {
          busy = ''; edit[where] = { src: local, duration, name: file.name };
          notice = `${file.name} could not be uploaded (${err?.message || 'upload failed'}). It is used for this session only and will not be saved with the project.`;
        }
        render();
      });
      const b = button(edit[where] ? `${where === 'before' ? 'Before' : 'After'}: ${edit[where].name.slice(0, 18)} ✕` : `Add a clip ${where}`, { small: true });
      b.setAttribute(`data-edit-${where}`, '');
      b.addEventListener('click', () => { if (edit[where]) { if (String(edit[where].src).startsWith('blob:')) URL.revokeObjectURL(edit[where].src); edit[where] = null; persist(); render(); } else f.click(); });
      clipRow.append(b, f);
    }
    box.appendChild(clipRow);
    return box;
  }

  // The Apply bar under every editor tool: what will change, and Apply edits.
  function renderApplyBar() {
    const dur = source().duration || 0;
    const total = editSegmentsInfo();
    const row = el('div', 'flex flex-wrap items-center gap-2');
    const apply = button('Apply edits', { primary: total.changed, small: true });
    apply.setAttribute('data-edit-apply', '');
    apply.disabled = !total.changed || !!busy;
    apply.addEventListener('click', () => applyEdits());
    if (busy && abort) {
      // The editor covers the page, so its own Stop is here: it cancels the render and frees the job guard, then Retry works.
      const stopRender = button('Stop', { small: true });
      stopRender.setAttribute('data-edit-stop', '');
      stopRender.addEventListener('click', stopWork);
      row.append(stopRender);
    }
    const personal = tools ? edit.overlays.filter(tools.isPersonal).length + edit.broll.filter(tools.isPersonal).length : 0;
    if (currentExport() && !busy) {
      const dl = button('Download edited video', { small: true });
      dl.setAttribute('data-edit-download', '');
      dl.addEventListener('click', downloadEdit);
      row.append(dl);
    }
    if (exportRetry.pending) {
      // A failed or cancelled render: the settings are kept, so Retry repeats it (as WebM when this browser cannot make MP4).
      const retry = button(exportRetry.pending.info.kind === 'codec' ? 'Retry as WebM' : 'Retry export', { primary: true, small: true });
      retry.setAttribute('data-export-retry', ''); retry.disabled = !!busy;
      retry.addEventListener('click', () => applyEdits({ container: exportRetry.pending.settings.container }));
      row.append(retry);
    }
    row.append(apply, el('span', 'text-xs text-white/50', [
      total.changed ? `Renders your recording with these edits: ${fmtS(total.seconds)} long (the recording is ${fmtS(dur)}).` : (draft.appliedKey ? 'Your edits are applied. Change anything and apply again: edits are always made from your original recording.' : 'No changes to render yet.'),
      personal ? `${personal} personal addition${personal === 1 ? '' : 's'} added to each prospect’s video (not burned in).` : '',
    ].filter(Boolean).join(' ')));
    return row;
  }

  let editModule = null;
  // The original as the editor uses it: with the background pass when one is applied and still matches.
  const editBase = () => {
    const main = sourceMain();
    const key = tools?.backgroundKey(main.src, edit.background);
    return key && draft.bgCache?.key === key ? { ...main, src: draft.bgCache.url } : main;
  };
  // The edit tools load the first time they are needed. The presenter check can ask for them before the Edit tool was ever opened.
  async function ensureEditTools() {
    if (tools && editModule) return true;
    const [m, t, ui] = await Promise.all([import('../lib/outreach/videoEdit.jsx'), import('../lib/outreach/editTools.js'), import('./outreach/EditorTools.js')]);
    editModule = m; toolsUi = ui;
    if (!tools) { tools = t; edit = { ...t.normalizeEdit(edit), before: edit.before, after: edit.after }; }
    return true;
  }
  function editSegmentsInfo() {
    if (!editModule || !tools) {
      Promise.all([import('../lib/outreach/videoEdit.jsx'), import('../lib/outreach/editTools.js'), import('./outreach/EditorTools.js')]).then(([m, t, ui]) => {
        editModule = m; toolsUi = ui; if (!tools) { tools = t; edit = { ...t.normalizeEdit(edit), before: edit.before, after: edit.after }; }
        if (step === 1) render();
      });
      return { unchanged: true, changed: false, seconds: 0 };
    }
    // Recordings saved before their size was kept: measure it once (the shape "Same as recording" needs it).
    const src = source();
    if (src?.url && src.width && !src.fps && !measuringFps) {
      measuringFps = true;
      measureFps(src.url).then((fps) => { measuringFps = false; if (source()?.url === src.url) { draft.sourceVideo = { ...source(), fps }; persist(); paintFrame(); } });
    }
    if (src?.url && !src.width && !measuring) {
      measuring = true;
      videoMeta(src.url).then((m) => { if (m.width) { draft.sourceVideo = { ...source(), width: m.width, height: m.height }; persist(); if (step === 1) render(); } });
    }
    const main = editBase();
    const segs = editModule.buildSegments({ main, edits: edit, before: edit.before, after: edit.after });
    const upToDate = tools.hasRenderableEdits(edit, main) ? draft.appliedKey === tools.recipeKey(edit, sourceMain().src) : draft.video?.url === src.url;
    return { segs, changed: !upToDate, seconds: editModule.segmentsDuration(segs) };
  }
  let measuring = false; let measuringFps = false;

  // Only trims, cuts and clips before/after: the quick segment render. Anything else (look, captions, text, music,
  // B-roll, transitions): the timeline renderer (the same composition the preview shows), then FFmpeg when asked.
  const onlyCuts = () => {
    const b = tools.blankEdit();
    return JSON.stringify([edit.look, edit.audio, edit.captions.burn, edit.transition, edit.quality, finishWanted(edit.finish)]) === JSON.stringify([b.look, b.audio, false, 'none', 'standard', false])
      && !edit.overlays.some((o) => !tools.isPersonal(o)) && !edit.broll.some((o) => !tools.isPersonal(o))
      && isDefaultOutput(edit.output); // a non-default format, size or frame rate needs the full renderer
  };
  const busyText = (t) => { busy = t; const b = container.querySelector('[data-outreach-busy]'); if (b) b.textContent = busy; };
  const uploadWithRetry = (file) => uploadToStorage(file, {
    signal: abort?.signal,
    onRetry: ({ attempt, of }) => busyText(`The upload did not go through. Trying again (${attempt} of ${of})…`),
  });

  // Apply edits: always from the original recording, so changing or removing a text later replaces it instead of
  // adding a second one. 1) the background (MediaPipe, kept for next time), 2) everything else on top, so text,
  // captions and graphics stay sharp.
  // The last failed or cancelled render (src/lib/outreach/exportRecovery.js): what was asked and why it stopped, for Retry.
  const exportRetry = createExportRetry();
  async function applyEdits({ container: wanted } = {}) {
    if (!editModule || !tools) return;
    // One render at a time: a second click cannot start another; Stop cancels this one.
    const job = exportGuard.start('apply edits');
    if (!job) { notice = 'Your edits are already being applied. Wait for it to finish, or press Stop.'; render(); return; }
    abort = job.controller;
    const startedFor = draftEpoch; // another campaign or recording opened meanwhile: this render's end must not touch the new one
    stopPreview();
    const out = normalizeOutput(edit.output);
    let container = wanted === 'webm' ? 'webm' : wanted === 'mp4' ? 'mp4' : out.format; // an explicit choice is a retry; otherwise the Export tab's format
    try {
      // Rendering needs room for the video before it is saved: say so now instead of failing at the end.
      const room = await checkRoom({ needBytes: Math.max(50e6, (source().duration || 0) * 4e6) });
      if (!room.ok) throw Object.assign(new Error(room.text), { name: 'StorageLowError' });
      setBusy('Applying edits…');
      const original = sourceMain();
      const key = tools.recipeKey(edit, original.src);
      // Nothing to render: the campaign uses the original as it is.
      if (!tools.hasRenderableEdits(edit, original) && !tools.backgroundKey(original.src, edit.background)) {
        await setEditedVideo(null, { key });
        return;
      }
      const bgKey = tools.backgroundKey(original.src, edit.background);
      if (bgKey && draft.bgCache?.key !== bgKey) {
        busyText('Changing the background: loading MediaPipe…');
        const { backgroundVideo } = await import('../lib/outreach/mediaTools.js');
        const blob = await backgroundVideo(original.src, edit.background, { signal: abort.signal, onProgress: (p) => busyText(`Changing the background… ${Math.round(p * 100)}%`) });
        const url = await uploadWithRetry(new File([blob], 'background.webm', { type: 'video/webm' }));
        draft.bgCache = { key: bgKey, url };
        persist();
      }
      const main = editBase();
      const segs = editModule.buildSegments({ main, edits: edit, before: edit.before, after: edit.after });
      const { frameForAspect } = await import('../lib/editor/remotion/timelineToComposition.js');
      let blob; let duration;
      const size = frameForAspect(out.resolution, tools.resolveAspect(edit.look.aspect, original));
      if (onlyCuts() && editModule.segmentsDuration(segs) > 0) {
        const out = await editModule.renderSegments(segs, { ...size, signal: abort.signal, onProgress: (p) => busyText(`Applying edits… ${Math.round(p * 100)}%`) });
        ({ blob, duration } = out);
      } else {
        const [{ timelineToComposition }, { exportModel }, media] = await Promise.all([
          import('../lib/editor/remotion/timelineToComposition.js'),
          import('../lib/editor/remotion/exportClient.js'),
          import('../lib/outreach/mediaTools.js'),
        ]);
        // Voiceovers sit on the FINISHED timeline. When parts are re-ordered or a freeze frame is added the finishing pass cuts the render up,
        // so they are mixed in after it (finishVideo) instead of being cut along with the pictures.
        const lateVoiceovers = tools.voiceoversAfterFinish(edit);
        const speech = await speechFor(main, abort.signal);
        if (duckNote) finishNote = `${duckNote}${finishNote ? ` ${finishNote}` : ''}`;
        const { project, seconds, aspect } = tools.editProject({ main, edit, lines: draft.captions?.lines || [], speech, voiceovers: !lateVoiceovers });
        // Ask this browser what it can encode at the chosen size and frame rate; a format it cannot make is replaced by the other one, and said so.
        if (!wanted) {
          const support = await detectExportSupport({ width: size.width, height: size.height, fps: out.fps });
          const picked = pickFormat(out, support);
          if (!picked.format) throw new Error(support.formats[out.format]?.reason || 'This browser cannot encode video. Use Chrome or Edge.');
          if (picked.changed) finishNote = `${out.format.toUpperCase()} is not available in this browser at ${out.resolution}, ${out.fps} fps, so a ${picked.format.toUpperCase()} was made instead.`;
          container = picked.format;
        }
        const blocker = exportWarnings({ seconds, ...size, fps: out.fps, bytes: estimateOutput({ seconds, ...size, fps: out.fps, quality: edit.quality, format: container }).bytes }, await readEnvironment()).find((w) => w.severity === 'blocker');
        if (blocker) throw Object.assign(new Error(blocker.message), { name: 'StorageLowError' });
        const model = timelineToComposition(project, { quality: out.resolution, aspect, fps: out.fps });
        blob = await exportModel(model, { container, quality: out.resolution, signal: abort.signal, onProgress: (p) => busyText(`Rendering your edits… ${Math.round((p || 0) * 100)}%`) });
        if (media.needsFinish({ louder: edit.audio.louder, quality: edit.quality, finish: edit.finish })) {
          busyText('Finishing with FFmpeg…');
          blob = await media.finishVideo(blob, { louder: edit.audio.louder, quality: edit.quality, finish: edit.finish, duration: seconds, hasAudio: source().hasAudio !== false || (!lateVoiceovers && ((edit.audio.voiceovers || []).length > 0 || (edit.audio.sfx || []).length > 0)), voiceovers: lateVoiceovers ? tools.deferredMix(edit) : [], signal: abort.signal, onProgress: (p) => busyText(`Finishing with FFmpeg… ${Math.round(p * 100)}%`), onNotice: (m) => { finishNote = m; } });
        }
        duration = finishedDuration(edit.finish, seconds) || seconds; // parts, a freeze frame and speed make the finished video shorter or longer
      }
      // Captions and chapters stay on the original's timeline; these segments map them onto the new video (through the finishing pass too).
      const videoSegs = finishSegments(segs.map((x) => ({ ...x, src: x.src === main.src ? 'source' : 'clip' })), edit.finish, editModule.segmentsDuration(segs));
      if (job.signal.aborted) throw Object.assign(new Error('The export was cancelled.'), { name: 'AbortError' }); // Stop (or opening another campaign) came while it finished: nothing is applied
      await setEditedVideo(blob, { key, duration, videoSegs, size });
      exportRetry.succeed();
      if (container === 'webm' && wanted === 'webm') { notice = `${webmFallbackNote} ${notice}`; render(); }
    } catch (err) {
      if (abort === job.controller) abort = null;
      if (startedFor !== draftEpoch) return;
      if (job.signal.aborted && exportGuard.active) return; // Stop released the guard and a newer render has already started: it owns the screen now
      if (err?.name === 'StorageLowError') { busy = ''; notice = err.message; render(); return; }
      const info = exportRetry.fail(err, { container });
      busy = ''; notice = info.kind === 'cancelled' ? `Stopped. ${info.message}` : info.message; render();
    } finally { job.done(); }
  }

  // Save the finished edit on this device (File System Access picker where there is one, else a download).
  async function downloadEdit() {
    const ready = currentExport();
    if (!ready) return;
    const r = await saveExport(ready.blob, ready.name).catch((e) => ({ via: 'error', message: e?.message }));
    notice = r.via === 'picker' ? 'Saved.' : r.via === 'download' ? 'Downloading…' : r.via === 'cancelled' ? '' : `Could not save the file: ${r.message || 'unknown error'}`;
    render();
  }

  // The campaign video becomes the rendered edit (or the original again when blob is null).
  async function setEditedVideo(blob, { key, duration = 0, videoSegs = null, size = null }) {
    const original = source();
    lastExport = blob ? { blob, name: exportFileName(draft.name, edit.output).replace(/\.(mp4|webm)$/, `.${/webm/.test(blob.type) ? 'webm' : 'mp4'}`), owner: exportOwner() } : null;
    if (blob) {
      const name = `edited.${/webm/.test(blob.type) ? 'webm' : 'mp4'}`;
      const url = await uploadWithRetry(new File([blob], name, { type: blob.type || 'video/mp4' }));
      draft.video = { url, duration: Math.round(duration || original.duration), hasAudio: original.hasAudio, type: original.type, ...(size || {}) };
    } else {
      draft.video = { url: original.url, duration: original.duration, hasAudio: original.hasAudio, type: original.type, width: original.width, height: original.height };
    }
    draft.videoSegs = videoSegs;
    draft.appliedKey = key;
    // The voice sample and greeting come from the campaign video.
    draft.voice = { ...draft.voice, fallbackUrl: '', fallbackDuration: 0 };
    abort = null; busy = '';
    persist();
    notice = blob ? `Edits applied. Check the voice step: the voice sample comes from the new video.${finishNote ? ` ${finishNote}` : ''}` : 'Back to your original recording.';
    finishNote = '';
    render();
  }

  // What a preview can't show: the per-prospect greeting (and lips) are made when you generate.
  function finalNotice({ light = false } = {}) {
    if (draft.kind === 'same' || !tokensIn(draft.greeting || '').length) return null;
    const p = el('p', `text-[11px] ${light ? 'text-black/50' : 'text-white/50'}`, `Preview: in the final videos each prospect hears their own greeting in your voice${draft.voice.lipsync ? ', and your lips move with it' : ''}.`);
    p.setAttribute('data-outreach-final-notice', '');
    return p;
  }

  // ---- The editor's other tools (src/components/outreach/EditorTools.js) -------------------------
  let preview = null; // { engine, host, frame }
  function stopPreview() { try { preview?.engine?.destroy(); } catch { /* gone */ } preview = null; }
  const previewTime = () => (preview ? (preview.stepT ?? preview.frame / 30) : 0);
  // Frame stepping uses the clip's own frame rate (measured once), or 30 fps. The preview itself plays at 30 fps and snaps to its nearest frame.
  const clipFps = () => cleanFps(source()?.fps);
  const paintFrame = () => {
    const t = container.querySelector('[data-edit-time]'); if (t) t.textContent = fmtS(previewTime());
    const r = container.querySelector('[data-edit-frame]'); if (r) r.textContent = frameReadout(previewTime(), clipFps());
  };
  function stepFrame(dir) {
    const e = preview?.engine; if (!e) return;
    e.pause();
    const now = preview.stepT ?? preview.frame / 30; // a step in flight counts: the player reports its frame a moment later
    const t = stepTime(now, dir, { fps: clipFps(), duration: editSegmentsInfo().seconds || source().duration });
    preview.stepT = t;
    e.seekToFrame(Math.round(t * 30));
    paintFrame();
  }
  // , and . step one frame back and forward while the editor preview is open (not while typing in a field).
  const onStepKey = (ev) => {
    if (!preview?.engine || editorTool !== 'trim' || ev.ctrlKey || ev.metaKey || ev.altKey) return;
    const tg = ev.target; if (tg && (/^(INPUT|TEXTAREA|SELECT)$/.test(tg.tagName) || tg.isContentEditable)) return;
    if (ev.key === ',') { ev.preventDefault(); stepFrame(-1); } else if (ev.key === '.') { ev.preventDefault(); stepFrame(1); }
  };
  document.addEventListener('keydown', onStepKey);
  cleanups.push(() => document.removeEventListener('keydown', onStepKey));
  // The sample prospect the preview shows personal text for: your first prospect, else the fallbacks.
  const previewProfile = () => contactProfile(draft.contacts[0] || { id: 'preview', firstName: draft.fallbacks.firstname || 'there', company: draft.fallbacks.company || '' }, draft.siteShots || {});

  // Where the recording is spoken, for ducking the music: the caption lines, else the pauses found once per recording (the same answer for the preview and the export).
  // A scan that fails is not remembered (ducking would stay off for good) and is said out loud, never turned into "no speech".
  let duckNote = '';
  let speechScan = null; // made when the editor tools are loaded
  async function speechFor(main, signal) {
    const norm = tools.normalizeEdit(edit);
    const lines = draft.captions?.lines || [];
    const wantDuck = !!(norm.audio.music && norm.audio.duck.on);
    speechScan = speechScan || tools.createSpeechScan({ detect: (u) => import('../lib/outreach/mediaTools.js').then((m) => m.detectSilencesIn(u)) });
    const r = await speechScan.get({ src: main.src, duration: main.duration, lines, wantDuck, signal });
    duckNote = r.failed ? 'Ducking is unavailable: the pauses in your voice could not be read, so the music stays at full level. Make captions, or try again.' : '';
    return r.speech;
  }

  async function previewModel() {
    const { timelineToComposition } = await import('../lib/editor/remotion/timelineToComposition.js');
    const main = editBase();
    const speech = await speechFor(main);
    if (duckNote) notice = duckNote;
    const { project, seconds, aspect } = tools.editProject({ main, edit, lines: draft.captions?.lines || [], speech });
    // Personal additions preview for the first prospect.
    project.tracks.push(...tools.personalTracks(edit, seconds, { fallbackShot: Object.values(draft.siteShots || {})[0] || '' }));
    return timelineToComposition(project, { quality: '720p', aspect, profile: previewProfile() });
  }

  let previewSeq = 0;
  async function refreshPreview(stage) {
    if (!tools || !draft.video?.url) return;
    const seq = ++previewSeq;
    let model;
    try { model = await previewModel(); } catch (err) { notice = err?.message || String(err); return; }
    if (seq !== previewSeq) return;
    if (!preview) {
      const host = el('div', 'h-full w-full');
      host.setAttribute('data-edit-preview', '');
      const { createPreviewEngine } = await import('../lib/editor/remotion/previewEngine.jsx');
      if (seq !== previewSeq) return;
      preview = { host, frame: 0, engine: null };
      preview.engine = createPreviewEngine(host, { model, onFrame: (f) => { if (preview) { preview.frame = f; if (preview.stepT != null && preview.engine?.isPlaying()) preview.stepT = null; paintFrame(); } } });
    } else preview.engine.update(model);
    const target = stage || container.querySelector('[data-editor-video]');
    if (target && preview.host.parentNode !== target) target.replaceChildren(preview.host);
  }

  const editUpdate = (fn, { soft = false } = {}) => {
    remember(soft);
    fn(edit);
    if (tools) edit = { ...tools.normalizeEdit(edit), before: edit.before, after: edit.after };
    persist();
    if (soft) refreshPreview(); else render();
  };

  async function uploadPicked(file) {
    try { setBusy('Uploading…'); const url = await uploadWithRetry(file); busy = ''; render(); return url; } catch (err) { fail(err); return null; }
  }

  const SILENCE = { light: { thresholdDb: -45, minSec: 1.5 }, normal: { thresholdDb: -40, minSec: 0.7 }, tight: { thresholdDb: -36, minSec: 0.4 } };
  const editActions = {
    // Edit > Audio > Voiceovers: speak a line with the free local voice (Kokoro, in the browser) and keep it as an uploaded clip.
    speakVoiceover: async (text) => {
      try {
        setBusy('Speaking the line (free voice on this device)…');
        const lv = await import('../lib/outreach/localVoiceover.js');
        const r = await lv.speakLocal({ text, voice: draft.voice?.localVoice, speed: draft.voice?.speed });
        const url = await uploadWithRetry(new File([r.blob], 'voiceover.wav', { type: 'audio/wav' }));
        busy = ''; render();
        return { src: url, duration: r.durationSec };
      } catch (err) { if (err?.name === 'AbortError') { busy = ''; render(); return null; } fail(err); return null; }
    },
    // Edit > Cut > Video details: MediaInfo (WebAssembly, in the browser) on the recording or imported video the edit starts from.
    mediaDetails: async () => {
      const { readMediaDetails, detailRows } = await import('../lib/outreach/mediaDetails.js');
      const src = source().url; // captured before the wait: if another video is chosen meanwhile, the result still names the video it was read from
      const meta = await readMediaDetails(src);
      return { src, meta, rows: detailRows(meta) };
    },
    upload: uploadPicked,
    mediaDuration: (file) => videoDuration(URL.createObjectURL(file)).catch(() => 0),
    picture: async (file, opts = {}) => {
      try {
        setBusy(opts.removeBackground ? 'Removing the picture’s background (in your browser)…' : 'Preparing the picture…');
        const { preparePicture } = await import('../lib/outreach/mediaTools.js');
        const png = await preparePicture(file, { ...opts, onProgress: (p) => { if (p?.stage === 'background' && p.progress != null) busyText(`Removing the background… ${Math.round(p.progress * 100)}%`); } });
        const url = await uploadWithRetry(new File([png], `${(file.name || 'picture').replace(/\.[^.]+$/, '')}.png`, { type: 'image/png' }));
        busy = ''; render();
        return url;
      } catch (err) { fail(err); return null; }
    },
    // Edit > Audio: the first seconds of the sound as it is and cleaned with the noise model, to listen to before applying.
    denoisePreview: async (amount) => {
      try {
        const rn = await import('../lib/outreach/rnnoise.js');
        if (!rn.canRunLocally()) throw new Error('This browser cannot run the noise remover, so there is nothing to preview.');
        if (!rn.agreedToDownload() && !(await rn.isCached())) {
          if (!globalThis.confirm?.(`${rn.sizeNote()} Download it and preview?`)) return null;
          rn.rememberAgreement();
        }
        setBusy('Cleaning a short sample of your sound…');
        const blob = await (await fetch(source().url)).blob();
        const { before, after, seconds } = await rn.previewClean(blob, { amount });
        busy = ''; render();
        return { before: URL.createObjectURL(before), after: URL.createObjectURL(after), seconds };
      } catch (err) { fail(err); return null; }
    },
    waveform: async () => {
      const src = source().url;
      if (waveCache?.src !== src) { const { waveformBars } = await import('../lib/outreach/mediaTools.js'); waveCache = { src, bars: await waveformBars(src) }; }
      return waveCache.bars;
    },
    removeSilences: async (level) => {
      abort = new AbortController();
      try {
        setBusy('Listening for the pauses (the first time downloads a voice model of about 16 MB, which your browser then keeps)…');
        const { detectPauses } = await import('../lib/outreach/speechPauses.js');
        const { speechStart } = await import('../lib/outreach/lipsync.js');
        const opt = SILENCE[level] || SILENCE.normal;
        // Voice detection (Silero, in this browser) finds pauses even in a noisy room; it falls back to the sound level.
        const { silences, method, note: why } = await detectPauses(source().url, { thresholdDb: opt.thresholdDb, signal: abort.signal });
        // The greeting plays in the opening pause: keep it.
        const keepStart = draft.kind === 'same' ? 0 : speechStart(silences);
        const cuts = tools.silencesToCuts(silences, { minSec: opt.minSec, keepStart, duration: source().duration });
        remember(); edit.cuts = editModule.normalizeCuts([...edit.cuts, ...cuts], source().duration);
        abort = null; busy = '';
        const how = method === 'voice' ? ' Found by listening for your voice.' : ` Found by sound level (${why}).`;
        notice = cuts.length ? `Cut ${cuts.length} pause${cuts.length === 1 ? '' : 's'} (${fmtS(cuts.reduce((n, [a, b]) => n + b - a, 0))}). Undo any of them in the list.${how}` : `No long pauses found.${how}`;
        persist(); render();
      } catch (err) { abort = null; if (err?.name === 'AbortError') { busy = ''; notice = 'Stopped.'; render(); return; } fail(err); }
    },
    // Find the face in a few frames (in this browser) so a cropped shape keeps it in the picture.
    frameFace: async () => {
      abort = new AbortController();
      const checked = source().url;
      try {
        setBusy('Looking for your face (the first time downloads a face model of about 4 MB, which your browser then keeps)…');
        const { analyseFaces } = await import('../lib/outreach/faceFrame.js');
        const { focal } = await analyseFaces(checked, { duration: source().duration, signal: abort.signal });
        abort = null; busy = '';
        if (source()?.url !== checked) return; // the recording changed while this ran: ignore the answer
        if (!focal) { notice = 'Your face was not clear in enough of the video, so the crop stays in the middle. Face the light with your whole face in view, and try again.'; render(); return; }
        edit.look.focal = { x: focal.x, y: focal.y }; edit.look.faceFrame = true;
        notice = `Found your face in ${focal.found} of ${focal.total} frames. The crop now follows it (one position for the whole video).`;
        persist(); render();
      } catch (err) { abort = null; if (err?.name === 'AbortError') { busy = ''; notice = 'Stopped.'; render(); return; } fail(err); }
    },
    // Keep the presenter in a tall or square picture as they move: the crop glides along the face track found by the presenter check.
    followFace: async ({ track, hands = false, autoZoom = false } = {}) => {
      await ensureEditTools();
      const t = cleanTrack(track);
      if (!t) { notice = 'Your face was not clear in enough of the video to follow it.'; render(); return; }
      let change = '';
      if (edit.look.aspect === 'auto') { edit.look.aspect = '9:16'; change = ' The shape is now tall (9:16); change it under Shape.'; }
      Object.assign(edit.look, { track: t, follow: true, followHands: !!hands, autoZoom: !!autoZoom, faceFrame: false, focal: null });
      notice = `The crop now follows you${hands ? ' and your hands' : ''}${autoZoom ? ', zooming in when you sit back' : ''}.${change}${edit.look.rotate ? ' Rotation is on, so the crop stays still until you turn it off.' : ''}`;
      persist(); render();
    },
    // Use a moment the presenter check liked as the thumbnail picture, with the face kept inside the crop.
    thumbAt: (seconds) => {
      const row = (cleanTrack(presenter.state()?.result?.track) || []).reduce((best, r) => (!best || Math.abs(r[0] - seconds) < Math.abs(best[0] - seconds) ? r : best), null);
      const next = { ...draft.email.thumb, start: Math.round(seconds * 10) / 10 };
      if (row) next.focal = { x: row[1], y: row[2] };
      draft.email = { ...draft.email, thumb: next };
      notice = `The thumbnail now uses ${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}${row ? ', cropped around your face' : ''}. Adjust it under Thumbnail.`;
      persist(); render();
    },
    // Put an arrow on the screen where the presenter pointed.
    arrowAt: async (p) => {
      await ensureEditTools();
      const start = tools.toOutputTime(p.start, draft.videoSegs, 'source');
      if (start === null) { notice = 'That moment is cut from the video, so there is nowhere to put the arrow.'; render(); return; }
      const end = Math.max(start + 1.5, start + (p.end - p.start));
      const left = Math.max(0, Math.min(90, p.toward.x * 100 - 5)); const top = Math.max(0, Math.min(88, p.toward.y * 100 - 6));
      edit.overlays.push(tools.newOverlay('text', { start, end, text: arrowGlyph(p.angle), left, top, width: 10, height: 12, size: 6, background: false }));
      notice = 'Added an arrow where you pointed. Move or resize it under Text and graphics.';
      persist(); render();
    },
    makeCaptions: () => makeCaptions(),
    captionsFile: async (fmt) => {
      const { captionsToSrt, captionsToVtt } = await import('../lib/editor/remotion/captions.js');
      const lines = outLines(draft.captions?.lines || []);
      const text = fmt === 'txt' ? (await import('../lib/outreach/transcript.js')).transcriptText(lines) : fmt === 'vtt' ? captionsToVtt(lines) : captionsToSrt(lines);
      const a = el('a'); a.href = URL.createObjectURL(new Blob([text], { type: fmt === 'txt' ? 'text/plain' : fmt === 'vtt' ? 'text/vtt' : 'application/x-subrip' }));
      a.download = `${(draft.name || 'captions').replace(/[^\w-]+/g, '-')}.${fmt}`; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    },
    makeChapters: () => {
      draft.chapters = tools.chaptersFromLines(draft.captions?.lines || []);
      notice = draft.chapters.length ? `${draft.chapters.length} chapters made. Rename them as you like.` : 'This video is too short or has no clear pauses for chapters.';
      persist(); render();
    },
  };

  // What the Export tab shows: what this browser can make at the chosen size, the estimated file size and any memory or storage warning.
  let exportProbe = ''; let exportSupport = null; let exportEnv = {};
  function exportInfo() {
    const out = normalizeOutput(edit.output);
    const aspect = tools.resolveAspect(edit.look.aspect, sourceMain());
    const size = frameFor(out.resolution, aspect);
    const key = `${out.resolution}/${out.fps}/${aspect}`;
    if (exportProbe !== key) {
      exportProbe = key; exportSupport = null;
      Promise.all([detectExportSupport({ ...size, fps: out.fps }), readEnvironment()]).then(([sup, e]) => { if (exportProbe === key) { exportSupport = sup; exportEnv = e; if (editTab === 'export') render(); } }).catch(() => {});
    }
    const seconds = editSegmentsInfo().seconds || source().duration || 0;
    const format = pickFormat(out, exportSupport).format || out.format;
    const est = estimateOutput({ seconds, ...size, fps: out.fps, quality: edit.quality, format });
    return { output: out, size, seconds, support: exportSupport, format, estimate: est, warnings: exportWarnings({ seconds, ...size, fps: out.fps, bytes: est.bytes }, exportEnv) };
  }

  function renderTools() {
    const wrap = el('div', 'flex flex-col gap-3');
    if (!tools || !toolsUi) { editSegmentsInfo(); wrap.appendChild(el('p', 'text-xs text-white/50', 'Loading the editor…')); return wrap; }
    wrap.appendChild(toolsUi.renderEditorTools({
      tab: editTab, setTab: (t) => { editTab = t; render(); },
      edit, update: editUpdate, now: previewTime, fps: clipFps(), seconds: editSegmentsInfo().seconds || source().duration,
      sender: draft.sender || {},
      lines: draft.captions?.lines || [], chapters: draft.chapters || [], setChapters: (list) => { draft.chapters = list; persist(); render(); },
      actions: editActions, cutPanel: renderEditPanel(), history: editHistoryApi, sourceUrl: source().url, exportInfo: editTab === 'export' ? exportInfo : null,
    }));
    wrap.appendChild(renderApplyBar());
    return wrap;
  }

  // ---- Captions: Whisper in the browser, free translations (src/lib/outreach/transcript.js) ----
  let captionLang = 'es';
  // Which speech model to use, and what is stored on this device (with a way to remove it).
  function renderModelPanel() {
    const d = el('details', 'rounded-lg border border-white/10 bg-white/[0.02] p-3 text-xs');
    d.setAttribute('data-outreach-models', '');
    d.appendChild(el('summary', 'cursor-pointer font-bold text-white/80', 'Speech model on this device'));
    const body = el('div', 'mt-2 flex flex-col gap-2');
    const msg = el('p', 'text-[11px] text-white/55'); msg.setAttribute('role', 'status');
    const paint = async () => {
      const states = await modelStates().catch(() => []);
      const stuck = interruptedDownloads({ files: Object.fromEntries(states.map((m) => [m.id, m.files])) });
      body.replaceChildren(el('p', 'text-white/55', 'Captions are made on your computer. The speech model downloads once, after you agree, and stays in this browser until you remove it.'));
      states.forEach((m) => {
        const row = el('div', 'flex flex-wrap items-center gap-2');
        row.setAttribute('data-model-row', m.id);
        const pick = el('input'); pick.type = 'radio'; pick.name = 'outreach-speech-model'; pick.checked = m.chosen; pick.setAttribute('aria-label', `Use ${m.label}`);
        pick.addEventListener('change', () => { const kept = chooseModel(m.id); msg.textContent = kept ? `Using ${m.label}.` : `Using ${m.label} for now. This browser would not keep the choice for next time.`; });
        const state = m.files ? `on this device (${m.files} file${m.files === 1 ? '' : 's'})` : m.agreed ? 'agreed, not downloaded yet' : 'not downloaded';
        const label = el('label', 'flex flex-1 items-center gap-2'); label.append(pick, el('span', '', `${m.label}: ${state}`));
        row.appendChild(label);
        if (m.files || m.agreed) {
          const rm = button('Remove', { small: true });
          rm.setAttribute('data-model-clear', m.id);
          rm.setAttribute('aria-label', `Remove ${m.label} from this device`);
          rm.addEventListener('click', async () => {
            try { const r = await clearSpeechModel(m.id); forgetDownload(m.id); msg.textContent = `Removed ${m.label} (${r.removed} file${r.removed === 1 ? '' : 's'}). You will be asked before it downloads again.`; } catch (err) { msg.textContent = err?.message || 'Could not remove it.'; }
            paint();
          });
          row.appendChild(rm);
        }
        body.appendChild(row);
        // A download that did not finish: say so, and offer to start over (making captions again carries on with the missing files).
        const note = stuck.find((x) => x.id === m.id);
        if (note) {
          const warn = el('div', 'flex flex-wrap items-center gap-2 rounded-lg border border-amber-300/40 bg-[#2a2410] px-3 py-2 text-amber-100');
          warn.setAttribute('data-model-interrupted', m.id);
          warn.appendChild(el('span', 'flex-1', note.text));
          const over = button('Start over', { small: true });
          over.setAttribute('data-model-start-over', m.id);
          over.addEventListener('click', async () => { try { await clearSpeechModel(m.id); forgetDownload(m.id); msg.textContent = `Removed what was stored of ${m.label}. You will be asked before it downloads again.`; } catch (err) { msg.textContent = err?.message || 'Could not remove it.'; } paint(); });
          warn.appendChild(over);
          body.appendChild(warn);
        }
      });
      const space = await storageSummary().catch(() => null);
      if (space) { const line = el('p', 'text-[11px] text-white/55', space.text); line.setAttribute('data-outreach-storage', ''); body.appendChild(line); }
      body.appendChild(msg);
    };
    paint();
    d.appendChild(body);
    return d;
  }

  function renderCaptionsPanel() {
    const box = el('div', 'flex flex-col gap-3 rounded-xl border border-white/10 p-4');
    box.setAttribute('data-outreach-captions', '');
    box.appendChild(el('div', 'text-sm font-bold', 'Captions and transcript'));
    const c = draft.captions;
    if (!c?.lines?.length) {
      box.appendChild(el('p', 'text-xs text-secondary', 'Make captions from your recording. They show as a transcript under the video on each contact\u2019s page. Made in your browser (the speech model downloads once, about 80 MB).'));
      const make = button('Make captions', { small: true, primary: true });
      make.setAttribute('data-captions-make', '');
      make.disabled = !!busy;
      make.addEventListener('click', makeCaptions);
      box.append(make, renderModelPanel());
      return box;
    }
    const find = el('input', 'w-full rounded-full border border-white/10 bg-white/[0.04] px-4 py-2 text-xs text-white placeholder:text-white/35 outline-none focus:border-primary/60');
    find.type = 'search'; find.placeholder = 'Search the transcript'; find.setAttribute('aria-label', 'Search the transcript'); find.value = captionQuery;
    find.setAttribute('data-captions-search', '');
    const found = el('p', 'text-[11px] text-white/50 empty:hidden');
    found.setAttribute('aria-live', 'polite');
    box.append(find, found);
    const list = el('div', 'max-h-40 overflow-y-auto rounded-lg bg-white/[0.03] p-2 text-xs leading-relaxed text-white/80');
    list.setAttribute('data-captions-list', '');
    c.lines.forEach((l, i) => {
      const row = el('div', 'flex gap-2');
      row.setAttribute('data-caption-row', String(i));
      const inp = el('input', 'flex-1 bg-transparent text-white/85 outline-none focus:text-white');
      inp.value = l.text;
      inp.addEventListener('change', () => { c.lines[i] = { ...l, text: inp.value.trim() || l.text }; persist(); });
      row.append(el('span', 'w-10 shrink-0 tabular-nums text-white/40', `${Math.floor(l.startMs / 60000)}:${String(Math.floor(l.startMs / 1000) % 60).padStart(2, '0')}`), inp);
      list.appendChild(row);
    });
    box.appendChild(list);
    // Search is local: it only hides the lines that do not match. Enter jumps the preview to the first match.
    const applySearch = () => {
      const hits = new Set(searchLines(c.lines, captionQuery, { limit: 400 }).map((m) => m.index));
      const q = captionQuery.trim();
      list.querySelectorAll('[data-caption-row]').forEach((r) => { r.hidden = !!q && !hits.has(Number(r.getAttribute('data-caption-row'))); });
      found.textContent = q ? (hits.size ? `${hits.size} match${hits.size === 1 ? '' : 'es'}` : 'No matches') : '';
    };
    find.addEventListener('input', () => { captionQuery = find.value; applySearch(); });
    find.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      // The lines keep the original recording's times; the preview plays the edited video, so map the match onto it
      // (and skip a match that was cut out).
      const hit = firstPlayableMatch(c.lines, captionQuery, (l) => outLines([l])[0] || null);
      const v = container.querySelector('[data-editor-video] video');
      if (hit && v) { v.currentTime = hit.startMs / 1000; v.play?.().catch(() => {}); }
    });
    applySearch();
    const dl = el('div', 'flex flex-wrap items-center gap-2 text-xs');
    for (const [fmt, label] of [['srt', 'Download .srt'], ['vtt', 'Download .vtt'], ['txt', 'Download .txt']]) {
      const b = button(label, { small: true });
      b.setAttribute('data-captions-download', fmt);
      b.addEventListener('click', () => editActions.captionsFile(fmt));
      dl.appendChild(b);
    }
    box.appendChild(dl);
    const timing = el('div', 'flex flex-wrap items-center gap-2 text-xs');
    timing.setAttribute('data-captions-timing', '');
    timing.appendChild(el('span', 'text-white/60', 'Captions show too early or late?'));
    const nudge = (by, label) => {
      const b = button(label, { small: true });
      b.setAttribute('data-captions-shift', String(by));
      b.addEventListener('click', () => {
        c.lines = shiftLines(c.lines, by);
        draft.speechWords = shiftWords(draft.speechWords, by);
        speechCoach.reset();
        persist(); render();
      });
      return b;
    };
    timing.append(nudge(-500, '0.5 s earlier'), nudge(500, '0.5 s later'));
    box.append(timing, speechCoach.render({ captionsHaveWords: true }));
    const trRow = el('div', 'flex flex-wrap items-center gap-2 text-xs');
    const sel = el('select', 'rounded-lg border border-white/10 bg-white/[0.04] px-2 py-1 text-white');
    for (const [code, label] of TRANSLATE_LANGS) { if (code === c.lang) continue; const o = el('option', 'bg-neutral-900', label); o.value = code; o.selected = code === captionLang; sel.appendChild(o); }
    sel.addEventListener('change', () => { captionLang = sel.value; });
    const tr = button('Add translation', { small: true });
    tr.setAttribute('data-captions-translate', '');
    tr.disabled = !!busy;
    tr.addEventListener('click', () => translateCaptionsTo(sel.value));
    const langs = Object.keys(c.translations || {});
    trRow.append(el('span', 'text-secondary', 'Captions in other languages:'), sel, tr, el('span', 'text-white/50', langs.length ? `Added: ${langs.map((l) => TRANSLATE_LANGS.find(([x]) => x === l)?.[1] || l).join(', ')}` : ''));
    const redo = button('Make again', { small: true });
    redo.addEventListener('click', makeCaptions);
    box.append(trRow, redo, renderModelPanel());
    return box;
  }

  async function makeCaptions() {
    abort = new AbortController();
    let track = null;
    try {
      // The first time, ask inside the studio (not the browser's own box) before a speech model is downloaded; a "yes" is remembered.
      const [{ ensureModelConsent }, { askConfirm }] = await Promise.all([import('../lib/captionStudio/transcribeClient.js'), import('./outreach/AskDialog.js')]);
      await ensureModelConsent(chosenModel(), {
        ask: ({ size }) => askConfirm({
          title: 'Download the speech model?',
          message: 'Captions are made on this computer, so your video is not uploaded. The first time, your browser downloads a speech model once and then keeps it.',
          details: [`Speech model: ${size}`, 'From: huggingface.co (Whisper, Apache-2.0 licence)', 'Remove it any time under "Speech model on this device".'],
          confirmLabel: 'Download', cancelLabel: 'Not now',
        }),
      });
      // Room for the model first, and a note of an unfinished download, so an interruption can be recovered (modelRecovery.js).
      const model = chosenModel();
      const stored = (await modelStates().catch(() => [])).find((m) => m.id === model)?.files || 0;
      if (!stored) { const room = await checkRoomForModel(model); if (!room.ok) throw Object.assign(new Error(room.text), { name: 'StorageLowError' }); }
      track = downloadTracker(model);
      setBusy('Making captions: reading the audio…');
      const [{ transcribeInBrowser }, { transcriptLines }, { compactWords }] = await Promise.all([
        import('../lib/editor/remotion/transcribe.js'),
        import('../lib/outreach/transcript.js'),
        import('../lib/outreach/speechCoach.js'),
      ]);
      const { captions } = await transcribeInBrowser(source().url, {
        signal: abort.signal, model: chosenModel(),
        onProgress: (p) => { track.onProgress(p); busy = p.stage === 'download' ? `Downloading the speech model… ${Math.round((p.progress || 0) * 100)}%` : 'Making captions…'; const b = container.querySelector('[data-outreach-busy]'); if (b) b.textContent = busy; },
      });
      track.finish();
      draft.captions = { lang: 'en', lines: transcriptLines(captions), translations: {} };
      draft.speechWords = compactWords(captions); speechCoach.reset(); // local only: the coach reads these, they are never published
      persist();
      abort = null; busy = ''; notice = `Captions made: ${draft.captions.lines.length} lines. Fix any word by clicking it.`;
      render();
    } catch (err) {
      abort = null;
      track?.stop(err);
      if (err?.name === 'StorageLowError') { busy = ''; notice = err.message; render(); return; }
      if (err?.name === 'AbortError') { busy = ''; notice = /declined/i.test(err.message || '') ? 'No captions were made: the speech model was not downloaded.' : track?.downloading ? 'Stopped. The speech model download did not finish; files already stored are kept, and making captions again carries on.' : 'Stopped.'; render(); return; }
      fail(track?.downloading ? new Error(describeDownloadError(err)) : err);
    }
  }

  async function translateCaptionsTo(code) {
    abort = new AbortController();
    try {
      setBusy('Translating captions (in your browser)…');
      const { translateCaptions } = await import('../lib/editor/ml/localAI.js');
      const lines = await translateCaptions(draft.captions.lines.map((l) => ({ text: l.text, startMs: l.startMs, endMs: l.endMs })), code, { src: draft.captions.lang, signal: abort.signal });
      draft.captions = { ...draft.captions, translations: { ...(draft.captions.translations || {}), [code]: lines.map((l) => ({ startMs: l.startMs, endMs: l.endMs, text: l.text })) } };
      persist();
      abort = null; busy = ''; notice = 'Translation added. Viewers can switch language under the video.';
      render();
    } catch (err) {
      abort = null;
      if (err?.name === 'AbortError') { busy = ''; notice = 'Stopped.'; render(); return; }
      fail(err);
    }
  }

  // "Write with a model on this device": a small model in the browser drafts from approved facts; the person accepts each draft (src/components/outreach/LocalWriterPanel.js).
  const localWriter = createLocalWriterPanel({
    getDraft: () => draft,
    rerender: () => render(),
    ui: { el, button, field },
    // A drafted script can be heard with the free local voice (Kokoro) before it is used; the existing speakLocal asks before its one-time download.
    speak: async (text, { signal } = {}) => { const m = await import('../lib/outreach/localVoiceover.js'); return (await m.speakLocal({ text, voice: draft.voice.localVoice, speed: draft.voice.speed }, { signal })).blob; },
    applyDraft: (task, text, chapters) => {
      if (task === 'script' || task === 'teleprompter' || task === 'promo') draft.script = text;
      else if (task === 'intro') draft.greeting = text.slice(0, 70);
      else if (task === 'headline' || task === 'landing') draft.header = text;
      else if (task === 'description') draft.message = text;
      else if (task === 'cta') draft.cta = { ...draft.cta, label: text.slice(0, 40) };
      else if (task === 'emailIntro') draft.email = { ...draft.email, body: /\{\{\s*link\s*\}\}/i.test(text) ? text : `${text}\n\n{{link}}` };
      else if (task === 'thumbnail') draft.email = { ...draft.email, thumbText: text.slice(0, 60) };
      else if (task === 'chapters' && chapters) draft.chapters = chapters;
      persist();
    },
  });
  // Script + AI writer (Sendspark "Scripts & Teleprompter"). The script shows in the recorder's
  // teleprompter; the writer can also draft the email and the landing page text.
  const writer = { open: false, kind: 'script', audience: '', message: '', language: 'English', useName: true, busy: false };
  function renderScriptCard() {
    const box = card('Script', 'Read it from the teleprompter while you record.');
    box.setAttribute('data-outreach-script', '');
    const ta = el('textarea', 'w-full min-h-[130px] rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2.5 text-sm text-white outline-none focus:border-primary/60');
    ta.placeholder = '[pause]\nI recorded this for you because…';
    ta.value = draft.script || '';
    ta.addEventListener('input', () => { draft.script = ta.value; persist(); });
    // An approved pitch from SmartSales AI (#/smartsales) can be dropped straight into the script the teleprompter reads.
    // It is imported once and the slot is cleared, so a later campaign cannot pick up the same pitch by accident.
    const pendingPitch = peekPitch();
    if (pendingPitch) {
      const take = button('Use approved pitch from SmartSales AI', { small: true });
      take.setAttribute('data-smartsales-import', '');
      take.title = pendingPitch.businessName
        ? `From your practice call about ${pendingPitch.businessName}${pendingPitch.score !== null ? ` (scored ${pendingPitch.score})` : ''}`
        : 'From your last SmartSales AI practice call';
      take.addEventListener('click', () => {
        const pitch = takePitch();
        if (!pitch) return;
        draft.script = pitch.text;
        persist();
        render();
      });
      box.append(take);
    }
    const toggle = button(writer.open ? 'Close AI writer' : 'Write with AI', { small: true });
    toggle.setAttribute('data-outreach-ai-writer', '');
    toggle.addEventListener('click', () => { writer.open = !writer.open; render(); });
    // Practice Sales Call: rehearse this script in SmartSales AI. The business is handed over only when the campaign has exactly one
    // prospect with a company name; the script is saved as a draft (simulated). Nothing is sent to anyone.
    const practice = button('Practice Sales Call', { small: true });
    practice.setAttribute('data-practice-call', '');
    practice.title = 'Rehearse a sales call in SmartSales AI (nothing is sent to your prospects)';
    practice.addEventListener('click', () => {
      const only = (draft.contacts || []).length === 1 ? draft.contacts[0] : null;
      practiceFromStudio({ businessName: only?.company, website: only?.website, businessId: only?.id, script: draft.script, videoTitle: draft.name });
    });
    box.append(ta, toggle, practice, localWriter.render());
    if (!writer.open) return box;

    const w = el('div', 'flex flex-col gap-2.5 rounded-xl border border-primary/30 bg-primary/5 p-3');
    const tabs = el('div', 'flex gap-1');
    for (const [k, label] of [['script', 'Script'], ['email', 'Email'], ['page', 'Page']]) {
      const b = button(label, { small: true, selected: writer.kind === k });
      b.setAttribute('data-writer-kind', k);
      b.addEventListener('click', () => { writer.kind = k; render(); });
      tabs.appendChild(b);
    }
    const audience = textInput(writer.audience, 'e.g. heads of sales at B2B software companies');
    audience.addEventListener('input', () => { writer.audience = audience.value; });
    const message = el('textarea', 'w-full min-h-[70px] rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-sm text-white outline-none focus:border-primary/60');
    message.placeholder = 'What you want to say, e.g. we cut their reps\u2019 prep time in half; ask for a 15-minute call';
    message.value = writer.message;
    message.addEventListener('input', () => { writer.message = message.value; });
    const lang = el('select', 'rounded-lg border border-white/10 bg-white/[0.04] px-2 py-1.5 text-sm text-white');
    for (const [l] of WRITER_LANGUAGES) { const o = el('option', 'bg-neutral-900', l); o.value = l; o.selected = l === writer.language; lang.appendChild(o); }
    lang.addEventListener('change', () => { writer.language = lang.value; });
    const nameOn = el('input'); nameOn.type = 'checkbox'; nameOn.checked = writer.useName;
    nameOn.addEventListener('change', () => { writer.useName = nameOn.checked; });
    const nameRow = el('label', 'flex items-center gap-2 text-xs'); nameRow.append(nameOn, el('span', '', 'Use the prospect\u2019s name ({{firstname}})'));
    const go = button(writer.busy ? 'Writing…' : `Write the ${writer.kind === 'page' ? 'landing page' : writer.kind}`, { primary: true, small: true });
    go.setAttribute('data-writer-go', '');
    go.disabled = writer.busy;
    go.addEventListener('click', runWriter);
    w.append(tabs, field('Who it\u2019s for', audience), field('What you want to say', message), field('Language', lang), nameRow, go,
      el('p', 'text-[11px] text-white/45', writer.kind === 'script' ? 'Fills the script above.' : writer.kind === 'email' ? 'Fills the email subject and message (Generate step).' : 'Fills the landing page header, message and button label (Customize step).'),
      el('p', 'text-[11px] text-white/45', 'Uses one small text request on your MuAPI key.'));
    box.appendChild(w);
    return box;
  }

  async function translateCampaign() {
    const language = draft.language || 'English';
    abort = new AbortController();
    try {
      setBusy(`Translating into ${language}…`);
      const { translateTexts, muapiGenerate } = await import('../lib/outreach/aiWriter.js');
      const out = await translateTexts({
        greeting: draft.greeting, header: draft.header, message: draft.message, ctaLabel: draft.cta?.label,
        subject: draft.email?.subject, body: draft.email?.body, thumbText: draft.email?.thumbText,
      }, language, { generate: muapiGenerate, signal: abort.signal });
      if (out.greeting) draft.greeting = out.greeting.slice(0, 70);
      if (out.header) draft.header = out.header;
      if (out.message) draft.message = out.message;
      if (out.ctaLabel) draft.cta = { ...draft.cta, label: out.ctaLabel.slice(0, 40) };
      draft.email = { ...draft.email, ...(out.subject ? { subject: out.subject } : {}), ...(out.body ? { body: out.body } : {}), ...(out.thumbText ? { thumbText: out.thumbText } : {}) };
      draft.voice = { ...draft.voice, fallbackUrl: '', fallbackDuration: 0 };
      draft.campaign = null;
      persist();
      abort = null; busy = ''; notice = `Translated into ${language}. Generate the greeting again to hear it.`;
      render();
    } catch (err) {
      abort = null;
      if (err?.name === 'AbortError') { busy = ''; notice = 'Stopped.'; render(); return; }
      fail(err);
    }
  }

  async function runWriter() {
    if (!(await gate('AI writing in Video Outreach'))) return;
    writer.busy = true; notice = ''; render();
    try {
      const { writeWithAI, muapiGenerate } = await import('../lib/outreach/aiWriter.js');
      const seconds = draft.video?.duration || 60;
      const out = await writeWithAI(writer.kind, { ...writer, seconds }, { generate: muapiGenerate });
      if (writer.kind === 'script') draft.script = out.script;
      else if (writer.kind === 'email') draft.email = { ...draft.email, subject: out.subject, body: out.body };
      else {
        draft.header = out.header;
        if (out.message) draft.message = out.message;
        if (out.cta) draft.cta = { ...draft.cta, label: out.cta };
      }
      persist();
      notice = writer.kind === 'script' ? 'Script written. Check it, then record with the teleprompter.' : writer.kind === 'email' ? 'Email written: see it in the Generate step.' : 'Landing page text written: see it in Customize.';
    } catch (err) {
      notice = err?.message || String(err);
    } finally {
      writer.busy = false;
      render();
    }
  }

  // ---- Step 1: the video editor (like Sendspark's): add the video on the left (camera, screen, both, upload or one
  // you made), the landing page template and what the page says; the video on the right; tools along the top.
  let editorTool = ''; // '' | 'captions' | 'script' | 'trim' | 'language'
  const ICONS = {
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
    cc: '<rect x="3" y="5.5" width="18" height="13" rx="2.5"/><path d="M10.5 10.2a2.3 2.3 0 1 0 0 3.6M16.5 10.2a2.3 2.3 0 1 0 0 3.6"/>',
    globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.6 3.7 5.6 3.7 9s-1.2 6.4-3.7 9c-2.5-2.6-3.7-5.6-3.7-9S9.5 5.6 12 3Z"/>',
    doc: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h6"/>',
    cut: '<circle cx="6" cy="6.5" r="2.5"/><circle cx="6" cy="17.5" r="2.5"/><path d="M8 8.2 20 18M8 15.8 20 6"/>',
    link: '<path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1 1"/><path d="M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1-1"/>',
    eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z"/><circle cx="12" cy="12" r="3"/>',
    image: '<rect x="3" y="4.5" width="18" height="15" rx="2.5"/><circle cx="9" cy="10" r="1.8"/><path d="m21 16-4.5-4.5L8 20"/>',
    user: '<circle cx="12" cy="8" r="3.6"/><path d="M5 20c.8-3.6 3.6-5.5 7-5.5s6.2 1.9 7 5.5"/>',
    screen: '<rect x="3" y="4.5" width="18" height="12" rx="2"/><path d="M9 20h6M12 16.5V20"/>',
    both: '<rect x="3" y="4.5" width="18" height="12" rx="2"/><circle cx="8" cy="12.5" r="2.4"/>',
    plus: '<circle cx="12" cy="12" r="9"/><path d="M12 8v8M8 12h8"/>',
    megaphone: '<path d="M4 10v4h3l7 4V6L7 10z"/><path d="M17.5 9.5a3.5 3.5 0 0 1 0 5"/>',
    calendar: '<rect x="3.5" y="5" width="17" height="15" rx="2.2"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
    lines: '<path d="M5 7h14M5 12h14M5 17h9"/>',
  };
  const icon = (k, size = 18) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[k]}</svg>`;
  // An on/off switch: outlined, the "on" side tinted lime (never filled).
  function toggle(on, onChange, { label, disabled = false } = {}) {
    const b = el('button', `relative h-6 w-11 shrink-0 rounded-full border transition-colors disabled:opacity-35 ${on ? 'border-primary/50 bg-primary/[0.18]' : 'border-transparent bg-white/[0.14]'}`);
    b.type = 'button'; b.setAttribute('role', 'switch'); b.setAttribute('aria-checked', String(on)); b.disabled = disabled;
    if (label) b.setAttribute('aria-label', label);
    b.appendChild(el('span', `absolute top-0.5 h-[18px] w-[18px] rounded-full transition-all ${on ? 'left-[22px] bg-primary' : 'left-0.5 bg-white/80'}`));
    b.addEventListener('click', () => onChange(!on));
    return b;
  }

  const card_ = (...a) => card(...a);

  // What did not work in a generation, and a way to run it again. Nothing paid runs without the usual confirmation.
  // One entry per prospect (a prospect with a website problem and a lip-sync problem is one row). A greeting that could not be voiced is listed too.
  function attentionList() {
    return failedProspects(draft).map((f) => ({ contactId: f.contactId, name: f.name, reason: f.reasons.join('; '), kinds: f.kinds }));
  }

  // What a single-prospect run would cost, in plain words (null when it is free): the greeting is only paid for when it is not already voiced
  // (and the voice is not the free local one), the lip-sync only when its clip is not already saved. The same caches the full run uses decide this.
  async function singleRunCost(plan, verb) {
    const c = draft.contacts.find((x) => String(x.id) === plan.contactId);
    let voiceCached = true; let lipsyncCached = false;
    // Any speech request this run could make for the prospect, whatever failed before (a website-only retry with an unsaved greeting still voices it).
    if (c && draft.kind !== 'same' && tokensIn(draft.greeting).length > 0) {
      const { resolveLineFor } = await import('../lib/editor/personalize/perContact.js');
      const line = resolveLineFor(draft.greeting, contactProfile(c));
      const clipFree = voicedContactsOf(draft).some((o) => String(o.id) === plan.contactId);
      voiceCached = !needsSpeechRequest({ draft, contact: c, line, cached: cachedVoice, clipFree }) || draft.voice.mode === 'local';
      if (plan.lipsync && voiceCached) {
        const { isLipsyncCached } = await import('../lib/outreach/lipsync.js');
        // The same text generation voices: the local voice speaks the line with this prospect's pronunciation overrides, so that is the cache key.
        const lv = draft.voice.mode === 'local' ? await import('../lib/outreach/localVoiceover.js') : null;
        const variants = {};
        for (const o of voicedContactsOf(draft)) { const ln = resolveLineFor(draft.greeting, contactProfile(o)); const v = cachedVoice(draft, lv ? lv.spokenText(ln, lv.respellingsFor(draft, String(o.id))) : ln); if (v) variants[String(o.id)] = v; }
        lipsyncCached = isLipsyncCached(draft, variants, plan.contactId, draft.lipsyncCache || {});
      }
    }
    return retryCostMessage(plan, { voiceCached, lipsyncCached, localVoice: draft.voice.mode === 'local', verb });
  }

  // Try ONE prospect again, on its own: their website is captured again (free), their greeting voiced again and/or their lip-sync made again
  // (paid ones asked first). Every other prospect's link, thumbnail and result stays exactly as it was; only their thumbnail is remade.
  async function retryProspect(contactId) {
    if (busy) return;
    const plan = retryPlan(draft, contactId);
    if (!plan) { notice = 'There is nothing to try again for this prospect.'; render(); return; }
    const ask = await singleRunCost(plan, 'Try');
    if (ask && !window.confirm(ask)) return;
    await generateCampaign({ confirmed: true, only: plan.only, payLipsync: plan.lipsync });
  }

  // Generate ONE prospect again although nothing failed (their details, the script or the look changed). Saved greetings, lip-sync clips and
  // website pictures are reused, so it costs only what is new, and a paid request is asked first. Nobody else is touched.
  async function regenerateProspect(contactId) {
    if (busy) return;
    const plan = regeneratePlan(draft, contactId);
    if (!plan) { notice = 'That prospect is not in this campaign any more.'; render(); return; }
    const ask = await singleRunCost(plan, 'Regenerate');
    if (ask && !window.confirm(ask)) return;
    await generateCampaign({ confirmed: true, only: plan.only, payLipsync: plan.lipsync });
  }

  // Continue a run that was paused or interrupted by a reload: finished work is reused, only what is left is made.
  async function resumeSavedRun() {
    if (busy || !batch || !isResumable(batch)) return;
    await generateCampaign({ only: batch.mode === 'all' ? null : scopeIds(batch), payLipsync: !!batch.flags?.lipsync, resume: true });
  }

  function renderAttention() {
    const list = attentionList();
    const card = card_('Needs attention', `${list.length} prospect${list.length === 1 ? '' : 's'} did not finish. Fix the cause if you can, then try one again on its own, or all of them.`);
    card.setAttribute('data-outreach-attention', '');
    const ul = el('ul', 'flex max-h-64 flex-col gap-1.5 overflow-y-auto text-sm');
    list.slice(0, 30).forEach((f) => {
      const row = el('li', 'flex flex-wrap items-center gap-2 text-white/80');
      row.setAttribute('data-outreach-attention-row', f.contactId);
      row.appendChild(el('span', 'min-w-0 flex-1', `${f.name}: ${f.reason}`));
      const plan = retryPlan(draft, f.contactId);
      const one = button('Try again', { small: true });
      one.setAttribute('data-outreach-retry-prospect', f.contactId);
      one.disabled = !!busy || !plan;
      one.title = !plan ? 'Nothing to redo here: turn lip-sync back on, or fix the website address on Prospects.' : plan.lipsync ? `Makes ${f.name}\u2019s lip-sync again (one paid request unless it is already saved, asked first). Nobody else changes.` : plan.voice ? `Voices ${f.name}\u2019s greeting again. Nobody else changes.` : `Captures ${f.name}\u2019s website again (free). Nobody else changes.`;
      one.addEventListener('click', () => retryProspect(f.contactId));
      row.appendChild(one);
      ul.appendChild(row);
    });
    if (list.length > 30) ul.appendChild(el('li', 'text-white/45', `…and ${list.length - 30} more.`));
    card.appendChild(ul);
    const again = button('Try all the failed ones again', { small: true, primary: true });
    again.setAttribute('data-outreach-retry-failed', '');
    again.disabled = !!busy;
    again.addEventListener('click', () => generateCampaign({ only: null }));
    card.append(again, el('p', 'text-[11px] text-white/45', 'Try again on a row redoes only that prospect (a website capture is free; a greeting or a lip-sync is one paid request, asked first) and leaves everyone else as they are. The button below runs the whole campaign again: greetings, website pictures and lip-sync clips that already finished are reused, and you are asked before any paid step.'));
    return card;
  }

  // A backup of the draft kept in this browser (IndexedDB). Offered only when the normal copy is empty.
  function renderRestoreOffer() {
    const b = restoreOffer;
    const bar = el('div', 'flex flex-wrap items-center gap-3 rounded-2xl border border-primary/25 bg-primary/[0.06] px-4 py-3 text-sm');
    bar.setAttribute('data-outreach-restore', '');
    bar.appendChild(el('span', 'flex-1 text-white/85', `We found a draft${b.draft?.name ? ` “${b.draft.name}”` : ''} backed up in this browser (${new Date(b.savedAt).toLocaleString()}). It is kept on this device only, not in your account.`));
    const yes = button('Restore it', { small: true, primary: true });
    yes.setAttribute('data-outreach-restore-yes', '');
    // Straight into memory (shaped like any saved draft): this must work even when localStorage is full or blocked, which is when a backup is needed.
    yes.addEventListener('click', async () => {
      // The offer was made when the studio opened; check again now, so work added since is never replaced.
      const m = await import('../lib/outreach/draftBackup.js');
      if (!m.shouldOfferRestore(draft, b)) { restoreOffer = null; notice = 'Your draft already has work in it, so the backup was not restored.'; render(); return; }
      adoptDraft(loadDraft({ getItem: () => JSON.stringify(b.draft) })); restoreOffer = null; persist(); notice = 'Draft restored.'; render();
    });
    const no = button('Not now', { small: true });
    no.addEventListener('click', () => { restoreOffer = null; import('../lib/outreach/draftBackup.js').then((m) => m.clearBackup()).catch(() => {}); render(); });
    bar.append(yes, no);
    return bar;
  }

  // An interrupted recording (refresh, crash, closed tab): its pieces were kept in this browser as they arrived
  // (src/lib/outreach/recordingRecovery.js). Offered on the Videos page and in the editor; recover it or throw it away.
  let recoveries = []; let recoveryChecks = 0;
  async function loadRecoveries() {
    try {
      const m = await import('../lib/outreach/recordingRecovery.js');
      const all = await m.listUnfinished();
      const next = all.filter((g) => !g.live);
      // A take that was written to a moment ago may still be recording (in another tab): look again shortly.
      if (all.some((g) => g.live) && recoveryChecks++ < 8 && container.isConnected) setTimeout(loadRecoveries, 5000);
      const changed = next.map((g) => g.startedAt).join() !== recoveries.map((g) => g.startedAt).join();
      recoveries = next;
      if (changed && container.isConnected && !busy && (step === STEPS.length || step === 1)) render();
    } catch { /* no IndexedDB: nothing to recover */ }
  }
  // Recover and Discard both go through withRecoveryClaim (recordingRecovery.js): one window at a time acts on a take, and a take another
  // window already recovered or deleted is not acted on again.
  const claimNotice = (r, group) => {
    busy = '';
    if (r.status === 'busy') notice = 'Another window is recovering or deleting this recording. Wait for it to finish.';
    else { recoveries = recoveries.filter((g) => g.startedAt !== group.startedAt); notice = 'This recording was already recovered or deleted in another window.'; }
    render();
  };
  async function recoverTake(group) {
    setBusy('Recovering your recording…');
    try {
      const m = await import('../lib/outreach/recordingRecovery.js');
      const r = await m.withRecoveryClaim(group, async () => {
        // A Screen + Camera take comes back as the combined video (the same renderer a live take uses); otherwise the main file.
        const compose = group.kind === 'both'
          ? async ({ screen, camera, seconds }) => {
            const [{ composeBoth }, { loadPresenter }] = await Promise.all([import('../lib/recorder/composeBoth.jsx'), import('../lib/recorder/presenterLayout.js')]);
            const look = loadPresenter(undefined, undefined, 'outreach');
            return composeBoth({ screen, camera, shape: look.shape, layout: look.layout, spotlights: [], seconds });
          }
          : undefined;
        const got = await m.recoverCombined(group, { compose });
        if (got.note) notice = got.note;
        let blob = got.blob;
        try { blob = await (await import('../lib/recorder/webmDuration.js')).withWebmDuration(blob, group.durationMs); } catch { /* the file plays without it */ }
        const hasAudio = got.combined ? got.hasAudio !== false : /opus|vorbis|mp4a|aac/i.test(got.blob.type) || group.kind === 'audio';
        const ok = group.kind === 'audio'
          ? await voiceSampleFrom(blob)
          : await addVideo(blob, { duration: Math.max(1, Math.round(group.durationMs / 1000)), hasAudio, type: got.combined ? 'both' : group.kind === 'both' ? 'camera' : group.kind, name: `recovered.${/mp4/.test(got.blob.type) ? 'mp4' : 'webm'}` });
        if (!ok) return null; // the save failed and said why; the pieces stay, so Recover can be tried again
        await m.discardGroup(group);
        return got;
      });
      if (r.status !== 'done') { claimNotice(r, group); return; }
      const got = r.value;
      if (!got) return;
      recoveries = recoveries.filter((g) => g.startedAt !== group.startedAt);
      busy = '';
      notice = got.note ? got.note : got.truncated ? `Recovered the first part of your recording (${got.chunks} of ${got.expected} pieces could be read). The rest was not saved.` : 'Your unfinished recording was recovered.';
      render();
    } catch (err) { fail(err); }
  }
  function renderRecoveryOffer() {
    if (!recoveries.length) return null;
    const box = el('div', 'flex flex-col gap-2');
    box.setAttribute('data-outreach-recovery', '');
    recoveries.forEach((g) => {
      const bar = el('div', 'flex flex-wrap items-center gap-3 rounded-2xl border border-amber-300/40 bg-[#2a2410] px-4 py-3 text-sm');
      bar.setAttribute('data-recovery-take', String(g.startedAt));
      bar.appendChild(el('span', 'flex-1 text-amber-100', `Unfinished recording found. ${g.text} It was kept on this device only.`));
      const yes = button('Recover unfinished recording', { small: true, primary: true });
      yes.setAttribute('data-recovery-recover', ''); yes.disabled = !!busy;
      yes.addEventListener('click', () => recoverTake(g));
      const no = button('Discard', { small: true });
      no.setAttribute('data-recovery-discard', ''); no.disabled = !!busy;
      no.addEventListener('click', async () => {
        const { askConfirm } = await import('./outreach/AskDialog.js');
        const sure = await askConfirm({ title: 'Discard this recording?', message: 'The unfinished recording will be deleted from this browser. This cannot be undone.', details: [g.text], confirmLabel: 'Discard it', cancelLabel: 'Keep it' });
        if (!sure) return;
        const m = await import('../lib/outreach/recordingRecovery.js');
        const r = await m.withRecoveryClaim(g, () => m.discardGroup(g)).catch(() => ({ status: 'busy' }));
        if (r.status !== 'done') { claimNotice(r, g); return; }
        recoveries = recoveries.filter((x) => x.startedAt !== g.startedAt);
        notice = 'The unfinished recording was discarded.'; render();
      });
      bar.append(yes, no);
      box.appendChild(bar);
    });
    return box;
  }

  // Browser notifications for real watch and click events: the existing push setup (src/lib/push), not a new one.
  let pushCardHandle = null;
  let pushHostLatest = null; // the host of the most recent render; older renders' async work is ignored
  function renderPushCard() {
    const card = card_('Get notified', 'A notification on this device when someone watches or clicks, even with this site closed.', 4);
    card.setAttribute('data-outreach-push', '');
    const host = el('div', 'sv-analytics sv-dark sv-editor');
    card.appendChild(host);
    pushHostLatest = host;
    (async () => {
      try {
        await import('../../styles/smartvideo-analytics.css');
        const [{ mountPushCard }, prefsApi, client] = await Promise.all([import('../lib/push/pushCard.js'), import('../lib/editor/projectLibrary/tabsData.js'), ownerClient()]);
        let prefs = await prefsApi.loadPreferences(client);
        // A newer render owns the visible card; a slow older one must not destroy its handle.
        if (pushHostLatest !== host) return;
        pushCardHandle?.destroy?.();
        pushCardHandle = mountPushCard(host, { getClient: () => client, pushEnabled: prefs.push, onPushPref: async (v) => { prefs = await prefsApi.savePreferences(client, { ...prefs, push: v }); } });
      } catch { host.replaceChildren(el('p', 'text-sm text-white/55', 'Sign in to turn on notifications.')); }
    })();
    return card;
  }

  // Free suggestions (src/lib/outreach/copySuggest.js): fixed wording with your {{tokens}}; nothing is sent anywhere.
  function renderSuggestions() {
    const d = el('details', 'rounded-xl border border-white/10 px-4 py-3 text-sm');
    d.setAttribute('data-editor-suggestions', '');
    d.appendChild(el('summary', 'cursor-pointer text-xs font-semibold text-primary', 'Free suggestions'));
    const body = el('div', 'mt-3 flex flex-col gap-3');
    const group = (label, options, apply) => {
      const g = el('div', 'flex flex-col gap-1.5');
      g.appendChild(el('div', 'text-[11px] uppercase tracking-wide text-white/45', label));
      options.forEach((text) => {
        const b = el('button', 'rounded-xl border border-white/10 px-3 py-2 text-left text-xs text-white/80 hover:border-primary/40 hover:text-white', text);
        b.type = 'button';
        b.addEventListener('click', () => { apply(text); persist(); render(); });
        g.appendChild(b);
      });
      return g;
    };
    const goal = el('select', 'self-start rounded-full border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs text-white');
    goal.setAttribute('aria-label', 'What the message is for');
    [['intro', 'Introduction'], ['demo', 'Demo'], ['followup', 'Follow-up']].forEach(([v, l]) => { const o = el('option', 'bg-neutral-900', l); o.value = v; o.selected = v === suggestGoal; goal.appendChild(o); });
    goal.addEventListener('change', () => { suggestGoal = goal.value; render(); });
    body.append(
      el('p', 'text-[11px] text-white/50', 'Ready-made wording with your {{tokens}}. Click one to use it; nothing is sent anywhere and no AI is used.'),
      group('Header', suggestHeaders(), (t) => { draft.header = t; }),
      goal,
      group('Message', suggestMessages(suggestGoal), (t) => { draft.message = t; }),
      group('Button', suggestCtas(), (t) => { draft.cta = { ...draft.cta, enabled: true, label: t }; }),
    );
    d.appendChild(body);
    if (editorTool === 'suggestions') d.open = true;
    return d;
  }

  // What this browser can do (src/lib/outreach/capabilities.js): feature detection only, nothing is asked or downloaded.
  // Before you record: one checklist. It never opens the camera or microphone and never asks for permission.
  function renderPreflight() {
    const box = el('div', 'flex flex-col gap-2 rounded-xl border border-white/10 bg-white/[0.02] p-3');
    box.setAttribute('data-outreach-preflight', '');
    box.appendChild(el('div', 'text-sm font-bold', 'Before you record'));
    const list = el('div', 'flex flex-col gap-1'); list.setAttribute('role', 'status');
    const LOOK = { ok: ['Ready', 'bg-emerald-400'], warn: ['Check', 'bg-amber-400'], fail: ['Fix first', 'bg-red-400'] };
    const paint = (items) => {
      const sum = summarizePreflight(items);
      list.replaceChildren(el('p', 'text-xs text-white/60', sum.ready ? (sum.warn ? `Ready to record, with ${sum.warn} thing${sum.warn === 1 ? '' : 's'} to look at.` : 'Ready to record.') : `Recording will not work yet: ${sum.fail} thing${sum.fail === 1 ? '' : 's'} to fix.`));
      items.forEach((i) => {
        const row = el('div', 'flex flex-wrap items-start gap-2 text-xs');
        row.setAttribute('data-preflight', `${i.id}:${i.status}`);
        row.append(el('span', `mt-1 h-2 w-2 shrink-0 rounded-full ${LOOK[i.status][1]}`), el('span', 'w-56 shrink-0 text-white/85', i.label), el('span', 'font-semibold text-white/70', LOOK[i.status][0]));
        if (i.advice) row.appendChild(el('span', 'text-white/50', i.advice));
        list.appendChild(row);
      });
    };
    paint(preflight());
    lookupFacts().then((facts) => paint(preflight(globalThis, facts))).catch(() => {});
    box.appendChild(list);
    return box;
  }

  // A sound check of the recording you have (measured in the browser; nothing is uploaded or sent).
  let soundCheck = null; // { state:'idle'|'working'|'done'|'error', result?, message? }
  function renderSoundCheck() {
    const box = el('div', 'flex flex-col gap-2 rounded-xl border border-white/10 bg-white/[0.02] p-3');
    box.setAttribute('data-outreach-sound-check', '');
    box.appendChild(el('div', 'text-sm font-bold', 'Sound check of your recording'));
    const status = el('div', 'flex flex-col gap-1 text-xs'); status.setAttribute('role', 'status');
    const has = !!draft.video?.url;
    // A result belongs to the recording it was measured on: a different recording starts clean.
    soundCheck = soundCheckFor(soundCheck, source()?.url);
    const run = button(soundCheck?.state === 'working' ? 'Checking…' : soundCheck?.state === 'done' ? 'Check again' : 'Check the sound', { small: true });
    run.setAttribute('data-sound-check-run', '');
    run.disabled = !has || soundCheck?.state === 'working';
    run.addEventListener('click', async () => {
      const checked = source().url;
      soundCheck = { state: 'working', url: checked }; render();
      try {
        const { decodeAudio } = await import('../lib/captionStudio/transcribeClient.js');
        const samples = await decodeAudio(source().url);
        const result = analyzeAudio(samples, 16000);
        if (result) result.consistency = volumeConsistency(samples, 16000);
        if (!soundCheckFor({ url: checked }, source()?.url)) return; // the recording changed while this was running: ignore the answer
        soundCheck = result ? { state: 'done', url: checked, result } : { state: 'error', url: checked, message: 'There is no sound in this recording to check.' };
      } catch (err) { if (!soundCheckFor({ url: checked }, source()?.url)) return; soundCheck = { state: 'error', url: checked, message: err?.message || 'The sound could not be read.' }; }
      render();
    });
    if (!has) status.appendChild(el('p', 'text-white/50', 'Record or add a video first.'));
    if (soundCheck?.state === 'error') status.appendChild(el('p', 'text-amber-300', soundCheck.message));
    if (soundCheck?.state === 'done') {
      const r = soundCheck.result;
      const tone = r.level === 'good' ? 'text-emerald-300' : r.level === 'ok' ? 'text-amber-300' : 'text-red-300';
      status.appendChild(el('p', `text-sm font-bold ${tone}`, `${r.score} out of 100 · ${r.level === 'good' ? 'Good' : r.level === 'ok' ? 'Could be better' : 'Needs work'}`));
      r.notes.forEach((n) => status.appendChild(el('p', 'text-white/70', n)));
      if (r.consistency) {
        const q = r.consistency.quietParts.map(([a, b]) => `${a}\u2013${b}s`).join(', ');
        status.appendChild(el('p', r.consistency.level === 'even' ? 'text-white/70' : 'text-amber-300', `${r.consistency.note}${q ? ` Quieter at ${q}.` : ''}`)).setAttribute('data-sound-consistency', r.consistency.level);
      }
      status.appendChild(el('p', 'text-[11px] text-white/45', `Voice about ${r.loudnessDb} dB, background about ${r.noiseFloorDb} dB, ${r.clippedPercent}% distorted. A guide only: it does not predict replies.`));
    }
    const saves = el('div', 'flex flex-wrap items-center gap-2');
    const saveFile = (blob, name) => { const u = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = u; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(u), 1000); };
    const base = (draft.name || 'recording').replace(/[^\w-]+/g, '-');
    const orig = button('Download original recording', { small: true });
    orig.setAttribute('data-download-original', '');
    orig.disabled = !has;
    orig.addEventListener('click', async () => {
      try { const blob = await (await fetch(source().url)).blob(); saveFile(blob, `${base}.${/mp4/.test(blob.type) ? 'mp4' : 'webm'}`); } catch { notice = 'The recording could not be read to save it.'; render(); }
    });
    const wav = button('Download audio only (.wav)', { small: true });
    wav.setAttribute('data-download-wav', '');
    wav.disabled = !has;
    wav.addEventListener('click', async () => {
      try {
        const { decodeAudio } = await import('../lib/captionStudio/transcribeClient.js');
        const samples = await decodeAudio(source().url);
        saveFile(new Blob([encodeWav(samples, 16000)], { type: 'audio/wav' }), `${base}.wav`);
      } catch { notice = 'The sound could not be read to save it.'; render(); }
    });
    saves.append(orig, wav, el('span', 'text-[11px] text-white/45', 'The .wav is speech quality (16 kHz mono). Both are made in this browser.'));
    box.append(run, status, saves);
    return box;
  }

  // VO-09: the advice buttons of the "Greeting vs mouth" check open cards on the AI intro step: go there, then scroll to and focus the control.
  const revealAdvice = (cardSel, focusSel, before) => {
    if (step !== 2) goStep(2, '');
    before?.();
    const card = container.querySelector(cardSel);
    card?.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
    const target = container.querySelector(focusSel) || card;
    if (target) { if (!target.hasAttribute('tabindex') && !/^(BUTTON|SELECT|INPUT|A)$/.test(target.tagName)) target.setAttribute('tabindex', '-1'); target.focus?.({ preventScroll: true }); }
  };
  // An eye-contact check of the recording you have: the recording is read a few times a second in this browser (nothing is uploaded),
  // then an estimated report with a timeline, ranges that jump the preview, and teleprompter advice. See outreach/EyeContactReport.js.
  const eyeCheck = createEyeCheck({
    el, button,
    getUrl: () => source()?.url,
    getDuration: () => source()?.duration,
    scan: async (url, o) => (await import('../lib/outreach/vision/scan.js')).scanVideo(url, o),
    ask: async (o) => (await import('./outreach/AskDialog.js')).askConfirm({ ...o, confirmLabel: 'Download', cancelLabel: 'Not now' }),
    rerender: () => render(),
    seek: (t) => editActions.seekMs(t * 1000),
    // VO-09: does the greeting play over a moving mouth? (information only; never touches the paid lip-sync). See lib/outreach/mouthCheck.js.
    mouth: {
      getGreeting: () => (draft.voice?.fallbackUrl && Number(draft.voice.fallbackDuration) > 0 ? { url: draft.voice.fallbackUrl, seconds: Number(draft.voice.fallbackDuration) } : null),
      // Each prospect's own greeting (already voiced: read from draft.voiceCache, no request), deduped, at most 12 different; the single greeting above is the fallback.
      getGreetings: async () => (await import('../lib/outreach/mouthGreetings.js')).draftGreetings(draft),
      hasGreetings: () => Object.keys(draft.voiceCache || {}).length > 0,
      stamp: () => greetingsStamp(draft),
      // The check reads the video the campaign PUBLISHES (the finished edit in draft.video when one was applied, else the original), with that video's length,
      // so a trim, a reordered opening or a prepended clip is what gets checked. The effective url + length are in the stamp, so an edit drops an older result.
      getUrl: () => publishedVideo(draft, source())?.url,
      getVideoSeconds: () => publishedVideo(draft, source())?.duration,
      scan: async (url, o) => (await import('../lib/recorder/mouthScan.js')).scanMouthWindow(url, o),
      loadGreeting: async (url, o) => (await import('../lib/recorder/mouthScan.js')).greetingEnvelope(url, o),
      // ADVICE BUTTONS (contract: ADVICE CONTRACT in lib/outreach/mouthCheck.js). They live on the "AI intro" step, so each one moves there first.
      // They only change the settings of those cards (never the video by itself); the paid lip-sync is information only and has no button.
      options: buildAdviceOptions({
        'name-card': () => { greetingCoverPanel.enableNameCard(); revealAdvice('[data-outreach-greeting-cover]', '[data-greeting-name-card] [role="switch"], [data-greeting-name-card] button'); },
        cover: () => { greetingCoverPanel.chooseCover(); revealAdvice('[data-outreach-greeting-cover]', '[data-greeting-cover-mode]'); },
        'rerecord-name': (ctx) => { revealAdvice('[data-name-clips]', '[data-name-clip-next]', () => nameClipPanel.highlight(ctx?.affectedIds || [])); },
      }),
    },
  });
  const renderEyeCheck = () => eyeCheck.render();

  // How you look on camera: face, hands and posture from one pass over the recording, in this browser (nothing is uploaded).
  const presenter = createPresenterCheck({
    el, button,
    getUrl: () => source()?.url,
    getDuration: () => source()?.duration,
    scan: async (url, o) => (await import('../lib/outreach/vision/scan.js')).scanVideo(url, o),
    ask: async (o) => (await import('./outreach/AskDialog.js')).askConfirm({ ...o, confirmLabel: 'Download', cancelLabel: 'Not now' }),
    rerender: () => render(),
    actions: { follow: (o) => editActions.followFace(o), thumbAt: (t) => editActions.thumbAt(t), arrowAt: (p) => editActions.arrowAt(p) },
  });

  // A short banner when this browser lacks something the studio needs, with what happens instead. Blockers and warnings only (the full list is under Checks).
  function compatBanner() {
    const list = compatWarnings(detectCapabilities()).filter((w) => w.severity !== 'info');
    if (!list.length) return null;
    const box = el('div', `shrink-0 border-b px-5 py-2 text-xs ${list[0].severity === 'blocker' ? 'border-red-400/30 bg-red-400/10 text-red-100' : 'border-amber-300/30 bg-amber-300/10 text-amber-100'}`);
    box.setAttribute('data-outreach-compat', list[0].severity);
    box.setAttribute('role', 'status');
    list.slice(0, 3).forEach((w) => { const p = el('p', ''); p.append(el('strong', '', `${w.title}. `), document.createTextNode(w.message)); box.appendChild(p); });
    if (list.length > 3) box.appendChild(el('p', 'text-white/60', `${list.length - 3} more in Checks.`));
    return box;
  }

  function renderChecks() {
    const items = detectCapabilities();
    const sum = summarizeCapabilities(items);
    const box = el('div', 'flex flex-col gap-3 rounded-xl border border-white/10 p-4');
    box.setAttribute('data-editor-checks', '');
    box.append(renderPreflight(), renderSoundCheck(), renderEyeCheck(), presenter.render());
    box.appendChild(el('div', 'text-sm font-bold', 'What this browser can do'));
    for (const w of compatWarnings(items)) box.appendChild(el('p', `rounded-lg border px-3 py-2 text-xs ${w.severity === 'blocker' ? 'border-red-400/30 text-red-100' : w.severity === 'warning' ? 'border-amber-300/30 text-amber-100' : 'border-white/10 text-white/60'}`, `${w.title}. ${w.message}`));
    box.appendChild(el('p', 'text-xs text-white/55', `${sum.supported} ready, ${sum.permission} need your OK first, ${sum.unavailable} not available here. Nothing is requested by this check.`));
    const LOOK = { supported: ['Ready', 'bg-emerald-400'], permission: ['Needs permission', 'bg-amber-400'], unavailable: ['Not available', 'bg-red-400'], unknown: ['Unknown', 'bg-white/40'] };
    const groups = new Map();
    items.forEach((i) => groups.set(i.group, [...(groups.get(i.group) || []), i]));
    for (const [name, list] of groups) {
      const g = el('div', 'flex flex-col gap-1.5');
      g.appendChild(el('div', 'text-[11px] uppercase tracking-wide text-white/45', name));
      list.forEach((i) => {
        const row = el('div', 'flex items-start gap-2 text-xs');
        row.setAttribute('data-capability', `${i.id}:${i.status}`);
        row.append(el('span', `mt-1 h-2 w-2 shrink-0 rounded-full ${LOOK[i.status][1]}`), el('span', 'w-56 shrink-0 text-white/85', i.label), el('span', 'font-semibold text-white/70', LOOK[i.status][0]));
        if (i.detail) row.appendChild(el('span', 'text-white/45', i.detail));
        g.appendChild(row);
      });
      box.appendChild(g);
    }
    return box;
  }

  // The checks on the contact list (src/lib/outreach/contactQa.js). Email checks are syntax only.
  function renderContactQa() {
    // Undo only fits the list it was made for: once a contact is added or removed, the old positions mean nothing.
    if (dedupeUndo && dedupeUndo.sig !== contactSig(draft.contacts)) dedupeUndo = null;
    const { issues, counts } = validateContacts(draft.contacts);
    const warnings = issues.filter((i) => i.level === 'warning');
    const card = card_('Check your list', 'Syntax and completeness checks, on your device. A well-formed email is not proof that mail gets through.', 3);
    card.setAttribute('data-outreach-contact-qa', '');
    const pills = el('div', 'flex flex-wrap gap-2 text-xs');
    const pill = (n, label, bad) => { if (n) pills.appendChild(el('span', `rounded-full border px-3 py-1 ${bad ? 'border-amber-300/40 text-amber-200' : 'border-white/10 text-white/60'}`, `${n} ${label}`)); };
    pill(counts.duplicate, `duplicate${counts.duplicate === 1 ? '' : 's'}`, true);
    pill(counts['invalid-email'], 'with an unusual email', true);
    pill(counts['invalid-website'], 'with a website that does not look right', true);
    pill(counts['missing-first-name'], 'without a first name (fallback used)');
    pill(counts['missing-company'], 'without a company (fallback used)');
    pill(counts['missing-email'], 'without an email');
    if (!pills.childElementCount) pills.appendChild(el('span', 'text-emerald-300', 'Everything looks good.'));
    card.appendChild(pills);
    if (warnings.length) {
      const list = el('ul', 'flex max-h-40 flex-col gap-1 overflow-y-auto text-xs text-white/75');
      warnings.slice(0, 20).forEach((i) => list.appendChild(el('li', '', `Row ${i.index + 1}, ${i.name}: ${i.message}`)));
      if (warnings.length > 20) list.appendChild(el('li', 'text-white/45', `…and ${warnings.length - 20} more.`));
      card.appendChild(list);
    }
    const actions = el('div', 'flex flex-wrap items-center gap-2');
    if (counts.duplicate) {
      const rm = button(`Remove ${counts.duplicate} duplicate${counts.duplicate === 1 ? '' : 's'}`, { small: true, primary: true });
      rm.setAttribute('data-outreach-dedupe', '');
      rm.addEventListener('click', () => {
        const { kept, removed } = dedupeContacts(draft.contacts);
        dedupeUndo = { removed, count: removed.length, sig: contactSig(kept) };
        draft.contacts = kept; draft.campaign = null; persist(); render();
      });
      actions.appendChild(rm);
    }
    if (dedupeUndo) {
      actions.appendChild(el('span', 'text-xs text-emerald-300', `Removed ${dedupeUndo.count} duplicate${dedupeUndo.count === 1 ? '' : 's'}.`));
      const undo = button('Undo', { small: true });
      undo.setAttribute('data-outreach-dedupe-undo', '');
      undo.addEventListener('click', () => { draft.contacts = restoreDuplicates(draft.contacts, dedupeUndo.removed); dedupeUndo = null; draft.campaign = null; persist(); render(); });
      actions.appendChild(undo);
    }
    if (actions.childElementCount) card.appendChild(actions);
    return card;
  }

  // Before generating: every {{token}} you use, for every prospect, and where its value comes from.
  function renderMergeQa() {
    const templates = {
      ...(draft.kind !== 'same' && draft.greeting ? { greeting: draft.greeting } : {}),
      header: draft.header, message: draft.message, 'email subject': draft.email?.subject, 'email body': draft.email?.body, 'thumbnail text': draft.email?.thumbText,
    };
    const linkFor = (c) => draft.campaign?.links?.find((l) => l.contactId === c.id)?.link || (draft.campaign ? '' : '(made when you generate)');
    const r = mergeFieldReport({ templates, contacts: draft.contacts, fallbacks: draft.fallbacks, linkFor });
    const card = card_('Check the personal fields', 'Every {{token}} you use, filled in for each prospect. Fix gaps before you generate.', 2);
    card.setAttribute('data-outreach-merge-qa', '');
    const bad = Object.entries(r.missing);
    const fb = Object.entries(r.usingFallback);
    if (!r.tokens.length) card.appendChild(el('p', 'text-sm text-white/60', 'You are not using any {{tokens}}, so every prospect gets the same words.'));
    else if (!bad.length && !fb.length) card.appendChild(el('p', 'text-sm text-emerald-300', 'Every prospect has a value for every field.'));
    bad.forEach(([t, n]) => card.appendChild(el('p', 'text-sm text-amber-200', `{{${t}}} is empty for ${n} prospect${n === 1 ? '' : 's'} and has no fallback, so it will be left blank.`)));
    fb.forEach(([t, n]) => card.appendChild(el('p', 'text-sm text-white/65', `{{${t}}} uses its fallback for ${n} prospect${n === 1 ? '' : 's'}.`)));
    if (r.rows.length && r.tokens.length) {
      const d = el('details', 'text-xs');
      d.appendChild(el('summary', 'cursor-pointer font-semibold text-primary', `See each prospect${r.rows.length > 50 ? ' (first 50)' : ''}`));
      const t = el('div', 'mt-2 flex max-h-64 flex-col gap-1 overflow-y-auto');
      r.rows.slice(0, 50).forEach((row) => {
        const line = el('div', 'flex flex-wrap items-center gap-1.5 border-b border-white/5 py-1.5');
        line.appendChild(el('span', 'w-40 shrink-0 truncate font-semibold text-white/85', row.name));
        row.fields.forEach((f) => line.appendChild(el('span', `rounded-full border px-2 py-0.5 ${f.source === 'missing' ? 'border-amber-300/40 text-amber-200' : f.source === 'fallback' ? 'border-white/15 text-white/55' : 'border-white/10 text-white/80'}`, f.source === 'missing' ? `${f.token}: (empty)` : `${f.token}: ${f.value.length > 28 ? `${f.value.slice(0, 27)}…` : f.value}`)));
        t.appendChild(line);
      });
      d.appendChild(t);
      card.appendChild(d);
    }
    return card;
  }

  // Who to follow up first, from what the pages really recorded (src/lib/outreach/followUp.js).
  function renderFollowUp() {
    const card = card_('Who to follow up first', 'Ranked by what was recorded: form, button click, finishing the video, how far they watched, plays. It shows facts, not intentions.', 3);
    card.setAttribute('data-outreach-follow-up', '');
    if (!linkStats.byContact) { card.appendChild(el('p', 'text-sm text-white/55', linkStats.loading ? 'Loading who watched…' : 'Activity appears here once prospects open their links.')); return card; }
    const links = draft.campaign.links;
    const ranked = rankProspects(links, linkStats.byContact, { followedUp: links.filter((l) => l.followedUpAt).map((l) => l.contactId) });
    const list = el('div', 'flex flex-col divide-y divide-white/5');
    ranked.slice(0, 15).forEach((r) => {
      const row = el('div', 'flex flex-wrap items-center gap-3 py-2 text-sm');
      row.setAttribute('data-follow-up-row', r.link.contactId);
      row.append(el('span', 'w-10 shrink-0 text-right text-base font-extrabold tabular-nums', String(r.score)));
      const who = el('div', 'min-w-0 flex-1');
      who.append(el('div', `truncate font-semibold ${r.followedUp ? 'text-white/40 line-through' : ''}`, r.link.name || 'Prospect'), el('div', 'text-xs text-white/50', r.reasons.join(' · ')));
      const topics = research.followUpTopicsFor(contactOf(r.link));
      if (topics.length) { const t = el('div', 'text-xs text-white/60'); t.setAttribute('data-follow-up-topics', r.link.contactId); t.textContent = `Could mention: ${topics.map((x) => x.text).join(' · ')}`; who.appendChild(t); }
      const done = button(r.followedUp ? 'Followed up' : 'Mark followed up', { small: true, selected: r.followedUp });
      done.addEventListener('click', () => { const l = draft.campaign.links.find((x) => x.contactId === r.link.contactId); if (l) { l.followedUpAt = l.followedUpAt ? '' : new Date().toISOString(); persist(); render(); } });
      row.append(who, done);
      list.appendChild(row);
    });
    card.appendChild(list);
    if (ranked.length > 15) card.appendChild(el('p', 'text-xs text-white/45', `Showing 15 of ${ranked.length}.`));
    return card;
  }

  async function downloadSharePack() {
    try {
      setBusy('Making the share pack…');
      const { buildSharePackZip, downloadBlob } = await import('../lib/outreach/qrPack.js');
      const rows = draft.campaign.links.map((l) => { const e = emailOf(l); return { contact: contactOf(l), link: linkOf(l), subject: e.subject, text: e.text, thumbnailUrl: l.thumbnailUrl || '' }; });
      const { zip, skipped } = await buildSharePackZip(rows);
      downloadBlob(new Blob([zip], { type: 'application/zip' }), `${(draft.name || 'campaign').replace(/[^\w-]+/g, '-')}-share-pack.zip`);
      busy = '';
      notice = skipped.length ? `Share pack downloaded. ${skipped.length} prospect${skipped.length === 1 ? ' has' : 's have'} no QR code (${skipped[0].reason})` : 'Share pack downloaded: links, emails and a QR code for each prospect.';
      render();
    } catch (err) { fail(err); }
  }

  function renderRecord() {
    // Like Sendspark's editor: it takes the whole window (own top bar, Share video and Close), not a card inside the page.
    const wrap = el('div', 'fixed inset-0 z-[900] flex flex-col overflow-hidden bg-app-bg text-white');
    let paintPage = () => {};
    wrap.setAttribute('data-outreach-editor', '');

    // ---- Tools along the top.
    const bar = el('div', 'flex shrink-0 flex-wrap items-center gap-1.5 border-b border-white/10 bg-panel-bg px-5 py-3');
    const brandMark = el('div', 'mr-auto flex min-w-0 items-center gap-3');
    const logo = el('span', 'grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-primary text-black'); logo.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13l10.5-6.5z"/></svg>';
    brandMark.append(logo, el('span', 'text-[15px] font-extrabold', 'SmartVideo'), el('span', 'text-white/25', '/'), el('span', 'min-w-0 truncate text-sm font-semibold text-white/70', draft.name || 'Untitled dynamic video'));
    bar.appendChild(brandMark);
    bar.appendChild(el('span', 'mx-2 h-6 w-px bg-white/10'));
    const TOOL_LABELS = { captions: 'Captions', language: 'Language', script: 'Script', trim: 'Edit', thumbnail: 'Thumbnail', link: 'Copy link', preview: 'Preview', checks: 'Browser check' };
    const tool = (key, k, tip, onClick, { active = false, disabled = false } = {}) => {
      const b = el('button', `inline-flex h-10 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition-colors disabled:opacity-30 ${active ? 'border-primary/40 bg-primary/[0.1] text-white' : 'border-transparent text-white/70 hover:border-white/15 hover:text-white'}`);
      b.type = 'button'; b.innerHTML = `${icon(k)}<span>${TOOL_LABELS[key] || tip}</span>`; b.title = tip; b.setAttribute('aria-label', tip); b.disabled = disabled;
      b.setAttribute('data-editor-tool', key);
      if (active) b.setAttribute('aria-pressed', 'true');
      b.addEventListener('click', onClick);
      bar.appendChild(b);
      return b;
    };
    const flip = (t) => () => { editorTool = editorTool === t ? '' : t; render(); };
    const has = !!draft.video?.url;
    tool('captions', 'cc', 'Captions and transcript', flip('captions'), { active: editorTool === 'captions', disabled: !has });
    tool('language', 'globe', `Language: ${draft.language || 'English'}`, flip('language'), { active: editorTool === 'language' });
    tool('script', 'doc', 'Script and teleprompter', flip('script'), { active: editorTool === 'script' });
    tool('trim', 'cut', 'Edit: cut, look, background, audio, captions, text, B-roll, chapters', flip('trim'), { active: editorTool === 'trim', disabled: !has });
    tool('thumbnail', 'image', 'Thumbnail for your emails', openThumbnails);
    const live = draft.campaign?.links?.[0];
    tool('link', 'link', live ? 'Copy a prospect link' : 'Links are made when you generate', async () => {
      try { await navigator.clipboard.writeText(linkOf(live)); notice = 'Link copied.'; } catch { notice = 'Copy failed.'; }
      render();
    }, { disabled: !live });
    tool('preview', 'eye', 'Preview the prospect page', () => { goStep(3, ''); });
    tool('checks', 'info', 'What this browser can do', flip('checks'), { active: editorTool === 'checks' });
    const share = button('Share video', { primary: true, small: true });
    share.classList.add('ml-2', 'rounded-full', 'px-4');
    share.setAttribute('data-editor-share', '');
    share.disabled = !has || !!busy;
    share.addEventListener('click', () => { goStep(draft.kind === 'same' ? 3 : 2, ''); });
    const close = button('Close', { small: true });
    close.classList.add('rounded-full', 'px-4');
    close.setAttribute('data-editor-close', '');
    close.addEventListener('click', () => { goStep(STEPS.length, ''); });
    bar.append(share, close);

    // ---- Left: the video, the template and what the page says.
    const body = el('div', 'grid min-h-0 flex-1 overflow-y-auto lg:grid-cols-[380px_1fr] lg:overflow-hidden');
    const side = el('div', 'flex flex-col gap-7 border-b border-white/10 p-6 lg:min-h-0 lg:overflow-y-auto lg:border-b-0 lg:border-r');
    const modes = el('div', 'grid grid-cols-3 gap-2');
    [['camera', 'user', 'Camera'], ['screen', 'screen', 'Screen'], ['both', 'both', 'Both']].forEach(([mode, k, label]) => {
      const b = el('button', 'flex flex-col items-center gap-2 rounded-2xl border border-transparent bg-white/[0.05] py-5 text-xs font-bold text-primary hover:border-primary/40 hover:bg-white/[0.08] disabled:opacity-40');
      b.type = 'button'; b.disabled = !!busy;
      b.setAttribute('data-editor-record', mode);
      b.innerHTML = `<span>${icon(k, 22)}</span><span>${label}</span>`;
      b.addEventListener('click', () => openRecorder(mode));
      modes.appendChild(b);
    });
    const file = el('input'); file.type = 'file'; file.accept = 'video/*'; file.hidden = true;
    file.addEventListener('change', () => { const f = file.files?.[0]; if (f) addVideo(f, { type: 'upload', name: f.name }); file.value = ''; });
    const drop = el('div', 'flex flex-wrap items-center justify-center gap-1 rounded-xl border border-dashed border-white/20 px-3 py-3.5 text-sm text-white/80');
    const up = el('button', 'font-semibold text-primary underline-offset-2 hover:underline', 'Upload');
    up.type = 'button'; up.setAttribute('data-editor-upload', ''); up.addEventListener('click', () => file.click());
    const pick = el('button', 'font-semibold text-primary hover:underline', 'select a video you made');
    pick.type = 'button'; pick.setAttribute('data-editor-select', ''); pick.addEventListener('click', selectMadeVideo);
    drop.append(up, el('span', '', 'or'), pick, file);
    const pro = el('button', 'text-left text-xs text-white/50 hover:text-white', 'Or open the Full Recorder (captions, scenes, B-roll) →');
    pro.type = 'button'; pro.setAttribute('data-outreach-full-recorder', ''); pro.addEventListener('click', openFullRecorder);
    const addBlock = el('div', 'flex flex-col gap-3');
    const recoverBox = renderRecoveryOffer();
    addBlock.append(...(recoverBox ? [recoverBox] : []), modes, drop, pro);

    // Template: the landing page prospects open.
    const tpl = el('div', 'flex flex-col gap-2');
    tpl.appendChild(el('div', 'text-base font-medium text-white', 'Template'));
    const apply = el('button', 'flex items-center justify-between gap-2 rounded-xl border border-white/10 px-4 py-3.5 text-sm font-semibold text-primary hover:border-primary/40 hover:bg-white/[0.03]');
    apply.type = 'button'; apply.setAttribute('data-editor-template', '');
    if (draft.page && !designs.loaded) loadDesigns();
    const tplName = draft.page ? (designs.list.find((t) => t.id === draft.page.template)?.name || 'Your landing page') : '';
    apply.innerHTML = `<span class="flex-1 truncate text-center">${draft.page ? '' : 'Apply template…'}</span><span class="text-primary">${icon('plus', 18)}</span>`;
    if (draft.page) apply.firstChild.textContent = `Template: ${tplName}${draft.page.editor ? ' (edited)' : ''}`;
    apply.addEventListener('click', chooseLandingPage);
    tpl.appendChild(apply);
    if (draft.page) { const ed = el('button', 'self-start text-xs font-semibold text-primary hover:underline', 'Edit page'); ed.type = 'button'; ed.addEventListener('click', openPageEditor); tpl.appendChild(ed); }

    // Customize: what the page says, its button, calendar and transcript.
    const cz = el('div', 'flex flex-col gap-4');
    cz.appendChild(el('div', 'text-base font-medium text-white', 'Customize'));
    const UNDER = 'w-full border-0 border-b border-white/15 bg-transparent px-0 py-2 text-sm text-white placeholder:text-white/30 outline-none focus:border-primary/60';
    const line = (label, value, onInput, { area = false, ph = '' } = {}) => {
      const w = el('label', 'flex flex-col gap-1');
      w.appendChild(el('span', 'text-xs text-white/50', label));
      const i = el(area ? 'textarea' : 'input', `${UNDER} ${area ? 'min-h-[56px] resize-y' : ''}`);
      i.value = value || ''; i.placeholder = ph;
      i.addEventListener('input', () => { onInput(i.value); persist(); paintPage(); });
      w.appendChild(i);
      return w;
    };
    cz.append(
      line('Header', draft.header, (v) => { draft.header = v; }, { ph: 'Hi {{firstname}}, I made this for you' }),
      line('Message', draft.message, (v) => { draft.message = v; }, { area: true, ph: 'A short note under the video' }),
      renderSuggestions(),
    );
    const row = (k, name, help, sw, extra = null) => {
      const r = el('div', 'flex flex-col gap-3 border-t border-white/10 pt-4');
      const top = el('div', 'flex items-start gap-3');
      const ic = el('span', 'mt-0.5 text-white/50'); ic.innerHTML = icon(k);
      const words = el('div', 'min-w-0 flex-1');
      words.append(el('div', 'text-sm font-semibold', name), el('div', 'text-xs text-white/50', help));
      top.append(ic, words, sw);
      r.appendChild(top);
      if (extra) r.appendChild(extra);
      return r;
    };
    const setCta = (patch) => { draft.cta = { ...draft.cta, ...patch }; persist(); render(); };
    const ctaFields = draft.cta.enabled ? el('div', 'flex flex-col gap-3 pl-8') : null;
    if (ctaFields) {
      ctaFields.append(line('Button label', draft.cta.label, (v) => { draft.cta.label = v; }, { ph: 'Book a call' }), line('Link (https)', draft.cta.url, (v) => { draft.cta.url = v.trim(); }, { ph: 'https://cal.com/you/intro' }));
      // Test two button texts: each viewer sees one at random; the page records which text was clicked.
      const abRow = el('label', 'flex items-center gap-2 text-xs text-white/70');
      const abBox = el('input'); abBox.type = 'checkbox'; abBox.checked = !!draft.cta.abTest; abBox.setAttribute('data-editor-cta-ab', '');
      abBox.addEventListener('change', () => setCta({ abTest: abBox.checked }));
      abRow.append(abBox, el('span', '', 'Test a second button text (each viewer sees one at random)'));
      ctaFields.appendChild(abRow);
      if (draft.cta.abTest) ctaFields.appendChild(line('Second button text', draft.cta.labelB || '', (v) => { draft.cta.labelB = v; }, { ph: 'Get my demo' }));
    }
    const ctaSw = toggle(!!draft.cta.enabled, (on) => setCta({ enabled: on }), { label: 'Call-to-action' });
    ctaSw.setAttribute('data-editor-cta', '');
    const calSw = toggle(!!draft.cta.embed, (on) => setCta({ embed: on, enabled: on ? true : draft.cta.enabled }), { label: 'Calendar embed' });
    calSw.setAttribute('data-editor-calendar', '');
    const liveSw = toggle(!!draft.cta.live, (on) => setCta({ live: on }), { label: 'Talk live' });
    liveSw.setAttribute('data-editor-live', '');
    const hasCaptions = !!draft.captions?.lines?.length;
    const trSw = toggle(hasCaptions && draft.showTranscript !== false, (on) => { draft.showTranscript = on; persist(); render(); }, { label: 'Transcript', disabled: !hasCaptions });
    trSw.setAttribute('data-editor-transcript', '');
    const trNote = hasCaptions ? null : el('p', 'pl-8 text-[11px] italic text-white/40', 'Available once captions are made (the CC tool above).');
    cz.append(
      row('megaphone', 'Call-to-action', 'Give your prospects their next step.', ctaSw, ctaFields),
      row('calendar', 'Calendar embed', 'Show your booking calendar with your video (plain video page).', calSw),
      row('megaphone', 'Talk live', 'Prospects can video-call you from the page while you\u2019re available in Video Outreach (plain video page). Regenerate to apply.', liveSw),
      row('lines', 'Transcript', 'Show a transcript on the page.', trSw, trNote),
    );
    side.append(addBlock, tpl, cz);

    // ---- Right: the video, and the open tool under it.
    const main = el('div', 'flex min-w-0 flex-col items-center gap-4 bg-white/[0.02] p-5 md:p-10 lg:min-h-0 lg:overflow-y-auto [&>*]:shrink-0');
    const stage = el('div', 'grid aspect-video w-full max-w-3xl place-items-center overflow-hidden rounded-2xl bg-white/[0.06]');
    stage.setAttribute('data-editor-video', '');
    const editing = editorTool === 'trim' && has;
    if (!editing && preview) stopPreview();
    if (editing && preview?.host) stage.appendChild(preview.host);
    else if (has) { const v = el('video', 'h-full w-full'); v.src = draft.video.url; v.controls = true; v.playsInline = true; stage.appendChild(v); }
    // While editing, the stage plays the edited video (Remotion Player): every change shows straight away.
    if (editing) refreshPreview(stage);
    else {
      const ph = el('div', 'flex flex-col items-center gap-2 text-white/35');
      ph.innerHTML = '<svg width="56" height="56" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13l10.5-6.5z"/></svg>';
      ph.appendChild(el('span', 'text-sm', 'Record or upload your video'));
      stage.appendChild(ph);
    }
    // The page a prospect opens (header, video, message, button), like Sendspark's editor preview.
    const pc = el('div', 'flex w-full max-w-3xl flex-col items-center gap-5 rounded-3xl border border-white/10 bg-panel-bg px-6 py-8 shadow-[0_24px_60px_-28px_rgba(0,0,0,0.9)]');
    pc.setAttribute('data-editor-page-preview', '');
    const pHead = el('h2', 'text-center text-2xl font-extrabold');
    const pMsg = el('p', 'max-w-xl text-center text-sm text-white/70');
    const pCta = el('span', 'inline-flex rounded-full bg-primary px-7 py-3 text-sm font-extrabold text-black');
    paintPage = () => {
      pHead.textContent = fillTemplate(draft.header, {}, draft.fallbacks) || 'Your header';
      pMsg.textContent = fillTemplate(draft.message, {}, draft.fallbacks);
      pMsg.hidden = !pMsg.textContent;
      pCta.textContent = draft.cta?.label || 'Book a call';
      pCta.hidden = !draft.cta?.enabled;
    };
    paintPage();
    if (draft.page) {
      // A landing page design is chosen: show that page (what each prospect gets), with your video above it.
      main.appendChild(stage);
      const lp = el('div', 'flex w-full max-w-3xl flex-col gap-3');
      lp.setAttribute('data-editor-page-preview', 'design');
      const lpHead = el('div', 'flex items-center justify-between gap-3');
      const lpName = designs.list.find((t) => t.id === draft.page.template)?.name || 'Your landing page';
      lpHead.append(el('div', 'text-sm font-semibold text-white/80', `Landing page: ${lpName}`));
      const lpEdit = button('Edit page', { small: true });
      lpEdit.addEventListener('click', openPageEditor);
      lpHead.appendChild(lpEdit);
      const lpHost = el('div', 'w-full overflow-hidden rounded-3xl border border-white/10 bg-panel-bg');
      lpHost.style.minHeight = '240px';
      pagePreview(lpHost);
      lp.append(lpHead, lpHost);
      main.appendChild(lp);
    } else {
      main.appendChild(pc);
      pc.append(el('div', 'text-sm font-extrabold text-white/80', 'SmartVideo'), pHead, stage, pMsg, pCta);
    }
    if (editing) {
      const ctl = el('div', 'flex items-center gap-2 text-xs text-white/60');
      ctl.setAttribute('data-edit-controls', '');
      const pp = button('▶ / ❚❚ Play', { small: true });
      pp.setAttribute('data-edit-play', '');
      pp.addEventListener('click', () => { const e = preview?.engine; if (!e) return; if (e.isPlaying()) e.pause(); else e.play(); });
      const t = el('span', 'tabular-nums', fmtS(previewTime())); t.setAttribute('data-edit-time', '');
      const stepBtn = (label, aria, dir, attr) => { const b = button(label, { small: true }); b.setAttribute(attr, ''); b.setAttribute('aria-label', aria); b.title = `${aria} (${dir < 0 ? ',' : '.'})`; b.addEventListener('click', () => stepFrame(dir)); return b; };
      const fr = el('span', 'tabular-nums text-white/70', frameReadout(previewTime(), clipFps())); fr.setAttribute('data-edit-frame', ''); fr.setAttribute('aria-live', 'off');
      ctl.append(pp, stepBtn('\u25c0|', 'Previous frame', -1, 'data-edit-prev-frame'), stepBtn('|\u25b6', 'Next frame', 1, 'data-edit-next-frame'), t, fr, el('span', 'text-white/40', '· preview of your edits (personal text shows for your first prospect)'));
      main.appendChild(ctl);
      const fin = finalNotice();
      if (fin) main.appendChild(fin);
    }
    if (has) main.appendChild(el('p', 'text-xs text-white/45', `${fmtTime(draft.video.duration)} · ${draft.video.hasAudio ? 'with sound' : 'no sound'}${draft.kind !== 'same' ? ' · the greeting plays over the first seconds' : ''}`));
    const brand = el('p', 'flex items-center gap-1.5 text-xs text-white/40');
    brand.innerHTML = '<span>Video message by</span><span class="font-extrabold text-white/70">SmartVideo</span>';
    main.appendChild(brand);
    const drawer = el('div', 'w-full max-w-3xl');
    if (editorTool === 'captions' && has) drawer.appendChild(renderCaptionsPanel());
    if (editorTool === 'trim' && has) drawer.appendChild(renderTools());
    if (editorTool === 'script') drawer.appendChild(renderScriptCard());
    if (editorTool === 'checks') drawer.appendChild(renderChecks());
    if (editorTool === 'language') {
      const box = el('div', 'flex flex-wrap items-center gap-3 rounded-xl border border-white/10 p-4');
      box.setAttribute('data-editor-language', '');
      box.appendChild(el('span', 'text-sm font-bold', 'Language'));
      const sel = el('select', 'rounded-lg border border-white/10 bg-white/[0.06] px-3 py-1.5 text-sm text-white');
      import('../lib/outreach/aiWriter.js').then(({ WRITER_LANGUAGES: langs }) => langs.forEach(([n]) => { const o = el('option', '', n); o.value = n; o.selected = n === (draft.language || 'English'); sel.appendChild(o); }));
      sel.addEventListener('change', () => { draft.language = sel.value; persist(); render(); });
      box.append(sel, el('span', 'text-xs text-white/50', 'The greeting is spoken in this language; captions and AI writing use it too.'));
      drawer.appendChild(box);
    }
    if (draft.video && !draft.video.hasAudio) drawer.appendChild(el('p', 'mt-3 text-xs text-amber-300', 'This video has no sound, so it cannot be used as your voice sample. You can still record a separate sample in the next step.'));
    // An open tool goes above the preview, so it is seen at once without scrolling.
    if (drawer.childElementCount) { drawer.classList.add('order-first'); drawer.setAttribute('data-editor-drawer', editorTool); }
    main.appendChild(drawer);
    body.append(side, main);
    // What is missing or in progress, since the page footer sits behind the full-screen editor.
    const errs = stepErrors(draft, 1);
    const stMsg = busy || notice || errs[0] || '';
    const st = el('p', `shrink-0 empty:hidden border-t border-white/10 bg-panel-bg px-5 py-2 text-sm ${busy ? 'text-primary' : notice && !errs.length ? 'text-emerald-300' : 'text-amber-300'}`, stMsg);
    st.setAttribute('data-outreach-busy', ''); st.setAttribute('role', 'status'); st.setAttribute('aria-live', 'polite');
    const compat = compatBanner();
    wrap.append(bar, ...(compat ? [compat] : []), body, st);
    return wrap;
  }

  // A video you already made in any studio (src/lib/landingPages/sourceRegistry.js).
  async function selectMadeVideo() {
    if (!(await gate('Video Outreach'))) return;
    const overlay = el('div', 'fixed inset-0 z-[1000] flex items-center justify-center bg-black/70 p-4');
    overlay.setAttribute('data-editor-videos', '');
    const box = el('div', 'flex max-h-[85vh] w-full max-w-4xl flex-col gap-4 overflow-hidden rounded-2xl border border-white/10 bg-[#0b0c10] p-5 text-white');
    const head = el('div', 'flex items-center justify-between');
    const x = el('button', 'px-2 text-xl text-white/60 hover:text-white', '×'); x.type = 'button'; x.setAttribute('aria-label', 'Close');
    head.append(el('h2', 'text-lg font-extrabold', 'Select a video you made'), x);
    const grid = el('div', 'grid gap-3 overflow-y-auto sm:grid-cols-2 lg:grid-cols-3');
    grid.appendChild(el('p', 'text-sm text-white/50', 'Loading your videos…'));
    box.append(head, grid);
    overlay.appendChild(box);
    const close = () => overlay.remove();
    x.addEventListener('click', close);
    overlay.addEventListener('mousedown', (e) => { if (e.target === overlay) close(); });
    document.body.appendChild(overlay);
    try {
      const { loadVideoSources } = await import('../lib/landingPages/sourceRegistry.js');
      const list = (await loadVideoSources()).filter((v) => /^https:\/\//i.test(v.url));
      grid.replaceChildren();
      if (!list.length) grid.appendChild(el('p', 'text-sm text-white/50', 'No videos found yet. Record or upload one instead.'));
      list.slice(0, 60).forEach((v) => {
        const t = el('button', 'flex flex-col overflow-hidden rounded-xl border border-white/10 text-left hover:border-primary/40');
        t.type = 'button';
        const media = el('div', 'aspect-video bg-black');
        if (v.posterUrl) { const i = el('img', 'h-full w-full object-cover'); i.src = v.posterUrl; i.alt = ''; media.appendChild(i); } else { const m = el('video', 'h-full w-full object-cover'); m.src = `${v.url}#t=0.5`; m.muted = true; m.preload = 'metadata'; media.appendChild(m); }
        t.append(media, el('div', 'truncate p-2 text-xs font-bold', v.title));
        t.addEventListener('click', async () => {
          close();
          // Its real length (the video's own metadata) when the library does not know it.
          const seconds = v.duration || await new Promise((res) => { const m = document.createElement('video'); m.preload = 'metadata'; m.onloadedmetadata = () => res(Number.isFinite(m.duration) ? m.duration : 0); m.onerror = () => res(0); m.src = v.url; setTimeout(() => res(0), 8000); });
          draft.video = { url: v.url, duration: seconds || 0, hasAudio: true, type: 'upload' };
          draft.campaign = null; persist(); render();
        });
        grid.appendChild(t);
      });
    } catch (err) { grid.replaceChildren(el('p', 'text-sm text-amber-300', err?.message || 'Could not load your videos.')); }
  }

  // ---- Step 2: Voice -----------------------------------------------------
  async function voiceSampleFrom(blob) {
    if (!(await gate('voice cloning'))) return false;
    if (!draft.voice.consentChecked) { notice = 'Tick “this is my own voice” first.'; render(); return false; }
    notice = '';
    try {
      setBusy('Preparing your voice sample…');
      const { extractVoiceSample } = await import('../lib/outreach/voiceSample.js');
      const { file } = await extractVoiceSample(blob);
      setBusy('Uploading your voice sample…');
      const audioUrl = await uploadWithRetry(file);
      setBusy('Cloning your voice (this can take a minute)…');
      const { cloneVoice } = await import('../lib/editor/agent/audioGen.js');
      const voiceId = draft.voice.cloneVoiceId || `voice_${Date.now().toString(36)}`;
      await cloneVoice({ audioUrl, voiceId });
      draft.voice = { ...draft.voice, mode: 'clone', cloneVoiceId: voiceId, consent: { at: new Date().toISOString(), userId: userId() }, fallbackUrl: '', fallbackDuration: 0 };
      persist();
      busy = '';
      notice = 'Voice cloned. Now generate the greeting.';
      render();
      return true;
    } catch (err) { fail(err); return false; }
  }

  async function speak(text, contactId) {
    if (draft.voice.mode === 'local') {
      const m = await import('../lib/outreach/localVoiceover.js');
      const r = await m.speakLocal({ text: m.spokenText(text, m.respellingsFor(draft, contactId)), voice: draft.voice.localVoice, speed: draft.voice.speed }, { signal: abort?.signal });
      return URL.createObjectURL(r.blob);
    }
    const { generateAudio } = await import('../lib/editor/agent/audioGen.js');
    return generateAudio('tts', speakRequest(draft, text));
  }

  async function generateGreeting() {
    if (!(await gate('AI greetings'))) return;
    notice = '';
    try {
      setBusy('Generating the greeting…');
      const { persistAudio, probeDuration } = await import('../lib/editor/agent/audioGen.js');
      const line = fillTemplate(draft.greeting, {}, draft.fallbacks);
      const remote = await speak(line);
      const url = await persistAudio(remote, { upload: uploadToStorage, name: 'greeting' });
      draft.voice = { ...draft.voice, fallbackUrl: url, fallbackDuration: (await probeDuration(url)) || 2 };
      persist();
      busy = '';
      render();
    } catch (err) { fail(err); }
  }

  function renderVoice() {
    if (draft.kind === 'same') {
      // Same audio (Create Dynamic Videos): no AI voice; prospects are personalized by their website and page.
      const box = card('Same audio for everyone', 'Everyone hears your recording as it is, without an AI voice. Each prospect still gets their website behind you, their own landing page and link.');
      box.setAttribute('data-outreach-same-audio', '');
      const row = el('div', 'flex flex-wrap gap-2');
      for (const k of DYNAMIC_KINDS.filter((x) => x.id !== 'same')) {
        const b = button(`Use ${k.title.toLowerCase()} instead`, { small: true });
        b.addEventListener('click', () => { draft.kind = k.id; draft.greeting = k.greeting; draft.voice = { ...draft.voice, fallbackUrl: '', fallbackDuration: 0 }; persist(); render(); });
        row.appendChild(b);
      }
      box.appendChild(row);
      return box;
    }
    // The dynamic-video editor (Sendspark's Script / Voice / Background, with a live preview per prospect).
    const page = el('div', 'flex flex-col gap-5');
    page.setAttribute('data-outreach-dynamic-editor', '');
    // Header: where you are, Preview and Generate Videos.
    const head = el('div', 'flex flex-wrap items-center gap-3');
    const crumbs = el('div', 'mr-auto flex min-w-0 items-center gap-2 text-sm');
    crumbs.append(el('span', 'text-white/45', 'Dynamic Videos'), el('span', 'text-white/30', '/'), el('span', 'truncate font-bold text-white', draft.name || 'Untitled dynamic video'));
    const prev = button('Preview', { small: true });
    prev.setAttribute('data-editor-preview-page', '');
    prev.title = draft.campaign ? 'Open this prospect\u2019s page' : 'Generate first: each prospect\u2019s page is made then';
    prev.addEventListener('click', () => {
      const c = previewContact();
      const l = draft.campaign?.links?.find((x) => x.contactId === c?.id) || draft.campaign?.links?.[0];
      if (l) window.open(linkOf(l), '_blank', 'noopener'); else { notice = 'Generate first: each prospect\u2019s page is made then.'; render(); }
    });
    const genBtn = button('Generate Videos', { primary: true, small: true });
    genBtn.setAttribute('data-editor-generate', '');
    genBtn.disabled = !!busy;
    genBtn.addEventListener('click', goGenerate);
    head.append(crumbs, prev, genBtn);

    const grid = el('div', 'grid gap-5 lg:grid-cols-[minmax(0,440px)_minmax(0,1fr)]');
    const left = el('div', 'flex min-w-0 flex-col gap-4');
    const sectionCard = (title, attr) => {
      const c = el('div', 'flex flex-col gap-3 rounded-3xl border border-white/10 bg-white/[0.02] p-6');
      c.setAttribute(attr, '');
      c.appendChild(el('div', 'text-lg font-semibold text-white', title));
      return c;
    };

    // SCRIPT: what each prospect hears, with the variables shown as chips.
    const script = sectionCard('Script', 'data-editor-script');
    const shown = el('p', 'text-[15px] leading-relaxed text-white/90');
    shown.setAttribute('data-editor-script-text', '');
    String(draft.greeting || '').split(/(\{\{\s*\w+\s*\}\})/).forEach((part) => {
      if (/^\{\{\s*\w+\s*\}\}$/.test(part)) shown.appendChild(el('span', 'mx-0.5 rounded-md bg-primary/15 px-1.5 py-0.5 text-sm font-bold text-primary', part.replace(/\{\{\s*(\w+)\s*\}\}/, '{$1}')));
      else if (part) shown.appendChild(document.createTextNode(part));
    });
    const g = textInput(draft.greeting, 'Hi {{firstname}}!');
    g.setAttribute('data-editor-greeting', '');
    g.addEventListener('change', () => { draft.greeting = g.value; draft.voice.fallbackUrl = ''; persist(); render(); });
    const fb = el('div', 'flex flex-wrap items-center gap-2');
    fb.appendChild(el('span', 'text-xs text-white/50', 'No first name? Say'));
    for (const word of FIRST_NAME_FALLBACKS) {
      const b = button(word, { selected: draft.fallbacks.firstname === word, small: true });
      b.addEventListener('click', () => { draft.fallbacks.firstname = word; draft.voice.fallbackUrl = ''; persist(); render(); });
      fb.appendChild(b);
    }
    script.append(shown, g, variableChips(g, { onInsert: () => g.dispatchEvent(new Event('change')), only: ['{{firstname}}', '{{company}}', '{{jobtitle}}'] }), el('p', 'text-[11px] text-white/45', 'Spoken at the start of your video, up to 70 characters. Use more than one variable if you like.'), fb);

    // VOICE: whose voice, ready or not, lip sync, language, and a preview.
    const voice = sectionCard('Voice', 'data-editor-voice');
    const modes = el('div', 'flex gap-2');
    for (const [mode, label] of [['clone', 'My cloned voice'], ['stock', 'Stock voice'], ['local', 'Free local voice']]) {
      const b = button(label, { selected: draft.voice.mode === mode, small: true });
      b.setAttribute('data-voice-mode', mode);
      b.addEventListener('click', () => { draft.voice = { ...draft.voice, mode, fallbackUrl: '', fallbackDuration: 0 }; persist(); render(); });
      modes.appendChild(b);
    }
    const cloneReady = !!(draft.voice.cloneVoiceId && draft.voice.consent);
    const ready = draft.voice.mode === 'stock' || draft.voice.mode === 'local' || cloneReady;
    const who = draft.voice.mode === 'local' ? 'Free local voice (on this computer)' : draft.voice.mode === 'clone' ? `${(draft.sender?.name || 'Your').split(' ')[0]}${draft.sender?.name ? '\u2019s' : ''} cloned voice` : `${draft.voice.stockVoice.replace(/_/g, ' ')} (stock voice)`;
    const vrow = el('div', 'flex items-center gap-2.5 text-[15px]');
    vrow.setAttribute('data-voice-status', ready ? 'ready' : 'needs-sample');
    vrow.append(el('span', `h-2.5 w-2.5 rounded-full ${ready ? 'bg-emerald-400' : 'bg-amber-400'}`), el('span', 'flex-1', who), el('span', 'text-xs text-white/45', ready ? 'Ready' : 'Needs a voice sample'));
    voice.append(modes, vrow);
    if (draft.voice.mode === 'clone' && !cloneReady) {
      const consent = el('label', 'flex items-start gap-3 rounded-xl border border-primary/30 bg-primary/5 p-3 text-sm');
      const box = el('input', 'mt-0.5'); box.type = 'checkbox'; box.checked = !!draft.voice.consentChecked;
      box.addEventListener('change', () => { draft.voice.consentChecked = box.checked; persist(); });
      const text = el('span', 'text-white/80');
      text.innerHTML = '<b class="text-white">This is my own voice.</b> I am the person speaking in the sample and I agree to it being cloned for my own outreach. Pages using it are labelled “AI-personalized voice”.';
      consent.append(box, text);
      const sampleActions = el('div', 'flex flex-wrap gap-2');
      const fromRec = button('Clone from my recording', { primary: true, small: true });
      fromRec.disabled = !recordingBlob || draft.video?.hasAudio === false;
      fromRec.title = recordingBlob ? '' : 'Record or upload in step 1 during this visit, or record a separate sample.';
      fromRec.addEventListener('click', () => voiceSampleFrom(recordingBlob));
      const sample = button('Record a voice sample', { small: true });
      sample.addEventListener('click', () => (draft.voice.consentChecked ? openRecorder('audio') : (notice = 'Tick “this is my own voice” first.', render())));
      sampleActions.append(fromRec, sample);
      voice.append(consent, sampleActions, el('p', 'text-[11px] text-white/45', 'Uses 10–60 seconds of your speech. Cloning and speech run on your own MuAPI key (Settings → API keys).'));
    }
    if (draft.voice.mode === 'stock') {
      const sel = el('select', 'w-full rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2.5 text-sm text-white');
      for (const v of STOCK_VOICES) { const o = el('option', 'bg-neutral-900', v.replace(/_/g, ' ')); o.value = v; o.selected = draft.voice.stockVoice === v; sel.appendChild(o); }
      sel.addEventListener('change', () => { draft.voice = { ...draft.voice, stockVoice: sel.value, fallbackUrl: '', fallbackDuration: 0 }; persist(); render(); });
      voice.appendChild(sel);
    }
    // The recording's opening pause is measured once for EVERY voice source (the name-clip slot replaces the recording's first seconds whatever voice speaks the greeting).
    if (openingPause === undefined && draft.video?.url && !draft.video.url.startsWith('blob:')) {
      openingPause = null;
      Promise.all([import('../lib/editor/ml/localAI.js'), import('../lib/outreach/lipsync.js')])
        .then(async ([{ detectSilences }, { speechStart }]) => { openingPause = speechStart(await detectSilences(draft.video.url, { toSec: 8, minSec: 0.2 })); render(); })
        .catch(() => { openingPause = null; }); // unknown (no audio, or not readable): no warning, and not scanned again on every render
    }
    if (draft.voice.mode === 'local') {
      voice.appendChild(localVoicePanel.render());
    }
    const lipRow = el('div', 'flex items-center gap-3 text-[15px]');
    const lipSw = toggle(!!draft.voice.lipsync, (on) => { draft.voice = { ...draft.voice, lipsync: on }; persist(); render(); }, { label: 'Lip sync' });
    lipSw.setAttribute('data-editor-lipsync', '');
    lipRow.append(el('span', 'flex-1', 'Lip sync'), lipSw);
    voice.appendChild(lipRow);
    if (draft.voice.lipsync) voice.appendChild(el('p', 'text-[11px] text-white/45', 'Your mouth says each prospect\u2019s name: one paid MuAPI lip-sync request per different greeting (about $0.05). Leave a pause at the start of your recording.'));
    voice.appendChild(greetingCoverPanel.render()); // VO-09 A: name card and greeting cover (no lip-sync)
    voice.appendChild(nameClipPanel.render()); // VO-09 B: record the name yourself
    const langRow = el('div', 'flex flex-wrap items-center gap-2 text-[15px]');
    langRow.appendChild(el('span', 'flex-1', 'Language'));
    const lang = el('select', 'rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1.5 text-sm text-white');
    lang.setAttribute('data-outreach-language', '');
    for (const [l] of WRITER_LANGUAGES) { const o = el('option', 'bg-neutral-900', l === 'English' ? 'English (source)' : l); o.value = l; o.selected = (draft.language || 'English') === l; lang.appendChild(o); }
    lang.addEventListener('change', () => { draft.language = lang.value; draft.voice = { ...draft.voice, fallbackUrl: '', fallbackDuration: 0 }; draft.campaign = null; persist(); render(); });
    langRow.appendChild(lang);
    voice.appendChild(langRow);
    if ((draft.language || 'English') !== 'English') {
      const tr = button('Translate greeting, page and email', { small: true });
      tr.setAttribute('data-outreach-translate', '');
      tr.disabled = !!busy;
      tr.addEventListener('click', translateCampaign);
      voice.append(tr, el('p', 'text-[11px] text-white/45', 'The greeting is spoken in this language. Your recording stays as you recorded it.'));
    }
    // AI voice preview for the prospect being previewed, and the greeting itself (needed before generating).
    const pv = el('div', 'flex flex-wrap items-center gap-2 rounded-xl border border-white/10 px-3 py-2.5 text-sm');
    pv.setAttribute('data-editor-voice-preview', '');
    const pc = previewContact();
    const line = fillTemplate(draft.greeting, contactValues(pc || {}), draft.fallbacks);
    pv.appendChild(el('span', 'flex-1 min-w-0 truncate', `AI voice preview: “${line}”`));
    const tryAudio = el('audio', 'hidden');
    const play = button('▶ Play', { small: true });
    play.setAttribute('data-editor-voice-play', '');
    play.addEventListener('click', async () => {
      try {
        play.disabled = true; play.textContent = 'Making…';
        tryAudio.src = await speak(line, pc?.id);
        await tryAudio.play().catch(() => {});
      } catch (err) { notice = err.message; render(); return; } finally { play.disabled = false; play.textContent = '▶ Play'; }
    });
    const dislike = el('button', 'text-xs font-semibold text-white/50 hover:text-primary', 'Don\u2019t like it?');
    dislike.type = 'button';
    dislike.addEventListener('click', () => { draft.voice = { ...draft.voice, mode: draft.voice.mode === 'clone' ? 'stock' : 'clone', fallbackUrl: '', fallbackDuration: 0 }; persist(); render(); });
    pv.append(dislike, play, tryAudio);
    voice.append(pv, el('p', 'text-[11px] text-white/45', draft.voice.mode === 'local' ? 'Previews are free: they are made on this computer.' : 'Each preview is one small paid speech request.'));
    const gen = button(draft.voice.fallbackUrl ? 'Regenerate the fallback greeting' : 'Make the fallback greeting', { primary: !draft.voice.fallbackUrl, small: true });
    gen.setAttribute('data-editor-make-greeting', '');
    gen.addEventListener('click', generateGreeting);
    voice.appendChild(gen);
    if (draft.voice.fallbackUrl) {
      const a = el('audio', 'w-full'); a.controls = true; a.src = draft.voice.fallbackUrl;
      voice.append(el('p', 'text-xs text-secondary', `For anyone without a name: “${fillTemplate(draft.greeting, {}, draft.fallbacks)}”`), a);
    }

    left.append(script, voice, renderBackgroundCard());
    grid.append(left, renderLivePreview());
    page.append(head, grid);
    return page;
  }

  // ---- Live preview of one prospect's video (AI intro step) ------------------------------
  let previewContactId = null;
  const previewContact = () => draft.contacts.find((c) => c.id === previewContactId) || draft.contacts[0] || null;
  const initialsOf = (name) => { const p = String(name || '').trim().split(/\s+/).filter(Boolean); return ((p[0]?.[0] || '') + (p.length > 1 ? p[p.length - 1][0] : '')).toUpperCase() || '?'; };
  const AVATAR_COLORS = ['#6366f1', '#f97316', '#eab308', '#10b981', '#ec4899', '#06b6d4', '#8b5cf6', '#ef4444'];
  const avatarColor = (s) => AVATAR_COLORS[[...String(s || '')].reduce((n, ch) => (n * 31 + ch.charCodeAt(0)) >>> 0, 7) % AVATAR_COLORS.length];
  function avatar(name, size = 'h-9 w-9 text-xs') {
    const a = el('span', `grid ${size} shrink-0 place-items-center rounded-full font-extrabold text-white`, initialsOf(name));
    a.style.background = avatarColor(name);
    return a;
  }

  // Where the camera bubble sits in a 16:9 box, as CSS (the same places the published player uses).
  function bubbleCss() {
    const b = bubbleOf(draft);
    if (b.mode === 'spotlight') return { width: '40%', left: '30%', bottom: '5.4%' };
    const h = b.corner.startsWith('top') ? { top: '5.4%' } : { bottom: '5.4%' };
    const w = b.corner.endsWith('left') ? { left: '3%' } : { right: '3%' };
    return { width: '26%', ...h, ...w };
  }

  function renderLivePreview() {
    // Stays in view while you scroll the cards (bubble, scrolling and cursor changes show straight away).
    const wrap = el('div', 'flex min-w-0 flex-col gap-3 self-start lg:sticky lg:top-2');
    wrap.setAttribute('data-editor-live-preview', '');
    const c = previewContact();
    const values = contactValues(c || {});
    const frame = el('div', 'overflow-hidden rounded-2xl border border-white/10 bg-[#0f1115]');
    // A browser bar with their company, like their own site.
    const bar = el('div', 'flex items-center gap-3 border-b border-white/10 bg-white/[0.04] px-4 py-2.5');
    bar.append(el('span', 'h-6 w-6 rounded-md bg-white/80'), el('span', 'truncate text-sm font-bold', c?.company || draft.fallbacks.company || 'Their company'), el('span', 'ml-auto truncate text-xs text-white/40', c?.website ? String(c.website).replace(/^https?:\/\//, '') : ''));
    const media = el('div', 'relative aspect-video w-full overflow-hidden bg-black');
    media.setAttribute('data-editor-preview-media', '');
    const camVideo = () => { const v = el('video', 'h-full w-full object-cover'); v.src = draft.video?.url || ''; v.muted = true; v.loop = true; v.autoplay = true; v.playsInline = true; return v; };
    if (usesBackground(draft)) {
      const shot = (c && backgroundShotFor(draft, c)) || fallbackShotFor(draft);
      const bgEl = el('div', 'absolute inset-0');
      bgEl.setAttribute('data-preview-background', shot ? 'image' : 'placeholder');
      if (shot) {
        Object.assign(bgEl.style, { backgroundImage: `url(${JSON.stringify(shot)})`, backgroundSize: 'cover', backgroundPosition: 'top center' });
        // Scroll the page (and back up), like the finished video.
        if (draft.background.mode === 'website' && draft.background.scroll !== false) bgEl.animate([{ backgroundPosition: 'center 0%' }, { backgroundPosition: 'center 100%' }, ...(draft.background.scrollBack ? [{ backgroundPosition: 'center 0%' }] : [])], { duration: 12000, iterations: Infinity, easing: 'linear' });
      } else {
        bgEl.className = 'absolute inset-0 flex flex-col gap-3 bg-gradient-to-br from-slate-100 to-slate-200 p-[6%]';
        bgEl.append(el('div', 'h-[7%] w-2/5 rounded bg-slate-300'), el('div', 'h-[6%] w-1/3 rounded bg-slate-300'), el('div', 'mt-2 h-[3%] w-1/2 rounded bg-slate-300/80'), el('div', 'h-[3%] w-2/5 rounded bg-slate-300/80'));
        bgEl.appendChild(el('div', 'absolute right-[4%] top-[6%] max-w-[45%] text-right text-[11px] text-slate-500', draft.background.mode === 'website' ? 'Their website appears here (captured when you generate)' : 'Their picture appears here (made when you generate)'));
      }
      const bubble = el('div', 'absolute aspect-square overflow-hidden rounded-full border-[3px] border-white shadow-2xl');
      bubble.setAttribute('data-preview-bubble', bubbleOf(draft).mode === 'spotlight' ? 'spotlight' : bubbleOf(draft).corner);
      Object.assign(bubble.style, bubbleCss());
      if (draft.video?.url) bubble.appendChild(camVideo()); else bubble.classList.add('bg-slate-700');
      media.append(bgEl, bubble);
    } else if (draft.video?.url) media.appendChild(camVideo());
    else media.appendChild(el('div', 'grid h-full place-items-center text-sm text-white/40', 'Record your video first'));
    // What they hear, as a caption bubble.
    if (draft.kind !== 'same') {
      const cap = el('div', 'absolute left-[4%] top-[6%] flex max-w-[60%] items-center gap-2.5 rounded-xl bg-[#14161c]/90 px-3.5 py-2.5 text-[13px] text-white shadow-xl');
      cap.setAttribute('data-preview-caption', '');
      const playDot = el('span', 'grid h-7 w-7 shrink-0 place-items-center rounded-full bg-primary text-xs text-black', '▶');
      cap.append(playDot, el('span', '', `“${fillTemplate(draft.greeting, values, draft.fallbacks)}”`));
      media.appendChild(cap);
    }
    frame.append(bar, media);
    wrap.appendChild(frame);
    wrap.appendChild(finalNotice() || el('span'));
    // Prospect switcher.
    const list = draft.contacts.slice(0, 6);
    const chips = el('div', 'grid gap-2 sm:grid-cols-3');
    chips.setAttribute('data-editor-prospects', '');
    if (!list.length) chips.appendChild(el('p', 'text-xs text-white/45 sm:col-span-3', `No prospects yet: the preview uses your fallbacks (“${draft.fallbacks.firstname}”, “${draft.fallbacks.company}”). Add prospects in step 4.`));
    list.forEach((p) => {
      const on = p.id === c?.id;
      const chip = el('button', `flex min-w-0 items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left transition-colors ${on ? 'border-primary/40 bg-primary/[0.08]' : 'border-white/10 hover:border-white/25'}`);
      chip.type = 'button';
      chip.setAttribute('data-preview-prospect', p.id);
      if (on) chip.setAttribute('aria-pressed', 'true');
      const name = [p.firstName, p.lastName].filter(Boolean).join(' ') || p.email || 'Prospect';
      const words = el('div', 'min-w-0 flex-1');
      words.append(el('div', 'truncate text-sm font-bold', name), el('div', 'truncate text-xs text-white/50', p.company || ''));
      chip.append(avatar(name), words, ...(on ? [el('span', 'text-[11px] font-bold text-primary', 'Previewing')] : []));
      chip.addEventListener('click', () => { previewContactId = p.id; render(); });
      chips.appendChild(chip);
    });
    wrap.appendChild(chips);
    return wrap;
  }

  // Generate Videos (editor header): straight to Generate & share when everything is set, else to what is missing.
  function goGenerate() {
    for (let s2 = 1; s2 <= SETUP_STEPS; s2 += 1) {
      const errs = stepErrors(draft, s2);
      if (errs.length) { goStep(s2, errs[0]); return; }
    }
    goStep(SETUP_STEPS + 1, '');
  }

  // Error handling (Sendspark's settings wheel): a prospect without a working website gets the fallback, or stops Generate.
  function renderErrorHandling() {
    const box = el('div', 'flex flex-col gap-1.5');
    box.setAttribute('data-bg-on-missing', '');
    box.appendChild(el('div', 'text-xs font-semibold text-white/70', 'Error handling'));
    MISSING_MODES.forEach(([k, label]) => {
      const row = el('label', 'flex items-center gap-2 text-sm text-white/80');
      const r = el('input'); r.type = 'radio'; r.name = 'outreach-on-missing'; r.value = k; r.checked = onMissingOf(draft) === k;
      r.setAttribute('data-on-missing', k);
      r.addEventListener('change', () => { draft.background = { ...draft.background, onMissing: k }; persist(); render(); });
      row.append(r, el('span', '', label));
      box.appendChild(row);
    });
    box.appendChild(el('p', 'text-[11px] text-white/45', 'When a prospect has no website, or theirs can\u2019t be loaded.'));
    return box;
  }

  function renderBackgroundCard() {
    // Background: the recording as it is, or each contact's own website behind a round camera bubble.
    const bg = el('div', 'flex flex-col gap-3 rounded-2xl border border-white/10 bg-white/[0.02] p-5');
    bg.setAttribute('data-outreach-background-card', '');
    bg.appendChild(el('div', 'text-lg font-semibold text-white', 'Background'));
    const bgModes = el('div', 'flex flex-wrap gap-2');
    for (const [mode, label] of [['website', 'Website'], ['profile', 'Profile card'], ['map', 'Maps'], ['image', 'Image'], ['recording', 'None']]) {
      const b = button(label, { selected: draft.background.mode === mode, small: true });
      b.setAttribute('data-bg-mode', mode);
      b.addEventListener('click', () => { draft.background = { ...draft.background, mode }; draft.campaign = null; persist(); render(); });
      bgModes.appendChild(b);
    }
    bg.appendChild(bgModes);
    if (draft.background.mode === 'website') {
      bg.appendChild(el('p', 'text-xs text-secondary', 'Your camera appears in a round bubble over a screenshot of each contact\u2019s website or social page (the Website or social page column). Screenshots are taken when you generate the campaign. Record in Camera mode for this.'));
      const social = el('p', 'text-[11px] text-white/45', 'Social pages: YouTube channels and TikTok profiles work. Facebook, Instagram and X usually show a login page to visitors, so those prospects get the error below. LinkedIn isn\u2019t captured: use Profile card.');
      social.setAttribute('data-bg-social-note', '');
      bg.appendChild(social);
      const fallback = textInput(draft.background.fallbackSite, 'yourcompany.com');
      fallback.addEventListener('input', () => { draft.background = { ...draft.background, fallbackSite: fallback.value.trim() }; draft.campaign = null; persist(); });
      fallback.addEventListener('change', () => render());
      bg.appendChild(field('Fallback URL', fallback, 'Shown for contacts without a website, or whose site could not be captured.'));
      bg.appendChild(renderErrorHandling());
    }
    if (draft.background.mode === 'profile') {
      const p = el('p', 'text-xs text-secondary', 'Your camera appears in a round bubble over a card with each contact\u2019s name, job title, company, their logo (or initials) and their LinkedIn address, from your prospect list. Cards are drawn when you generate the campaign. (LinkedIn pages themselves can\u2019t be captured: they need a login.)');
      p.setAttribute('data-bg-profile-note', '');
      bg.appendChild(p);
      // Named looks for the card: changing it makes new cards (the old ones stay stored for the old look).
      const looks = el('div', 'flex flex-wrap gap-2'); looks.setAttribute('data-bg-card-themes', '');
      Object.entries(CARD_THEMES).forEach(([id, t]) => {
        const b = el('button', `rounded-full border px-3 py-1.5 text-xs font-bold ${cardTheme(draft) === id ? 'border-primary bg-primary/10 text-primary' : 'border-white/10 text-white/70'}`, t.label);
        b.type = 'button'; b.setAttribute('data-bg-card-theme', id); b.setAttribute('aria-pressed', String(cardTheme(draft) === id));
        b.addEventListener('click', () => { draft.background = { ...draft.background, cardTheme: id }; draft.campaign = null; persist(); render(); });
        looks.appendChild(b);
      });
      bg.appendChild(field('Card look', looks));
    }
    if (draft.background.mode === 'image' || draft.background.mode === 'map') {
      bg.appendChild(el('p', 'text-xs text-secondary', draft.background.mode === 'image'
        ? 'Your camera appears in a round bubble over an image: each contact\u2019s own (the Background image column, an https link) or the one below for everyone else.'
        : 'Your camera appears in a round bubble over a map of each contact\u2019s address (the Address column). Maps are made when you generate the campaign; addresses are looked up on OpenStreetMap.'));
      const img = el('div', 'flex flex-wrap items-center gap-3');
      if (draft.background.image) { const th = el('img', 'h-14 w-24 rounded-lg object-cover border border-white/10'); th.src = draft.background.image; img.appendChild(th); }
      const f = el('input'); f.type = 'file'; f.accept = 'image/*'; f.hidden = true;
      f.addEventListener('change', async () => {
        const file = f.files?.[0]; f.value = '';
        if (!file) return;
        try {
          setBusy('Uploading the image…');
          const url = await uploadWithRetry(file);
          draft.background = { ...draft.background, image: url }; draft.campaign = null; persist(); busy = ''; render();
        } catch (err) { fail(err); }
      });
      const up = button(draft.background.image ? 'Change image' : 'Upload image', { small: true });
      up.setAttribute('data-bg-image', '');
      up.addEventListener('click', () => f.click());
      img.append(up, f);
      bg.appendChild(field(draft.background.mode === 'image' ? 'Background image (and fallback)' : 'Fallback image', img, draft.background.mode === 'image' ? 'For contacts without their own background image.' : 'For contacts without an address, or whose address could not be found.'));
    }
    if (usesBackground(draft)) {
      // Where your camera sits over their background.
      const b = bubbleOf(draft);
      const setBubble = (patch) => { draft.background = { ...draft.background, bubble: { ...b, ...patch } }; draft.campaign = null; persist(); render(); };
      const bubbleRow = el('div', 'flex flex-wrap items-center gap-2 text-sm');
      bubbleRow.setAttribute('data-bg-bubble', '');
      bubbleRow.appendChild(el('span', 'mr-2 font-semibold', 'Camera bubble'));
      const spot = button('Spotlight', { selected: b.mode === 'spotlight', small: true });
      spot.setAttribute('data-bubble-mode', 'spotlight');
      spot.title = 'A bigger bubble at the bottom centre: you are the focus';
      spot.addEventListener('click', () => setBubble({ mode: 'spotlight' }));
      const fixed = button('Fixed', { selected: b.mode === 'fixed', small: true });
      fixed.setAttribute('data-bubble-mode', 'fixed');
      fixed.addEventListener('click', () => setBubble({ mode: 'fixed' }));
      const corner = el('select', 'rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1.5 text-sm text-white disabled:opacity-40');
      corner.setAttribute('data-bubble-corner', ''); corner.setAttribute('aria-label', 'Bubble corner');
      corner.disabled = b.mode !== 'fixed';
      for (const [k, label] of BUBBLE_CORNERS) { const o = el('option', 'bg-neutral-900', label); o.value = k; o.selected = b.corner === k; corner.appendChild(o); }
      corner.addEventListener('change', () => setBubble({ mode: 'fixed', corner: corner.value }));
      bubbleRow.append(spot, fixed, corner);
      bg.appendChild(bubbleRow);
    }
    if (draft.background.mode === 'website') {
      const set = (patch) => { draft.background = { ...draft.background, ...patch }; draft.campaign = null; persist(); render(); };
      const line = (label, attr, on, onChange, extra = null) => {
        const r = el('div', 'flex items-center gap-3 text-sm');
        const sw = toggle(on, onChange, { label });
        sw.setAttribute(attr, '');
        r.append(el('span', 'flex-1 font-semibold', label), ...(extra ? [extra] : []), sw);
        return r;
      };
      const back = el('label', 'flex items-center gap-1.5 text-xs text-white/70');
      const backBox = el('input'); backBox.type = 'checkbox'; backBox.checked = !!draft.background.scrollBack; backBox.disabled = draft.background.scroll === false;
      backBox.setAttribute('data-bg-scroll-back', '');
      backBox.addEventListener('change', () => set({ scrollBack: backBox.checked }));
      back.append(backBox, el('span', '', 'Scroll back up'));
      bg.append(
        line('Scroll the page', 'data-bg-scroll', draft.background.scroll !== false, (on) => set({ scroll: on }), back),
        line('Mouse cursor', 'data-bg-cursor', draft.background.cursor !== false, (on) => set({ cursor: on })),
      );
    }
    return bg;
  }

  // ---- Step 3: Customize -------------------------------------------------
  function renderCustomize() {
    const grid = el('div', 'grid gap-5 lg:grid-cols-[1fr_440px]');
    const main = card('Your prospect page', 'Each prospect gets their own page with their video. Use {{firstname}} and {{company}}; fallbacks fill in when a value is missing.');
    main.style.minWidth = '0'; // long page names truncate instead of widening the column
    // Which page prospects land on (like Sendspark, it belongs to this video): the plain video page, or one of
    // your landing page designs, edited here with your recording in it.
    main.appendChild(field('Landing page', pagePicker(),
      'Your page belongs to this video. Choose one of your landing pages, then Edit page to change its words, pictures and sections. Each prospect sees it with their own personal video, and changes reach every link.'));
    const header = textInput(draft.header);
    const message = el('textarea', 'w-full min-h-[90px] rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2.5 text-sm text-white outline-none focus:border-primary/60');
    message.value = draft.message;
    const company = textInput(draft.fallbacks.company, 'your company');
    const ctaOn = el('input'); ctaOn.type = 'checkbox'; ctaOn.checked = !!draft.cta.enabled;
    const ctaLabel = textInput(draft.cta.label, 'Schedule a demo');
    const ctaUrl = textInput(draft.cta.url, 'https://cal.com/you/intro');
    const abOn = el('input'); abOn.type = 'checkbox'; abOn.checked = !!draft.cta.abTest; abOn.setAttribute('data-outreach-cta-ab', '');
    const ctaLabelB = textInput(draft.cta.labelB || '', 'Get my demo'); ctaLabelB.setAttribute('data-outreach-cta-label-b', ''); ctaLabelB.hidden = !draft.cta.abTest;
    const calOn = el('input'); calOn.type = 'checkbox'; calOn.checked = !!draft.cta.embed; calOn.setAttribute('data-outreach-calendar', '');
    const liveOn = el('input'); liveOn.type = 'checkbox'; liveOn.checked = !!draft.cta.live; liveOn.setAttribute('data-outreach-live', '');
    const sync = () => {
      draft.header = header.value; draft.message = message.value; draft.fallbacks.company = company.value;
      draft.cta = { ...draft.cta, enabled: ctaOn.checked, label: ctaLabel.value, url: ctaUrl.value.trim(), embed: calOn.checked, live: liveOn.checked, abTest: abOn.checked, labelB: ctaLabelB.value };
      ctaLabelB.hidden = !abOn.checked;
      persist(); updatePreview();
    };
    [header, message, company, ctaLabel, ctaUrl, ctaLabelB].forEach((i) => i.addEventListener('input', sync));
    abOn.addEventListener('change', sync);
    ctaOn.addEventListener('change', sync);
    calOn.addEventListener('change', sync);
    liveOn.addEventListener('change', sync);
    const abRow = el('label', 'flex items-center gap-3 text-sm'); abRow.append(abOn, el('span', '', 'Test a second button text: each viewer sees one at random, and the page records which text was clicked'));
    const ctaRow = el('label', 'flex items-center gap-3 text-sm font-bold'); ctaRow.append(ctaOn, el('span', '', 'Call-to-action button'));
    const calRow = el('label', 'flex items-center gap-3 text-sm'); calRow.append(calOn, el('span', '', 'Plain video page only: show the calendar under the video so contacts can book without leaving the page'));
    const liveRow = el('label', 'flex items-center gap-3 text-sm'); liveRow.append(liveOn, el('span', '', 'Let prospects call me live: a \u201cTalk live\u201d button shows on their page (plain video page) whenever you switch on \u201cAvailable for live calls\u201d here'));
    main.append(field('Header', header, draft.page ? 'For the plain video page. Your landing page keeps its own words; change them with Edit page.' : ''), variableChips(header), field('Message', message), variableChips(message), field('If the company is missing, say', company), ctaRow,
      field('Button label', ctaLabel), abRow, ctaLabelB, field('Booking link', ctaUrl, 'Your Cal.com, Calendly or other booking page (https).'), calRow, liveRow);


    // Video background: on the AI intro step for AI voices; here for Same audio (which has no AI intro step).
    if (draft.kind === 'same') main.appendChild(renderBackgroundCard());
    else {
      const note = el('p', 'text-xs text-white/50', 'Video background, camera bubble and scrolling are on the AI intro step.');
      note.setAttribute('data-outreach-bg-moved', '');
      main.appendChild(note);
    }


    const preview = el('div', 'rounded-2xl bg-[#f7f4ee] p-6 text-center text-[#1a1a1a] flex flex-col gap-3 self-start');
    const sample = { firstname: 'Mike', company: 'Acme' };
    const updatePreview = () => {
      preview.replaceChildren();
      if (draft.page) {
        // Your page as it stands, live; each prospect sees it with their own video.
        preview.appendChild(el('div', 'text-[11px] uppercase tracking-wider text-black/50', 'Prospects land on your page'));
        preview.appendChild(el('h3', 'text-xl font-extrabold', pageName()));
        const pic = el('div', 'w-full');
        pic.setAttribute('data-outreach-page-preview', '');
        preview.appendChild(pic);
        pagePreview(pic);
        preview.appendChild(el('p', 'text-sm text-black/70', 'Each prospect sees this page with their own personal video in it.'));
        if (draft.page) { const b = el('button', 'mx-auto rounded-[10px] border border-black/15 border-l-2 border-l-[#4f46e5] bg-transparent px-5 py-2 text-sm font-bold text-black/80 hover:bg-black/5', 'Edit page'); b.type = 'button'; b.addEventListener('click', openPageEditor); preview.appendChild(b); }
        return;
      }
      preview.appendChild(el('div', 'text-[11px] uppercase tracking-wider text-black/50', 'Preview · Mike at Acme'));
      preview.appendChild(el('h3', 'text-xl font-extrabold', fillTemplate(draft.header, sample, draft.fallbacks)));
      const media = el('div', 'relative aspect-video w-full overflow-hidden rounded-xl bg-black');
      const camVideo = () => { const v = el('video', 'h-full w-full object-cover'); v.src = draft.video.url; v.muted = true; v.playsInline = true; return v; };
      if (usesBackground(draft)) {
        // The fallback picture when there is one, else a placeholder page.
        const shot = fallbackShotFor(draft);
        const page = el('div', 'absolute inset-0');
        if (shot) { page.style.backgroundImage = `url(${JSON.stringify(shot)})`; page.style.backgroundSize = 'cover'; page.style.backgroundPosition = 'top center'; } else {
          page.className = 'absolute inset-0 flex flex-col gap-2 bg-gradient-to-br from-slate-200 to-slate-300 p-4';
          page.append(el('div', 'h-3 w-1/3 rounded bg-white/80'), el('div', 'mt-2 h-2 w-3/4 rounded bg-white/70'), el('div', 'h-2 w-2/3 rounded bg-white/70'), el('div', 'mt-auto text-left text-[10px] text-black/40', 'acme.com'));
        }
        const bubble = el('div', 'absolute overflow-hidden rounded-full border-[3px] border-white shadow-lg');
        Object.assign(bubble.style, { ...bubbleCss(), aspectRatio: '1 / 1' });
        if (draft.video?.url) bubble.appendChild(camVideo()); else bubble.classList.add('bg-slate-700');
        media.append(page, bubble);
      } else if (draft.video?.url) media.appendChild(camVideo());
      preview.appendChild(media);
      if (draft.message.trim()) preview.appendChild(el('p', 'text-sm text-black/70', fillTemplate(draft.message, sample, draft.fallbacks)));
      if (draft.cta.enabled && draft.cta.label.trim()) preview.appendChild(el('span', 'mx-auto rounded-full bg-[#4f46e5] px-6 py-2.5 text-sm font-bold text-white', draft.cta.label));
      if (draft.cta.enabled && draft.cta.embed) {
        const cal = el('div', 'grid h-28 place-items-center rounded-xl border border-dashed border-black/20 text-xs text-black/50', calendarEmbedUrl(draft.cta.url) ? 'Your booking calendar shows here' : 'Use a Calendly, Cal.com, Google, HubSpot, SavvyCal or TidyCal link to show the calendar');
        preview.appendChild(cal);
      }
      if (draft.voice.mode === 'clone') preview.appendChild(el('p', 'text-[11px] text-black/45', 'AI-personalized voice'));
      const fin = finalNotice({ light: true });
      if (fin) preview.appendChild(fin);
    };
    updatePreview();
    grid.append(main, preview);
    return grid;
  }

  // ---- Step 4: Contacts --------------------------------------------------
  function addContacts(list, skipped = 0) {
    // Up to the campaign limit; what does not fit is kept aside (and offered as the next batch), never silently dropped.
    const plan = planAddContacts(draft.contacts, list, MAX_CONTACTS);
    draft.contacts = plan.contacts;
    overflowContacts = [...overflowContacts, ...plan.overflow];
    draft.campaign = null; // links must be regenerated for the new list
    persist();
    notice = `Added ${plan.added} contact${plan.added === 1 ? '' : 's'}${skipped ? `, skipped ${skipped} row${skipped === 1 ? '' : 's'} without a name or email` : ''}${plan.duplicates > 0 ? `, ${plan.duplicates} already in the list` : ''}${plan.overflow.length ? `. ${plan.overflow.length} more did not fit (a campaign holds up to ${MAX_CONTACTS}): they are held aside below, not dropped` : ''}.`;
    render();
  }

  function downloadText(name, text, type = 'text/csv') {
    const a = el('a');
    a.href = URL.createObjectURL(new Blob([text], { type }));
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  // Prospects saved in Lead Finder (#/leadfinder), picked and added as contacts.
  async function loadLeads() {
    pendingLeads = { loading: true, error: '', leads: [], picked: new Set() };
    render();
    try {
      const { installPersonalizationApiAuth } = await import('../features/personalization/lib/apiAuth.ts');
      installPersonalizationApiAuth();
      const res = await fetch('/api/personalization/leads', { headers: { Accept: 'application/json' } });
      const body = await res.json().catch(() => ({}));
      if (res.status === 401) throw new Error('Sign in to use your saved leads.');
      if (!res.ok) throw new Error(body?.error || 'Saved leads are not available right now.');
      const leads = Array.isArray(body?.leads) ? body.leads : [];
      pendingLeads = { loading: false, error: '', leads, picked: new Set(leads.filter((l) => l?.business?.email).map((l) => l.id)) };
    } catch (err) {
      pendingLeads = { loading: false, error: err.message || String(err), leads: [], picked: new Set() };
    }
    render();
  }

  function renderLeadPicker() {
    const box = el('div', 'rounded-xl border border-primary/30 bg-primary/5 p-4 flex flex-col gap-3');
    box.setAttribute('data-outreach-lead-picker', '');
    const close = () => { pendingLeads = null; render(); };
    if (pendingLeads.loading) { box.appendChild(el('p', 'text-sm text-secondary', 'Loading your saved leads…')); return box; }
    if (pendingLeads.error || !pendingLeads.leads.length) {
      box.appendChild(el('p', 'text-sm text-secondary', pendingLeads.error || 'No saved leads yet. Find businesses in Lead Finder and save them first.'));
      const row = el('div', 'flex gap-2');
      const go = button('Open Lead Finder', { small: true });
      go.addEventListener('click', () => { goTo('leadfinder'); });
      const cancel = button('Close', { small: true });
      cancel.addEventListener('click', close);
      row.append(go, cancel); box.appendChild(row);
      return box;
    }
    box.appendChild(el('p', 'text-sm font-bold', `Your saved leads (${pendingLeads.leads.length}). Leads without an email can't be added.`));
    const list = el('div', 'flex max-h-64 flex-col divide-y divide-white/5 overflow-y-auto');
    for (const lead of pendingLeads.leads) {
      const b = lead?.business || {};
      const row = el('label', 'flex items-center gap-3 py-1.5 text-sm');
      const cb = el('input'); cb.type = 'checkbox'; cb.disabled = !b.email; cb.checked = pendingLeads.picked.has(lead.id);
      cb.addEventListener('change', () => { if (cb.checked) pendingLeads.picked.add(lead.id); else pendingLeads.picked.delete(lead.id); render(); });
      const who = el('div', 'min-w-0 flex-1');
      who.append(el('div', 'truncate font-semibold', b.name || 'Unnamed business'), el('div', 'truncate text-xs text-white/50', [b.email || 'no email', b.website].filter(Boolean).join(' · ')));
      row.append(cb, who);
      list.appendChild(row);
    }
    const actions = el('div', 'flex gap-2');
    const add = button(`Add ${pendingLeads.picked.size}`, { primary: true, small: true });
    add.disabled = !pendingLeads.picked.size;
    add.addEventListener('click', () => {
      const picked = pendingLeads.leads.filter((l) => pendingLeads.picked.has(l.id));
      const { contacts, skipped } = contactsFromLeads(picked);
      pendingLeads = null;
      addContacts(contacts, skipped);
    });
    const cancel = button('Cancel', { small: true });
    cancel.addEventListener('click', close);
    actions.append(add, cancel);
    box.append(list, actions);
    return box;
  }

  // Website backgrounds on the Prospects step: each prospect's status, and a free check of every website.
  function siteBadge(c) {
    const st = siteStatus(draft, c);
    const then = onMissingOf(draft) === 'error' ? 'Fix or remove before generating.' : 'Their video uses the fallback.';
    const [cls, text] = {
      uploaded: ['text-emerald-300', '\u2713 Screenshot uploaded'],
      own: ['text-emerald-300', '\u2713 Website ready'],
      error: ['text-orange-300', `${siteErrorFor(draft, c)} ${then}`],
      none: ['text-orange-300', `No website. ${then}`],
      pending: ['text-white/40', 'Website not checked yet'],
    }[st];
    const b = el('div', `text-[11px] ${cls}`, text);
    b.setAttribute('data-outreach-site-status', st);
    return b;
  }

  // The screenshot behind this prospect's bubble, small (so a wrong capture is easy to spot and replace).
  function shotPreview(c) {
    const shot = backgroundShotFor(draft, c);
    const box = el('div', 'h-9 w-16 shrink-0 overflow-hidden rounded-md border border-white/10 bg-white/[0.03]');
    box.setAttribute('data-outreach-shot-preview', shot ? 'yes' : 'no');
    if (shot) { const img = el('img', 'h-full w-full object-cover object-top'); img.src = shot; img.alt = ''; img.loading = 'lazy'; box.appendChild(img); }
    return box;
  }

  // Upload screenshot: the user's own picture of this prospect's page (any page, no capture needed).
  function uploadShotButton(c) {
    const wrap = el('div', 'mt-1 flex flex-wrap items-center gap-x-3 gap-y-1');
    const f = el('input'); f.type = 'file'; f.accept = 'image/png,image/jpeg,image/webp'; f.hidden = true;
    const up = el('button', 'text-[11px] font-semibold text-primary hover:underline disabled:opacity-40', c.backgroundShot ? 'Replace screenshot' : 'Upload screenshot');
    up.type = 'button';
    up.setAttribute('data-outreach-upload-shot', c.id);
    up.disabled = !!busy;
    up.addEventListener('click', () => f.click());
    f.addEventListener('change', async () => {
      const file = f.files?.[0]; f.value = '';
      if (!file) return;
      if (!/^image\//.test(file.type) || file.size > 10 * 1024 * 1024) { notice = 'Choose a PNG, JPEG or WebP picture under 10 MB.'; render(); return; }
      if (!(await gate('screenshots for your prospects'))) return;
      setBusy(`Uploading the screenshot for ${c.firstName || c.email || 'this prospect'}…`);
      try {
        const url = await uploadWithRetry(file);
        draft.contacts = draft.contacts.map((x) => (x.id === c.id ? { ...x, backgroundShot: url } : x));
        draft.campaign = null; busy = ''; notice = ''; persist();
      } catch (err) { busy = ''; notice = err.message; }
      render();
    });
    wrap.append(up, f);
    if (c.backgroundShot) {
      const clear = el('button', 'text-[11px] text-white/45 hover:text-white', 'Use their link instead');
      clear.type = 'button';
      clear.setAttribute('data-outreach-clear-shot', c.id);
      clear.addEventListener('click', () => { draft.contacts = draft.contacts.map((x) => (x.id === c.id ? { ...x, backgroundShot: '' } : x)); draft.campaign = null; persist(); render(); });
      wrap.appendChild(clear);
    }
    return wrap;
  }

  // Capture with my browser: pages the user can see signed in (Facebook, Instagram, X…), shot in their own
  // browser through Chrome's tab sharing (src/lib/outreach/browserCapture.js). LinkedIn is never captured.
  const browserTodo = () => sitesToCapture(draft).filter((k) => !draft.siteShots[k] && !/linkedin\.com/i.test(k));
  function renderBrowserCapture() {
    const box = el('div', 'flex flex-col gap-2 rounded-xl border border-white/10 bg-white/[0.02] p-3');
    box.setAttribute('data-outreach-browser-capture', '');
    const todo = browserTodo();
    box.appendChild(el('div', 'text-xs font-semibold text-white/80', 'Capture with my browser'));
    if (!globalThis.navigator?.mediaDevices?.getDisplayMedia) {
      box.appendChild(el('p', 'text-[11px] text-white/45', 'Needs Chrome or Edge on a computer. Or upload a screenshot on each prospect.'));
      return box;
    }
    if (!captureTab || captureTab.closed) {
      captureTab = null;
      box.appendChild(el('p', 'text-[11px] text-white/45', 'For pages that need you signed in (Facebook, Instagram, X): they\u2019re captured in your own browser, where you\u2019re already signed in. We never see your password. Your own name and photo at the top of the page are cut off. About 6 seconds a page; keep the tab open.'));
      const open = button(todo.length ? `Capture with my browser (${todo.length})` : 'Nothing left to capture', { small: true });
      open.setAttribute('data-outreach-browser-open', '');
      open.disabled = !todo.length || !!busy;
      open.addEventListener('click', async () => {
        if (!(await gate('screenshots for your prospects'))) return;
        try {
          const { openCaptureTab } = await import('../lib/outreach/browserCapture.js');
          captureTab = openCaptureTab(); notice = '';
        } catch (err) { notice = err.message; }
        render();
      });
      box.appendChild(open);
      return box;
    }
    box.appendChild(el('p', 'text-[11px] text-white/70', 'A tab named \u201cSmartVideo capture tab\u201d is open. Click Start capturing, then choose that tab in Chrome\u2019s window and click Share.'));
    const row = el('div', 'flex flex-wrap gap-2');
    const start = button(`Start capturing (${todo.length})`, { primary: true, small: true });
    start.setAttribute('data-outreach-browser-start', '');
    start.disabled = !!busy || !todo.length;
    start.addEventListener('click', () => runBrowserCapture(todo));
    const cancel = button('Cancel', { small: true });
    cancel.addEventListener('click', () => { try { captureTab?.close(); } catch { /* gone */ } captureTab = null; render(); });
    row.append(start, cancel);
    box.appendChild(row);
    return box;
  }

  async function runBrowserCapture(urls) {
    const bc = await import('../lib/outreach/browserCapture.js');
    let share = null;
    abort = new AbortController();
    try {
      share = await bc.startTabShare(captureTab);
      const { shots, failed } = await bc.captureInTab({
        tab: captureTab, share, urls, signal: abort.signal,
        upload: (blob, i) => uploadWithRetry(new File([blob], `prospect-page-${i + 1}.jpg`, { type: 'image/jpeg' })),
        onShot: (url, imageUrl) => {
          draft.siteShots = { ...draft.siteShots, [url]: imageUrl };
          if (draft.siteErrors?.[url]) { const { [url]: _gone, ...rest } = draft.siteErrors; draft.siteErrors = rest; }
          draft.campaign = null; persist();
        },
        onProgress: (i, n, url) => setBusy(i < n ? `Capturing in your browser: ${i + 1} of ${n} (${url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')})\u2026 Keep the capture tab open.` : 'Saving\u2026'),
      });
      draft.siteErrors = { ...draft.siteErrors, ...Object.fromEntries(failed.map((k) => [k, SITE_ERROR])) };
      persist();
      const n = Object.keys(shots).length;
      notice = `${n} page${n === 1 ? '' : 's'} captured in your browser.${failed.length ? ` ${failed.length} did not load.` : ''} Check the small pictures: if one shows a login or the wrong page, upload a screenshot for that prospect.`;
    } catch (err) {
      notice = err?.name === 'AbortError' ? 'Stopped. Pages captured so far are kept.' : err?.name === 'NotAllowedError' ? 'Tab sharing was cancelled. Click Start capturing and choose the SmartVideo capture tab.' : err.message;
    } finally {
      share?.stop();
      if (!/wasn\u2019t the SmartVideo capture tab|cancelled/.test(notice)) { try { captureTab?.close(); } catch { /* gone */ } captureTab = null; }
      busy = ''; abort = null;
      render();
    }
  }

  function renderSiteCheck() {
    const box = el('div', 'flex flex-wrap items-center gap-2');
    // A LinkedIn link already refused is not checked again (it never can be captured).
    const todo = sitesToCapture(draft).filter((s) => !draft.siteShots[s] && !(/linkedin\.com/i.test(s) && draft.siteErrors?.[s])).length;
    const check = button(todo ? `Check websites (${todo})` : 'Websites checked', { small: true });
    check.setAttribute('data-outreach-check-sites', '');
    check.disabled = !todo || !!busy;
    check.addEventListener('click', async () => {
      abort = new AbortController();
      try { await captureSites({ requireFallback: false }); busy = ''; notice = ''; } catch (err) { busy = ''; if (err?.name !== 'AbortError') notice = err.message; }
      render();
    });
    const bad = draft.contacts.filter((c) => ['error', 'none'].includes(siteStatus(draft, c))).length;
    box.append(check, el('span', 'text-[11px] text-white/45', bad ? `${bad} without a working website (${onMissingOf(draft) === 'error' ? 'they stop Generate' : 'they get the fallback'}).` : 'Screenshots are taken now and reused when you generate.'));
    const wrap = el('div', 'flex flex-col gap-3 border-t border-white/5 pt-3');
    wrap.append(box);
    if (busy && abort && /^Capturing in your browser/.test(busy)) {
      const stop = button('Stop capturing', { small: true });
      stop.setAttribute('data-outreach-browser-stop', '');
      stop.addEventListener('click', stopWork);
      wrap.append(el('p', 'text-[11px] text-primary', busy), stop);
    }
    wrap.append(renderBrowserCapture(), renderErrorHandling());
    return wrap;
  }

  function renderContacts() {
    const grid = el('div', 'grid gap-5 lg:grid-cols-[1fr_380px]');
    const main = card('Add contacts', 'Upload a CSV, or add people one at a time. Each contact gets their own link.', 1);
    const nameInput = textInput(draft.name, 'Campaign name, e.g. Cold outreach November');
    nameInput.addEventListener('input', () => { draft.name = nameInput.value; persist(); });
    main.appendChild(field('Campaign name', nameInput));

    const csvRow = el('div', 'flex flex-wrap gap-2');
    const upload = button('Upload a .csv', { primary: !draft.contacts.length });
    const file = el('input'); file.type = 'file'; file.accept = '.csv,text/csv'; file.hidden = true;
    file.addEventListener('change', async () => {
      const f = file.files?.[0]; file.value = '';
      if (!f) return;
      const { headers, rows } = parseCsv(await f.text());
      if (!rows.length) { notice = 'That file has no rows under its header line.'; render(); return; }
      pendingCsv = { name: f.name, headers, rows, mapping: guessMapping(headers) };
      notice = ''; render();
    });
    upload.addEventListener('click', () => file.click());
    const template = button('Download template');
    template.addEventListener('click', () => downloadText('contacts-template.csv', CSV_TEMPLATE));
    const fromLeads = button('Add from Lead Finder');
    fromLeads.setAttribute('data-outreach-leads', '');
    fromLeads.addEventListener('click', loadLeads);
    csvRow.append(upload, template, fromLeads, file);
    // On phones that support it (Android Chrome): pick people from the phone's contacts.
    if (contactPickerSupported()) {
      const fromPhone = button('Add from my contacts');
      fromPhone.setAttribute('data-outreach-phone-contacts', '');
      fromPhone.addEventListener('click', async () => {
        try {
          const picked = await navigator.contacts.select(['name', 'email'], { multiple: true });
          if (!picked?.length) return;
          const { contacts, skipped } = contactsFromPicker(picked);
          if (!contacts.length) { notice = `None of the ${picked.length} picked had an email address, so none were added.`; render(); return; }
          addContacts(contacts);
          if (skipped) { notice += ` ${skipped} skipped (no email).`; render(); }
        } catch (err) { if (err?.name !== 'AbortError') fail(err); }
      });
      csvRow.insertBefore(fromPhone, file);
    }
    main.appendChild(csvRow);

    if (pendingLeads) main.appendChild(renderLeadPicker());

    if (pendingCsv) {
      const box = el('div', 'rounded-xl border border-primary/30 bg-primary/5 p-4 flex flex-col gap-3');
      box.appendChild(el('p', 'text-sm font-bold', `${pendingCsv.name}: ${pendingCsv.rows.length} row${pendingCsv.rows.length === 1 ? '' : 's'}. Match your columns:`));
      const table = el('div', 'grid grid-cols-[140px_1fr_1fr] gap-2 items-center text-sm');
      table.append(el('span', 'text-xs text-secondary', 'Field'), el('span', 'text-xs text-secondary', 'Your column'), el('span', 'text-xs text-secondary', 'First row'));
      for (const [key, label] of CONTACT_FIELDS) {
        const sel = el('select', 'rounded-lg border border-white/10 bg-white/[0.04] px-2 py-1.5 text-sm text-white');
        const none = el('option', '', '(none)'); none.value = ''; sel.appendChild(none);
        for (const h of pendingCsv.headers) { const o = el('option', '', h); o.value = h; o.selected = pendingCsv.mapping[key] === h; sel.appendChild(o); }
        sel.addEventListener('change', () => { pendingCsv.mapping[key] = sel.value || undefined; render(); });
        const sample = pendingCsv.mapping[key] ? pendingCsv.rows[0][pendingCsv.mapping[key]] || '' : '';
        table.append(el('span', '', label), sel, el('span', 'truncate text-white/60', sample || '—'));
      }
      const actions = el('div', 'flex gap-2');
      const imp = button(`Import ${pendingCsv.rows.length}`, { primary: true, small: true });
      imp.disabled = !pendingCsv.mapping.firstName && !pendingCsv.mapping.email;
      imp.title = imp.disabled ? 'Match at least a first name or an email column.' : '';
      imp.addEventListener('click', () => { const { contacts, skipped } = contactsFromRows(pendingCsv.rows, pendingCsv.mapping); pendingCsv = null; addContacts(contacts, skipped); });
      const cancel = button('Cancel', { small: true });
      cancel.addEventListener('click', () => { pendingCsv = null; render(); });
      actions.append(imp, cancel);
      box.append(table, actions);
      main.appendChild(box);
    }

    // Add one contact.
    const one = el('div', 'grid gap-2 sm:grid-cols-2');
    const inputs = {};
    for (const [key, label] of CONTACT_FIELDS) { inputs[key] = textInput('', label); one.appendChild(inputs[key]); }
    const addOne = button('Add contact', { small: true });
    addOne.addEventListener('click', () => {
      const c = makeContact(Object.fromEntries(Object.entries(inputs).map(([k, i]) => [k, i.value])));
      if (!c) { notice = 'Give the contact a name or an email.'; render(); return; }
      addContacts([c]);
    });
    one.appendChild(addOne);
    main.appendChild(field('Or add one', one));

    // The list.
    const side = card(`Prospects (${draft.contacts.length})`, draft.contacts.length ? 'Contacts without a first name hear the fallback greeting.' : 'No contacts yet.', 2);
    let searchBox = null;
    if (draft.contacts.length > 1) {
      searchBox = el('input', 'w-full rounded-full border border-white/10 bg-white/[0.04] px-5 py-2.5 text-sm text-white placeholder:text-white/35 outline-none focus:border-primary/60');
      searchBox.type = 'search'; searchBox.placeholder = 'Search prospect by name, email or company'; searchBox.setAttribute('aria-label', 'Search prospects');
      searchBox.setAttribute('data-outreach-contact-search', '');
      side.appendChild(searchBox);
    }
    const list = el('div', 'flex flex-col divide-y divide-white/5 max-h-[460px] overflow-y-auto');
    draft.contacts.forEach((c, idx) => {
      const row = el('div', `flex ${draft.background.mode === 'website' ? 'items-start' : 'items-center'} gap-3 py-2.5 text-sm`);
      row.setAttribute('data-contact-row', [c.firstName, c.lastName, c.email, c.company].filter(Boolean).join(' ').toLowerCase());
      row.appendChild(el('span', 'w-6 shrink-0 text-xs tabular-nums text-white/40', String(idx + 1).padStart(2, '0')));
      const who = el('div', 'min-w-0 flex-1');
      who.append(el('div', 'truncate font-semibold', [c.firstName, c.lastName].filter(Boolean).join(' ') || '(no name)'),
        el('div', 'truncate text-xs text-white/50', [c.email, c.company].filter(Boolean).join(' · ')));
      if (draft.background.mode === 'website') who.appendChild(siteBadge(c));
      const rm = button('Remove', { small: true });
      rm.addEventListener('click', () => { draft.contacts = draft.contacts.filter((x) => x.id !== c.id); if (draft.research) delete draft.research[String(c.id)]; research.selected.delete(String(c.id)); draft.campaign = null; persist(); render(); });
      if (draft.background.mode === 'website') { row.appendChild(shotPreview(c)); who.appendChild(uploadShotButton(c)); }
      row.append(who, rm);
      list.appendChild(row);
    });
    searchBox?.addEventListener('input', () => {
      const q = searchBox.value.trim().toLowerCase();
      list.querySelectorAll('[data-contact-row]').forEach((r) => { r.hidden = !!q && !r.getAttribute('data-contact-row').includes(q); });
    });
    side.appendChild(list);
    if (draft.background.mode === 'website' && draft.contacts.length) side.appendChild(renderSiteCheck());
    if (draft.contacts.length) {
      const foot = el('div', 'flex flex-wrap items-center gap-2 border-t border-white/10 pt-4');
      const more = button('Add more contacts', { small: true });
      more.setAttribute('data-outreach-add-more', '');
      more.addEventListener('click', () => file.click());
      const dl = button('Download .CSV', { small: true });
      dl.setAttribute('data-outreach-contacts-csv', '');
      dl.addEventListener('click', () => {
        downloadText(`${(draft.name || 'contacts').replace(/[^\w-]+/g, '_')}-contacts.csv`, [CONTACT_FIELDS.map(([f]) => f).join(','), ...draft.contacts.map((c) => CONTACT_FIELDS.map(([f]) => csvCell(c[f])).join(','))].join('\n'));
      });
      const clear = button('Remove all', { small: true });
      clear.addEventListener('click', () => { if (window.confirm('Remove every contact from this campaign?')) { draft.contacts = []; draft.research = {}; research.selected.clear(); draft.campaign = null; persist(); render(); } });
      foot.append(more, dl, clear);
      side.appendChild(foot);
    }
    grid.append(main, side);
    const page = el('div', 'flex flex-col gap-5');
    page.appendChild(grid);
    if (draft.contacts.length || overflowContacts.length) page.appendChild(campaignReview.renderTiers());
    if (draft.contacts.length) page.appendChild(renderContactQa());
    if (draft.contacts.length) page.appendChild(research.render());
    return page;
  }

  // ---- Step 5: Generate --------------------------------------------------
  async function ownerClient() {
    if (!globalThis.window?.Clerk?.user) throw new Error('Sign in to publish your campaign.');
    const { supabase } = await import('../lib/hybrid-supabase.js');
    await supabase.refreshUserHeader?.();
    if (!supabase.supabase) throw new Error('The video service is unavailable. Check your connection and try again.');
    return supabase.supabase;
  }

  // Website background: one screenshot per unique site (server-side, cached per site). A site that
  // cannot be captured falls back to the fallback website; the fallback itself must work.
  // { requireFallback: false } when only logos are wanted (thumbnails without website backgrounds).
  // `only`: just these site addresses (siteKey form), for trying one prospect again.
  async function captureSites({ requireFallback = true, onProgress = () => {}, only = null } = {}) {
    const { installPersonalizationApiAuth } = await import('../features/personalization/lib/apiAuth.ts');
    installPersonalizationApiAuth();
    const keep = only ? new Set(only) : null;
    const todo = sitesToCapture(draft).filter((site) => !draft.siteShots[site] && (!keep || keep.has(site)));
    const failed = [];
    for (let i = 0; i < todo.length; i++) {
      if (abort?.signal.aborted) throw Object.assign(new Error('Stopped'), { name: 'AbortError' });
      await holdIfPaused();
      const sharing = (draft.contacts || []).filter((c) => (c.website && siteKey(c.website) === todo[i]) || (c.backgroundPage && `page:${c.backgroundPage}` === todo[i]));
      sharing.forEach((c) => stepOf(c.id, 'site', 'work'));
      onProgress(i / todo.length);
      setBusy(`Capturing websites: ${i + 1} of ${todo.length} (${todo[i].replace(/^page:/, '').replace(/^https?:\/\//, '').replace(/\/$/, '')})…`);
      try {
        // A "page:" key is a page of the prospect's own site chosen from research: the server captures it only if it is on that same site.
        const pageUrl = todo[i].startsWith('page:') ? todo[i].slice(5) : '';
        // The site is the prospect's own website, so the server can refuse a page that is on another host.
        const pageSite = pageUrl ? ((draft.contacts || []).find((c) => c.backgroundPage === pageUrl && c.website)?.website || '') : '';
        if (pageUrl && !pageSite) throw Object.assign(new Error('That page has no website to check it against'), { code: 'PAGE_NOT_ON_SITE' });
        const res = await fetch('/api/outreach/site-shot', {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(pageUrl ? { url: pageSite, page: pageUrl } : { url: todo[i] }), signal: abort?.signal,
        });
        const body = await res.json().catch(() => ({}));
        if (!res.ok || !body.imageUrl) throw Object.assign(new Error(body.error || `HTTP ${res.status}`), { code: body.code });
        draft.siteShots = { ...draft.siteShots, [todo[i]]: body.imageUrl };
        if (draft.siteErrors?.[todo[i]]) { const { [todo[i]]: _gone, ...rest } = draft.siteErrors; draft.siteErrors = rest; }
        if (body.logoUrl) draft.siteLogos = { ...draft.siteLogos, [todo[i]]: body.logoUrl };
        persist();
      } catch (err) {
        if (err?.name === 'AbortError') throw err;
        failed.push(todo[i]);
        // A login wall (most social networks) and LinkedIn get the server's own message; anything else Sendspark's.
        draft.siteErrors = { ...draft.siteErrors, [todo[i]]: ['CONTENT_RESTRICTED', 'LINKEDIN_NOT_SUPPORTED'].includes(err?.code) ? err.message : SITE_ERROR };
        persist();
      }
    }
    const fallback = siteKey(draft.background.fallbackSite);
    if (requireFallback && !draft.siteShots[fallback]) throw new Error(`The fallback website (${draft.background.fallbackSite}) could not be captured. Check the address, or use another site.`);
    return failed;
  }

  // Map backgrounds: one picture per address (server: /api/outreach/site-shot { map }).
  async function captureMaps() {
    const { installPersonalizationApiAuth } = await import('../features/personalization/lib/apiAuth.ts');
    installPersonalizationApiAuth();
    const todo = addressesToCapture(draft).filter((a) => !draft.mapShots?.[a]);
    for (let i = 0; i < todo.length; i++) {
      if (abort?.signal.aborted) throw Object.assign(new Error('Stopped'), { name: 'AbortError' });
      setBusy(`Making maps: ${i + 1} of ${todo.length}…`);
      try {
        const res = await fetch('/api/outreach/site-shot', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ map: todo[i] }), signal: abort?.signal });
        const body = await res.json().catch(() => ({}));
        if (res.ok && body.imageUrl) { draft.mapShots = { ...draft.mapShots, [todo[i]]: body.imageUrl }; persist(); }
      } catch (err) {
        if (err?.name === 'AbortError') throw err;
      }
    }
  }

  // Profile-card backgrounds: one card per prospect (and one for the fallbacks), drawn in the browser and stored.
  // `ids` (a Set of contact ids): a subset run prepares only its own prospects' cards (the shared fallback card is always kept).
  async function captureProfiles(ids = null) {
    const { cardDetails, cardKey, renderProfileCard } = await import('../lib/outreach/profileCard.js');
    const side = cardSide(draft);
    const theme = cardTheme(draft);
    const people = [...scopeContacts(draft.contacts, ids), {}];
    const todo = [];
    const seen = new Set();
    for (const c of people) {
      const d = cardDetails(c, draft.fallbacks);
      const k = cardKey(d, side, theme);
      if (seen.has(k) || draft.profileShots?.[k]) continue;
      seen.add(k); todo.push({ c, d, k });
    }
    for (let i = 0; i < todo.length; i++) {
      if (abort?.signal.aborted) throw Object.assign(new Error('Stopped'), { name: 'AbortError' });
      setBusy(`Drawing profile cards: ${i + 1} of ${todo.length}…`);
      const { c, d, k } = todo[i];
      const logoUrl = c.website ? draft.siteLogos?.[siteKey(c.website)] || '' : '';
      // One card that cannot be drawn or uploaded is skipped (that prospect gets the shared fallback card): it never stops the run. The cards are made one at a time.
      try {
        await holdIfPaused(abort?.signal);
        const blob = await renderProfileCard(d, { logoUrl, side, theme });
        const url = await uploadWithRetry(new File([blob], 'profile-card.jpg', { type: 'image/jpeg' }));
        draft.profileShots = { ...(draft.profileShots || {}), [k]: url };
        persist();
      } catch (err) { if (err?.name === 'AbortError' || abort?.signal.aborted) throw err; }
    }
  }

  // Returns true when the campaign is published. `confirmed` skips the cost question (the caller asked already);
  // onStage(stage, part) follows the real work, part = 0..1 of that stage: 'site' (website screenshots), 'voice'
  // (greetings), 'render' (publishing the personal videos and rendering their thumbnails), 'page' (the landing
  // page), 'done'. On failure the reason is in `notice`.
  // `only`: contact ids to try again (retryProspect). Then only their website is captured, only their greeting may be
  // voiced or lip-synced, every other prospect's saved link, thumbnail and result is kept, and only their thumbnail is remade.
  async function generateCampaign({ confirmed = false, onStage = () => {}, only, payLipsync = false, resume = false } = {}) {
    if (!(await gate('Video Outreach campaigns'))) return false;
    // VO-10 A: WHO is generated. `only` (an array of contact ids) = just those (try one again, regenerate one): their website, greeting and lip-sync are made or
    // reused, every other prospect keeps the link, thumbnail and result they had, and only their thumbnail is remade. `only` null = everyone. Left out (the Generate
    // button): when the campaign has approved prospects, only those; otherwise everyone (batchRun.generationScope, with the reason shown on screen).
    // `payLipsync` lets a single-prospect run pay for its lip-sync (the caller confirmed it). `resume` continues the saved run record (Pause, or a closed tab).
    const scope = generationScope({ contacts: draft.contacts, review: draft.campaign ? buildReview(draft) : null, only });
    if (!scope.ids.length) { notice = 'There is nothing to generate: no prospect is in this run.'; render(); return false; }
    const onlyIds = scope.mode === 'all' ? null : new Set(scope.ids);
    const isTarget = (c) => !onlyIds || onlyIds.has(String(c.id));
    const targets = draft.contacts.filter(isTarget);
    const personal = draft.kind !== 'same' && tokensIn(draft.greeting).length > 0;
    const n = targets.length;
    const wantSync = personal && !!draft.voice.lipsync;
    // Lip-sync is cut from the uploaded video: edits not applied yet would not be in the lips.
    if (wantSync && editModule && tools && editSegmentsInfo().changed) {
      notice = 'Apply your edits first (Trim, then Apply edits): lip-sync uses the finished video.';
      render();
      return false;
    }
    const names = new Set(targets.map((c) => fillTemplate(draft.greeting, contactValues(c), draft.fallbacks).trim().toLowerCase())).size;
    const localVoice = draft.voice.mode === 'local';
    if (personal && !confirmed && localVoice && !window.confirm(`This voices the greeting for ${n} contact${n === 1 ? '' : 's'} (${names} different greeting${names === 1 ? '' : 's'}; repeated names are voiced once) with the free local voice on this computer. No credits are used; a prospect that failed can be retried without redoing the others. You can stop at any time.${wantSync ? ' Lip-sync is on: that part is still paid.' : ''} Continue?`)) return false;
    if (personal && !confirmed && !localVoice && !window.confirm(`This voices the greeting for ${n} contact${n === 1 ? '' : 's'} (${names} different greeting${names === 1 ? '' : 's'}; repeated names are voiced once). Each one is a paid speech request on your MuAPI key.${wantSync ? ` Lip-sync is on: each different greeting is also a paid lip-sync video request (up to ${names}; ones made before are reused for free), which costs more and takes about a minute each, 3 at a time.` : ''} Continue?`)) return false;
    notice = '';
    localVoiceNotice = '';
    abort = new AbortController();
    // The run record: a fresh one, one prospect started over inside the existing one, or the saved one carried on (Resume).
    const flags = { site: draft.background.mode === 'website', voice: personal, lipsync: wantSync };
    if (resume && batch && isResumable(batch)) batch = { ...batchSetState(batch, 'running'), resumed: true };
    else if (scope.mode === 'only' && batch && scope.ids.every((id) => batch.items.some((i) => i.id === id))) batch = restartItems(batch, scope.ids, flags);
    else batch = newBatch({ id: `run-${Date.now().toString(36)}`, campaignId: batchKeyId(), scope, contacts: draft.contacts, flags });
    pauseReq = false; resumeWaiters = [];
    batchSave();
    const settle = (id, step, status) => { const it = batch?.items.find((i) => i.id === String(id)); if (it && ['wait', 'work'].includes(it.steps?.[step])) stepOf(id, step, status); };
    const alreadyPublished = !!(resume && batch.published && draft.campaign?.id);
    try {
      onStage('site');
      const shotsBefore = new Set(Object.keys(draft.siteShots || {}));
      if (flags.site && !alreadyPublished) await captureSites({ onProgress: (part) => onStage('site', part), ...(onlyIds ? { only: sitesToCapture(draft, onlyIds), requireFallback: false } : {}) });
      if (flags.site) targets.forEach((c) => { const k = c.website ? siteKey(c.website) : ''; if (k && draft.siteErrors?.[k]) stepOf(c.id, 'site', 'failed', draft.siteErrors[k]); else settle(c.id, 'site', !k || shotsBefore.has(k) ? 'cached' : 'done'); });
      // Error handling "show an error": nothing is made (or paid for) until every prospect has a working website.
      const problems = backgroundProblems(draft).filter(isTarget);
      if (problems.length) {
        busy = ''; progress = null;
        batchUpdate((b) => batchSetState(b, 'failed'));
        notice = `${problems.length} prospect${problems.length === 1 ? ' has' : 's have'} no working website: ${problems.slice(0, 5).map((c) => [c.firstName, c.lastName].filter(Boolean).join(' ') || c.email).join(', ')}${problems.length > 5 ? '…' : ''}. Fix or remove them on Prospects, or set Error handling to use the fallback. Nothing was generated.`;
        render();
        return false;
      }
      if (draft.background.mode === 'map') await captureMaps();
      if (draft.background.mode === 'profile') await captureProfiles(onlyIds);
      let variants = {};
      let lipsync = null;
      if (!alreadyPublished) {
      if (personal) {
        const [{ voiceForContacts, resolveLineFor }, audio] = await Promise.all([
          import('../lib/editor/personalize/perContact.js'),
          import('../lib/editor/agent/audioGen.js'),
        ]);
        // VO-09: a prospect whose own recorded name clip is used does not need the AI greeting voiced (nothing is requested or paid for them). Not with lip-sync.
        // VO-10 A: a subset run voices its own prospects (their saved greeting is reused for free) and every other prospect only if their greeting is already saved, so nobody else is ever charged for here.
        const clipFree = new Set(voicedContactsOf(draft).map((c) => String(c.id)));
        const voicing = draft.contacts.filter((c) => clipFree.has(String(c.id)) && (isTarget(c) || cachedVoice(draft, resolveLineFor(draft.greeting, contactProfile(c)))));
        const voicingTargets = voicing.filter(isTarget);
        // A campaign published before greetings were recorded cannot restore another prospect's greeting the cache no longer holds: stop before anything is spent.
        const lost = subsetNeedsSnapshot({ contacts: draft.contacts, onlyIds, previous: draft.publishedVariants, links: draft.campaign?.links, cachedFor: (c) => !!cachedVoice(draft, resolveLineFor(draft.greeting, contactProfile(c))) });
        if (lost.length) {
          busy = ''; progress = null; batchUpdate((b) => batchSetState(b, 'stopped'));
          notice = `Nothing was changed or paid for. ${lost.length} other prospect${lost.length === 1 ? '' : 's'} would lose ${lost.length === 1 ? 'its' : 'their'} published greeting, because this campaign was published before greetings were kept and the script or voice has changed since. Regenerate the whole campaign once, then single prospects can be redone safely.`;
          render(); return false;
        }
        targets.filter((c) => !clipFree.has(String(c.id))).forEach((c) => settle(c.id, 'voice', 'cached')); // their own recorded clip plays: nothing to voice
        onStage('voice');
        progress = { total: voicing.length, done: 0, phase: 'Voicing' };
        setBusy(`Voicing greetings: 0 of ${voicing.length}…`);
        let voiceFailed = []; let wholeFailure = '';
        if (localVoice) {
          const lv = await import('../lib/outreach/localVoiceover.js');
          const profiles = voicing.map((c) => contactProfile(c));
          const out = await lv.voiceLocalContacts({
            draft, text: draft.greeting, profiles, resolve: resolveLineFor, signal: abort.signal,
            onProgress: ({ done, total, name }) => { progress = { total, done, phase: 'Voicing' }; onStage('voice', total ? done / total : 1); setBusy(`Voicing greetings: ${done} of ${total} (${name})…`); },
            // Same (text, voice, speed) as an earlier run: reused for free, so a retry only makes what failed.
            generate: async (spoken, meta) => {
              await holdIfPaused();
              if (meta?.contactId) stepOf(meta.contactId, 'voice', 'work');
              const made = await voiceFromCache(draft, spoken, async () => {
                const r = await lv.speakLocal({ text: spoken, voice: draft.voice.localVoice, speed: draft.voice.speed }, { signal: abort.signal });
                const url = await audio.persistAudio(URL.createObjectURL(r.blob), { upload: uploadToStorage, name: 'greeting' });
                // persistAudio keeps the browser-only blob: address when the upload fails; a published campaign cannot play that, so this prospect is retried instead of silently getting a dead link.
                if (url.startsWith('blob:')) throw new Error('The greeting could not be saved. Check your connection and sign-in, then generate again to retry this prospect.');
                return { url, duration: r.durationSec };
              });
              persist();
              if (meta?.contactId) stepOf(meta.contactId, 'voice', made.reused ? 'cached' : 'done');
              return { url: made.url, duration: made.duration, reused: made.reused };
            },
          });
          variants = out.variants;
          voiceFailed = out.failed;
          lv.releaseLocalVoice().catch(() => {}); // the batch is done: free the model's memory (its files stay downloaded)
          if (out.failed.length) localVoiceNotice = `${out.failed.length} prospect${out.failed.length === 1 ? '' : 's'} could not be voiced (${out.failed.slice(0, 3).map((f) => f.name || f.id).join(', ')}${out.failed.length > 3 ? '…' : ''}: ${out.failed[0].error}). They will hear the fallback greeting. Try them again to redo only those: everything already voiced is reused.`;
        } else {
          let lastReused = true;
          // A greeting voiced in an earlier run is reused (same voice, language and words), so a retry only
          // pays for what is new or failed, and the lip-sync cache (keyed by the audio's URL) still hits.
          const generate = async (line) => {
            const out = await voiceFromCache(draft, line, async () => {
              const remote = await audio.generateAudio('tts', speakRequest(draft, line), { signal: abort.signal });
              const url = await audio.persistAudio(remote, { upload: uploadToStorage, name: 'greeting' });
              return { url, duration: (await audio.probeDuration(url)) || 2 };
            });
            lastReused = !!out.reused;
            persist();
            return { url: out.url, duration: out.duration };
          };
          let doneCount = 0;
          const out = await voiceEach({
            text: draft.greeting, contacts: voicing.map((c) => contactProfile(c)), generate, voiceFor: voiceForContacts, signal: abort.signal,
            before: () => holdIfPaused(),
            onContact: ({ id, status, error }) => {
              if (status === 'work') { lastReused = true; stepOf(id, 'voice', 'work'); return; }
              doneCount += 1; progress = { total: voicing.length, done: doneCount, phase: 'Voicing' }; onStage('voice', voicing.length ? doneCount / voicing.length : 1);
              stepOf(id, 'voice', status === 'done' ? (lastReused ? 'cached' : 'done') : 'failed', error);
              setBusy(`Voicing greetings: ${doneCount} of ${voicing.length}…`);
            },
          });
          variants = out.variants;
          voiceFailed = out.failed;
          // Nothing could be voiced for a whole run (a wrong key, no connection): that is a failed run, not a campaign of fallback greetings.
          if (out.failed.length && !Object.keys(variants).length && !onlyIds) wholeFailure = out.failed[0].error;
          if (out.failed.length) localVoiceNotice = `${out.failed.length} prospect${out.failed.length === 1 ? '' : 's'} could not be voiced (${out.failed.slice(0, 3).map((f) => f.name || f.id).join(', ')}${out.failed.length > 3 ? '…' : ''}: ${out.failed[0].error}). They will hear the fallback greeting. Try them again to redo only those: everything already voiced is reused.`;
        }
        // Remember who could not be voiced (they appear under Needs attention with a Try again button) and forget those who now can.
        const errs = { ...(draft.voiceErrors || {}) };
        targets.forEach((c) => { delete errs[String(c.id)]; }); // a target that is voiced now, or plays its own clip, has no voice problem any more
        voiceFailed.filter((f) => voicingTargets.some((c) => String(c.id) === String(f.id))).forEach((f) => { errs[String(f.id)] = f.error; });
        if (Object.keys(errs).length) draft.voiceErrors = errs; else delete draft.voiceErrors;
        voiceFailed.forEach((f) => stepOf(f.id, 'voice', 'failed', f.error));
        targets.forEach((c) => { if (variants[String(c.id)]) settle(c.id, 'voice', 'cached'); });
        persist();
        if (wholeFailure) throw new Error(wholeFailure); // the errors above are saved first, so each prospect can be tried again on its own
        // One prospect tried again that still cannot be voiced: nothing changed, so nothing is published again.
        if (scope.mode === 'only' && voicingTargets.length && voicingTargets.every((c) => voiceFailed.some((f) => String(f.id) === String(c.id)))) {
          busy = ''; progress = null;
          batchUpdate((b) => batchSetState(b, 'complete'));
          notice = `${voiceFailed[0].name || 'The prospect'} could not be voiced (${voiceFailed[0].error}). Nothing was changed or published again.`;
          render();
          return false;
        }
      }
      // A subset run keeps every other prospect's published greeting, whatever the current settings would find in the cache.
      if (personal) variants = carryVariants({ contacts: draft.contacts, onlyIds, variants, previous: draft.publishedVariants });
      if (wantSync && Object.keys(variants).length) {
        const [{ lipsyncContacts, LIPSYNC_MODEL, introSeconds, speechStart, pauseWarning, paidJobCount }, { muapi }] = await Promise.all([
          import('../lib/outreach/lipsync.js'),
          import('../lib/muapi.js'),
        ]);
        // Does the greeting window run into your first words? (Measured on the recording's audio.)
        let warn = null;
        try {
          const { detectSilences } = await import('../lib/editor/ml/localAI.js');
          warn = pauseWarning(introSeconds(draft, variants), speechStart(await detectSilences(draft.video.url, { toSec: 8, minSec: 0.2, signal: abort.signal })));
        } catch { /* no audio or not decodable: go on */ }
        // One prospect longer than the rest changes the lip-sync window every prospect shares: the others' published clips would no longer fit, so stop before paying.
        if (onlyIds && windowChanged(draft.publishedLipsyncSeconds, introSeconds(draft, variants))) {
          busy = ''; progress = null; batchUpdate((b) => batchSetState(b, 'stopped'));
          notice = 'Nothing was published or paid for. This greeting is a different length from the others, which changes the lip-sync window every prospect shares, so their published lip-sync would no longer fit. Regenerate the whole campaign to apply it.';
          render(); return false;
        }
        const jobs = paidJobCount(draft, variants, draft.lipsyncCache || {});
        if (warn && !confirmed && !window.confirm(`${warn}\n\nLip-sync ${jobs} greeting${jobs === 1 ? '' : 's'} anyway?`)) {
          notice = warn; progress = null; busy = ''; batchUpdate((b) => batchSetState(b, 'paused')); render(); return false;
        }
        await holdIfPaused();
        setBusy('Lip-syncing greetings: preparing your video…');
        if (!draft.lipsyncCache || typeof draft.lipsyncCache !== 'object') draft.lipsyncCache = {};
        lipsync = await lipsyncContacts({
          draft, variants, upload: uploadToStorage, signal: abort.signal, cache: draft.lipsyncCache,
          lipSync: ({ video_url, audio_url, signal }) => muapi.processLipSync({ model: LIPSYNC_MODEL, video_url, audio_url }, signal),
          // A subset run pays for lip-sync only for its own prospects (a single-prospect run only when asked and confirmed); everyone else only reuses saved clips.
          only: onlyIds ? (scope.mode === 'only' && !payLipsync ? [] : scope.ids) : null,
          beforeJob: () => holdIfPaused(),
          onContact: ({ contactIds, status, error }) => { if (status === 'done') persist(); contactIds.forEach((id) => stepOf(id, 'lipsync', status, error)); }, // a paid clip is saved with the draft the moment it exists, before it is recorded as done
          deps: {
            // When the quick cut can't read the recording (e.g. WebM in Safari): render the window as MP4.
            renderIntro: async (src, seconds) => {
              const m = editModule || (editModule = await import('../lib/outreach/videoEdit.jsx'));
              return (await m.renderSegments([{ src, from: 0, to: seconds }], { width: 1280, height: 720, signal: abort.signal })).blob;
            },
          },
          onProgress: ({ done, total }) => { progress = { total, done, phase: 'Lip-syncing' }; setBusy(`Lip-syncing greetings: ${done} of ${total}…`); },
        });
        targets.forEach((c) => { const id = String(c.id); if (lipsync.clips?.[id]) settle(id, 'lipsync', 'cached'); else if (lipsync.errors?.[id]) stepOf(id, 'lipsync', 'failed', lipsync.errors[id]); });
        persist(); // keep what was paid for, even if a later step fails
        const lostClips = droppedClips({ contacts: draft.contacts, onlyIds, links: draft.campaign?.links, clips: lipsync.clips });
        if (lostClips.length) {
          busy = ''; progress = null; batchUpdate((b) => batchSetState(b, 'stopped'));
          notice = `Nothing was published. ${lostClips.length} other prospect${lostClips.length === 1 ? '' : 's'} would lose the lip-sync clip published for ${lostClips.length === 1 ? 'them' : 'them'}. What was made is saved; regenerate the whole campaign to apply this change.`;
          render(); return false;
        }
      }
      await holdIfPaused();
      onStage('render');
      setBusy('Publishing the campaign…');
      const [{ preparePublishProject, publishVideo, makeSlug, watchUrl }, { personalLink }] = await Promise.all([
        import('../lib/editor/publish/publishClient.js'),
        import('../lib/editor/personalize/perContact.js'),
      ]);
      // Personal text and "their website" B-roll from the editor ride on every prospect's video.
      const t = tools || await import('../lib/outreach/editTools.js');
      if (!tools) tools = t;
      const extraTracks = draft.edit ? (T) => t.personalTracks(draft.edit, T, { fallbackShot: Object.values(draft.siteShots || {})[0] || '' }) : null;
      // The transcript and chapters as they fall in the edited video (they are kept on the original's timeline).
      if (draft.video?.url && !draft.video.width) { const m = await videoMeta(draft.video.url); if (m.width) draft.video = { ...draft.video, width: m.width, height: m.height }; }
      const aspect = draft.video?.width ? t.resolveAspect('auto', draft.video) : '';
      // VO-09: the still of the presenter and where their first words start, for the name card and the greeting cover (nothing changes without a choice).
      if (draft.greetingCover) {
        const { prepareGreetingCover } = await import('../lib/outreach/greetingCoverRun.js');
        draft.greetingCover = await prepareGreetingCover({ draft, upload: (f) => uploadToStorage(f, { signal: abort.signal }), signal: abort.signal, ask: async (q) => (await import('./outreach/AskDialog.js')).askConfirm({ ...q, confirmLabel: 'Download', cancelLabel: 'Not now' }) });
        persist();
      }
      // The silent greeting entry for prospects whose own clip plays (saved once, reused).
      let nameSilenceUrl = '';
      if (!draft.voice.lipsync && draft.kind !== 'same' && Object.keys(usableClips(draft)).length) {
        if (!/^https:\/\//.test(draft.nameSilence || '')) {
          const { persistAudio } = await import('../lib/editor/agent/audioGen.js');
          draft.nameSilence = await persistAudio(URL.createObjectURL(silentWav()), { upload: uploadToStorage, name: 'greeting-silence' });
          persist();
        }
        nameSilenceUrl = /^https:\/\//.test(draft.nameSilence) ? draft.nameSilence : '';
        if (!nameSilenceUrl) throw new Error('The silent greeting that keeps the AI voice off your name clips could not be saved. Check your connection and generate again.');
      }
      const built = buildCampaignProject({ ...draft, captions: outputCaptions(), chapters: outputChapters() }, { variants, lipsync, extraTracks, aspect, nameSilenceUrl });
      const project = preparePublishProject(built, { title: built.title });
      const id = draft.campaign?.id || makeSlug();
      await publishVideo(await ownerClient(), { id, project });
      // Who each link belongs to, kept in your own account, so a "watched" alert can name them.
      saveProspects(id).catch(() => {});
      alerts.loaded = false;
      const url = watchUrl(id);
      // A landing page chosen earlier keeps showing the campaign; its contact links are rebuilt.
      const page = draft.campaign?.id === id ? draft.campaign.page : null;
      const { landingLink } = await import('../lib/outreach/landingPage.js');
      const rebuilt = campaignLinks(draft, url, personalLink, variants).map((l) => ({
        ...l,
        ...(lipsync?.clips?.[l.contactId] ? { lipsynced: true } : {}),
        ...(lipsync?.errors?.[l.contactId] ? { lipsyncError: lipsync.errors[l.contactId] } : {}),
        ...(page ? { pageLink: (() => { const ct = draft.contacts.find((c) => c.id === l.contactId) || {}; return landingLink(page.url, l.link, ct, research.landingTokensFor(ct)); })() } : {}),
      }));
      // Which clip each prospect had when this went out (the queue says "not published yet" for a newer one).
      draft.nameClipsPublished = draft.voice.lipsync ? {} : Object.fromEntries(Object.entries(usableClips(draft)).map(([cid, c]) => [cid, c.url]));
      if (personal) draft.publishedVariants = publishedVariantsOf(variants);
      if (lipsync?.seconds) draft.publishedLipsyncSeconds = lipsync.seconds; else if (!onlyIds) delete draft.publishedLipsyncSeconds;
      draft.campaign = {
        id, url, publishedAt: new Date().toISOString(), ...(page ? { page } : {}),
        // "followed up" marks survive a retry. A subset run (one prospect again, or the approved ones) leaves every other prospect's link exactly as it was.
        links: carryFollowUps(draft.campaign?.links, onlyIds ? mergeRetriedLinks(draft.campaign?.links, rebuilt, [...onlyIds]) : rebuilt),
      };
      persist();
      campaigns.loaded = false; // refresh the Campaigns list next time it opens
      // The campaign now has its own id: the run record moves to it (so a reload finds it), and a resume will not publish again.
      clearBatch(globalThis.localStorage, userId(), batch.campaignId);
      batch = { ...batch, campaignId: draft.campaign.id, published: true };
      batchSave();
      }
      const done = `${draft.campaign.links.length} personal video${draft.campaign.links.length === 1 ? '' : 's'} ready.${lipsync?.error ? ` ${lipsync.error}` : lipsync?.failed?.length ? ` Lip-sync failed for ${lipsync.failed.length} contact${lipsync.failed.length === 1 ? '' : 's'}; they hear their greeting without it.` : ''}`;
      // Like Sendspark, one Generate also makes the page and every prospect's thumbnail.
      notice = '';
      progress = null;
      onStage('render', 0.4);
      // A subset run remakes only its own thumbnails; a resumed run only the ones the record says are not made yet.
      const thumbIds = targets.map((c) => String(c.id)).filter((id) => !resume || !['done', 'cached'].includes(batch.items.find((i) => i.id === id)?.steps?.thumb));
      let thumbs = '';
      if (thumbIds.length) {
        await makeThumbnails({ onProgress: (part) => onStage('render', 0.4 + 0.6 * part), ...(onlyIds || thumbIds.length < draft.contacts.length ? { only: thumbIds } : {}), onItem: ({ contactId, status }) => stepOf(contactId, 'thumb', status) });
        if (/^Stopped/.test(notice)) { batchUpdate((b) => batchSetState(b, 'stopped')); return false; } // Stop pressed while the thumbnails were made: its own message stays
        thumbs = /^Thumbnails ready/.test(notice) ? ' Thumbnails made.' : notice ? ` Thumbnails: ${notice}` : '';
      }
      notice = '';
      // The steps this campaign did not need to do for a prospect are finished, not waiting.
      targets.forEach((c) => { ['site', 'voice', 'lipsync'].forEach((k) => settle(c.id, k, 'cached')); });
      await holdIfPaused(abort?.signal); onStage('page');
      if (!(await publishCampaignPage({ quiet: true }))) { batchUpdate((b) => batchSetState(b, 'complete')); return false; } // the page failed: its message stays
      busy = '';
      // VO-09: a recorded name clip that does not fit the shared recording is not used; that prospect was voiced and hears the AI greeting. Say so, never silently.
      const tooLong = ineligibleClips(draft);
      const clipNotice = tooLong.length ? ` ${tooLong.length} recorded name clip${tooLong.length === 1 ? ' does' : 's do'} not fit in your shared recording (${tooLong.slice(0, 3).map((b) => b.name).join(', ')}${tooLong.length > 3 ? '…' : ''}), so ${tooLong.length === 1 ? 'that prospect hears' : 'those prospects hear'} the AI greeting instead. Shorten or replace the clip on the Voice step, or keep the AI greeting.` : '';
      notice = `Campaign published: ${done}${draft.campaign.page ? ' Their page is live.' : ''}${thumbs} Share each link below.${localVoiceNotice ? ` ${localVoiceNotice}` : ''}${clipNotice}`;
      if (scope.mode === 'only') {
        // One prospect again: say what happened to them, not the whole campaign.
        const left = failedProspects(draft).filter((f) => onlyIds.has(f.contactId));
        const who = targets.map((c) => [c.firstName, c.lastName].filter(Boolean).join(' ') || c.email).join(', ') || 'The prospect';
        notice = left.length ? `${who} is still not done: ${left.map((f) => f.reasons.join('; ')).join('; ')}. Nobody else was changed.` : `${who} is done.${thumbs} Nobody else was changed. Check the video, then share the link when you are happy with it.`;
      } else if (scope.skipped.length) {
        notice += ` ${scope.skipped.length} prospect${scope.skipped.length === 1 ? ' was' : 's were'} skipped (${summarizeReasons(scope.skipped)}); they keep the link they had.`;
      }
      batchUpdate((b) => batchSetState(b, 'complete'));
      onStage('done');
      render();
      return true;
    } catch (err) {
      if (err?.name === 'AbortError') { busy = ''; batchUpdate((b) => batchSetState(b, 'stopped')); notice = batch?.published ? 'Stopped. The campaign was already published; use Make thumbnails for any thumbnail still missing.' : 'Stopped. Nothing was published.'; render(); return false; }
      batchUpdate((b) => batchSetState(b, 'failed'));
      fail(err);
      return false;
    } finally {
      abort = null;
      progress = null;
      pauseReq = false; resumeWaiters = [];
    }
  }

  // Each prospect's state while the campaign is generated, and after it (VO-10 A): one row per prospect from the run record, with the step it is
  // on (website background, greeting voice, lip-sync if on, thumbnail) and whether it is ready, reused, failed or skipped. Rows 'Try again' / 'Regenerate' one prospect.
  function renderResumeBanner() {
    const left = pendingIds(batch).length;
    const bar = el('div', 'flex flex-wrap items-center gap-3 rounded-2xl border border-primary/25 bg-primary/[0.06] px-4 py-3 text-sm');
    bar.setAttribute('data-outreach-resume-banner', '');
    const go = button('Resume', { primary: true, small: true });
    go.setAttribute('data-outreach-resume-run', '');
    go.addEventListener('click', resumeSavedRun);
    const drop = button('Discard', { small: true });
    drop.setAttribute('data-outreach-discard-run', '');
    drop.addEventListener('click', () => { clearBatch(globalThis.localStorage, userId(), batch.campaignId); batch = null; render(); });
    bar.append(el('span', 'flex-1 text-white/85', `A generation was ${batch.state === 'paused' ? 'paused' : 'interrupted'} with ${left} prospect${left === 1 ? '' : 's'} left. Resume continues with those: everything already made is reused, nothing is made twice.`), go, drop);
    return bar;
  }

  function renderProgress() {
    const live = !!busy;
    const box = card(live ? 'Generating your videos' : 'Last generation', live ? 'Each prospect\u2019s intro is made in turn. Pause holds after the prospect it is on; Stop ends the run. Keep this tab open.' : 'What happened to each prospect. Try one again or regenerate it without touching the others.');
    box.setAttribute('data-outreach-progress', '');
    const c = batchCounts(batch);
    const inRun = c.total - c.skipped;
    const finished = c.ready + c.cached + c.failed;
    const bar = el('div', 'h-2 w-full overflow-hidden rounded-full bg-white/10');
    const fill = el('div', 'h-full rounded-full bg-primary transition-all');
    fill.style.width = `${inRun ? Math.round((finished / inRun) * 100) : 0}%`;
    bar.appendChild(fill);
    const state = batch.state === 'paused' ? ' Paused.' : batch.state === 'stopped' ? ' Stopped.' : '';
    const sum = el('p', 'text-xs text-secondary', `${c.ready + c.cached} ready${c.cached ? ` (${c.cached} reused)` : ''}, ${c.failed} failed, ${c.working + c.waiting} waiting, ${c.skipped} skipped, of ${c.total}.${state}${live && progress ? ` ${progress.phase}: ${progress.done} of ${progress.total}.` : ''}`);
    sum.setAttribute('data-outreach-progress-summary', '');
    box.append(bar, sum);
    const people = new Map(draft.contacts.map((p) => [String(p.id), p]));
    const rows = el('div', 'flex max-h-96 flex-col divide-y divide-white/5 overflow-y-auto text-sm');
    batch.items.slice(0, 500).forEach((item) => {
      const p = people.get(item.id);
      if (!p) return;
      const st = rowState(item);
      const row = el('div', 'flex flex-wrap items-center gap-3 py-2');
      row.setAttribute('data-outreach-progress-row', item.id);
      row.setAttribute('data-state', st);
      const tone = { ready: 'text-emerald-300', cached: 'text-emerald-300', failed: 'text-red-300', working: 'text-primary', waiting: 'text-white/40', skipped: 'text-white/40' }[st];
      const mark = { ready: '\u2713', cached: '\u2713', failed: '\u2717', working: '\u25cf', waiting: '\u25cb', skipped: '\u2013' }[st];
      row.append(el('span', 'w-40 truncate', [p.firstName, p.lastName].filter(Boolean).join(' ') || p.email), el('span', 'hidden w-32 truncate text-xs text-white/50 md:block', p.company || ''), el('span', `min-w-0 flex-1 truncate text-xs ${tone}`, `${mark} ${rowText(item)}`));
      if (!live) {
        if (st === 'failed' && retryPlan(draft, item.id)) {
          const again = button('Try again', { small: true });
          again.setAttribute('data-outreach-retry-prospect', item.id);
          again.addEventListener('click', () => retryProspect(item.id));
          row.appendChild(again);
        }
        const redo = button(st === 'skipped' ? 'Generate' : 'Regenerate', { small: true });
        redo.setAttribute('data-outreach-regenerate', item.id);
        redo.title = 'Makes this prospect again, reusing everything already made. Nobody else changes. Nothing is sent.';
        redo.addEventListener('click', () => regenerateProspect(item.id));
        row.appendChild(redo);
      }
      rows.appendChild(row);
    });
    box.appendChild(rows);
    return box;
  }

  function renderGenerate() {
    const wrap = el('div', 'flex flex-col gap-5');
    const top = card(draft.campaign ? 'Your campaign is live' : 'Generate videos',
      draft.campaign
        ? 'Send each contact their own link. It opens your video with their greeting and your booking button.'
        : 'Each contact’s greeting is voiced, the video is published, and every contact gets a personal link.', 1);
    const facts = el('div', 'grid grid-cols-2 md:grid-cols-4 gap-3');
    const personal = draft.kind !== 'same' && tokensIn(draft.greeting).length > 0;
    const named = draft.contacts.filter((c) => c.firstName).length;
    for (const [label, value] of [
      ['Contacts', draft.contacts.length],
      ['Greeted by name', personal ? named : 0],
      ['Voice', voiceSummary(draft.voice)],
      ['Booking button', draft.cta.enabled ? draft.cta.label : 'Off'],
    ]) {
      const f = el('div', 'rounded-xl border border-white/10 bg-white/[0.03] p-3');
      f.append(el('div', 'text-lg font-extrabold truncate', String(value)), el('div', 'text-xs text-secondary', label));
      facts.appendChild(f);
    }
    top.appendChild(facts);
    top.appendChild(el('p', 'text-xs text-white/50', 'What your prospects\u2019 pages record: that the page was opened, how far the video was watched and which buttons were clicked, tied to the personal link you send. Nothing is recorded for viewers whose browser sends Do Not Track or Global Privacy Control.'));
    if (personal) {
      const syncRow = el('label', 'flex items-start gap-3 text-sm');
      const syncOn = el('input'); syncOn.type = 'checkbox'; syncOn.checked = !!draft.voice.lipsync; syncOn.className = 'mt-1';
      syncOn.setAttribute('data-outreach-lipsync', '');
      syncOn.addEventListener('change', () => { draft.voice = { ...draft.voice, lipsync: syncOn.checked }; persist(); });
      const txt = el('span', '');
      txt.append(el('span', 'font-bold', 'Lip-sync the greeting'), el('span', 'block text-xs text-secondary', 'Your mouth says each contact\u2019s name. Paid: one MuAPI lip-sync video per distinct greeting, on top of the voice. Leave a pause at the start of your recording.'));
      syncRow.append(syncOn, txt);
      top.appendChild(syncRow);
    }
    // Who the next Generate covers (VO-10 A): the approved prospects when there are any, else everyone, said in words before anything runs.
    const scope = !busy && draft.contacts.length ? generationScope({ contacts: draft.contacts, review: draft.campaign ? buildReview(draft) : null }) : null;
    if (scope?.note) {
      const note = el('p', 'rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2 text-xs text-white/70', scope.note);
      note.setAttribute('data-outreach-scope-note', scope.mode);
      top.appendChild(note);
    }
    const actions = el('div', 'flex flex-wrap gap-2');
    if (busy && abort) {
      if (pauseReq && batch?.state === 'paused') {
        const resume = button('Resume', { primary: true });
        resume.setAttribute('data-outreach-resume', '');
        resume.addEventListener('click', resumeWaitingRun);
        actions.appendChild(resume);
      } else if (batch) {
        const pause = button(pauseReq ? 'Pausing\u2026' : 'Pause');
        pause.setAttribute('data-outreach-pause', '');
        pause.disabled = pauseReq;
        pause.title = 'Finishes the prospect it is on, then holds. Resume continues; nothing finished is lost.';
        pause.addEventListener('click', pauseRun);
        actions.appendChild(pause);
      }
      const stop = button('Stop');
      stop.setAttribute('data-outreach-stop', '');
      stop.addEventListener('click', stopWork);
      actions.appendChild(stop);
    } else {
      const gen = button(draft.campaign ? (scope?.mode === 'approved' ? `Regenerate ${scope.ids.length} approved and republish` : 'Regenerate and republish') : 'Generate campaign', { primary: !draft.campaign });
      gen.setAttribute('data-outreach-generate', '');
      gen.disabled = !!busy || [1, 2, 3, 4].some((s) => stepErrors(draft, s).length);
      gen.addEventListener('click', () => generateCampaign());
      actions.appendChild(gen);
      if (scope?.mode === 'approved') {
        const everyone = button('Generate everyone instead');
        everyone.setAttribute('data-outreach-generate-everyone', '');
        everyone.disabled = gen.disabled;
        everyone.addEventListener('click', () => generateCampaign({ only: null }));
        actions.appendChild(everyone);
      }
    }
    if (draft.campaign) {
      const csv = button('Download .csv of links');
      csv.addEventListener('click', async () => {
        const { linksCsv } = await import('../lib/editor/personalize/perContact.js');
        downloadText(`${(draft.name || 'campaign').replace(/[^\w-]+/g, '_')}-links.csv`, linksCsv(draft.campaign.links.map((l) => ({ ...l, link: linkOf(l) }))));
      });
      const open = button('Open landing page');
      open.addEventListener('click', () => window.open(draft.campaign.links[0] ? linkOf(draft.campaign.links[0]) : draft.campaign.url, '_blank', 'noopener'));
      const engage = button('See engagement');
      engage.setAttribute('data-outreach-see-engagement', '');
      engage.addEventListener('click', () => container.querySelector('[data-outreach-prospects]')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
      const shareAll = button('Share campaign', { primary: true });
      shareAll.setAttribute('data-outreach-share-campaign', '');
      shareAll.disabled = !draft.campaign.links[0];
      shareAll.addEventListener('click', () => { if (draft.campaign.links[0]) openShare(draft.campaign.links[0]); });
      const pack = button('Download share pack (.zip)');
      pack.setAttribute('data-outreach-share-pack', '');
      pack.disabled = !!busy;
      pack.addEventListener('click', downloadSharePack);
      actions.append(csv, open, engage, shareAll, pack);
    }
    top.appendChild(actions);
    wrap.appendChild(top);
    if (attentionList().length) wrap.appendChild(renderAttention());
    if (!draft.campaign && draft.contacts.length) wrap.appendChild(renderMergeQa());
    if (batch && batch.campaignId === batchKeyId() && !draft.contacts.every((p) => !batch.items.some((i) => i.id === String(p.id)))) {
      if (!busy && isResumable(batch)) wrap.appendChild(renderResumeBanner());
      wrap.appendChild(renderProgress());
    }

    if (draft.campaign) {
      if (linkStats.id !== draft.campaign.id && !linkStats.loading) setTimeout(loadLinkStats, 0);
      // The prospect table (src/components/outreach/ProspectTable.js), like Sendspark's dynamic-video prospect list.
      const list = card('Generated videos', 'Each prospect\u2019s own video, thumbnail and page. Share or send it from their row; you\u2019ll see who watched and how much.', 2);
      list.setAttribute('data-outreach-prospects', '');
      const contactOfLink = (l) => draft.contacts.find((c) => c.id === l.contactId) || {};
      const links = draft.campaign.links.map((l) => ({ ...l, heard: draft.nameClipsPublished?.[l.contactId] ? `${nameLine(contactOfLink(l))} (your own recorded clip)` : l.voiced ? fillTemplate(draft.greeting, contactValues(contactOfLink(l)), draft.fallbacks).trim() : '' }));
      list.appendChild(renderProspectTable({
        links, contacts: draft.contacts, total: draft.contacts.length,
        stats: linkStats.byContact, filter: prospectFilter,
        savedProfileName: (c) => { pullSavedProfilesOnce(); return sharedPayloadFor(userId(), c.website)?.business?.name || ''; },
        setFilter: (k) => { prospectFilter = k; render(); },
        onAddProspects: () => { goStep(4, ''); },
        share: (l) => openShare(l),
        remove: (l) => removeProspect(l),
        menu: (l) => {
          const c = contactOfLink(l);
          const sent = () => markSent(l);
          return [
            { label: 'Copy link', attr: 'data-outreach-copy-link', onClick: async (_e, item) => { try { await navigator.clipboard.writeText(linkOf(l)); item.textContent = 'Copied'; } catch { window.prompt('Copy this link:', linkOf(l)); } sent(); } },
            { label: 'Copy email', attr: 'data-outreach-copy-email', onClick: (_e, item) => { copyEmail(l, item); sent(); } },
            { label: 'Gmail', attr: 'data-outreach-gmail', href: gmailUrl(emailOf(l)), onClick: sent },
            { label: 'Outlook', attr: 'data-outreach-outlook', href: outlookUrl(emailOf(l)), onClick: sent },
            ...(l.email ? [{ label: 'Email app', attr: 'data-outreach-mailto', href: mailtoUrl(emailOf(l)), onClick: sent }] : []),
            { label: 'LinkedIn', attr: 'data-outreach-linkedin', onClick: async (_e, item) => {
              const msg = linkedinMessage({ contact: c, link: linkOf(l), fallbacks: draft.fallbacks });
              window.open(c.linkedin || 'https://www.linkedin.com/messaging/', '_blank', 'noopener');
              try { await navigator.clipboard.writeText(msg); item.textContent = 'Message copied'; } catch { window.prompt('Copy this message:', msg); }
              sent();
            } },
            { label: 'Download MP4', attr: 'data-outreach-mp4', disabled: !!busy, onClick: () => downloadContactVideo(l) },
            { label: 'Regenerate this video', attr: 'data-outreach-regenerate', disabled: !!busy, onClick: () => regenerateProspect(l.contactId) },
          ];
        },
      }));
      wrap.appendChild(list);
      wrap.appendChild(campaignReview.renderReview());
      wrap.appendChild(renderLookComparison());
      wrap.appendChild(renderFollowUp());
      wrap.appendChild(renderPushCard());
      wrap.appendChild(renderLandingCard());
      wrap.appendChild(pageReview.renderCard());
      wrap.appendChild(renderEmailCard());
      wrap.appendChild(renderAlertsCard());
      if (draft.cta?.live) wrap.appendChild(renderLiveCallsCard());
    }
    return wrap;
  }

  // Compare the two looks: how many prospects of each opened their page. Counts only, with the sample size.
  function renderLookComparison() {
    const box = el('div', '');
    const links = draft.campaign?.links || [];
    if (!links.some((l) => l.thumbVariant)) return box;
    const stats = linkStats.byContact;
    const card_el = card('Thumbnail looks compared', 'Prospects were split between two looks by a fixed rule. These are counts of what was recorded, not a prediction.', 2);
    card_el.setAttribute('data-outreach-look-compare', '');
    if (!stats) { card_el.appendChild(el('p', 'text-xs text-white/55', 'Engagement is not available yet. It appears here once prospects open their pages.')); box.appendChild(card_el); return box; }
    import('../lib/outreach/thumbnail.js').then((T) => T.templateBridge()).then((B) => {
      const names = Object.fromEntries(B.outreachTemplates().map((t) => [t.id, t.name]));
      const group = (id) => links.filter((l) => l.thumbVariant === id);
      const stat = (id) => { const g = group(id); const n = (f) => g.filter((l) => (stats[l.contactId]?.[f] || 0) > 0).length; return { id: `${id}: ${names[g[0]?.thumbLook] || 'Classic'}`, sent: g.length, clicks: n('views'), played: n('plays'), buttonClicks: n('ctaClicks'), leads: n('leads') }; };
      const rep = B.reportAb([stat('A'), stat('B')]);
      rep.variants.forEach((v) => card_el.appendChild(el('p', 'text-sm text-white/80', `${v.id}: ${v.sent} prospect${v.sent === 1 ? '' : 's'}, ${v.clicks} opened their page${v.rate === null ? '' : ` (${Math.round(v.rate * 100)}%${v.low === null ? '' : `, range ${Math.round(v.low * 100)}-${Math.round(v.high * 100)}%`})`}`)));
      rep.variants.forEach((v) => card_el.appendChild(el('p', 'text-[11px] text-white/60', `${v.id}: ${v.played ?? 0} played the video, ${v.buttonClicks ?? 0} clicked the button, ${v.leads ?? 0} left details (out of ${v.sent}).`)));
      card_el.appendChild(el('p', 'text-[11px] text-white/50', `${rep.note} A page open can also come from a link preview, so treat small differences with care.`));
    }).catch(() => { card_el.appendChild(el('p', 'text-xs text-white/55', 'The comparison could not be loaded. Reload the page to try again; your campaign is not affected.')); });
    box.appendChild(card_el);
    return box;
  }

  // Delete a prospect from a generated campaign (a test or sample contact): their row, link and thumbnail go.
  function removeProspect(l) {
    if (!window.confirm(`Delete ${l.name || 'this prospect'} from this campaign? Their row and link are removed here.`)) return;
    draft.contacts = draft.contacts.filter((c) => c.id !== l.contactId);
    draft.campaign = { ...draft.campaign, links: draft.campaign.links.filter((x) => x.contactId !== l.contactId) };
    persist();
    notice = `${l.name || 'Prospect'} deleted.`;
    render();
  }

  async function loadLinkStats() {
    const id = draft.campaign?.id;
    if (!id) return;
    linkStats = { id, loading: true, byContact: null };
    try {
      const { fetchVideoStats } = await import('../lib/editor/publish/publishClient.js');
      const rows = await fetchVideoStats(await ownerClient(), id);
      linkStats = { id, loading: false, byContact: Object.assign(Object.create(null), Object.fromEntries(rows.filter((r) => r.contactId).map((r) => [r.contactId, r]))) }; // prototype-free: a contact id is data
      if (step === 5 && !busy) render();
    } catch {
      linkStats = { id, loading: false, byContact: null }; // stats are optional here
    }
  }

  // ---- One contact's video as a file -------------------------------------------
  async function downloadContactVideo(l) {
    const { renderContactVideo, contactVideoName } = await import('../lib/outreach/contactVideo.js');
    const contact = contactOf(l);
    abort = new AbortController();
    try {
      setBusy(`Making ${l.name || 'the contact'}\u2019s video…`);
      const blob = await renderContactVideo({
        campaignId: draft.campaign.id, contact, backgroundUrl: backgroundShotFor(draft, contact), signal: abort.signal,
        onProgress: (p) => { busy = `Making ${l.name || 'the contact'}\u2019s video… ${Math.round((p || 0) * 100)}%`; const b = container.querySelector('[data-outreach-busy]'); if (b) b.textContent = busy; },
      });
      const { downloadBlob } = await import('../lib/editor/remotion/exportClient.js');
      downloadBlob(blob, `${contactVideoName(draft.name, contact)}.${/webm/.test(blob.type) ? 'webm' : 'mp4'}`);
      busy = ''; abort = null; notice = `Downloaded ${l.name || 'the contact'}\u2019s video.`;
      render();
    } catch (err) {
      abort = null;
      if (err?.name === 'AbortError') { busy = ''; notice = 'Stopped.'; render(); return; }
      fail(err);
    }
  }

  // ---- Landing page (like Sendspark, the page belongs to this dynamic video) -----------------------
  // draft.page = { template, editor } is one of your 33 landing page designs, edited right here (Edit page).
  // Generate publishes it once as the campaign's page, whose video is the campaign's personal player, so each
  // prospect sees their own video in it. Every later change updates that page, so every prospect's link shows it
  // straight away. Nothing is saved in Video Pages (src/lib/outreach/landingPage.js builds the links).
  const designs = { loaded: false, loading: false, list: [], error: '' };
  let tpl = null; // src/lib/landingPages/templates.js, loaded with the designs
  async function loadDesigns() {
    if (designs.loading || designs.loaded) return;
    designs.loading = true;
    try {
      tpl = await import('../lib/landingPages/templates.js');
      designs.list = tpl.TEMPLATES.filter((t) => t.editable);
      await adoptOldPage();
    } catch (err) { designs.error = err?.message || 'Could not load the landing pages.'; }
    designs.loaded = true;
    designs.loading = false;
    render();
  }
  // A draft from before the page belonged to the video pointed at a page saved in Video Pages: take its content.
  async function adoptOldPage() {
    const id = draft.pageId;
    if (!id) return;
    try {
      const { listPages } = await import('../lib/landingPages/client.js');
      const row = (await listPages(await ownerClient(), globalThis.window?.Clerk?.user?.id)).find((r) => r.id === id);
      if (row?.config?.editor) draft.page = cleanPage({ template: row.config.template, editor: row.config.editor });
    } catch { /* signed out or offline: the plain video page until a design is chosen */ }
    delete draft.pageId;
    persist();
  }
  const designOf = (id) => designs.list.find((t) => t.id === id) || null;
  // The page as it stands: your edits, else the design as it comes.
  const pageEditorData = (page = draft.page) => (page ? page.editor || designOf(page.template)?.editorData || null : null);
  const pageName = () => designOf(draft.page?.template)?.name || 'Your landing page';
  const livePage = () => (draft.campaign?.page?.url ? draft.campaign.page : null);

  // Live page previews; dropped whenever the step is drawn again.
  const previewHandles = [];
  const dropPreviewHandles = () => previewHandles.splice(0).forEach((h) => h.destroy());
  // Your own video (and the first prospect's name) in the page, so a design is judged with the real thing in it.
  const previewWith = () => {
    const url = String(draft.video?.url || '');
    const first = draft.contacts[0];
    const poster = draft.campaign?.links?.find((l) => l.thumbnailUrl && !/\.gif(\?|$)/i.test(l.thumbnailUrl))?.thumbnailUrl || null;
    return {
      ...(/^https:\/\//i.test(url) ? { page: { title: draft.name || '', video_url: url, poster_url: poster } } : {}),
      ...(first ? { tokens: { ...(first.firstName ? { firstname: first.firstName } : {}), ...(first.company ? { company: first.company } : {}) } } : {}),
    };
  };
  const pagePreview = (host, width) => {
    const data = pageEditorData();
    if (!data) return;
    import('../lib/landingPages/designPreview.js').then((m) => { previewHandles.push(m.attachDesignPreview(host, data, previewWith())); if (width) host.style.width = width; });
  };
  const PLAIN_CARD = { id: '', name: 'Plain video page', description: 'Just the personal video, header, message and your booking button.', theme: { bg: '#111318', accent: '#d9ff00' }, layout: 'minimal' };

  // Every change to the page lands on the video; once the campaign is out, its page is updated too.
  async function setPage(page) {
    draft.page = page ? cleanPage(page) : null;
    persist();
    if (draft.campaign?.url && (draft.page || draft.campaign.page)) await publishCampaignPage();
    else render();
  }

  // The landing page chooser (src/components/landing/TemplateChooser.js): your designs, or the plain video page.
  async function chooseLandingPage() {
    if (!designs.loaded) await loadDesigns();
    const page = draft.page;
    const { openTemplateChooser } = await import('./landing/TemplateChooser.js');
    openTemplateChooser({
      title: 'Choose a landing page',
      subtitle: 'The page belongs to this video. After choosing, click Edit page to change its words, pictures and sections; your recording plays in it, and each prospect sees their own video.',
      groups: [['No landing page', [PLAIN_CARD]], ['Your landing pages', designs.list]],
      selected: page?.template || '',
      preview: previewWith(),
      onPick: (id) => {
        if (id === (page?.template || '')) return;
        if (page?.editor && !window.confirm('Replace your edited page? Your changes to it will be lost.')) return;
        setPage(id ? { template: id, editor: null } : null);
      },
    });
  }

  function openPageEditor() {
    if (!draft.page) return;
    const template = draft.page.template;
    import('../lib/landingPages/pickerModal.js').then(({ openLandingPagePicker }) => openLandingPagePicker({
      video: draft.video?.url ? { url: draft.video.url, title: draft.name || 'My outreach video', duration: draft.video.duration, studio: 'outreach' } : null,
      template,
      data: pageEditorData(),
      saveLabel: livePage() ? 'Save and update every link' : 'Save page',
      onEdit: (editor) => setPage({ template, editor }),
    }));
  }

  /**
   * The landing page of this video: its live picture, "Choose landing page" (the Video Pages chooser,
   * src/components/landing/TemplateChooser.js, with your 33 designs) and "Edit page" (the visual editor
   * with your recording in it).
   */
  function pagePicker() {
    const wrap = el('div', 'flex min-w-0 flex-col gap-2');
    wrap.setAttribute('data-outreach-my-pages', '');
    if (!designs.loaded) { loadDesigns(); wrap.appendChild(el('p', 'text-xs text-secondary', 'Loading your landing pages…')); return wrap; }
    const page = draft.page;
    const design = designOf(page?.template);
    const row = el('div', 'flex flex-wrap items-center gap-3 rounded-xl border border-white/10 bg-white/[0.04] p-2.5');
    const sw = el('div', 'h-12 w-20 shrink-0 overflow-hidden rounded-lg p-1.5 flex items-center justify-center');
    if (page && design) { sw.className = 'shrink-0'; pagePreview(sw, '128px'); }
    else {
      sw.style.background = PLAIN_CARD.theme.bg; sw.style.color = PLAIN_CARD.theme.accent;
      if (wireframe) sw.innerHTML = wireframe(PLAIN_CARD.layout); else import('../lib/landingPages/wireframes.js').then((m) => { wireframe = m.wireframeSvg; sw.innerHTML = wireframe(PLAIN_CARD.layout); });
    }
    const name = el('div', 'min-w-0 flex-1');
    name.append(
      el('div', 'truncate text-sm font-bold', design ? design.name : 'Plain video page'),
      el('div', 'truncate text-[11px] text-secondary', design ? (page.editor ? 'Your edited page' : design.description) : 'No landing page: prospects open the personal video page.'),
    );
    const choose = button('Choose landing page', { small: true, primary: !page });
    choose.setAttribute('data-outreach-choose-page', '');
    choose.disabled = !!busy;
    choose.addEventListener('click', chooseLandingPage);
    row.append(sw, name, choose);
    if (page && design) {
      const edit = button('Edit page', { small: true, primary: true });
      edit.setAttribute('data-outreach-edit-page', '');
      edit.title = 'Change the words, pictures and sections; your recording plays in the video';
      edit.disabled = !!busy;
      edit.addEventListener('click', openPageEditor);
      row.appendChild(edit);
    }
    wrap.appendChild(row);
    const live = livePage();
    if (live && page) {
      const links = el('div', 'flex flex-wrap items-center gap-3 px-1');
      const a = el('a', 'text-xs font-bold text-primary underline', 'Open the live page'); a.href = live.url; a.target = '_blank'; a.rel = 'noopener';
      links.append(a, el('span', 'text-[11px] text-secondary', 'Changes update every prospect’s link straight away.'));
      wrap.appendChild(links);
    }
    if (designs.error) wrap.appendChild(el('p', 'text-xs text-amber-300', designs.error));
    return wrap;
  }
  let wireframe = null;

  function renderLandingCard() {
    const box = card('Landing page', 'Every prospect’s link opens this page with their own personal video. Change it here and every link shows the change straight away.');
    box.setAttribute('data-outreach-landing', '');
    box.appendChild(pagePicker());
    return box;
  }

  // Publish (or update) the campaign's page: your page, with the campaign's personal player as its video.
  // With the plain video page chosen, the links go back to the player page. Returns false when it failed.
  async function publishCampaignPage({ quiet = false } = {}) {
    if (!draft.campaign?.url) return true;
    if (!(await gate('landing pages'))) return false;
    abort = null;
    try {
      const [{ createPage, updatePage, setPagePublished, pageUrl }, { landingLink }] = await Promise.all([
        import('../lib/landingPages/client.js'),
        import('../lib/outreach/landingPage.js'),
      ]);
      const existing = draft.campaign.page;
      if (!draft.page) {
        if (!existing) return true;
        if (!quiet) setBusy('Switching to the plain video page…');
        if (existing.id) { try { await setPagePublished(await ownerClient(), existing.id, false); } catch { /* the links no longer point at it */ } }
        draft.campaign = { ...draft.campaign, page: null, links: draft.campaign.links.map(({ pageLink, ...l }) => l) };
        persist();
        if (!quiet) { busy = ''; notice = 'Every prospect’s link now opens the plain video page.'; render(); }
        return true;
      }
      if (!quiet) setBusy('Updating your landing page…');
      if (!tpl) tpl = await import('../lib/landingPages/templates.js');
      // The design straight from the templates: the Page step (which loads the list) may not have been opened.
      const design = tpl.TEMPLATES.find((t) => t.editable && t.id === draft.page.template);
      const data = draft.page.editor || design?.editorData || null;
      if (!data) throw new Error('That landing page design was not found. Choose your landing page again.');
      const client = await ownerClient();
      const title = String(draft.name || '').trim() || pageName();
      const config = { ...tpl.defaultConfig(draft.page.template, { title }), editor: JSON.parse(JSON.stringify(data)) };
      const poster = draft.campaign.links.find((l) => l.thumbnailUrl && !/\.gif(\?|$)/i.test(l.thumbnailUrl))?.thumbnailUrl || null;
      let row;
      if (existing?.id) {
        // A newly made picture refreshes the page's cover; without one the existing cover stays.
        row = await updatePage(client, existing.id, { config, published: true, ...(poster ? { posterUrl: poster } : {}) });
      } else {
        row = await createPage(client, {
          title,
          videoUrl: draft.campaign.url,
          posterUrl: poster,
          duration: draft.video?.duration || null,
          source: { kind: 'outreach', studio: 'outreach', id: draft.campaign.id },
          config,
        }, { linkVideo: false }); // Outreach has its own per-contact analytics and alerts, so its page does not publish a second video record
        await setPagePublished(client, row.id, true);
      }
      const url = pageUrl(row.id);
      draft.campaign = {
        ...draft.campaign,
        page: { id: row.id, url },
        links: draft.campaign.links.map((l) => ({ ...l, pageLink: landingLink(url, l.link, contactOf(l), research.landingTokensFor(contactOf(l))) })),
      };
      persist();
      await syncPagePosters();
      if (!quiet) { busy = ''; notice = 'Updated: every prospect’s link shows the new page.'; render(); }
      return true;
    } catch (err) { fail(err); return false; }
  }

  // ---- Email and thumbnails ------------------------------------------------
  // The link a contact is sent: their page on the chosen landing page design, else the player page.
  // A prospect's own published page wins over the campaign page; otherwise the campaign page, otherwise the player page.
  // After the owner publishes personal landing pages (Draft pages card), a prospect's link is their published page (/p/<page>?c=<contact>); before that it is unchanged.
  // `pageOf` is the address itself; `linkOf` is what is copied and sent: a plain /watch/ link also carries the prospect's own thumbnail so their social preview shows it (withPreviewThumb).
  // The published-link lookup is built once and reused for every prospect in one synchronous pass (a render, a CSV, a copy-all), then dropped: it is keyed on the identity of the draft pieces it
  // reads, cleared on the next microtask and at the start of every render(), so a page that was just unpublished or held is never served from an old copy.
  let publishedMemo = null;
  const publishedLookup = () => {
    const k = [draft, draft.personalPages, draft.contacts, draft.campaign?.links, draft.campaign?.page];
    if (!publishedMemo || publishedMemo.k.some((x, i) => x !== k[i])) {
      publishedMemo = { k, map: publishedLinkLookup(draft) };
      Promise.resolve().then(() => { publishedMemo = null; });
    }
    return publishedMemo.map;
  };
  const pageOf = (l) => draft.prospectPages?.[l.contactId]?.link || publishedPageUrl(draft, l, publishedLookup()) || l.pageLink || l.link;
  const linkOf = (l) => withPreviewThumb(pageOf(l), l);
  const contactOf = (l) => draft.contacts.find((c) => c.id === l.contactId) || { email: l.email, company: l.company };
  // Each prospect's link opens a page whose player shows THEIR thumbnail as its cover (the contact row's `image`; see setContactPosters).
  // Quiet and best-effort: a failure leaves the page's shared cover in place.
  async function syncPagePosters() {
    const page = draft.campaign?.page;
    if (!page?.id) return;
    const rows = (draft.campaign.links || []).map((l) => {
      const image = l.stillUrl && /^https:/i.test(l.stillUrl) ? l.stillUrl : (/^https:/i.test(l.thumbnailUrl || '') && !/\.gif(\?|$)/i.test(l.thumbnailUrl) ? l.thumbnailUrl : '');
      return { id: String(l.contactId || ''), image };
    }).filter((r) => r.image);
    if (!rows.length) return;
    try {
      const { setContactPosters } = await import('../lib/landingPages/client.js');
      await setContactPosters(await ownerClient(), page.id, rows);
    } catch { /* the page keeps its shared cover */ }
  }
  const emailOf = (l) => emailFor({ email: draft.email, fallbacks: draft.fallbacks, contact: contactOf(l), link: linkOf(l), thumbnailUrl: l.thumbnailUrl, thumbVariant: l.thumbnailUrl ? thumbnailTag(l) : '' });

  let prospectFilter = 'all';
  // "Sent" (prospect table): you sent this prospect their video (copied their email or link, opened Gmail…).
  function markSent(l) {
    const link = draft.campaign?.links?.find((x) => x.contactId === l.contactId);
    if (!link || link.sentAt) return;
    link.sentAt = new Date().toISOString();
    persist();
    setTimeout(() => { if (step === 5 && !busy) render(); }, 400);
  }

  async function copyEmail(l, btn) {
    const e = emailOf(l);
    try {
      if (globalThis.ClipboardItem && navigator.clipboard?.write) {
        await navigator.clipboard.write([new ClipboardItem({
          'text/html': new Blob([e.html], { type: 'text/html' }),
          'text/plain': new Blob([e.text], { type: 'text/plain' }),
        })]);
      } else {
        await navigator.clipboard.writeText(e.text);
      }
      btn.textContent = 'Copied: paste into your email';
    } catch {
      window.prompt('Copy this email:', e.text);
    }
  }

  // The picture behind the bubble for a contact (website backgrounds), else none.
  const siteShotFor = (c) => (usesBackground(draft) ? backgroundShotFor(draft, c) || fallbackShotFor(draft) : '');

  // The prospect's own logo, found on their website (the thumbnail's logo setting decides whether it is used).
  const logoFor = (c) => research.approvedLogoFor(c) || draft.siteLogos?.[siteKey(c.website)] || '';

  // `only`: contact ids to make a thumbnail for (everyone else keeps theirs).
  let failedThumbs = [];
  async function makeThumbnails({ onProgress = () => {}, only = null, missingOnly = false, onItem = null } = {}) {
    const T = await import('../lib/outreach/thumbnail.js');
    const settings = T.thumbSettings(draft.email.thumb);
    abort = new AbortController();
    const signal = abort.signal;
    failedThumbs = only ? failedThumbs.filter((id) => !only.includes(id)) : [];
    // A prospect is recorded 'done' in the run record only after their thumbnail address is saved with the draft (persist), so a reload never finds one without the other.
    const doneFlush = createDoneFlusher({ persist, record: (contactId) => onItem?.({ contactId, status: 'done' }) });
    try {
      // Logos come from capturing each contact's website (the same capture as website backgrounds).
      // (Trying one prospect again: only their site, so no other prospect's website is tried again.)
      const logoSites = only ? draft.contacts.filter((c) => only.includes(String(c.id))).map((c) => siteKey(c.website)).filter(Boolean) : null;
      if (settings.logoMode === 'prospect' && sitesToCapture(draft).some((site) => !draft.siteShots[site] && (!logoSites || logoSites.includes(site)))) {
        await captureSites({ requireFallback: false, ...(logoSites ? { only: logoSites } : {}) });
      }
      setBusy('Reading your video…');
      onProgress(0.05);
      const duration = draft.video.duration || 0;
      const still = settings.type === 'static';
      const frames = await T.grabFrames(draft.video.url, T.frameTimes(settings, duration || Infinity), still ? { width: T.THUMB_W, height: T.THUMB_H, signal } : { signal });
      const made = new Map();
      const links = draft.campaign.links;
      for (let i = 0; i < links.length; i += 1) {
        if (signal.aborted) throw Object.assign(new Error('stopped'), { name: 'AbortError' });
        if (only && !only.includes(String(links[i].contactId))) continue;
        if (missingOnly && links[i].thumbnailUrl) continue;
        await holdIfPaused(signal);
        onItem?.({ contactId: String(links[i].contactId), status: 'work' });
        onProgress(0.15 + (0.85 * i) / links.length);
        const c = contactOf(links[i]);
        try {
        const text = T.thumbnailText(draft.email.thumbText, c, draft.fallbacks);
        const extras = research.thumbExtrasFor(c, settings); // a colour and/or product or service picture you chose for this prospect
        // A/B: one of two looks, by a fixed rule from the campaign and contact (the same prospect always gets the same look).
        let look = settings.template; let variantId = '';
        if (settings.abTemplate && settings.abTemplate !== settings.template) {
          const B = await T.templateBridge();
          const which = B.assignVariant(String(draft.campaign?.id || draft.name || 'c'), String(links[i].contactId), 2);
          variantId = which === 0 ? 'A' : 'B'; look = which === 0 ? settings.template : settings.abTemplate;
        }
        extras.settings = { ...extras.settings, template: look };
        const site = extras.image || T.thumbBackground(settings, siteShotFor(c));
        const logo = T.thumbLogo(settings, logoFor(c));
        const personalLink = pageOf(links[i]);
        const layoutId = T.layoutFor(settings, draft.email, c.id); // theirs alone, or the campaign's
        const pictureSettings = { ...extras.settings, layout: layoutId };
        const tokens = research.landingTokensFor(c);
        // A layout shows the prospect's own words and QR, so each prospect has their own picture; the classic design is shared by prospects whose words and pictures match.
        const qrNeeded = !!look && (await T.templateBridge()).templateNeedsQr(look);
        const key = `${T.thumbnailKey(text, site, logo)}${qrNeeded ? `|qr:${personalLink}` : ''}|${extras.settings.bannerColor}|${extras.settings.textColor}|${extras.settings.fontFamily || ''}|${layoutId}${layoutId || pictureSettings.overlay?.length ? `|${c.id}` : ''}${extras.settings.template ? `|${extras.settings.template}|${[c.firstName, c.lastName, c.company, c.website, tokens.industry, tokens.city].join('~')}` : ''}`;
        if (!made.has(key)) {
          setBusy(`Making ${still ? 'thumbnails' : 'GIF thumbnails'} ${i + 1} of ${links.length}…`);
          // A GIF also gets its first frame as a still, for Outlook on Windows (which shows only that frame).
          const set = await T.renderThumbnailSet({ frames, siteUrl: site, logoUrl: logo, text, settings: pictureSettings, seconds: duration, signal, contact: { ...c, ...tokens }, ...(qrNeeded ? { qrLink: personalLink } : {}), ...(layoutId || pictureSettings.overlay?.length ? { fallbacks: draft.fallbacks, pictureUrl: extras.image, shotUrl: siteShotFor(c), qrLink: layoutId ? personalLink : '' } : {}) });
          const stamp = `${Date.now().toString(36)}-${(globalThis.crypto?.randomUUID?.() || String(Math.random()).slice(2)).replace(/-/g, "").slice(0, 16)}`; // random: a public thumbnail address must not be guessable
          const mainUrl = await uploadWithRetry(new File([set.main], `thumb-${stamp}.${still ? 'jpg' : 'gif'}`, { type: set.main.type }));
          const stillUrl = set.still ? await uploadWithRetry(new File([set.still], `thumb-${stamp}-still.jpg`, { type: 'image/jpeg' })) : mainUrl;
          made.set(key, { mainUrl, stillUrl });
        }
        links[i] = { ...links[i], thumbnailUrl: made.get(key).mainUrl, stillUrl: made.get(key).stillUrl, thumbVariant: variantId, thumbLook: look || '' };
        doneFlush.add(String(links[i].contactId));
        } catch (err) {
          // One prospect's picture failing must not lose the others: carry on and offer a retry for just these.
          if (err?.name === 'AbortError' || signal.aborted) throw err;
          failedThumbs.push(String(links[i].contactId));
          onItem?.({ contactId: String(links[i].contactId), status: 'failed' });
        }
      }
      persist();
      doneFlush.flush();
      await syncPagePosters();
      busy = ''; abort = null;
      notice = `Thumbnails ready: ${made.size} ${still ? 'image' : 'GIF'}${made.size === 1 ? '' : 's'} for ${links.length - failedThumbs.length} of ${links.length} contact${links.length === 1 ? '' : 's'}.${failedThumbs.length ? ` ${failedThumbs.length} could not be made: use Retry failed.` : ''}`;
      render();
    } catch (err) {
      abort = null;
      if (err?.name === 'AbortError') { busy = ''; persist(); doneFlush.flush(); notice = 'Stopped. Contacts done so far keep their thumbnails.'; render(); return; }
      fail(/tainted|SecurityError/i.test(String(err?.message || err?.name)) ? new Error('The browser could not read your video to make thumbnails. Upload the video again and retry.') : err);
    }
  }

  // Every finished picture in one .zip (a GIF and, for GIFs, its Outlook still), named by prospect.
  async function downloadThumbnailZip(btn) {
    const label = btn.textContent;
    btn.disabled = true; btn.textContent = 'Preparing…';
    try {
      const { createZip, safeFileName } = await import('../lib/outreach/zipStore.js');
      const files = []; const missed = []; const used = new Set(); const fetched = new Map();
      const get = async (url) => { if (!fetched.has(url)) { const r = await fetch(url); if (!r.ok) throw new Error(`HTTP ${r.status}`); fetched.set(url, new Uint8Array(await r.arrayBuffer())); } return fetched.get(url); };
      const links = draft.campaign.links.filter((l) => l.thumbnailUrl);
      for (let i = 0; i < links.length; i += 1) {
        btn.textContent = `Preparing ${i + 1}/${links.length}…`;
        const l = links[i];
        const base = safeFileName(String(l.name || `prospect-${i + 1}`)) || `prospect-${i + 1}`;
        const name = (suffix, url) => { let n = `${base}-${suffix}.${/\.gif(\?|$)/i.test(url) ? 'gif' : 'jpg'}`; for (let k = 2; used.has(n); k += 1) n = `${base}-${k}-${suffix}.${/\.gif(\?|$)/i.test(url) ? 'gif' : 'jpg'}`; used.add(n); return n; };
        // One picture that cannot be fetched is left out and named afterwards; it must not stop everyone else's.
        try { files.push({ name: name('thumbnail', l.thumbnailUrl), data: await get(l.thumbnailUrl) }); } catch { missed.push(l.name || `prospect ${i + 1}`); }
        if (l.stillUrl && l.stillUrl !== l.thumbnailUrl) { try { files.push({ name: name('outlook-still', l.stillUrl), data: await get(l.stillUrl) }); } catch { missed.push(`${l.name || `prospect ${i + 1}`} (Outlook still)`); } }
      }
      if (!files.length) throw new Error('none of the thumbnails could be downloaded');
      const { downloadBlob } = await import('../lib/editor/remotion/exportClient.js');
      downloadBlob(new Blob([createZip(files)], { type: 'application/zip' }), `${(draft.name || 'campaign').replace(/[^\w-]+/g, '_')}-thumbnails.zip`);
      btn.textContent = label;
      if (missed.length) { notice = `The zip was made without ${missed.length} picture${missed.length === 1 ? '' : 's'} that could not be downloaded: ${missed.slice(0, 5).join(', ')}${missed.length > 5 ? ', and more' : ''}.`; render(); }
    } catch (err) { notice = `The zip could not be made: ${err?.message || err}`; btn.textContent = label; render(); }
    btn.disabled = false;
  }

  async function downloadThumbnail(l, btn, isGif, url = l.thumbnailUrl, suffix = 'thumbnail') {
    const label = btn.textContent;
    btn.disabled = true; btn.textContent = 'Downloading\u2026';
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const name = `${String(l.name || 'prospect').replace(/[^\w-]+/g, '_')}-${suffix}.${isGif ? 'gif' : 'jpg'}`;
      const { downloadBlob } = await import('../lib/editor/remotion/exportClient.js');
      downloadBlob(await res.blob(), name);
      btn.textContent = label;
    } catch { window.open(url, '_blank', 'noopener'); btn.textContent = label; }
    btn.disabled = false;
  }

  // Share one prospect's video: Link, GIF and Embed (src/components/outreach/ShareModal.js).
  async function openShare(l, tab = 'link') {
    const { openShareModal } = await import('./outreach/ShareModal.js');
    openShareModal({
      name: l.name || '', link: linkOf(l), thumbnailUrl: l.thumbnailUrl || '', thumbVariant: l.thumbnailUrl ? thumbnailTag(l) : '', stillUrl: l.stillUrl || '', tab,
      // The embed's muted preview: the campaign video (the GIF stays the poster and the fallback).
      videoUrl: draft.video?.url || '',
      actions: {
        sent: () => markSent(l),
        download: (kind, btn) => (kind === 'still'
          ? downloadThumbnail(l, btn, false, l.stillUrl, 'outlook-still')
          : downloadThumbnail(l, btn, /\.gif(\?|$)/i.test(l.thumbnailUrl))),
      },
    });
  }

  // The thumbnail designer (src/components/outreach/ThumbnailDesigner.js): from the editor toolbar and the Email card.
  async function openThumbnails() {
    const { openThumbnailDesigner } = await import('./outreach/ThumbnailDesigner.js');
    const links = draft.campaign?.links || [];
    openThumbnailDesigner({
      draft,
      save: persist,
      websiteFor: (c) => siteShotFor(c),
      logoFor: (c) => logoFor(c),
      // A layout can use a picture of their business you chose, and the QR of their own link.
      pictureFor: (c) => research.thumbExtrasFor(c, {}).image || '',
      linkFor: (c) => { const l = links.find((x) => x.contactId === c.id); return l ? linkOf(l) || '' : ''; },
      // One logo for everyone: the logo found on a website you name (the same capture as website backgrounds).
      findLogo: async (site) => {
        const url = /^https?:\/\//i.test(site) ? site : `https://${site}`;
        const { installPersonalizationApiAuth } = await import('../features/personalization/lib/apiAuth.ts');
        installPersonalizationApiAuth();
        const res = await fetch('/api/outreach/site-shot', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url }) });
        const body = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(body.error || 'That website could not be checked.');
        return body.logoUrl || '';
      },
      upload: uploadToStorage,
      onMake: links.length ? async () => { if (await gate('personalized thumbnails')) makeThumbnails(); } : null,
      makeLabel: links.some((l) => l.thumbnailUrl) ? 'Remake thumbnails' : `Make thumbnails for ${links.length} prospect${links.length === 1 ? '' : 's'}`,
      onClose: () => render(),
    });
  }

  async function saveProspects(videoId) {
    const db = await ownerClient();
    const rows = draft.contacts.map((c) => ({
      video_id: videoId, contact_id: String(c.id),
      name: [c.firstName, c.lastName].filter(Boolean).join(' ').slice(0, 120) || null,
      company: String(c.company || '').slice(0, 120) || null, email: String(c.email || '').slice(0, 200) || null,
    })).filter((r) => /^[A-Za-z0-9_-]{1,80}$/.test(r.contact_id));
    for (let i = 0; i < rows.length; i += 200) {
      const { error } = await db.from('outreach_prospects').upsert(rows.slice(i, i + 200), { onConflict: 'video_id,contact_id' });
      if (error) throw error;
    }
  }

  // Alerts when a prospect watches or clicks (supabase/functions/outreach-alerts): always in the notification bell,
  // and by email and Slack when set here.
  const alerts = { loaded: false, loading: false, row: null, error: '', saved: false, activity: [], live: null };
  // While Generate & share is open, a prospect watching or clicking shows here at once (src/lib/liveAlerts.js).
  let stopLiveAlerts = null;
  function listenLiveAlerts() {
    if (stopLiveAlerts || !draft.campaign?.id) return;
    stopLiveAlerts = onOwnerNotification((row) => {
      if (!isOutreachAlertFor(row, draft.campaign?.id)) return;
      alerts.live = { title: row.title, at: Date.now() };
      alerts.activity = [row, ...(alerts.activity || []).filter((a) => a.id !== row.id)].slice(0, 10);
      if (step === 5 && !busy && container.isConnected) render();
    });
  }
  function stopListeningLiveAlerts() { stopLiveAlerts?.(); stopLiveAlerts = null; }
  cleanups.push(stopListeningLiveAlerts);
  async function loadAlerts() {
    alerts.loading = true;
    try {
      const db = await ownerClient();
      // Recent activity on this campaign (the same alerts the bell counts).
      if (draft.campaign?.id) {
        const act = await db.from('owner_notifications').select('id, title, created_at, read_at').eq('video_id', draft.campaign.id)
          .eq('type', 'followup_opportunity').like('dedupe_key', 'outreach:%').order('created_at', { ascending: false }).limit(10);
        alerts.activity = act.error ? [] : act.data || [];
      }
      const { data, error } = await db.from('outreach_alert_settings').select('enabled, on_watch, on_click, email, slack_webhook').maybeSingle();
      if (error) throw error;
      alerts.row = data || null; alerts.error = '';
    } catch (err) { alerts.error = err?.message || 'Could not load your alert settings.'; }
    alerts.loaded = true; alerts.loading = false;
    if (step === 5 && !busy) render();
  }

  // ---- Talk live call history (table outreach_live_calls) ---------------------------------------
  const liveCalls = { videoId: null, loading: false, rows: [], error: '' };
  async function saveLiveCall(e) {
    const iso = (ms) => (ms ? new Date(ms).toISOString() : null);
    const row = {
      video_id: e.videoId, call_id: e.callId, contact_id: e.contactId || null, caller_name: String(e.name || '').slice(0, 200) || null,
      outcome: e.outcome, rang_at: iso(e.rangAt), answered_at: iso(e.answeredAt), ended_at: iso(e.endedAt), duration_seconds: e.durationSeconds || 0,
    };
    try {
      const db = await ownerClient();
      const { error } = await db.from('outreach_live_calls').insert(row);
      if (error && !/duplicate key/i.test(error.message || '')) throw error;
    } catch (err) { console.warn('[outreach] live call not saved:', err?.message || err); }
    if (e.videoId === draft.campaign?.id) {
      liveCalls.rows = [{ ...row, id: `local-${e.callId}` }, ...liveCalls.rows.filter((r) => r.call_id !== e.callId)].slice(0, 20);
      if (step === 5 && !busy && container.isConnected) render();
    }
  }
  async function loadLiveCalls() {
    const id = draft.campaign?.id;
    if (!id) return;
    liveCalls.videoId = id; liveCalls.loading = true;
    try {
      const db = await ownerClient();
      const { data, error } = await db.from('outreach_live_calls')
        .select('id, call_id, contact_id, caller_name, outcome, rang_at, duration_seconds').eq('video_id', id)
        .order('rang_at', { ascending: false }).limit(20);
      if (error) throw error;
      liveCalls.rows = data || []; liveCalls.error = '';
    } catch (err) {
      liveCalls.rows = [];
      liveCalls.error = /outreach_live_calls|relation|schema cache/i.test(err?.message || '') ? 'Call history isn\u2019t switched on for this account yet.' : (err?.message || 'Could not load your calls.');
    }
    liveCalls.loading = false;
    if (step === 5 && !busy && container.isConnected) render();
  }
  function renderLiveCallsCard() {
    const box = card('Live calls', 'Every Talk live call on this campaign: who called, when, and how it went.');
    box.setAttribute('data-outreach-live-calls', '');
    if (liveCalls.videoId !== draft.campaign?.id && !liveCalls.loading) setTimeout(loadLiveCalls, 0);
    if (liveCalls.loading && !liveCalls.rows.length) { box.appendChild(el('p', 'text-xs text-white/50', 'Loading\u2026')); return box; }
    if (liveCalls.error) box.appendChild(el('p', 'text-xs text-amber-300', liveCalls.error));
    if (!liveCalls.rows.length) {
      if (!liveCalls.error) box.appendChild(el('p', 'text-xs text-white/50', 'No calls yet. Switch on \u201cAvailable for live calls\u201d and prospects can call you from their page.'));
      return box;
    }
    const LABEL = { answered: 'Answered', missed: 'Missed', declined: 'Declined', failed: 'Didn\u2019t connect' };
    const TONE = { answered: 'text-emerald-300', missed: 'text-amber-300', declined: 'text-white/60', failed: 'text-rose-300' };
    const list = el('ul', 'flex flex-col divide-y divide-white/5 text-sm');
    for (const r of liveCalls.rows) {
      const li = el('li', 'flex items-center gap-3 py-2');
      li.setAttribute('data-live-call', r.outcome);
      const when = r.rang_at ? new Date(r.rang_at).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '';
      const mins = Math.floor((r.duration_seconds || 0) / 60); const secs = (r.duration_seconds || 0) % 60;
      li.append(
        el('span', 'flex-1 truncate', r.caller_name || 'A prospect'),
        el('span', `text-xs ${TONE[r.outcome] || 'text-white/60'}`, r.outcome === 'answered' ? `${LABEL.answered} \u00b7 ${mins}:${String(secs).padStart(2, '0')}` : (LABEL[r.outcome] || r.outcome)),
        el('span', 'w-28 text-right text-xs text-white/45', when),
      );
      list.appendChild(li);
    }
    box.appendChild(list);
    return box;
  }

  function renderAlertsCard() {
    const box = card('Alerts', 'Know the moment a prospect watches or clicks. Alerts always show in the bell at the top; add your email or a Slack channel to get them there too.');
    box.setAttribute('data-outreach-alerts', '');
    if (!alerts.loaded && !alerts.loading) setTimeout(loadAlerts, 0);
    listenLiveAlerts();
    if (alerts.live && Date.now() - alerts.live.at < 5 * 60 * 1000) {
      const now = el('div', 'flex items-center gap-2 rounded-lg border border-emerald-400/40 bg-emerald-400/10 px-3 py-2 text-sm text-emerald-100');
      now.setAttribute('data-alerts-live', '');
      const dot = el('span', 'h-2 w-2 shrink-0 animate-pulse rounded-full bg-emerald-400');
      const mins = Math.floor((Date.now() - alerts.live.at) / 60000);
      now.append(dot, el('span', 'flex-1', alerts.live.title), el('span', 'text-xs text-emerald-200/70', mins < 1 ? 'just now' : `${mins} min ago`));
      box.appendChild(now);
    }
    if (!alerts.loaded) { box.appendChild(el('p', 'text-xs text-white/50', 'Loading…')); return box; }
    const r = alerts.row || { enabled: true, on_watch: true, on_click: true, email: '', slack_webhook: '' };
    const on = el('input'); on.type = 'checkbox'; on.checked = r.enabled !== false; on.setAttribute('data-alerts-enabled', '');
    const onRow = el('label', 'flex items-center gap-2 text-sm'); onRow.append(on, el('span', '', 'Send alerts by email or Slack'));
    const watch = el('input'); watch.type = 'checkbox'; watch.checked = r.on_watch !== false;
    const click = el('input'); click.type = 'checkbox'; click.checked = r.on_click !== false;
    const which = el('div', 'flex flex-wrap gap-4 text-xs text-white/75');
    const lab = (i, t) => { const l = el('label', 'flex items-center gap-2'); l.append(i, el('span', '', t)); return l; };
    which.append(lab(watch, 'When they watch (starts, and 75%)'), lab(click, 'When they click your button'));
    const email = textInput(r.email || '', 'you@company.com'); email.type = 'email'; email.setAttribute('data-alerts-email', '');
    const slack = textInput(r.slack_webhook || '', 'https://hooks.slack.com/services/…'); slack.setAttribute('data-alerts-slack', '');
    const save = button(alerts.saved ? 'Saved' : 'Save alerts', { primary: true, small: true });
    save.setAttribute('data-alerts-save', '');
    const msg = el('p', 'text-xs text-amber-300');
    if (alerts.error) msg.textContent = /outreach_alert_settings|relation|schema cache/i.test(alerts.error) ? 'Email and Slack alerts aren\u2019t switched on for this account yet. The bell still shows who watched.' : alerts.error;
    save.addEventListener('click', async () => {
      const e = email.value.trim(); const sl = slack.value.trim();
      if (e && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) { msg.textContent = 'That email address doesn\u2019t look right.'; return; }
      if (sl && !/^https:\/\/hooks\.slack\.com\/services\/[A-Za-z0-9/_-]{10,200}$/.test(sl)) { msg.textContent = 'Paste a Slack incoming-webhook link (https://hooks.slack.com/services/…).'; return; }
      save.disabled = true; msg.textContent = '';
      try {
        const db = await ownerClient();
        const row = { clerk_user_id: globalThis.window?.Clerk?.user?.id, enabled: on.checked, on_watch: watch.checked, on_click: click.checked, email: e || null, slack_webhook: sl || null, updated_at: new Date().toISOString() };
        const { error } = await db.from('outreach_alert_settings').upsert(row, { onConflict: 'clerk_user_id' });
        if (error) throw error;
        alerts.row = row; alerts.saved = true; alerts.error = '';
        render();
        setTimeout(() => { alerts.saved = false; }, 2000);
      } catch (err) { save.disabled = false; msg.textContent = /outreach_alert_settings|relation|schema cache/i.test(err?.message || '') ? 'Email and Slack alerts aren\u2019t switched on for this account yet.' : (err?.message || 'Could not save.'); }
    });
    box.append(onRow, which, field('Email me at', email), field('Slack', slack, 'In Slack: Apps → Incoming Webhooks → add to a channel, then paste the link here.'), save, msg);
    if (alerts.activity?.length) {
      const list = el('div', 'flex flex-col gap-1 border-t border-white/10 pt-3');
      list.setAttribute('data-alerts-activity', '');
      list.appendChild(el('div', 'text-xs font-bold text-white/70', 'Recent activity'));
      alerts.activity.forEach((a) => {
        const when = new Date(a.created_at);
        list.appendChild(el('div', `text-xs ${a.read_at ? 'text-white/50' : 'text-white/85'}`, `${a.title} · ${when.toLocaleDateString()} ${when.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`));
      });
      box.appendChild(list);
    }
    return box;
  }

  function renderEmailCard() {
    const box = card('Email', 'Write the email once. Each contact gets their name, company and personal link, with a personalized thumbnail that opens their page.');
    box.setAttribute('data-outreach-email', '');
    const subject = textInput(draft.email.subject, 'A quick video for {{firstname}}');
    const body = el('textarea', 'w-full min-h-[150px] rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2.5 text-sm text-white outline-none focus:border-primary/60');
    body.value = draft.email.body;
    const canvas = el('canvas', 'w-full rounded-xl border border-white/10 bg-black');
    canvas.width = 960; canvas.height = 540;
    canvas.setAttribute('data-outreach-thumb-preview', '');
    let sample = draft.contacts[0] || {};
    const sampleOut = el('pre', 'whitespace-pre-wrap rounded-xl border border-white/10 bg-white/[0.03] p-3 text-xs text-white/80 font-sans');
    const t = () => draft.email.thumb || {};
    let video = null; let siteImg = null; let logoImg = null; let T = null;
    let loopStart = 0;
    const draw = () => {
      if (!T) return;
      const settings = T.thumbSettings(t());
      // A GIF previews its 3 seconds as they'll loop.
      const progress = settings.type === 'gif' && video ? Math.max(0, Math.min(1, (video.currentTime - loopStart) / T.GIF_SECONDS)) : 0;
      const layout = T.layoutFor(settings, draft.email, sample.id);
      T.drawThumbnail(canvas.getContext('2d'), { frame: video, site: siteImg, logo: settings.logo ? logoImg : null, text: T.thumbnailText(draft.email.thumbText, sample, draft.fallbacks), play: settings.play, progress, textColor: settings.textColor, bannerColor: settings.bannerColor, duration: settings.duration, seconds: draft.video?.duration || 0, focal: settings.focal, layout, layoutData: layout ? T.layoutInputs({ contact: sample, settings, site: siteImg }) : null, overlay: settings.overlay, overlayImages: { logo: logoImg, site: siteImg }, resolveText: (x) => T.thumbnailText(x, sample, draft.fallbacks) });
    };
    const updateEmail = () => {
      const l = draft.campaign.links.find((x) => x.contactId === sample.id) || draft.campaign.links[0];
      const e = l ? emailOf(l) : null;
      sampleOut.textContent = e ? `To: ${e.to}\nSubject: ${e.subject}\n\n${e.text}` : '';
    };
    const loadSampleImages = () => {
      siteImg = null; logoImg = null;
      const shot = T ? T.thumbBackground(T.thumbSettings(t()), siteShotFor(sample)) : siteShotFor(sample);
      if (shot) { const img = new Image(); img.crossOrigin = 'anonymous'; img.onload = () => { siteImg = img; draw(); }; img.src = shot; }
      const logo = T ? T.thumbLogo(T.thumbSettings(t()), logoFor(sample)) : logoFor(sample);
      if (logo) { const img = new Image(); img.crossOrigin = 'anonymous'; img.onload = () => { logoImg = img; draw(); }; img.src = logo; }
    };
    // Preview: a still seeks to the chosen second; a GIF plays its 3 seconds in a loop.
    const seekPreview = () => {
      if (!video || !T) return;
      const settings = T.thumbSettings(t());
      const dur = video.duration || draft.video.duration || 0;
      loopStart = settings.type === 'gif' ? Math.max(0, Math.min(settings.start, dur - T.GIF_SECONDS)) : Math.min(settings.start, Math.max(0, dur - 0.05));
      video.currentTime = loopStart;
      if (settings.type === 'gif') video.play().catch(() => {}); else video.pause();
    };
    import('../lib/outreach/thumbnail.js').then((mod) => {
      T = mod;
      if (draft.video?.url) {
        video = el('video'); video.muted = true; video.playsInline = true; video.preload = 'auto';
        video.addEventListener('loadedmetadata', seekPreview, { once: true });
        video.addEventListener('seeked', draw);
        video.addEventListener('timeupdate', () => {
          draw();
          if (T.thumbSettings(t()).type === 'gif' && video.currentTime >= loopStart + T.GIF_SECONDS) video.currentTime = loopStart;
        });
        video.src = draft.video.url;
      }
      loadSampleImages();
      draw();
    });
    const syncText = () => {
      draft.email = { ...draft.email, subject: subject.value, body: body.value };
      persist(); draw(); updateEmail();
    };
    [subject, body].forEach((i) => i.addEventListener('input', syncText));
    updateEmail();

    // Which contact the preview shows.
    const who = el('select', 'rounded-lg border border-white/10 bg-white/[0.04] px-2 py-1 text-xs text-white');
    who.setAttribute('aria-label', 'Preview for');
    draft.contacts.slice(0, 200).forEach((c) => { const o = el('option', 'bg-neutral-900', [c.firstName, c.lastName].filter(Boolean).join(' ') || c.email); o.value = c.id; o.selected = c.id === sample.id; who.appendChild(o); });
    who.addEventListener('change', () => { sample = draft.contacts.find((c) => c.id === who.value) || sample; loadSampleImages(); draw(); updateEmail(); });
    const whoRow = el('div', 'flex items-center gap-2 text-xs text-secondary'); whoRow.append(el('span', '', 'Preview for'), who);

    const grid = el('div', 'grid gap-4 lg:grid-cols-2');
    const left = el('div', 'flex flex-col gap-3');
    // The thumbnail is designed in the thumbnail designer; here a summary and the button to open it.
    const thumbRow = el('div', 'flex flex-wrap items-center gap-3 rounded-xl border border-white/10 p-3');
    thumbRow.setAttribute('data-outreach-thumb-summary', '');
    const ts = t();
    thumbRow.append(
      el('div', 'min-w-0 flex-1 text-xs text-white/70', `${(ts.type || 'gif') === 'static' ? 'Still image' : 'Animated GIF'} \u00b7 \u201c${draft.email.thumbText || ''}\u201d${ts.logo === false ? '' : ' \u00b7 their logo'}`),
    );
    const editThumb = button('Design thumbnail', { small: true, primary: true });
    editThumb.setAttribute('data-outreach-design-thumb', '');
    editThumb.addEventListener('click', openThumbnails);
    thumbRow.appendChild(editThumb);
    left.append(field('Thumbnail', thumbRow, 'The picture each prospect sees in your email: their name, their website and their logo.'),
      field('Subject', subject), field('Message', body, 'Put {{link}} on its own line: the thumbnail goes there in the copied email.'));
    const right = el('div', 'flex flex-col gap-3');
    right.append(canvas, whoRow, sampleOut);
    grid.append(left, right);
    box.appendChild(grid);
    const actions = el('div', 'flex flex-wrap gap-2');
    if (busy && abort) {
      const stop = button('Stop');
      stop.addEventListener('click', stopWork);
      actions.appendChild(stop);
    } else {
      const has = draft.campaign.links.some((l) => l.thumbnailUrl);
      const make = button(has ? 'Remake thumbnails' : 'Make thumbnails', { primary: !has });
      make.setAttribute('data-outreach-make-thumbs', '');
      make.disabled = !!busy || !draft.video?.url;
      make.addEventListener('click', makeThumbnails);
      actions.appendChild(make);
      const some = draft.campaign.links.filter((l) => l.thumbnailUrl).length;
      if (some > 0 && some < draft.campaign.links.length) {
        const rest = button(`Make the missing ${draft.campaign.links.length - some}`);
        rest.setAttribute('data-outreach-make-missing', '');
        rest.disabled = !!busy || !draft.video?.url;
        rest.addEventListener('click', () => makeThumbnails({ missingOnly: true }));
        actions.appendChild(rest);
      }
      if (failedThumbs.length) {
        const retry = button(`Retry failed (${failedThumbs.length})`);
        retry.setAttribute('data-outreach-retry-thumbs', '');
        retry.disabled = !!busy || !draft.video?.url;
        retry.addEventListener('click', () => makeThumbnails({ only: [...failedThumbs] }));
        actions.appendChild(retry);
      }
      if (some > 0) {
        const zip = button('Download all thumbnails (.zip)');
        zip.setAttribute('data-outreach-thumbs-zip', '');
        zip.addEventListener('click', () => downloadThumbnailZip(zip));
        actions.appendChild(zip);
      }
    }
    const merge = button('Download mail-merge .csv');
    merge.addEventListener('click', () => {
      const rows = draft.campaign.links.map((l) => ({ ...emailOf(l), contact: contactOf(l), link: linkOf(l), thumbnailUrl: l.thumbnailUrl || '', stillUrl: l.stillUrl || l.thumbnailUrl || '' }));
      downloadText(`${(draft.name || 'campaign').replace(/[^\w-]+/g, '_')}-emails.csv`, mailMergeCsv(rows));
    });
    actions.appendChild(merge);
    box.append(actions, el('p', 'text-[11px] text-white/45', 'Copy email puts the finished email (with the thumbnail) on your clipboard to paste into Gmail or Outlook. Share opens each prospect\u2019s Link, GIF (Copy GIF, Download GIF, Outlook still) and Embed code for email tools. GIFs play in Gmail, Apple Mail and Outlook on the web and Mac; Outlook on Windows shows the first frame, so for Outlook-heavy lists use Still image or the .csv\u2019s Outlook still URL. The .csv works with mail-merge tools.'));
    return box;
  }

  // ---- Step 6: Campaigns -------------------------------------------------
  async function loadCampaigns() {
    campaigns.loading = true; campaigns.error = ''; render();
    try {
      const client = await ownerClient();
      const { data, error } = await client.from('published_videos')
        .select('id, title, updated_at, published, campaign:project->campaign')
        .eq('project->>kind', 'outreach')
        .order('updated_at', { ascending: false })
        .limit(50);
      if (error) throw error;
      campaigns.rows = data || [];
      const { fetchVideoStats } = await import('../lib/editor/publish/publishClient.js');
      const stats = await Promise.all(campaigns.rows.map((r) => fetchVideoStats(client, r.id).catch(() => null)));
      campaigns.stats = Object.assign(Object.create(null), Object.fromEntries(campaigns.rows.map((r, i) => [r.id, stats[i]]))); // prototype-free: a campaign id is data
      campaigns.loaded = true;
    } catch (err) {
      campaigns.error = err?.message || 'Could not load your campaigns.';
    } finally {
      campaigns.loading = false;
      render();
    }
  }

  const summarize = (rows) => summarizeLoaded(rows); // null when the stats did not load: "Not measured", never zeros

  // Engagement report card (date range, filters, thumbnail and campaign comparison, CSV). Reads only.
  const engagementReport = createEngagementReport({
    ui: { el, button, card },
    getCampaigns: () => campaignsForReport(campaigns.rows, campaigns.stats, summarize), // a campaign whose stats are not loaded is "not measured", not zeros
    getPeople: (id) => {
      const links = draft.campaign?.id === id ? draft.campaign.links : []; // names exist only for the campaign open in this browser
      return { links: links.length ? links : (campaigns.stats[id] || []).filter((x) => x.contactId).map((x) => ({ contactId: x.contactId, name: '' })), contacts: Object.fromEntries(draft.contacts.map((c) => [c.id, c])) };
    },
    load: async (id, range) => {
      const { fetchContactEngagement, fetchThumbnailPerformance } = await import('../lib/editor/publish/publishClient.js');
      const client = await ownerClient();
      const [engagement, thumbnails] = await Promise.all([fetchContactEngagement(client, id, range), fetchThumbnailPerformance(client, id, range)]);
      return { engagement, thumbnails };
    },
    download: (name, text) => downloadText(name, text),
  });

  // "+ New dynamic video": a fresh campaign that keeps your voice, details and button.
  function startNew({ from = draft, keepVideo = false } = {}) {
    const inProgress = !draft.campaign && (draft.video || draft.contacts.length);
    if (inProgress && from === draft && !keepVideo && !window.confirm('Start a new dynamic video? The one you are setting up (not generated yet) will be replaced.')) return;
    replaceDraft(newDynamicVideo(from, { keepVideo }));
    goStep(keepVideo ? 4 : 1, keepVideo ? 'Same video, new prospects: add them below.' : '');
  }

  function openFromLibrary(id) {
    const saved = libraryDraft(id);
    if (!saved) return;
    replaceDraft(saved);
    goStep(SETUP_STEPS + 1, '');
  }

  // The Videos home: your dynamic videos as cards (like Sendspark's library), then the results table.
  let librarySort = 'new';
  let libraryQuery = '';
  function renderLibrary() {
    const statsFor = (id) => summarize(campaigns.stats[id]);
    const lib = [...listLibrary()].sort((a, b) => (librarySort === 'name' ? String(a.name).localeCompare(String(b.name)) : librarySort === 'watched' ? (statsFor(b.id)?.watched ?? -1) - (statsFor(a.id)?.watched ?? -1) : // not measured sorts last, below a measured 0
       new Date(b.savedAt) - new Date(a.savedAt)));
    const box = el('div', 'flex flex-col gap-4');
    box.setAttribute('data-outreach-library', '');
    // Work added since the offer was made takes the offer away (the backup is never allowed to replace it).
    if (restoreOffer && restoreStillValid && !restoreStillValid(draft, restoreOffer)) restoreOffer = null;
    if (restoreOffer) box.appendChild(renderRestoreOffer());
    const recoverBox = renderRecoveryOffer(); if (recoverBox) box.appendChild(recoverBox);
    // Like Sendspark's Dynamic Videos page: who you are, what it does, and Create Dynamic Video.
    const head = el('div', 'flex flex-wrap items-center gap-5 border-b border-white/10 pb-6 pt-4');
    const me = globalThis.window?.Clerk?.user || null;
    const face = el('div', 'grid h-16 w-16 shrink-0 place-items-center overflow-hidden rounded-full bg-primary/10 text-lg font-black text-primary');
    if (me?.imageUrl && /^https:\/\//.test(me.imageUrl)) { const im = el('img', 'h-full w-full object-cover'); im.src = me.imageUrl; im.alt = ''; face.appendChild(im); }
    else face.textContent = (me?.firstName || 'S').slice(0, 1).toUpperCase();
    const title = el('div', 'min-w-0 flex-1');
    title.append(el('h2', 'text-[26px] font-extrabold leading-tight', 'Dynamic Videos'), el('p', 'text-sm text-white/50', 'Scale yourself: record once, and each prospect gets their own intro, page, thumbnail and link.'));
    const fresh = button('Create Dynamic Video', { primary: true });
    fresh.setAttribute('data-outreach-new', '');
    fresh.disabled = !!busy;
    fresh.classList.add('rounded-full');
    fresh.addEventListener('click', () => openCreateDynamic());
    head.append(face, title, fresh);
    box.appendChild(head);
    let filterRow = null;
    if (lib.length) {
      // Search and sort your campaigns (like Sendspark's filter row).
      filterRow = el('div', 'flex flex-wrap items-center justify-end gap-2');
      filterRow.setAttribute('data-library-filters', '');
      const q = el('input', 'min-w-[220px] flex-1 rounded-full border border-white/10 bg-white/[0.04] px-5 py-2 text-sm text-white placeholder:text-white/35 outline-none focus:border-primary/60 sm:flex-none');
      q.type = 'search'; q.placeholder = 'Search your videos'; q.setAttribute('aria-label', 'Search your videos'); q.value = libraryQuery;
      const sort = el('select', 'rounded-full border border-white/10 bg-white/[0.04] px-4 py-2 text-sm text-white outline-none focus:border-primary/60');
      sort.setAttribute('aria-label', 'Sort');
      [['new', 'Newest first'], ['name', 'Name A to Z'], ['watched', 'Most watched']].forEach(([v, l]) => { const o = el('option', 'bg-neutral-900', l); o.value = v; o.selected = v === librarySort; sort.appendChild(o); });
      sort.addEventListener('change', () => { librarySort = sort.value; render(); });
      const clearF = button('Clear filters', { small: true });
      clearF.addEventListener('click', () => { librarySort = 'new'; libraryQuery = ''; render(); });
      const applyQuery = () => {
        const t = q.value.trim().toLowerCase();
        box.querySelectorAll('[data-library-item]').forEach((c) => { c.hidden = !!t && !String(c.getAttribute('data-library-name') || '').includes(t); });
      };
      q.addEventListener('input', () => { libraryQuery = q.value; applyQuery(); });
      setTimeout(applyQuery, 0);
      filterRow.append(q, sort, clearF);
      box.appendChild(filterRow);
    }

    const grid = el('div', 'grid gap-4 sm:grid-cols-2 lg:grid-cols-3');
    // The one being set up (not generated yet).
    if (!draft.campaign && (draft.video || draft.contacts.length)) {
      const c = el('div', 'flex flex-col gap-3 rounded-2xl border border-dashed border-primary/50 bg-primary/5 p-4');
      c.setAttribute('data-outreach-continue', '');
      c.append(el('div', 'text-xs font-bold uppercase tracking-wider text-primary', 'In progress'), el('div', 'text-lg font-extrabold truncate', draft.name || 'Untitled dynamic video'),
        el('p', 'text-xs text-secondary', `${draft.video ? 'Video recorded' : 'No video yet'} \u00b7 ${draft.contacts.length} prospect${draft.contacts.length === 1 ? '' : 's'}`));
      const go = button('Continue', { primary: true, small: true });
      go.addEventListener('click', () => { goStep(resumeStep(), ''); });
      c.appendChild(go);
      grid.appendChild(c);
    }
    const statsOf = (id) => summarize(campaigns.stats[id]);
    lib.forEach((e) => {
      const c = el('div', 'flex flex-col overflow-hidden rounded-2xl border border-white/10 bg-panel-bg');
      c.setAttribute('data-library-item', e.id);
      c.setAttribute('data-library-name', String(e.name || '').toLowerCase());
      const media = el('div', 'relative aspect-video bg-black');
      if (e.thumbnailUrl) { const im = el('img', 'h-full w-full object-cover'); im.src = e.thumbnailUrl; im.alt = ''; media.appendChild(im); } else if (e.video) { const v = el('video', 'h-full w-full object-cover'); v.src = `${e.video}#t=1`; v.muted = true; v.preload = 'metadata'; media.appendChild(v); }
      if (draft.campaign?.id === e.id) media.appendChild(el('span', 'absolute bottom-2 right-2 rounded-full border border-primary/40 bg-black/70 px-2 py-0.5 text-[10px] font-bold text-primary', 'Open now'));
      const body = el('div', 'flex flex-1 flex-col gap-2 p-4');
      const st = statsOf(e.id);
      body.append(el('div', 'truncate font-extrabold', e.name), el('div', 'text-xs text-secondary', `${new Date(e.savedAt).toLocaleDateString()} \u00b7 ${e.contacts} prospect${e.contacts === 1 ? '' : 's'} \u00b7 ${st ? `${st.watched} watched \u00b7 ${st.clicks} click${st.clicks === 1 ? '' : 's'}` : `Watched and clicks: ${NOT_MEASURED}`}`));
      body.lastChild.setAttribute('data-library-stats', st ? 'measured' : 'not-measured');
      const row = el('div', 'mt-auto flex flex-wrap gap-2 pt-1');
      const open = button('Open', { small: true, primary: true });
      open.disabled = !!busy;
      open.addEventListener('click', () => openFromLibrary(e.id));
      const again = button('New prospects, same video', { small: true });
      again.disabled = !!busy;
      again.addEventListener('click', () => { const saved = libraryDraft(e.id); if (saved) startNew({ from: saved, keepVideo: true }); });
      row.append(open, again);
      body.appendChild(row);
      c.append(media, body);
      grid.appendChild(c);
    });
    if (!grid.children.length) {
      // Nothing yet: the sample presenter explains it, like Sendspark's "Turn one video into thousands".
      const empty = el('div', 'flex flex-col items-center gap-5 py-6 text-center sm:col-span-2 lg:col-span-3');
      empty.setAttribute('data-outreach-empty', '');
      const wrap = el('div', 'relative w-full max-w-2xl');
      const v = el('video', 'aspect-video w-full rounded-2xl border border-white/10 bg-black object-cover');
      v.src = '/media/outreach-sample/presenter.mp4'; v.poster = '/media/outreach-sample/presenter.jpg'; v.controls = true; v.preload = 'metadata'; v.playsInline = true;
      wrap.append(v, el('span', 'pointer-events-none absolute -right-2 -top-6 rotate-[-4deg] text-lg font-bold italic text-primary md:-right-28 md:top-6', 'Turn one video into thousands'));
      empty.append(wrap, el('p', 'max-w-2xl text-sm leading-relaxed text-white/60', 'Imagine if you could turn one video into thousands. With SmartVideo\u2019s dynamic videos you record one video, and SmartVideo puts each prospect\u2019s website behind you, says their name and builds their own landing page.'));
      grid.appendChild(empty);
    }
    box.appendChild(grid);
    return box;
  }

  // How far prospects watched (from the viewing sessions the page recorded): how many reached each quarter, and leads.
  function renderReach(t) {
    const card2 = el('div', 'rounded-2xl border border-white/10 bg-panel-bg p-4 flex flex-col gap-3');
    card2.setAttribute('data-outreach-reach', '');
    card2.appendChild(el('div', 'text-sm font-bold', 'How far prospects watched'));
    // No campaign has loaded numbers: this is "not measured", not "nobody opened their link".
    if (!t.measuredCampaigns && !t.totalCampaigns) { card2.appendChild(el('p', 'text-xs text-white/55', `${NO_CAMPAIGNS}: appears once you have a campaign and prospects open their links.`)); return card2; }
    if (!t.measuredCampaigns) { card2.appendChild(el('p', 'text-xs text-white/55', `${NOT_MEASURED}: the numbers for ${t.totalCampaigns ? 'your campaigns have' : 'a campaign have'} not loaded.`)); return card2; }
    if (!t.opened && !t.watched) { card2.appendChild(el('p', 'text-xs text-white/55', 'Appears once prospects open their links.')); return card2; }
    if (!t.hasProgress) { card2.appendChild(el('p', 'text-xs text-white/55', 'How far each prospect watched is not available for this account yet.')); }
    else {
      const base = Math.max(1, t.watched);
      QUARTILES.forEach((q) => {
        const n = t.reach[q];
        const row2 = el('div', 'flex items-center gap-3 text-xs');
        const bar = el('div', 'h-2 flex-1 overflow-hidden rounded-full bg-white/10');
        const fill = el('div', 'h-full bg-primary'); fill.style.width = `${Math.min(100, Math.round((n / base) * 100))}%`;
        bar.appendChild(fill);
        row2.append(el('span', 'w-24 text-white/70', q === 100 ? 'Watched to the end' : `Reached ${q}%`), bar, el('span', 'w-8 text-right font-bold', String(n)));
        card2.appendChild(row2);
      });
      card2.appendChild(el('p', 'text-[11px] text-white/45', `Average ${t.avgProgress}% of the video among ${t.watched} prospect${t.watched === 1 ? '' : 's'} who pressed play.`));
    }
    card2.appendChild(el('p', 'text-xs text-white/70', `${t.opened} opened their link \u00b7 ${t.leads} form lead${t.leads === 1 ? '' : 's'} \u00b7 ${t.clicks} button click${t.clicks === 1 ? '' : 's'}`));
    if (t.measuredCampaigns < t.totalCampaigns) card2.appendChild(el('p', 'text-[11px] text-amber-300', `Counts only the ${t.measuredCampaigns} of ${t.totalCampaigns} campaigns whose numbers loaded; the rest are ${NOT_MEASURED}, not zero.`));
    return card2;
  }

  function renderCampaigns() {
    if (!campaigns.loaded && !campaigns.loading && !campaigns.error) setTimeout(loadCampaigns, 0);
    const wrap = el('div', 'flex flex-col gap-5');
    wrap.appendChild(renderLibrary());
    const all = campaigns.rows.map((r) => ({ r, s: summarize(campaigns.stats[r.id]) }));
    const combined = combineMeasured(all.map((x) => x.s));
    const totals = el('div', 'grid grid-cols-2 md:grid-cols-4 gap-3');
    for (const [label, value] of [
      ['Campaigns', all.length],
      ['Contacts', all.reduce((n, x) => n + (Number(x.r.campaign?.contacts) || 0), 0)],
      ['Watched', combined.watched],
      ['Button clicks', combined.clicks],
    ]) {
      // Watched and clicks sum only the campaigns whose numbers loaded; an unloaded one is never counted as 0.
      const partial = label === 'Watched' || label === 'Button clicks';
      const f = el('div', 'rounded-2xl border border-white/10 bg-panel-bg p-4');
      f.setAttribute('data-outreach-total', label);
      f.append(el('div', 'text-2xl font-black', partial ? totalText(value, all.length) : measuredText(value)), el('div', 'text-xs text-secondary', partial && all.length && combined.measuredCampaigns < all.length ? `${label} (${combined.measuredCampaigns} of ${all.length} campaigns measured)` : label));
      totals.appendChild(f);
    }
    wrap.appendChild(totals);
    wrap.appendChild(renderReach(combined));
    wrap.appendChild(engagementReport.render());

    const table = card('Results');
    const head = el('div', 'flex flex-wrap gap-2 -mt-2');
    const refresh = button(campaigns.loading ? 'Loading…' : 'Refresh', { small: true });
    refresh.disabled = campaigns.loading;
    refresh.addEventListener('click', loadCampaigns);
    head.append(refresh);
    table.appendChild(head);
    if (campaigns.error) table.appendChild(el('p', 'text-sm text-amber-300', campaigns.error));
    else if (campaigns.loaded && !all.length) table.appendChild(el('p', 'text-sm text-secondary', 'No results yet. They show here once a dynamic video is generated and its links are opened.'));
    if (all.length) {
      const grid = el('div', 'grid grid-cols-[1fr_110px_90px_90px_90px] gap-x-3 text-sm');
      for (const h of ['Campaign', 'Date', 'Videos', 'Watched', 'Clicks']) grid.appendChild(el('div', 'pb-2 text-xs text-white/45', h));
      all.forEach(({ r, s }) => {
        const nameBtn = el('button', 'truncate py-2 text-left font-semibold hover:text-primary', r.campaign?.name || r.title || r.id);
        nameBtn.type = 'button';
        nameBtn.addEventListener('click', () => { campaigns.openId = campaigns.openId === r.id ? null : r.id; render(); });
        grid.append(nameBtn,
          el('div', 'py-2 text-white/60', new Date(r.updated_at).toLocaleDateString()),
          el('div', 'py-2 tabular-nums', String(Number(r.campaign?.contacts) || 0)),
          el('div', 'py-2 tabular-nums', measuredText(s?.watched)),
          el('div', 'py-2 tabular-nums', measuredText(s?.clicks)));
        if (campaigns.openId === r.id) {
          const detail = el('div', 'col-span-5 mb-3 rounded-xl border border-white/10 bg-white/[0.03] p-3 text-sm');
          const names = Object.fromEntries((draft.campaign?.id === r.id ? draft.campaign.links : []).map((l) => [l.contactId, l.name]));
          const loadedRows = Array.isArray(campaigns.stats[r.id]) ? campaigns.stats[r.id] : null;
          const rows = (loadedRows || []).filter((x) => x.contactId);
          if (!loadedRows) detail.appendChild(el('p', 'text-secondary', `${NOT_MEASURED}: this campaign's numbers did not load. Use Refresh to try again.`));
          else if (!rows.length) detail.appendChild(el('p', 'text-secondary', 'Nobody has opened a personal link yet.'));
          rows.forEach((x) => {
            const line = el('div', 'flex gap-3 py-1');
            line.append(el('span', 'flex-1 truncate', names[x.contactId] || `Contact ${x.contactId}`),
              el('span', 'text-white/60', `Views: ${measuredText(x.views)} · Plays: ${measuredText(x.plays)} · Clicks: ${measuredText(x.ctaClicks)}`));
            detail.appendChild(line);
          });
          const link = el('a', 'mt-2 inline-block text-xs text-primary underline', 'Open the video page');
          link.href = `/watch/${encodeURIComponent(r.id)}`; link.target = '_blank'; link.rel = 'noopener';
          detail.appendChild(link);
          grid.appendChild(detail);
        }
      });
      table.appendChild(grid);
    }
    wrap.appendChild(table);
    return wrap;
  }

  // ---- Shell -------------------------------------------------------------
  // A step can be opened once every earlier setup step is complete (Campaigns is always open).
  const reachable = (n) => n === STEPS.length || [...Array(Math.min(n, SETUP_STEPS + 1) - 1).keys()].every((i) => !stepErrors(draft, i + 1).length);

  function renderStepper() {
    stepper.replaceChildren();
    const order = [STEPS.length, ...STEPS.slice(0, -1).map((_, i) => i + 1)];
    order.forEach((n, k) => {
      const name = STEPS[n - 1];
      if (k === 1) stepper.appendChild(el('span', 'mx-1 self-center text-white/20', '|'));
      const open = reachable(n);
      const done = n !== step && n <= SETUP_STEPS + 1 && !stepErrors(draft, n).length;
      const pill = el('button', [
        'flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-bold',
        n === step ? 'border-primary/45 bg-primary/[0.08] text-white' : 'border-white/10 text-white/60',
        open ? '' : 'opacity-40 cursor-not-allowed',
      ].join(' '));
      pill.type = 'button';
      pill.disabled = !open || !!busy;
      pill.title = open ? name : `${name}: finish the earlier steps first.`;
      pill.append(el('span', 'grid h-5 w-5 place-items-center rounded-full bg-black/20 text-[10px]', n === STEPS.length ? '\u25a6' : done ? '✓' : String(n)), el('span', '', name));
      pill.addEventListener('click', () => goStep(n, '', { animate: true }));
      stepper.appendChild(pill);
    });
    { const promoBtn = createStudioPromoButton({ studioId: 'video-outreach' }); if (promoBtn) stepper.appendChild(promoBtn); }
    stepper.appendChild(videoPagesBtn);
    // Available for live calls: shown once a campaign lets prospects call (Page step → Talk live).
    if (liveCallSupported() && (draft.cta?.live || liveList().length)) {
      const chip = el('button', `ml-auto flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-bold ${liveAvailable ? 'border-emerald-400/50 bg-emerald-400/10 text-emerald-100' : 'border-white/10 text-white/60'}`);
      chip.type = 'button';
      chip.setAttribute('data-outreach-live-available', liveAvailable ? 'on' : 'off');
      chip.setAttribute('aria-pressed', String(liveAvailable));
      chip.title = liveAvailable
        ? 'Prospects on your pages see \u201cTalk live\u201d and can video-call you while this tab is open. Click to stop.'
        : 'Let prospects on your pages video-call you while this tab is open.';
      chip.append(el('span', `h-2 w-2 rounded-full ${liveAvailable ? 'bg-emerald-400 animate-pulse' : 'bg-white/30'}`), el('span', '', liveAvailable ? 'Available for live calls' : 'Live calls off'));
      chip.addEventListener('click', () => {
        liveAvailable = !liveAvailable;
        try { globalThis.localStorage?.setItem(LIVE_KEY, liveAvailable ? '1' : '0'); } catch { /* private mode */ }
        notice = liveAvailable ? (liveList().length ? 'You\u2019re available: prospects on your pages can call you while this tab is open.' : 'You\u2019re available. Generate a campaign with Talk live on so prospects can call you.') : 'Live calls are off.';
        render();
      });
      stepper.appendChild(chip);
    }
  }

  const VIEWS = { 1: () => renderRecord(), 2: () => renderVoice(), 3: () => renderCustomize(), 4: () => renderContacts(), 5: () => renderGenerate(), 6: () => renderCampaigns() };

  function render() {
    publishedMemo = null;
    dropPreviewHandles();
    pushCardHandle?.destroy?.(); pushCardHandle = null;
    syncHostLine();
    renderStepper();
    // The studio banner stays visible like every other studio's; full screen hides it (global.css) with the top bar and side menu.
    stepper.classList.add('pt-4');
    inner.replaceChildren();
    const elsewhere = !guard.active();
    stepper.inert = elsewhere || step === 1;
    let tabBar = null;
    if (elsewhere || changedElsewhere) {
      const bar = el('div', 'sticky top-0 z-20 flex flex-wrap items-center gap-3 rounded-xl border border-amber-300/40 bg-[#2a2410] px-4 py-3 text-sm shadow-lg');
      bar.setAttribute('data-outreach-other-tab', elsewhere ? 'blocked' : 'changed');
      const btn = button(elsewhere ? 'Edit here instead' : 'Load the latest', { primary: true, small: true });
      btn.setAttribute('data-outreach-take-over', '');
      btn.addEventListener('click', () => {
        if (elsewhere) { guard.takeOver(); return; }
        changedElsewhere = false; reloadDraft(); render();
      });
      bar.append(el('span', 'flex-1 text-amber-100', elsewhere
        ? 'This campaign is open in another tab. You can look here; changes are made in the other tab.'
        : 'This campaign was changed in another tab.'), btn);
      tabBar = bar;
    }
    if (!paid()) {
      // Preview: everything can be seen; recording, generating and sharing ask for the upgrade.
      const bar = el('div', 'flex flex-wrap items-center gap-3 rounded-xl border border-primary/25 bg-primary/[0.06] px-4 py-3 text-sm');
      bar.setAttribute('data-outreach-preview', '');
      const up = button('Upgrade', { primary: true, small: true });
      up.setAttribute('data-outreach-upgrade', '');
      up.addEventListener('click', () => gate('Video Outreach'));
      bar.append(el('span', 'flex-1 text-white/85', 'You\u2019re previewing Video Outreach. Upgrade to SmartVideo full access to record, generate and share.'), up);
      inner.appendChild(bar);
    }
    const view = VIEWS[step]();
    // The full-screen editor covers the page, so the other-tab banner (and its button) goes inside it, above the locked content.
    const fullscreen = view.hasAttribute('data-outreach-editor');
    if (elsewhere) { if (fullscreen) [...view.children].forEach((c) => { c.inert = true; }); else view.inert = true; } // read-only while another tab edits
    if (tabBar) {
      if (fullscreen) { tabBar.classList.remove('sticky', 'top-0', 'z-20', 'rounded-xl'); tabBar.classList.add('shrink-0', 'rounded-none', 'border-x-0', 'border-t-0'); view.prepend(tabBar); }
      else inner.insertBefore(tabBar, inner.firstChild);
    }
    inner.appendChild(view);

    // Pinned to the bottom of the view: Back / Continue and what is missing stay visible however long the step is.
    const footer = el('div', 'sticky bottom-0 z-10 -mx-4 flex flex-wrap items-center gap-3 border-t border-white/10 bg-app-bg/90 px-4 py-3 backdrop-blur md:-mx-8 md:px-8');
    const errors = step <= SETUP_STEPS + 1 ? stepErrors(draft, step) : [];
    const msg = busy || notice || errors[0] || '';
    const status = el('p', `flex-1 text-sm ${busy ? 'text-primary' : notice && !errors.length ? 'text-emerald-300' : 'text-amber-300'}`, msg);
    status.setAttribute('data-outreach-busy', ''); status.setAttribute('role', 'status'); status.setAttribute('aria-live', 'polite');
    // Buttons sit on the left so the floating Ask SmartVideo button (bottom right) never covers them.
    if (step > 1 && step < STEPS.length) {
      const back = button('Back'); back.disabled = !!busy;
      back.addEventListener('click', () => goStep(step - 1, '', { animate: true }));
      footer.appendChild(back);
    }
    if (step < STEPS.length) {
      const next = button(step === SETUP_STEPS + 1 ? 'Back to my videos' : 'Continue', { primary: true });
      next.setAttribute('data-outreach-continue-step', '');
      next.disabled = !!busy || errors.length > 0;
      next.addEventListener('click', () => goStep(step + 1, '', { animate: true }));
      footer.appendChild(next);
    }
    if (step <= SETUP_STEPS) {
      // Everything is already saved as you go; this just takes you back to your videos.
      const close = button('Save & Close');
      close.setAttribute('data-outreach-save-close', '');
      close.disabled = !!busy;
      close.addEventListener('click', () => { persist(); goStep(STEPS.length, 'Saved. Pick it up any time from your videos.'); });
      footer.appendChild(close);
    }
    footer.appendChild(status);
    if (elsewhere) footer.inert = true;
    footer.hidden = step === 1;
    inner.appendChild(footer);
  }

  // ---- SmartVideo welcome (the first time Video Outreach opens) ---------------------------
  // Five questions (src/components/outreach/OutreachWelcome.js). Each answer is kept in this browser at once and
  // saved to Supabase (public.user_onboarding) for the signed-in user; a finished welcome never shows again, on any
  // device. The answers fill your company, title and website here and open what you chose first.
  let ob = null; // src/lib/outreach/onboarding.js, loaded with the welcome
  const welcomeUser = () => globalThis.window?.Clerk?.user || null;
  async function saveWelcome(a) {
    const uid = welcomeUser()?.id || '';
    ob.saveLocalOnboarding(uid, a);
    if (!uid) return;
    try { await ob.saveOnboarding(await ownerClient(), a, uid); } catch { /* kept in this browser; saved next time */ }
  }
  async function startWelcome() {
    ob = await import('../lib/outreach/onboarding.js');
    const user = welcomeUser();
    const uid = user?.id || '';
    let remote = null;
    if (uid) { try { remote = await ob.fetchOnboarding(await ownerClient()); } catch { /* offline or signed out */ } }
    const best = ob.newerOnboarding(ob.loadLocalOnboarding(uid), remote);
    if (best) ob.saveLocalOnboarding(uid, best);
    if (ob.isDone(best)) {
      if (!ob.isDone(remote) || remote.firstVideo !== best.firstVideo) saveWelcome(best);
      if (!best.firstVideo) showFirstVideo(best); // finished the questions, not the first video yet
      return;
    }
    const { mountOutreachWelcome } = await import('./outreach/OutreachWelcome.js');
    // The app-wide onboarding already asked team size, volume, company and source: do not ask twice.
    const app = await import('../lib/onboarding/store.js');
    const skipAnswered = app.isAppDone(app.loadLocalAppOnboarding(uid));
    let timer = null;
    mountOutreachWelcome(container, {
      skipAnswered,
      name: String(user?.firstName || '').trim().slice(0, 40),
      initial: best,
      onChange: (a) => { ob.saveLocalOnboarding(uid, a); clearTimeout(timer); timer = setTimeout(() => saveWelcome(a), 500); },
      onAcademy: () => { goTo('academy'); },
      onFinish: (a) => {
        clearTimeout(timer);
        saveWelcome(a);
        ob.applyToDraft(draft, a);
        persist();
        showFirstVideo(a);
      },
    });
  }

  // ---- Your first video (src/components/outreach/OutreachFirstVideo.js) ------------------
  // Like Sendspark, the person is the first prospect: Video Outreach's own Generate makes their personal video
  // from the SmartVideo sample presenter, with their website behind it and a landing page, on their MuAPI key.
  const SAMPLE_PAGE = 'editable-enterprise';
  const SAMPLE_SECONDS = 26.5;
  async function showFirstVideo(a) {
    const [{ mountFirstVideo, SAMPLE_PRESENTER }] = await Promise.all([import('./outreach/OutreachFirstVideo.js')]);
    const mark = (firstVideo) => { a = { ...a, firstVideo }; saveWelcome(a); };
    mountFirstVideo(container, {
      name: String(welcomeUser()?.firstName || '').trim().slice(0, 40),
      company: a.company,
      website: a.website,
      make: async (d, onStage) => {
        if (!(await gate('your personalized video'))) return { ok: false, error: 'Making your video needs SmartVideo full access. Upgrade, then click Make my video again.' };
        const res = await makeSample(d, SAMPLE_PRESENTER, onStage);
        if (res.ok) mark('made');
        return res;
      },
      onLater: () => { mark('later'); openChoice(a.goal); },
      onProspects: () => { if (!a.firstVideo) mark('made'); openCreateDynamic(); },
    });
  }
  // What the person picked first: personal videos open the recorder; dynamic videos the library.
  function openChoice(goal) {
    if (goal === 'personal') { startNew(); if (step === 1) openRecorder('both'); return; }
    goStep(STEPS.length, '');
  }
  async function makeSample(d, presenter, onStage) {
    const keep = !draft.campaign && (draft.video || draft.contacts.length) ? JSON.parse(JSON.stringify(draft)) : null;
    const origin = globalThis.location.origin;
    const me = makeContact({ firstName: d.firstName, company: d.company, website: d.website });
    if (!me) return { ok: false, error: 'Add your first name.' };
    const next = newDynamicVideo(draft);
    Object.assign(next, {
      name: 'Your sample video',
      video: { url: `${origin}${presenter.video}`, duration: SAMPLE_SECONDS, hasAudio: true, type: 'camera' },
      // The presenter's own voice; the "Hi there!" fallback ships with the sample, so only your name is voiced.
      voice: { ...next.voice, mode: 'stock', stockVoice: 'Wise_Woman', cloneVoiceId: '', fallbackUrl: `${origin}${presenter.hiThere}`, fallbackDuration: 1.58, lipsync: false },
      kind: 'greeting',
      greeting: 'Hi {{firstname}}!',
      fallbacks: { ...next.fallbacks, firstname: 'there' },
      header: 'Hi {{firstname}}, I made this for you',
      message: 'A personal video for {{company}}, made with SmartVideo.',
      cta: { enabled: true, label: 'Make my first campaign', url: `${origin}/outreach`, embed: false },
      contacts: [me],
      background: { ...next.background, mode: 'website', fallbackSite: d.website, cursor: true },
      page: { template: SAMPLE_PAGE, editor: null },
    });
    replaceDraft(next);
    const ok = await generateCampaign({ confirmed: true, onStage });
    if (!ok || !draft.campaign?.links?.length) {
      const error = notice || 'The video could not be made.';
      if (keep) replaceDraft(keep);
      notice = ''; render();
      return { ok: false, error };
    }
    const l = draft.campaign.links[0];
    return { ok: true, link: l.link, pageLink: l.pageLink || '', embed: `${l.link}${l.link.includes('?') ? '&' : '?'}embed=1` };
  }
  // How to record for the kind picked (src/components/outreach/DynamicGuidelines.js); the new dynamic video is
  // made when you choose how to add the video: record (camera, screen, both), upload, or the sample presenter.
  async function openRecordingGuidelines({ name, kind, language }) {
    const [{ openGuidelines }, { WRITER_LANGUAGES: langs }, { SAMPLE_PRESENTER }] = await Promise.all([
      import('./outreach/DynamicGuidelines.js'), import('../lib/outreach/aiWriter.js'), import('./outreach/OutreachFirstVideo.js'),
    ]);
    let lang = language || draft.language || 'English';
    const begin = () => {
      const k = DYNAMIC_KINDS.find((d) => d.id === kind);
      const next = newDynamicVideo(draft);
      // Same audio has no greeting at all.
      Object.assign(next, { name, kind, language: lang, greeting: k ? k.greeting : next.greeting });
      replaceDraft(next);
      goStep(1, '');
    };
    openGuidelines({
      kind,
      language: lang,
      languages: langs,
      onLanguage: (v) => { lang = v; },
      onRecord: (mode) => { begin(); openRecorder(mode); },
      onUpload: (f) => { begin(); addVideo(f, { type: 'upload', name: f.name }); },
      onSample: async () => {
        if (!(await gate('the sample video'))) return;
        begin();
        // The SmartVideo sample presenter, with her own voice and "Hi there!" so it can be tried end to end.
        const origin = globalThis.location.origin;
        draft.video = { url: `${origin}${SAMPLE_PRESENTER.video}`, duration: SAMPLE_SECONDS, hasAudio: true, type: 'camera' };
        draft.voice = { ...draft.voice, mode: 'stock', stockVoice: 'Wise_Woman', cloneVoiceId: '', fallbackUrl: kind === 'same' ? '' : `${origin}${SAMPLE_PRESENTER.hiThere}`, fallbackDuration: kind === 'same' ? 0 : 1.58 };
        persist(); render();
      },
      onBack: () => openCreateDynamic({ name, kind, language: lang }),
    });
  }

  // Create Dynamic Videos: name the campaign and pick its kind (Multiple variables, AI greeting, Same audio),
  // then a new dynamic video starts on the Record step.
  function openCreateDynamic(prefill = {}) {
    const inProgress = !draft.campaign && (draft.video || draft.contacts.length);
    const overlay = el('div', 'fixed inset-0 z-[1000] flex justify-center overflow-y-auto bg-black/70 p-4');
    overlay.setAttribute('data-outreach-create', '');
    const box = el('div', 'my-auto flex w-full max-w-2xl flex-col gap-5 rounded-3xl border border-white/10 bg-[#0b0c10] p-7 text-white shadow-2xl');
    box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', 'Create Dynamic Videos');
    const head = el('div', 'flex items-center justify-between');
    const x = el('button', 'rounded-lg px-2 py-1 text-xl leading-none text-white/60 hover:text-white', '\u00d7');
    x.type = 'button'; x.setAttribute('aria-label', 'Close');
    head.append(el('h2', 'text-lg font-extrabold', 'Create Dynamic Videos'), x);
    const name = el('input', 'w-full rounded-full border border-white/10 bg-white/[0.04] px-5 py-3 text-[15px] text-white placeholder:text-white/35 outline-none focus:border-primary/50');
    name.placeholder = 'Name your campaign'; name.setAttribute('aria-label', 'Campaign name'); name.maxLength = 120;
    name.value = prefill.name || '';
    let kind = prefill.kind || '';
    const kinds = el('div', 'grid gap-3 sm:grid-cols-3');
    const cards = DYNAMIC_KINDS.map((k) => {
      const b = el('button', 'flex flex-col items-center gap-2 rounded-2xl border px-4 py-5 text-center transition-colors');
      b.type = 'button';
      b.setAttribute('data-create-kind', k.id);
      const dot = el('span', 'mt-2 grid h-4 w-4 place-items-center rounded-full border border-white/30');
      b.append(el('span', 'text-[17px] font-bold', k.title), el('span', 'text-[13px] leading-snug text-white/55', k.text), dot);
      b.addEventListener('click', () => { kind = k.id; paint(); });
      kinds.appendChild(b);
      return { k, b, dot };
    });
    const go = el('button', 'inline-flex w-full items-center justify-center gap-2 rounded-full border border-white/[0.14] border-l-2 border-l-primary bg-transparent py-3.5 text-[15px] font-bold text-white hover:bg-white/[0.05] disabled:cursor-not-allowed disabled:opacity-35', 'Get started \u2192');
    go.type = 'button'; go.setAttribute('data-create-start', '');
    const paint = () => {
      cards.forEach(({ k, b, dot }) => {
        const on = k.id === kind;
        b.className = `flex flex-col items-center gap-2 rounded-2xl border px-4 py-5 text-center transition-colors ${on ? 'border-primary/45 bg-primary/[0.07]' : 'border-white/10 hover:border-white/20 hover:bg-white/[0.03]'}`;
        b.setAttribute('aria-pressed', String(on));
        dot.innerHTML = on ? '<span class="h-2 w-2 rounded-full bg-primary"></span>' : '';
        dot.className = `mt-2 grid h-4 w-4 place-items-center rounded-full border ${on ? 'border-primary' : 'border-white/30'}`;
      });
      go.disabled = !kind || !name.value.trim();
    };
    name.addEventListener('input', paint);
    box.append(head, name, kinds);
    if (inProgress) box.appendChild(el('p', 'text-xs text-amber-300', 'The dynamic video you are setting up (not generated yet) will be replaced.'));
    box.appendChild(go);
    overlay.appendChild(box);
    const close = () => { overlay.remove(); document.removeEventListener('keydown', onKey, true); };
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    x.addEventListener('click', close);
    overlay.addEventListener('mousedown', (e) => { if (e.target === overlay) close(); });
    document.addEventListener('keydown', onKey, true);
    go.addEventListener('click', () => {
      const k = DYNAMIC_KINDS.find((d) => d.id === kind);
      if (!k || !name.value.trim()) return;
      close();
      if (!paid()) { gate('dynamic videos').then((ok) => { if (ok) openRecordingGuidelines({ name: name.value.trim().slice(0, 120), kind: k.id, language: prefill.language }); }); return; }
      openRecordingGuidelines({ name: name.value.trim().slice(0, 120), kind: k.id, language: prefill.language });
    });
    document.body.appendChild(overlay);
    paint();
    name.focus();
  }

  import('../lib/outreach/draftBackup.js').then(async (m) => {
    const b = await m.loadBackup();
    restoreStillValid = m.shouldOfferRestore;
    if (m.shouldOfferRestore(draft, b)) { restoreOffer = b; if (container.isConnected && step === STEPS.length) render(); }
  }).catch(() => {});
  loadRecoveries();
  render();
  // Back and Forward move between the studio's steps (each step change is a history entry).
  try { globalThis.history.replaceState({ ...(globalThis.history.state || {}), outreachStep: step }, '', location.href); } catch { /* sandboxed */ }
  const onPopState = (e) => {
    const n = e.state?.outreachStep;
    if (!container.isConnected || !Number.isInteger(n) || n < 1 || n > STEPS.length || n === step) return;
    if (busy || !reachable(n)) {
      // Generating or capturing: stay here (and put the entry back) rather than leave work half done.
      try { globalThis.history.pushState({ ...(e.state || {}), outreachStep: step }, '', location.href); } catch { /* sandboxed */ }
      if (busy) { notice = ''; render(); }
      return;
    }
    goStep(n, '', { push: false, animate: true });
  };
  window.addEventListener('popstate', onPopState);
  cleanups.push(() => window.removeEventListener('popstate', onPopState));
  // Draw again when sign-in or the plan changes (the preview banner and locks follow it).
  let wasPaid = paid();
  try { globalThis.window?.Clerk?.addListener?.(() => { if (paid() !== wasPaid && container.isConnected) { wasPaid = paid(); render(); } }); } catch { /* Clerk not ready */ }
  startWelcome().catch(() => { /* the studio works without the welcome */ });
  return container;
}
