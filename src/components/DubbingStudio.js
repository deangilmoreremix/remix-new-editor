// Dubbing Studio: translate and dub a video into another language.
//
// A focused front end over the HeyGen Video Translate tool (the same model Video Tools lists):
// upload a video, pick a target language, and get the video back with the voice translated,
// cloned and lip-synced. The source language is detected automatically.
import { muapi } from '../lib/muapi.js';
import { formatErrorMessage } from '../lib/errorMessages.js';
import { saveGeneration } from '../lib/generationHistory.js';
import { showToast } from '../lib/loading.js';
import { mountStudioChrome } from '../lib/studioChrome.js';
import { apiKeyManager } from '../lib/apiKeyManager.js';
import { getVideoToolById } from '../lib/models.js';
import { getVideoToolOptionDefinitions } from '../lib/videoToolCapabilities.js';
import { createStudioHeader } from '../lib/thumbnails.js';
import { requireEntitlement } from '../lib/clerkEntitlements.js';
import { createPendingJobTracker, resumePendingJobs } from '../lib/pendingJobs.js';
import { AuthModal } from './AuthModal.js';

const MODEL_ID = 'heygen-video-translate';
const STUDIO_TYPE = 'advanced-dubbing';
// Matches the 120 polling attempts processVideoTool makes before it gives up.
const MAX_POLL_ATTEMPTS = 120;
const DEFAULT_LANGUAGE = 'Spanish';
const FALLBACK_LANGUAGES = ['Spanish', 'French', 'German', 'Portuguese', 'Hindi', 'Japanese', 'Chinese', 'Arabic'];

/** Target languages the translate model accepts. */
export function getDubbingLanguages() {
  const def = getVideoToolOptionDefinitions(getVideoToolById(MODEL_ID)).find((d) => d.key === 'language');
  return def?.enum?.length ? [...def.enum] : FALLBACK_LANGUAGES;
}

const el = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
};

export function DubbingStudio() {
  const container = el('div', 'w-full h-full flex flex-col items-center justify-start bg-app-bg relative p-4 md:p-6 overflow-y-auto custom-scrollbar overflow-x-hidden');
  container.setAttribute('data-testid', 'dubbing-studio');
  mountStudioChrome(container, { currentRoute: 'advanced-dubbing' });

  const languages = getDubbingLanguages();
  let selectedLanguage = languages.includes(DEFAULT_LANGUAGE) ? DEFAULT_LANGUAGE : languages[0];
  let uploadedVideoUrl = null;
  let uploading = false;
  let abortController = null;

  const body = el('div', 'w-full max-w-3xl flex flex-col gap-4');
  container.appendChild(body);
  body.appendChild(createStudioHeader('advanced-dubbing', 'Dubbing Studio', 'Translate and dub a video into 175+ languages, with your voice cloned and the lips synced.'));

  // --- 1. Source video ---
  const sourceCard = el('section', 'rounded-2xl border border-white/10 bg-white/[0.03] p-4 flex flex-col gap-3');
  sourceCard.setAttribute('data-testid', 'dubbing-source');
  sourceCard.appendChild(el('h2', 'text-sm font-bold text-white', '1. Source video'));
  const fileInput = el('input');
  fileInput.type = 'file';
  fileInput.accept = 'video/*';
  fileInput.hidden = true;
  fileInput.setAttribute('data-testid', 'dubbing-file-input');
  const uploadBtn = el('button', 'w-full rounded-xl border border-dashed border-white/20 hover:border-primary/60 px-4 py-8 text-sm text-gray-300 transition-colors', 'Upload a video to dub');
  uploadBtn.type = 'button';
  uploadBtn.setAttribute('data-testid', 'dubbing-upload');
  uploadBtn.setAttribute('aria-label', 'Upload the video to dub');
  const sourceStatus = el('p', 'text-xs text-muted', 'MP4 or MOV, up to 50 MB. The original language is detected automatically.');
  sourceStatus.setAttribute('aria-live', 'polite');
  const sourcePreview = el('video', 'w-full rounded-xl bg-black max-h-72');
  sourcePreview.controls = true;
  sourcePreview.playsInline = true;
  sourcePreview.hidden = true;
  sourceCard.append(uploadBtn, fileInput, sourceStatus, sourcePreview);
  body.appendChild(sourceCard);

  // --- 2. Target language ---
  const langCard = el('section', 'rounded-2xl border border-white/10 bg-white/[0.03] p-4 flex flex-col gap-3');
  langCard.setAttribute('data-testid', 'dubbing-language');
  langCard.appendChild(el('h2', 'text-sm font-bold text-white', '2. Target language'));
  const filterInput = el('input', 'w-full rounded-xl bg-white/5 border border-white/10 px-3 py-2 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-primary/60');
  filterInput.type = 'search';
  filterInput.placeholder = `Search ${languages.length} languages`;
  filterInput.setAttribute('aria-label', 'Search languages');
  const select = el('select', 'w-full rounded-xl bg-white/5 border border-white/10 px-3 py-2 text-sm text-white focus:outline-none focus:border-primary/60');
  select.setAttribute('aria-label', 'Target language');
  select.setAttribute('data-testid', 'dubbing-language-select');
  const fillOptions = (query = '') => {
    const q = query.trim().toLowerCase();
    const matches = languages.filter((l) => !q || l.toLowerCase().includes(q));
    select.replaceChildren(...matches.map((l) => {
      const o = el('option', 'bg-[#111]', l);
      o.value = l;
      o.selected = l === selectedLanguage;
      return o;
    }));
    if (matches.length && !matches.includes(selectedLanguage)) {
      selectedLanguage = matches[0];
      select.value = selectedLanguage;
    }
  };
  fillOptions();
  filterInput.addEventListener('input', () => fillOptions(filterInput.value));
  select.addEventListener('change', () => { selectedLanguage = select.value; });
  langCard.append(filterInput, select);
  body.appendChild(langCard);

  // --- Generate ---
  const actions = el('div', 'flex items-center gap-3');
  const generateBtn = el('button', 'btn-primary-modern px-5 py-2.5 min-h-[44px] text-sm font-bold rounded-2xl inline-flex items-center justify-center gap-2 disabled:opacity-50', 'Dub video');
  generateBtn.type = 'button';
  generateBtn.setAttribute('data-testid', 'dubbing-generate');
  generateBtn.setAttribute('aria-label', 'Dub the video into the chosen language');
  const cancelBtn = el('button', 'px-4 py-2.5 min-h-[44px] text-sm font-semibold rounded-2xl border border-white/15 text-gray-200 hover:bg-white/5', 'Cancel');
  cancelBtn.type = 'button';
  cancelBtn.hidden = true;
  const hint = el('p', 'text-xs text-muted flex-1', 'Dubbing can take a few minutes for longer videos.');
  actions.append(generateBtn, cancelBtn, hint);
  body.appendChild(actions);

  // --- Result ---
  const resultCard = el('section', 'rounded-2xl border border-white/10 bg-white/[0.03] p-4 flex flex-col gap-3');
  resultCard.setAttribute('data-testid', 'dubbing-result');
  resultCard.hidden = true;
  const resultTitle = el('h2', 'text-sm font-bold text-white');
  const resultVideo = el('video', 'w-full rounded-xl bg-black max-h-96');
  resultVideo.controls = true;
  resultVideo.playsInline = true;
  const downloadLink = el('a', 'self-start text-sm font-semibold text-cyan-300 hover:text-cyan-200', 'Download dubbed video');
  downloadLink.target = '_blank';
  downloadLink.rel = 'noopener';
  downloadLink.download = '';
  resultCard.append(resultTitle, resultVideo, downloadLink);
  body.appendChild(resultCard);

  // --- Behaviour ---
  const showResult = (url, language) => {
    resultTitle.textContent = `Dubbed into ${language}`;
    resultVideo.src = url;
    downloadLink.href = url;
    resultCard.hidden = false;
    resultCard.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' });
  };

  const setSourceStatus = (text, tone = 'muted') => {
    sourceStatus.textContent = text;
    sourceStatus.className = `text-xs ${tone === 'ok' ? 'text-primary' : tone === 'error' ? 'text-red-400' : 'text-muted'}`;
  };

  uploadBtn.addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', async () => {
    const file = fileInput.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('video/')) {
      setSourceStatus('That file is not a video. Choose an MP4 or MOV.', 'error');
      fileInput.value = '';
      return;
    }
    uploading = true;
    uploadedVideoUrl = null;
    generateBtn.disabled = true;
    setSourceStatus(`Uploading ${file.name}...`);
    try {
      const url = await muapi.uploadFile(file, {
        onProgress: (pct) => setSourceStatus(`Uploading ${file.name}... ${Math.round(pct)}%`),
      });
      if (!url) throw new Error('Upload returned no URL');
      uploadedVideoUrl = url;
      sourcePreview.src = URL.createObjectURL(file);
      sourcePreview.hidden = false;
      uploadBtn.textContent = 'Replace video';
      setSourceStatus(`${file.name} is ready.`, 'ok');
    } catch (err) {
      setSourceStatus(formatErrorMessage(err), 'error');
    } finally {
      uploading = false;
      generateBtn.disabled = false;
      fileInput.value = '';
    }
  });

  cancelBtn.addEventListener('click', () => abortController?.abort());

  generateBtn.addEventListener('click', async () => {
    if (uploading) return;
    if (!(await requireEntitlement())) return;
    if (!uploadedVideoUrl) {
      showToast('Upload a video first.', 'error');
      return;
    }
    if (!apiKeyManager.getKey()) {
      AuthModal(() => generateBtn.click());
      return;
    }

    const language = selectedLanguage;
    abortController = new AbortController();
    // Saves the job once the API returns a request id, so a reload mid-dub can pick it up again.
    const pendingJob = createPendingJobTracker(STUDIO_TYPE, { language }, { maxAttempts: MAX_POLL_ATTEMPTS, interval: 2000 });
    generateBtn.disabled = true;
    generateBtn.textContent = 'Dubbing...';
    cancelBtn.hidden = false;
    resultCard.hidden = true;
    let keepPending = false;
    try {
      const res = await muapi.processVideoTool({
        model: MODEL_ID,
        video_url: uploadedVideoUrl,
        language,
        signal: abortController.signal,
        onRequestId: pendingJob.onRequestId,
      });
      if (!res?.url) throw new Error('No video URL returned by the API');
      saveGeneration({
        studio: STUDIO_TYPE,
        type: 'video',
        url: res.url,
        prompt: `Dub into ${language}`,
        model: MODEL_ID,
        parameters: { language },
      });
      showResult(res.url, language);
    } catch (err) {
      if (abortController?.signal.aborted) {
        // The browser stopped waiting, but the dub may still finish (and is still billed): keep it recoverable.
        keepPending = true;
        showToast('Stopped waiting. If the dub still finishes, it will be recovered the next time you open Dubbing.', 'info');
      } else {
        showToast(formatErrorMessage(err), 'error');
      }
    } finally {
      pendingJob.finish({ keep: keepPending });
      abortController = null;
      generateBtn.disabled = false;
      generateBtn.textContent = 'Dub video';
      cancelBtn.hidden = true;
    }
  });

  // Pick up dubs that were still running when the page was reloaded. Needs the saved key: without it the
  // poll would fail and the helper would discard the job.
  if (apiKeyManager.getKey()) {
    resumePendingJobs(STUDIO_TYPE, {
      poll: (id, attempts, interval) => muapi.pollForResult(id, attempts, interval),
      onResult: (url, job) => {
        const language = job.historyMeta?.language || 'another language';
        saveGeneration({
          studio: STUDIO_TYPE,
          type: 'video',
          url,
          prompt: `Dub into ${language}`,
          model: MODEL_ID,
          parameters: { language },
        });
        showResult(url, language);
        showToast('Recovered a dub that finished while you were away', 'success');
      },
    });
  }

  return container;
}
