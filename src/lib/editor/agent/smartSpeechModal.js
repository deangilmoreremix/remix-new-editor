/**
 * Smart Speech window (upstream "TEXT TO SPEECH", components/media/
 * GoogleTextToSpeech.jsx + textToSpeech/TextToSpeechLibrary.jsx), rebuilt:
 *
 *   Create   left: provider, voice, speed + pitch (MiniMax) or delivery
 *            (OpenAI), text with Personalize voice tokens and a 150/70
 *            counter, fallback line, Preview / Add to timeline.
 *            right: voice card carousel (◀ ▶), Save voice.
 *   Library  the project's Smart Speech lines, as "Voice" / "Personalized
 *            voice" (upstream's library tabs), with play and Use settings.
 *
 * Runs on the user's own MuAPI / OpenAI keys (BYOK); the logic lives in
 * smartSpeech.js. Styled with the timeline tokens (timeline-addons.css).
 */
import { checkStorage } from './storagePreflight.js';
import { buildTtsTiming, TIMING_MODEL_LABEL, TIMING_MODEL_MB } from './speechTiming.js';
import { withSceneLock, describeFit, protectedPhrases, protectedCut } from './speechTarget.js';
import { nativeTimingFor } from './speechNativeTiming.js';
import { planSpeechFit, shiftTiming } from './speechFit.js';
import { qaForLine } from './speechQaRun.js';
import { translateLine, detectLanguage } from './speechTranslate.js';
import {
  speechProviders, limitsFor, PROVIDER_SETTINGS, hasTokens, validateSpeech, speechRequest, previewLine, ttsMeta,
  loadSavedVoices, saveVoice,
} from './smartSpeech.js';
import { workerPanelHtml, workerPanelAction } from './smartSpeechWorkerPanel.js';
import { pronunciationPanelHtml, pronunciationPanelAction, pronunciationPanelInput } from './pronunciationPanel.js';
import { contactName, resolveLineFor, voiceForContacts } from '../personalize/perContact.js';
import { createModeController } from './speechModeUi.js';
import {
  parseVoiceKey, providerLabel, isFreeProvider, voicesFor, detectCapabilities, knownCapabilities, executionOptions, resolveExecution, modelStatus, selectProvider, languageName, voiceKey, dispatchLog,
} from './speechRegistry.js';
import { loadEntries } from './pronunciationDictionary.js';
import { libraryHtml as voiceLibraryHtml, libraryEvent, newLibraryState, noteUsed, defaultVoiceFor, loadLibrary, setLanguageDefault } from './speechVoiceLibrary.js';

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
// Provider names, which ones run free in the browser, languages and voices all come from the speech registry (speechRegistry.js).
const PROVIDER_LABEL = new Proxy({}, { get: (_t, id) => providerLabel(String(id)) });
const FREE_PROVIDERS = { has: (id) => isFreeProvider(id) };
const KEY_NAME = { minimax: 'MuAPI', openai: 'OpenAI' };

/** Voice name + description from a [id, label] entry ("Marin — natural, warm" or "Calm female"). */
export function voiceInfo(provider, id) {
  const entry = (PROVIDER_SETTINGS[provider]?.voices || []).find(([v]) => v === id);
  const label = entry?.[1] || id;
  const [name, desc] = label.includes(' — ') ? label.split(' — ') : [String(id).replace(/_/g, ' '), label];
  return { id, name, desc };
}

const initials = (name) => String(name).split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('') || '?';
const hue = (s) => [...String(s)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);

/**
 * @param {object} services
 *   generate(request) → Promise<{ url, duration }>
 *   add({ url, duration, tts, name })
 *   resolveTokens(text) → string
 *   tokens: [[key, label]]
 *   listClips() → [{ id, name, src, tts }]
 *   listContacts() → Personalization Studio contact profiles (per-contact voices)
 *   hasKey(provider) → boolean
 *   toast(message, kind)
 *   storage
 * @returns {{ el, close(), draft }}
 */
export function openSmartSpeechModal(services = {}, { mount = document.body } = {}) {
  const p0 = () => PROVIDER_SETTINGS[d.provider];
  const storage = services.storage ?? globalThis.localStorage;
  const startProvider = isFreeProvider(services.initialProvider) ? services.initialProvider : 'minimax'; // callers that want the free in-browser voice first say so
  const projectId = String(services.projectId?.() || 'this-project');
  const d = { provider: startProvider, voice: PROVIDER_SETTINGS[startProvider].defaultVoice, language: PROVIDER_SETTINGS[startProvider].defaultLanguage ?? 'en', exec: 'auto', projectId, businessName: String(services.getBrand?.()?.businessName || ''), speed: 1, pitch: 0, instructions: '', pronunciation: '', text: String(services.initialText ?? ''), fallback: '' }; // initialText: "Convert to Smart Speech" from a Smart Text
  const ui = { vl: newLibraryState(), notice: '', caps: knownCapabilities(), autoNeeds: false, autoMsg: '', sceneLock: !!services.getTarget?.()?.locked, manualRate: null, cueSec: 0, timing: null, timingKey: null, timingIssues: [], verifying: false, cutAckKey: null, xlang: 'es', undo: null, translating: false, allowExtend: 0, fitAckKey: null, qa: null, qaAckKey: null, tab: 'create', libTab: 'voice', busy: false, errors: [], tokenMenu: false, caret: null,
    view: 'form', selected: null, progress: null, controller: null };
  // The person's default voice for this project (else for this language), set in the voice library. Said out loud, never silent.
  const dv = defaultVoiceFor({ language: d.language, projectId }, storage);
  if (dv) { const p = parseVoiceKey(dv.key); d.provider = p.provider; d.voice = p.voice; d.language = PROVIDER_SETTINGS[p.provider].languages ? d.language : 'en'; ui.notice = `Using your default voice for ${dv.source === 'project' ? 'this project' : languageName(d.language)}: ${voiceInfo(p.provider, p.voice).name} (${providerLabel(p.provider)}).`; }
  detectCapabilities().then((c) => { ui.caps = c; if (!closed) draw(); }).catch(() => {});
  let last = null; // { key, url, duration }
  const player = typeof Audio !== 'undefined' ? new Audio() : null;
  let mc = null; // the mode selector + script panel (speechModeUi.js)

  const backdrop = document.createElement('div');
  backdrop.className = 'speech-modal';
  mount.appendChild(backdrop);

  /** Sets provider + voice + language the way the person asked and says so in the window. Nothing else about the line changes. */
  function applyChoice(provider, voice, language, notice) {
    const [lo, hi] = PROVIDER_SETTINGS[provider].speed;
    Object.assign(d, { provider, voice, language, exec: 'auto', speed: Math.max(lo, Math.min(hi, d.speed)) });
    last = null; ui.errors = []; ui.notice = notice || '';
  }
  const voices = () => voicesFor(d.provider, d.language); // the registry: voices of this provider in this language, minus voices a verification run turned off
  const keyMissing = () => !FREE_PROVIDERS.has(d.provider) && !PROVIDER_SETTINGS[d.provider].worker && services.hasKey && !services.hasKey(d.provider);

  function humanBodyHtml() {
    return `
      <div class="speech-modal__create"><div class="speech-modal__form">
        ${mc.modeBarHtml()}
        ${mc.panelHtml()}
        <ul class="speech-modal__errors" role="alert">${ui.busy ? '<li class="is-busy">Aligning and adding…</li>' : ui.errors.map((e) => `<li>${esc(e)}</li>`).join('')}</ul>
      </div></div>
      <footer class="speech-modal__foot">
        ${ui.busy ? '<button type="button" class="speech-modal__btn" data-act="cancel-gen">Cancel</button>' : ''}
        <button type="button" class="speech-modal__btn speech-modal__btn--primary" data-act="add-human"${ui.busy ? ' disabled' : ''}>＋ Align and add to timeline</button>
      </footer>`;
  }

  /** The room the host has for the line, with the person's scene lock applied. Null when the host cannot say. */
  const target = () => withSceneLock(services.getTarget?.() ?? null, ui.sceneLock);
  const speedCeiling = () => PROVIDER_SETTINGS[d.provider].speed[1];
  const brandNow = () => ({ ...(services.getBrand?.() || {}), terms: services.protectedTerms?.() || [] });
  const spokenFor = (forTimeline) => (forTimeline && hasTokens(d.text) ? String(d.fallback).trim() : previewLine(d, services.resolveTokens));
  const timingLabel = (t) => (!t ? 'Timing not measured yet.'
    : t.verified && t.source !== 'estimated' ? `Timing verified (${t.source}, confidence ${Number(t.confidence).toFixed(2)}).`
      : 'Timing is ESTIMATED, not verified: words are spread over the speech by length. Nothing is trimmed or moved by it.');
  /** What the fit would do to the audio generated so far, before Add. Estimated timing never trims. */
  function previewFit() {
    const tg = target();
    if (!tg || !last?.duration || !Number.isFinite(tg.availableSec)) return null;
    const timing = ui.timing && ui.timingKey === last.key ? ui.timing : null;
    const fit = planSpeechFit({ audioSec: last.duration, timing, target: tg, speed: d.speed, speedMax: speedCeiling(), allowExtendSec: ui.allowExtend, manualRate: ui.manualRate });
    const phrases = protectedPhrases(spokenFor(true), brandNow());
    const problems = timing?.verified ? protectedCut({ words: timing.words, phrases, trimStartSec: fit.trimStartSec || 0, lengthSec: fit.lengthSec, audioSec: last.duration }) : [];
    return { fit, tg, shown: describeFit(fit, { audioSec: last.duration, target: tg, protectedProblems: problems, manualRate: ui.manualRate }) };
  }
  function fitHtml() {
    const tg = target();
    if (!tg) return '';
    const pf = previewFit();
    return `<section class="speech-modal__fit" aria-label="Fit to the scene" data-fit-panel>
      <h4>Fit to the scene <small>${esc(Number(tg.availableSec).toFixed(1))} s of room ${esc(tg.label || '')}</small></h4>
      <label class="speech-modal__check"><input type="checkbox" data-fit="sceneLock"${ui.sceneLock ? ' checked' : ''}/> Lock this scene's length (never extend it)</label>
      <label class="speech-modal__field"><span>Speed override</span>
        <select data-fit="manualRate"><option value="">Automatic (only as much as needed)</option>${[1, 1.1, 1.2, 1.3, 1.5].map((v) => `<option value="${v}"${ui.manualRate === v ? ' selected' : ''}>${v.toFixed(2)}× (pitch kept)</option>`).join('')}</select></label>
      ${tg.canExtend ? `<label class="speech-modal__field"><span>If the line is longer than the video</span>
        <select data-k="allowExtend">${[[0, 'Speed it up a little, never extend the video'], [2, 'Allow the video to run up to 2 s longer'], [5, 'Allow the video to run up to 5 s longer'], [10, 'Allow the video to run up to 10 s longer']].map(([v, t]) => `<option value="${v}"${Number(ui.allowExtend) === v ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select></label>` : ''}
      ${services.cueControls ? `<label class="speech-modal__field"><span>On-screen text stays for</span>
        <select data-fit="cueSec">${[[0, 'Until the end of the video'], [2, '2 seconds'], [3, '3 seconds'], [5, '5 seconds'], [8, '8 seconds']].map(([v, t]) => `<option value="${v}"${Number(ui.cueSec) === v ? ' selected' : ''}>${t}</option>`).join('')}</select></label>` : ''}
      ${pf ? `<p class="speech-modal__fit-result is-${esc(pf.shown.status)}" role="status" data-fit-status="${esc(pf.shown.status)}">${esc(pf.shown.headline)}</p>
        ${pf.fit.steps.length ? `<small>${pf.fit.steps.map(esc).join(' ')}</small>` : ''}` : '<p class="speech-modal__hint">Preview the line to see how it fits.</p>'}
      <p class="speech-modal__timing" data-timing-label data-verified="${ui.timing && ui.timingKey === last?.key && ui.timing.verified ? 'true' : 'false'}">${esc(timingLabel(ui.timingKey === last?.key ? ui.timing : null))}
        ${last ? `<button type="button" class="speech-modal__ghost" data-act="verify"${ui.verifying ? ' disabled' : ''}>${ui.verifying ? 'Verifying…' : 'Verify timing'}</button>
          <small data-verify-note>Uses ${esc(TIMING_MODEL_LABEL)} (about ${TIMING_MODEL_MB} MB, downloaded once). It asks before downloading anything.</small>` : ''}</p>
      ${ui.timingIssues.length ? `<ul class="speech-modal__warn" role="alert" data-timing-warning>${ui.timingIssues.map((w) => `<li>${esc(w)}</li>`).join('')}</ul>` : ''}
    </section>`;
  }

  const STATE_TEXT = { downloaded: 'downloaded in this browser', 'not-downloaded': 'not downloaded yet', 'not-needed': '' };
  /** Model size and download state, where this engine runs (and a choice when it can run two ways), and "pick an engine for me". All from the registry. */
  function engineHtml() {
    const ms = modelStatus(d.provider, d.voice, storage);
    const opts = executionOptions(d.provider, ui.caps);
    const ex = resolveExecution(d.provider, d.exec, ui.caps);
    const free = isFreeProvider(d.provider);
    return `<div class="speech-modal__engine" data-engine>
      ${ui.notice ? `<p class="speech-modal__note" role="status" data-notice>${esc(ui.notice)}</p>` : ''}
      <small data-model-status="${esc(ms.state)}">${esc(ms.requirement)}${STATE_TEXT[ms.state] ? ` · ${esc(STATE_TEXT[ms.state])}` : ''}</small>
      ${opts.length ? `<label class="speech-modal__field"><span>Run on</span><select data-k="exec">${opts.map((o) => `<option value="${o.mode}"${d.exec === o.mode || (!d.exec && o.mode === 'auto') ? ' selected' : ''}${o.available ? '' : ' disabled'}>${esc(o.label)}${o.available ? '' : ' (not available in this browser)'}</option>`).join('')}</select></label>` : ''}
      ${free ? `<small data-exec="${ex.ok ? esc(ex.mode) : 'blocked'}">${ex.ok ? `Runs on ${esc(ex.mode.toUpperCase())}${d.exec && d.exec !== 'auto' ? ' (your choice)' : opts.length ? ' (automatic)' : ''}.` : ''}</small>${ex.ok ? '' : `<p class="speech-modal__errors" role="alert" data-exec-error>${esc(ex.reason)}</p>`}` : ''}
      <details data-autopick><summary>Pick an engine for me</summary>
        <label class="speech-modal__check"><input type="checkbox" data-auto-needs${ui.autoNeeds ? ' checked' : ''}/> I need each word's time measured by the voice itself (exact captions)</label>
        <button type="button" class="speech-modal__ghost" data-act="auto-pick">Choose a free engine for ${esc(languageName(d.language))}</button>
        ${ui.autoMsg ? `<small role="status" data-auto-msg>${esc(ui.autoMsg)}</small>` : ''}
      </details>
    </div>`;
  }

  function voicesViewHtml() {
    return `${voiceLibraryHtml({ esc, ui, d, storage, projectId })}
      <footer class="speech-modal__foot"><button type="button" class="speech-modal__btn" data-act="back">← Back to the line</button></footer>`;
  }

  function createHtml() {
    if (mc.mode() === 'human') return humanBodyHtml();
    const p = PROVIDER_SETTINGS[d.provider];
    const personal = hasTokens(d.text);
    const { limit: LIMIT, personalLimit: PERSONAL_LIMIT } = limitsFor(d.provider);
    const limit = personal ? PERSONAL_LIMIT : LIMIT;
    const saved = loadSavedVoices(storage);
    const v = voiceInfo(d.provider, d.voice);
    const idx = voices().findIndex(([id]) => id === d.voice);
    return `
      <div class="speech-modal__create">
        <div class="speech-modal__form">
          ${mc.modeBarHtml()}
          ${saved.length ? `<div class="speech-modal__saved" aria-label="My voices">${saved.map((s, i) => `<button type="button" class="speech-modal__chip" data-saved="${i}" title="${esc(`${PROVIDER_LABEL[s.provider]} · ${s.voice}`)}">${esc(s.name)}</button>`).join('')}</div>` : ''}
          <div class="speech-modal__seg" role="radiogroup" aria-label="Voice provider">
            ${speechProviders(storage).map(([id, label]) => `<button type="button" role="radio" aria-checked="${id === d.provider}" class="speech-modal__seg-btn${id === d.provider ? ' is-on' : ''}" data-provider="${id}" title="${esc(label)}">${esc(PROVIDER_LABEL[id])}</button>`).join('')}
          </div>
          ${engineHtml()}
          <label class="speech-modal__field"><span>Voice <button type="button" class="speech-modal__ghost" data-act="open-voices" style="margin-left:8px">Browse voices…</button></span>
            <select data-k="voice">${p.voices.map(([id, label]) => `<option value="${esc(id)}"${id === d.voice ? ' selected' : ''}>${esc(label)}</option>`).join('')}</select></label>
          ${p.languages ? `<label class="speech-modal__field"><span>Language</span>
            <select data-k="language">${p.languages.map(([c, name]) => `<option value="${esc(c)}"${c === d.language ? ' selected' : ''}>${esc(c.toUpperCase())} · ${esc(name)}</option>`).join('')}</select></label>` : ''}
          ${p.languages ? `<div class="speech-modal__field speech-modal__translate"><span>Translate this line</span>
            <div class="speech-modal__row"><select data-k="xlang" aria-label="Translate into">${p.languages.filter(([c]) => c !== d.language).map(([c, name]) => `<option value="${esc(c)}"${c === ui.xlang ? ' selected' : ''}>${esc(c.toUpperCase())} · ${esc(name)}</option>`).join('')}</select>
            <button type="button" class="speech-modal__btn" data-act="translate"${ui.busy || ui.translating ? ' disabled' : ''}>${ui.translating ? 'Translating…' : 'Translate'}</button>
            ${ui.translating ? '<button type="button" class="speech-modal__ghost" data-act="stop-translate">Cancel</button>' : ''}${ui.undo ? '<button type="button" class="speech-modal__ghost" data-act="untranslate">Undo</button>' : ''}</div>
            ${trStatusHtml()}${trNoteHtml()}
            <small>Names, {{tokens}}, links and your protected terms are kept exactly. Runs on this device (free).</small></div>` : ''}
          <div class="speech-modal__sliders">
            ${p.speed[0] < p.speed[1] ? `<label class="speech-modal__field"><span>Speed <output data-out="speed">${Number(d.speed).toFixed(2)}×</output></span>
              <input type="range" data-k="speed" min="${p.speed[0]}" max="${p.speed[1]}" step="0.05" value="${d.speed}"/></label>` : '<p class="speech-modal__hint">This voice speaks at its own pace (no speed control).</p>'}
            ${p.pitch ? `<label class="speech-modal__field"><span>Pitch <output data-out="pitch">${d.pitch > 0 ? '+' : ''}${d.pitch}</output></span>
              <input type="range" data-k="pitch" min="-12" max="12" step="1" value="${d.pitch}"/></label>` : ''}
          </div>
          ${(p.extras || []).map((x) => `<label class="speech-modal__field"><span>${esc(x.label)} <output data-out="${x.key}">${Number(d[x.key] ?? x.def).toFixed(2)}</output></span>
            <input type="range" data-k="${x.key}" min="${x.min}" max="${x.max}" step="${x.step}" value="${d[x.key] ?? x.def}"/><small>${esc(x.hint)}</small></label>`).join('')}
          ${p.instructions ? `<label class="speech-modal__field"><span>Delivery</span>
            <input type="text" data-k="instructions" maxlength="500" placeholder="e.g. warm and upbeat, like a friendly host" value="${esc(d.instructions)}"/></label>` : ''}
          ${p.pronunciation ? `<label class="speech-modal__field speech-modal__field--text"><span>Pronunciation</span>
            <textarea data-k="pronunciation" rows="2" maxlength="1000" placeholder="One per line: Nguyen = win">${esc(d.pronunciation)}</textarea></label>
          ${pronunciationPanelHtml({ d, ui, text: previewText(), esc, storage, contacts: services.listContacts?.() || [], projectId })}` : ''}
          ${mc.showsTextBox() ? `
          <label class="speech-modal__field speech-modal__field--text"><span>Text <output data-out="text" class="${d.text.length > limit ? 'is-over' : ''}">${d.text.length}/${limit}</output></span>
            <textarea data-k="text" rows="3" placeholder="Hi {{firstname}}, thanks for watching!">${esc(d.text)}</textarea></label>
          <div class="speech-modal__tokens" data-sug="main" hidden></div>
          <div class="speech-modal__tokenbar">
            <button type="button" class="speech-modal__ghost" data-act="tokens" aria-expanded="${ui.tokenMenu}">✦ Personalize voice</button>
            <span class="speech-modal__hint">Up to ${PERSONAL_LIMIT} characters with personalization, ${LIMIT} without.</span>
            ${ui.tokenMenu && services.tokens?.length ? `<div class="speech-modal__tokens" role="menu">${services.tokens.map(([k, l]) => `<button type="button" role="menuitem" data-token="${esc(k)}">${esc(l)} <code>{{${esc(k)}}}</code></button>`).join('')}</div>` : ''}
          </div>
          ${personal ? `<label class="speech-modal__field speech-modal__field--text"><span>Fallback text <output data-out="fallback">${d.fallback.length}/${LIMIT}</output></span>
            <textarea data-k="fallback" rows="2" placeholder="Hi there, thanks for watching!">${esc(d.fallback)}</textarea></label>
            <p class="speech-modal__note">Used when a viewer’s details aren’t known. In the editor you hear the line for the selected contact; on a shared link viewers hear this fallback.</p>` : ''}
          ${mc.textExtraHtml()}` : mc.panelHtml()}
          ${mc.toolsHtml()}
          <ul class="speech-modal__errors" role="alert">${ui.busy ? `<li class="is-busy">${ui.progress ? `Voicing ${ui.progress.done + 1} of ${ui.progress.total}…` : 'Generating voice…'}</li>` : ui.errors.map((e) => `<li>${esc(e)}</li>`).join('')}</ul>
          ${qaHtml()}
          ${fitHtml()}
          ${keyMissing() ? `<p class="speech-modal__key">Add your ${KEY_NAME[d.provider]} key in <strong>Settings → API keys</strong> to use ${PROVIDER_LABEL[d.provider]} voices.</p>` : ''}
          <audio class="speech-modal__audio" controls ${ui.previewUrl && last?.url === ui.previewUrl && last.key === previewKey() ? `src="${esc(ui.previewUrl)}"` : 'hidden'}></audio>
        </div>
        <aside class="speech-modal__voice" aria-label="Voice">
          <div class="speech-modal__carousel">
            <button type="button" class="speech-modal__arrow" data-step="-1" aria-label="Previous voice">◀</button>
            <div class="speech-modal__card">
              <span class="speech-modal__avatar" style="--h:${hue(v.id)}">${esc(initials(v.name))}${p.languages ? `<span class="speech-modal__lang-badge" title="Spoken language">${esc(String(d.language).toUpperCase())}</span>` : ''}</span>
              <strong class="speech-modal__voice-name">${esc(v.name)}</strong>
              <span class="speech-modal__voice-desc">${esc(v.desc)}</span>
              <span class="speech-modal__voice-meta">${esc(PROVIDER_LABEL[d.provider])} · ${idx + 1} of ${voices().length}</span>
            </div>
            <button type="button" class="speech-modal__arrow" data-step="1" aria-label="Next voice">▶</button>
          </div>
          <button type="button" class="speech-modal__ghost" data-act="save">☆ Save voice</button>
          ${workerPanelHtml(storage, esc)}
          <p class="speech-modal__byok">${p.worker ? 'Runs on your own GPU worker (Beam): the line is sent to it, each job is paid compute that you approve first, and the audio is deleted from the worker when it arrives. Built-in voices only. Voices are AI-generated; shared videos tell viewers so.' : d.provider === 'local'
            || d.provider === 'multi' || d.provider === 'head' || d.provider === 'piper'
      ? 'Runs in your browser: free, no key, and your text never leaves this device. The first use downloads a one-time voice model. Voices are AI-generated; shared videos tell viewers so.'
            : `Uses your own ${KEY_NAME[d.provider]} key from Settings → API keys. Voices are AI-generated; shared videos tell viewers so.`}</p>
        </aside>
      </div>
      <footer class="speech-modal__foot">
        ${ui.busy && (p.worker || !mc.isText()) ? '<button type="button" class="speech-modal__btn" data-act="cancel-gen">Cancel</button>' : ''}
        <button type="button" class="speech-modal__btn" data-act="preview"${ui.busy ? ' disabled' : ''}>▶ Preview</button>
        <button type="button" class="speech-modal__btn speech-modal__btn--primary" data-act="add"${ui.busy ? ' disabled' : ''}>＋ Add to timeline</button>
      </footer>`;
  }

  /** What this contact hears for the personalized line (text modes) or lines (other modes), or null when a detail is missing. */
  const lineFor = (c) => {
    if (mc.isText()) return resolveLineFor(d.text, c);
    const parts = mc.personalLines().map((l) => resolveLineFor(l.text, c));
    return parts.length && parts.every(Boolean) ? parts.join(' ') : null;
  };

  // Personalized line → one voice per Personalization Studio contact.
  function contactsHtml() {
    const contacts = services.listContacts?.() || [];
    if (!ui.selected) ui.selected = new Set(contacts.filter((c) => lineFor(c)).map((c) => String(c.id)));
    const chosen = contacts.filter((c) => ui.selected.has(String(c.id)));
    const lines = new Set(chosen.map((c) => lineFor(c)).filter(Boolean));
    const p = ui.progress;
    return `
      <div class="speech-modal__contacts">
        <p class="speech-modal__lead">Each contact gets this line with their own details, voiced by <strong>${esc(voiceInfo(d.provider, d.voice).name)}</strong>. Everyone else hears the fallback${mc.isText() ? `: “${esc(d.fallback)}”` : ' lines'}.</p>
        ${contacts.length ? `
          <div class="speech-modal__contacts-bar">
            <label><input type="checkbox" data-all ${chosen.length && chosen.length === contacts.filter((c) => lineFor(c)).length ? 'checked' : ''}/> All contacts</label>
            <span>${chosen.length} selected · ${lines.size} different line${lines.size === 1 ? '' : 's'} to voice (plus the fallback)</span>
          </div>
          <ul class="speech-modal__contact-list">${contacts.map((c) => {
            const line = lineFor(c);
            const id = String(c.id);
            return `<li class="speech-modal__contact${line ? '' : ' is-missing'}">
              <input type="checkbox" data-contact="${esc(id)}" ${ui.selected.has(id) ? 'checked' : ''} ${line && !p ? '' : 'disabled'} aria-label="${esc(contactName(c))}"/>
              <div><strong>${esc(contactName(c))}${c.source === 'lead-finder' ? ' <em class="speech-modal__lead-chip">Lead</em>' : ''}</strong><span>${line ? `“${esc(line)}”` : 'Missing a detail this line uses: hears the fallback'}</span></div>
            </li>`;
          }).join('')}</ul>` : `
          <p class="speech-modal__empty">No contacts yet. Add them in the <strong>Personalize</strong> window (Personalization Studio); business details saved from its <strong>Find a Business</strong> search fill business tokens like {{businessName}}. You can still add this line now: everyone hears the fallback.</p>`}
        <ul class="speech-modal__errors" role="alert">${p ? `<li class="is-busy">Voicing ${p.done} of ${p.total}${p.name ? ` · ${esc(p.name)}` : ''}…</li>` : ui.errors.map((e) => `<li>${esc(e)}</li>`).join('')}</ul>
      </div>
      <footer class="speech-modal__foot">
        <button type="button" class="speech-modal__btn" data-act="${p ? 'stop' : 'back'}">${p ? 'Stop' : '← Back'}</button>
        <button type="button" class="speech-modal__btn speech-modal__btn--primary" data-act="voice-all"${p ? ' disabled' : ''}>${chosen.length ? `Voice ${chosen.length} contact${chosen.length === 1 ? '' : 's'} &amp; add to timeline` : 'Add with fallback only'}</button>
      </footer>`;
  }

  const hasRecipientEntries = (id) => loadEntries(storage).some((e) => e.layer === 'recipient' && String(e.recipientId) === String(id));

  async function voiceAllAndAdd() {
    const contacts = (services.listContacts?.() || []).filter((c) => ui.selected?.has(String(c.id)));
    const errors = validateSpeech(d);
    if (errors.length) { ui.errors = errors; draw(); return; }
    ui.controller = new AbortController();
    const { signal } = ui.controller;
    const throwIfStopped = () => {
      if (signal.aborted) throw Object.assign(new Error('Stopped'), { name: 'AbortError' });
    };
    ui.errors = [];
    ui.progress = { done: 0, total: contacts.length + 1, name: 'fallback' };
    draw();
    try {
      const fallback = await services.generate(speechRequest(d, mc.speakable(String(d.fallback).trim())));
      throwIfStopped();
      ui.progress = { done: 1, total: contacts.length + 1 };
      draw();
      const { variants } = await voiceForContacts({
        text: d.text,
        contacts,
        signal,
        // the recipient travels with the request so that recipient-layer pronunciation entries are applied for this person only
        generate: (line, c) => services.generate(speechRequest({ ...d, recipientId: String(c.id) }, mc.speakable(line))),
        keyFor: (line, c) => `${line}|${hasRecipientEntries(c.id) ? c.id : ''}`,
        onProgress: ({ done, name }) => { ui.progress = { done: done + 1, total: contacts.length + 1, name }; draw(); },
      });
      throwIfStopped();
      const tts = { ...ttsMeta(d), variants };
      const longest = Math.max(Number(fallback.duration) || 0, ...Object.values(variants).map((v) => Number(v.duration) || 0));
      const n = Object.keys(variants).length;
      noteUsed(voiceKey(d.provider, d.voice), d.language, storage);
      services.add?.({ url: fallback.url, duration: longest || fallback.duration, tts, name: `Speech: ${String(d.fallback).slice(0, 30)}${n ? ` · ${n} personalized` : ''}` });
      mc.afterTextAdd();
      close();
    } catch (err) {
      if (!backdrop.isConnected) return; // window already closed: nothing to redraw
      ui.progress = null;
      ui.errors = [err?.name === 'AbortError' ? 'Stopped. Nothing was added.' : (err?.message || 'Voice generation failed')];
      draw();
    }
  }

  function libraryHtml() {
    const clips = (services.listClips?.() || []).filter((c) => c?.tts);
    const shown = clips.filter((c) => !!c.tts.personalized === (ui.libTab === 'personalized'));
    return `
      <div class="speech-modal__lib">
        <div class="speech-modal__seg" role="tablist" aria-label="Library">
          <button type="button" role="tab" aria-selected="${ui.libTab === 'voice'}" class="speech-modal__seg-btn${ui.libTab === 'voice' ? ' is-on' : ''}" data-lib="voice">Voice</button>
          <button type="button" role="tab" aria-selected="${ui.libTab === 'personalized'}" class="speech-modal__seg-btn${ui.libTab === 'personalized' ? ' is-on' : ''}" data-lib="personalized">Personalized voice</button>
        </div>
        ${shown.length ? `<ul class="speech-modal__list">${shown.map((c) => {
          const v = voiceInfo(c.tts.provider, c.tts.voice);
          return `<li class="speech-modal__row">
            <button type="button" class="speech-modal__play" data-play="${esc(c.src)}" aria-label="Play">▶</button>
            <div class="speech-modal__row-text"><strong>${esc(c.tts.text)}</strong>
              <span>${esc(PROVIDER_LABEL[c.tts.provider] || c.tts.provider)} · ${esc(v.name)}${c.tts.personalized ? ` · ${Object.keys(c.tts.variants || {}).length} contacts voiced · fallback: “${esc(c.tts.fallback)}”` : ''}</span></div>
            <button type="button" class="speech-modal__ghost" data-use="${esc(c.id)}">Use settings</button>
          </li>`;
        }).join('')}</ul>` : `<p class="speech-modal__empty">${ui.libTab === 'personalized' ? 'No personalized lines yet. Add a {{token}} to a line in Create.' : 'No speech lines yet. Create one and add it to the timeline.'}</p>`}
      </div>`;
  }


  const QA_ICON = { pass: '✓', warn: '!', fail: '✕', review: '?', 'not-checked': '–' };
  const STAGE_TEXT = { 'not-downloaded': 'Needs a one-time download', downloading: 'Downloading the translation model', initializing: 'Starting the model', ready: 'Model ready', translating: 'Translating', complete: 'Translated', failed: 'Failed', cancelled: 'Cancelled' };
  function trStatusHtml() {
    const t = ui.trStatus;
    if (!t || !ui.translating) return '';
    const pct = t.progress != null && (t.stage === 'downloading' || t.stage === 'translating') ? ` ${Math.round(t.progress * 100)}%` : '';
    const speed = t.bytesPerSec ? ` · ${(t.bytesPerSec / 1e6).toFixed(1)} MB/s` : '';
    return `<small class="speech-modal__trstatus" role="status" data-stage="${esc(t.stage)}">${esc(STAGE_TEXT[t.stage] || t.stage)}${pct}${speed}${t.provider ? ` · ${esc(t.provider)}` : ''}</small>`;
  }
  function trNoteHtml() {
    return ui.trNote?.length ? `<small class="speech-modal__trnote" role="note">${ui.trNote.map((n) => esc(n)).join(' ')}</small>` : '';
  }
  function qaHtml() {
    const qa = ui.qa;
    if (!qa) return '';
    const shown = qa.checks.filter((c) => c.status !== 'pass');
    const s = qa.summary;
    return `<section class="speech-modal__qa" aria-label="Quality check" data-qa>
      <h4>Quality check <small>${s.pass} passed${s.fail ? `, ${s.fail} to fix` : ''}${s.warn ? `, ${s.warn} to look at` : ''}${s.review ? `, ${s.review} to listen to` : ''}</small></h4>
      <ul>${shown.map((c) => `<li class="is-${esc(c.status)}" data-qa-id="${esc(c.id)}"><b aria-hidden="true">${QA_ICON[c.status]}</b> <span><strong>${esc(c.label)}.</strong> ${esc(c.detail)}${c.fix ? ` <em>${esc(c.fix)}</em>` : ''}</span></li>`).join('') || '<li class="is-pass"><b aria-hidden="true">✓</b> <span>Every check passed.</span></li>'}</ul>
    </section>`;
  }
  /** The words this line must say for this recipient: each {{token}} in the text, as resolved. */
  function expectedWords() {
    const out = {};
    for (const m of String(d.text).matchAll(/\{\{\s*([^}\s]+)\s*\}\}/g)) {
      const v = services.resolveTokens?.(`{{${m[1]}}}`);
      if (v && !/\{\{/.test(v)) out[m[1]] = v;
    }
    return out;
  }
  async function runQa({ url, script, timing, fit }) {
    try {
      ui.qa = await qaForLine({ url, script, timing, fit, decodeAudio: services.decodeAudio, target: services.getTarget?.() ?? null, expected: expectedWords() });
    } catch { ui.qa = null; }
  }

  function draw() {
    const focus = document.activeElement?.dataset?.k;
    const pos = document.activeElement?.selectionStart;
    backdrop.innerHTML = `
      <div class="speech-modal__dialog" role="dialog" aria-modal="true" aria-label="Smart Speech">
        <header class="speech-modal__head">
          <h3>🗣️ Smart Speech</h3>
          <div class="speech-modal__tabs" role="tablist">
            <button type="button" role="tab" aria-selected="${ui.tab === 'create'}" class="speech-modal__tab${ui.tab === 'create' ? ' is-on' : ''}" data-tab="create">Create</button>
            <button type="button" role="tab" aria-selected="${ui.tab === 'library'}" class="speech-modal__tab${ui.tab === 'library' ? ' is-on' : ''}" data-tab="library">Library</button>
          </div>
          <button type="button" class="speech-modal__close" aria-label="Close">✕</button>
        </header>
        <div class="speech-modal__body">${ui.tab === 'library' ? libraryHtml() : ui.view === 'contacts' ? contactsHtml() : ui.view === 'voices' ? voicesViewHtml() : createHtml()}</div>
      </div>`;
    mc.bindTools();
    if (focus) {
      const el = backdrop.querySelector(`[data-k="${focus}"]`);
      if (el) { el.focus(); if (pos != null && el.setSelectionRange) el.setSelectionRange(pos, pos); }
    }
  }

  const setErrors = (list) => { ui.errors = list; const ul = backdrop.querySelector('.speech-modal__errors'); if (ul) ul.innerHTML = list.map((e) => `<li>${esc(e)}</li>`).join(''); };

  // The request the Preview player was made from; once a setting changes the old clip is no longer shown.
  function previewText() { try { return mc.speakable(previewLine(d, services.resolveTokens)); } catch { return String(d.text || ''); } }
  function downloadText(name, text) {
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' })); a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  function previewKey() { try { return JSON.stringify({ ...speechRequest(d, mc.speakable(previewLine(d, services.resolveTokens))), ...(ui.raw ? { noDictionary: true } : {}) }); } catch { return null; } }
  async function ensureAudio(forTimeline) {
    const errors = validateSpeech(d);
    if (errors.length) { setErrors(errors); return null; }
    let spoken;
    try { spoken = mc.speakable(forTimeline && hasTokens(d.text) ? String(d.fallback).trim() : previewLine(d, services.resolveTokens)); } catch (err) { setErrors([err.message]); return null; }
    const req = speechRequest(d, spoken);
    if (ui.raw && !forTimeline) req.noDictionary = true;
    const key = JSON.stringify(req);
    if (last?.key === key) return last;
    ui.busy = true;
    ui.genController = new AbortController();
    draw();
    try {
      const onProgress = ({ status, elapsedSec }) => { const li = backdrop.querySelector('.is-busy'); if (li) li.textContent = status ? `Worker: ${status} · ${elapsedSec}s` : `Generating voice… ${elapsedSec}s`; };
      const out = await services.generate(req, { signal: ui.genController.signal, onProgress });
      last = { key, ...out };
      ui.errors = [];
      return last;
    } catch (err) {
      ui.errors = [err?.message || 'Voice generation failed'];
      return null;
    } finally {
      ui.busy = false;
      draw();
    }
  }

  /** Measures where each word is spoken with Whisper. Asks first (stating the model and its size) if the model is not already in this browser. */
  async function verifyTiming() {
    if (!last || ui.verifying) return;
    ui.verifying = true; ui.timingIssues = []; draw();
    const key = last.key;
    try {
      const tts = ttsMeta(d);
      const issues = [];
      const t = await buildTtsTiming({ url: last.url, script: tts.personalized ? tts.fallback : tts.text, language: tts.language || 'en',
        confirmDownload: services.confirmTimingDownload ? (info) => services.confirmTimingDownload({ ...info, model: TIMING_MODEL_LABEL }) : undefined, onIssue: (m) => issues.push(m) });
      if (closed) return;
      ui.timing = t; ui.timingKey = key; ui.timingIssues = issues;
      if (t && !t.verified) ui.timingIssues = [...issues, 'The timing is still an estimate, so it is not shown as verified.'];
    } finally { ui.verifying = false; if (!closed) draw(); }
  }

  let closed = false;
  function close() {
    closed = true;
    ui.controller?.abort();
    ui.genController?.abort();
    player?.pause();
    backdrop.remove();
    document.removeEventListener('keydown', onKey);
  }
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey);

  mc = createModeController({ d, ui, services, esc, draw, storage, voices, close, setErrors, root: () => backdrop, isClosed: () => closed });

  // ---- the voice library panel (speechVoiceLibrary.js) ----------------------------------------------------------------------------
  const playUrl = async (url, { wait = false } = {}) => {
    ui.vl.lastUrl = url; draw();
    const el = backdrop.querySelector('.speech-vlib__audio');
    if (!el) return;
    const ended = wait ? new Promise((res) => { el.onended = res; el.onerror = res; setTimeout(res, 60000); }) : null;
    try { await el.play?.(); } catch { /* autoplay blocked: the player is shown, the person can press play */ }
    if (ended) await ended;
  };
  const libApi = () => ({
    d, ui, storage, services, projectId, redraw: draw,
    redrawKeepFocus: (k) => { const el = backdrop.querySelector(`[data-vl="${k}"]`); const pos = el?.selectionStart; draw(); const n = backdrop.querySelector(`[data-vl="${k}"]`); if (n) { n.focus(); n.setSelectionRange?.(pos, pos); } },
    speak: (partial, text) => services.generate(speechRequest({ ...d, ...partial, exec: partial.exec ?? 'auto' }, text), { signal: (ui.genController = new AbortController()).signal }),
    play: playUrl,
    use: (provider, voice, language) => {
      const [lo, hi] = PROVIDER_SETTINGS[provider].speed;
      Object.assign(d, { provider, voice, language: language || d.language, exec: 'auto', speed: Math.max(lo, Math.min(hi, d.speed)) });
      noteUsed(voiceKey(provider, voice), language, storage);
      ui.notice = `Using ${voiceInfo(provider, voice).name} (${providerLabel(provider)}) in ${languageName(language || d.language)}.`;
      ui.view = 'form'; ui.errors = []; last = null; draw();
    },
  });

  backdrop.addEventListener('input', (e) => {
    if (ui.view === 'voices' && e.target.closest?.('[data-vlib]')) { libraryEvent(e, libApi()); return; }
    if (pronunciationPanelInput(e, { ui, storage, redraw: draw })) return;
    if (mc.onInput(e)) return;
    const k = e.target.dataset?.k;
    if (!k || k === 'voice') return;
    d[k] = ['speed', 'pitch', ...(p0().extras || []).map((x) => x.key)].includes(k) ? Number(e.target.value) : e.target.value;
    if ((p0().extras || []).some((x) => x.key === k)) backdrop.querySelector(`[data-out="${k}"]`).textContent = Number(d[k]).toFixed(2);
    if (k === 'speed') backdrop.querySelector('[data-out="speed"]').textContent = `${Number(d.speed).toFixed(2)}×`;
    if (k === 'pitch') backdrop.querySelector('[data-out="pitch"]').textContent = `${d.pitch > 0 ? '+' : ''}${d.pitch}`;
    if (k === 'text' && !!backdrop.querySelector('[data-k="fallback"]') !== hasTokens(d.text)) { draw(); return; }
    if (k === 'text' || k === 'fallback') {
      const L = limitsFor(d.provider);
      const limit = k === 'fallback' ? L.limit : hasTokens(d.text) ? L.personalLimit : L.limit;
      const out = backdrop.querySelector(`[data-out="${k}"]`);
      out.textContent = `${d[k].length}/${limit}`;
      out.classList.toggle('is-over', d[k].length > limit);
    }
  });

  // Remember where the cursor was in the text, so a token goes there even
  // after the Personalize voice menu redraws the window.
  backdrop.addEventListener('focusout', (e) => {
    if (e.target.dataset?.k === 'text') ui.caret = e.target.selectionStart;
  });

  backdrop.addEventListener('change', (e) => {
    if (ui.view === 'voices' && e.target.closest?.('[data-vlib]')) { libraryEvent(e, libApi()); return; }
    if (e.target.dataset?.k === 'exec') { d.exec = e.target.value; last = null; ui.notice = ''; draw(); return; }
    if (e.target.dataset?.autoNeeds !== undefined) { ui.autoNeeds = !!e.target.checked; ui.autoMsg = ''; return; }
    if (mc.onChange(e)) return;
    if (pronunciationPanelInput(e, { ui, storage, redraw: draw })) return;
    if (e.target.dataset?.k === 'voice') { d.voice = e.target.value; draw(); }
    if (e.target.dataset?.k === 'xlang') { ui.xlang = e.target.value; return; }
    const fitKey = e.target.dataset?.fit;
    if (fitKey) {
      if (fitKey === 'sceneLock') { ui.sceneLock = !!e.target.checked; if (ui.sceneLock) ui.allowExtend = 0; }
      if (fitKey === 'manualRate') ui.manualRate = e.target.value ? Number(e.target.value) : null;
      if (fitKey === 'cueSec') ui.cueSec = Number(e.target.value) || 0;
      ui.fitAckKey = null; ui.cutAckKey = null; draw(); return;
    }
    if (e.target.dataset?.k === 'allowExtend') { ui.allowExtend = Number(e.target.value) || 0; ui.fitAckKey = null; draw(); return; }
    if (e.target.dataset?.k === 'language') {
      // A new language: your default voice for it if you set one, else (only if the current voice cannot speak it) the first voice that can, and the window says so.
      const lang = e.target.value; const q = p0();
      const dflt = defaultVoiceFor({ language: lang, projectId }, storage);
      if (dflt && parseVoiceKey(dflt.key).provider === d.provider) applyChoice(d.provider, parseVoiceKey(dflt.key).voice, lang, `Using your default ${languageName(lang)} voice.`);
      else { d.language = lang; last = null; ui.notice = ''; if (q.voiceLanguage && !voices().some(([id]) => id === d.voice)) { const nv = voices()[0]?.[0]; if (nv) { ui.notice = `${voiceInfo(d.provider, d.voice).name} does not speak ${languageName(lang)}; the voice is now ${voiceInfo(d.provider, nv).name}.`; d.voice = nv; } } }
      draw();
    }
    if (e.target.dataset?.contact) {
      const id = e.target.dataset.contact;
      if (e.target.checked) ui.selected.add(id); else ui.selected.delete(id);
      draw();
    }
    if (e.target.dataset?.all !== undefined) {
      const contacts = services.listContacts?.() || [];
      ui.selected = new Set(e.target.checked ? contacts.filter((c) => lineFor(c)).map((c) => String(c.id)) : []);
      draw();
    }
  });

  backdrop.addEventListener('click', async (e) => {
    const t = e.target;
    if (t === backdrop || t.closest('.speech-modal__close')) { close(); return; }
    if (ui.view === 'voices' && t.closest('[data-vlib]') && (await libraryEvent(e, libApi()))) return;
    if (t.closest('[data-act="open-voices"]')) { ui.view = 'voices'; ui.vl.f = { ...ui.vl.f, language: ui.vl.f.language || undefined }; if (!ui.vl.f.language) delete ui.vl.f.language; draw(); return; }
    if (t.closest('[data-act="auto-pick"]')) {
      const caps = ui.caps || (await detectCapabilities());
      const r = selectProvider({ language: d.language, needs: { nativeTimestamps: ui.autoNeeds }, caps, storage });
      if (!r.ok) { ui.autoMsg = r.reason; draw(); return; }
      applyChoice(r.provider, r.voice, d.language, `Picked ${providerLabel(r.provider)} for ${languageName(d.language)}: ${r.reasons.join('; ')}.`);
      ui.autoMsg = `Chose ${providerLabel(r.provider)} (${r.reasons.join('; ')}).`; draw();
      return;
    }
    if (mc.onClick(e)) return;
    const tab = t.closest('[data-tab]')?.dataset.tab;
    if (tab) { if (ui.progress) return; ui.tab = tab; ui.view = 'form'; draw(); return; }
    const lib = t.closest('[data-lib]')?.dataset.lib;
    if (lib) { ui.libTab = lib; draw(); return; }
    const provider = t.closest('[data-provider]')?.dataset.provider;
    if (provider && provider !== d.provider) {
      // Switching provider is the person's choice. If the language they were working in is one this provider does not offer, they are told and
      // the provider's own default language is shown; the text is never translated or re-voiced behind their back.
      const was = { language: d.language };
      const offers = PROVIDER_SETTINGS[provider].languages;
      const lang = !offers ? d.language : offers.some(([c]) => c === d.language) ? d.language : PROVIDER_SETTINGS[provider].defaultLanguage;
      const dflt = defaultVoiceFor({ language: lang, projectId }, storage);
      const voice = dflt && parseVoiceKey(dflt.key).provider === provider ? parseVoiceKey(dflt.key).voice : (voicesFor(provider, lang)[0] || [PROVIDER_SETTINGS[provider].defaultVoice])[0];
      applyChoice(provider, voice, lang, lang !== was.language ? `${providerLabel(provider)} does not offer ${languageName(was.language)}, so the language is now ${languageName(lang)}. Your text was not changed.` : '');
      draw();
      return;
    }
    const step = t.closest('[data-step]')?.dataset.step;
    if (step) {
      const list = voices();
      const i = list.findIndex(([id]) => id === d.voice);
      d.voice = list[(i + Number(step) + list.length) % list.length][0];
      draw();
      return;
    }
    const saved = t.closest('[data-saved]')?.dataset.saved;
    if (saved != null) {
      const v = loadSavedVoices(storage)[Number(saved)];
      if (v) Object.assign(d, { provider: v.provider, voice: v.voice, speed: v.speed ?? 1, pitch: v.pitch ?? 0, instructions: v.instructions || '', pronunciation: v.pronunciation || '' });
      draw();
      return;
    }
    const token = t.closest('[data-token]')?.dataset.token;
    if (token) {
      const pos = Math.min(ui.caret ?? d.text.length, d.text.length);
      const insert = `{{${token}}}`;
      d.text = `${d.text.slice(0, pos)}${insert}${d.text.slice(pos)}`;
      ui.tokenMenu = false;
      ui.caret = pos + insert.length;
      draw();
      const ta = backdrop.querySelector('[data-k="text"]');
      if (ta) { ta.focus(); ta.setSelectionRange(ui.caret, ui.caret); }
      return;
    }
    const play = t.closest('[data-play]')?.dataset.play;
    if (play && player) { player.src = play; player.play?.().catch(() => {}); return; }
    const use = t.closest('[data-use]')?.dataset.use;
    if (use) {
      const clip = (services.listClips?.() || []).find((c) => String(c.id) === use);
      if (clip?.tts && clip.tts.provider !== 'human') {
        Object.assign(d, { provider: clip.tts.provider, voice: clip.tts.voice, speed: clip.tts.speed ?? 1, pitch: clip.tts.pitch ?? 0, instructions: clip.tts.instructions || '', pronunciation: clip.tts.pronunciation || '', text: clip.tts.text || '', fallback: clip.tts.fallback || '' });
        ui.tab = 'create';
        draw();
      }
      return;
    }
    let act = t.closest('[data-act]')?.dataset.act;
    if (act?.startsWith('dict-') && pronunciationPanelAction(act, t.closest('[data-act]'), { d, ui, storage, redraw: draw, download: downloadText, projectId })) return;
    // "Hear it as written": the same Preview, with no pronunciation changes, so the two can be compared by ear
    if (act === 'preview-raw') { act = 'preview'; ui.raw = true; } else if (act === 'preview' || act === 'add') ui.raw = false;
    if (act === 'tokens') { ui.tokenMenu = !ui.tokenMenu; draw(); return; }
    if (act === 'save') {
      const v = voiceInfo(d.provider, d.voice);
      const name = (globalThis.prompt?.('Name this voice', `${v.name} ${Number(d.speed).toFixed(2)}×`) || '').trim().slice(0, 40);
      if (!name) return;
      saveVoice({ name, provider: d.provider, voice: d.voice, speed: d.speed, pitch: d.pitch, instructions: d.instructions, pronunciation: d.pronunciation }, storage);
      draw();
      services.toast?.(`Saved voice "${name}"`, 'success');
      return;
    }
    if (act === 'back') { ui.view = 'form'; ui.errors = []; draw(); return; }
    if (act === 'stop') { ui.controller?.abort(); return; }
    if (act === 'cancel-gen') { ui.genController?.abort(); return; }
    if (act?.startsWith('worker-')) { workerPanelAction(act, backdrop, { storage, redraw: draw }); return; }
    if (act === 'voice-all') {
      if (mc.isText()) voiceAllAndAdd();
      else mc.runWithContacts((services.listContacts?.() || []).filter((c) => ui.selected?.has(String(c.id))));
      return;
    }
    if (act === 'add-human') { mc.addHuman(); return; }
    if ((act === 'preview' || act === 'add') && !mc.isText()) {
      if (act === 'add' && mc.personalLines().length) {
        const errs = mc.validate();
        if (errs.length) { setErrors(errs); return; }
        ui.view = 'contacts'; ui.selected = null; ui.errors = []; draw(); return;
      }
      mc.run(act);
      return;
    }
    if (act === 'verify') { await verifyTiming(); return; }
    if (act === 'add' && hasTokens(d.text)) {
      const errors = validateSpeech(d);
      if (errors.length) { setErrors(errors); return; }
      ui.view = 'contacts';
      ui.selected = null;
      ui.errors = [];
      draw();
      return;
    }
    if (act === 'stop-translate') { ui.trController?.abort(); return; }
    if (act === 'untranslate' && ui.undo) {
      Object.assign(d, ui.undo); ui.undo = null; ui.trNote = null; last = null; draw();
      return;
    }
    if (act === 'translate') {
      if (!String(d.text).trim()) { ui.errors = ['Type the line first, then translate it.']; draw(); return; }
      ui.translating = true; ui.errors = []; ui.trStatus = null; ui.trController = new AbortController(); draw();
      const onStatus = (st) => { ui.trStatus = st; const el = backdrop.querySelector('.speech-modal__trstatus'); if (el) el.outerHTML = trStatusHtml() || '<small class="speech-modal__trstatus"></small>'; else draw(); };
      try {
        const detected = await detectLanguage(d.text);
        const from = detected && detected !== d.language && p0().languages?.some(([c]) => c === detected) ? detected : d.language;
        const terms = services.protectedTerms?.() || [];
        const ask = async (info) => { const room = await checkStorage(info.sizeMB); if (!room.ok) throw new Error(room.message); return (services.confirmModelDownload ?? ((x) => globalThis.confirm?.(`Translating on this device needs a one-time ${x.sizeMB} MB download (${x.label || 'translation model'}). Your text stays on your device. Download now?`)))(info); };
        const text = await translateLine({ text: d.text, from, to: ui.xlang, terms, confirmDownload: ask, onStatus, signal: ui.trController.signal });
        const fallback = d.fallback && hasTokens(d.text) ? await translateLine({ text: d.fallback, from, to: ui.xlang, terms, confirmDownload: ask, onStatus, signal: ui.trController.signal }) : null;
        ui.trNote = [...(text.warnings || []), ...(text.attribution ? [text.attribution] : [])];
        ui.undo = { text: d.text, fallback: d.fallback, language: d.language };
        d.text = text.text; if (fallback) d.fallback = fallback.text;
        d.language = ui.xlang; last = null;
        ui.xlang = (p0().languages.find(([c]) => c !== d.language) || [])[0] || ui.xlang;
      } catch (err) {
        ui.errors = [err?.name === 'AbortError' ? 'Not translated.' : (err?.message || 'Translation failed')];
      } finally { ui.translating = false; draw(); }
      return;
    }
    if (act === 'preview' || act === 'add') {
      const audio = await ensureAudio(act === 'add');
      if (!audio || closed) return; // closed mid-generation: don't touch the timeline
      if (act === 'preview') {
        const el = backdrop.querySelector('.speech-modal__audio');
        ui.previewUrl = audio.url; // kept in the markup so the player survives the redraw below
        if (el) { el.hidden = false; el.src = audio.url; Promise.resolve(el.play?.()).catch(() => {}); }
        // A voice that times itself (HeadTTS) has real timing already; others are measured only when the clip is added.
        const own = nativeTimingFor(audio.url) ? await buildTtsTiming({ url: audio.url, script: previewLine(d, services.resolveTokens) }) : null;
        await runQa({ url: audio.url, script: previewLine(d, services.resolveTokens), timing: own });
        if (!closed) draw();
      } else {
        const tts = ttsMeta(d);
        const label = tts.personalized ? tts.fallback : tts.text;
        const timingOpts = { script: label, language: tts.language || 'en', confirmDownload: services.confirmTimingDownload };
        let place = { ...audio };
        const issues = [];
        const timingOpts2 = { ...timingOpts, onIssue: (m) => issues.push(m) };
        const reuse = ui.timing && ui.timingKey === last?.key && place.url === last.url;
        let timing = reuse ? ui.timing : await buildTtsTiming({ url: place.url, ...timingOpts2 });
        if (closed) return;
        // Fit the line into the room the host has for it (the video, or the gap before the next voiceover).
        const target = withSceneLock(services.getTarget?.() ?? null, ui.sceneLock);
        let fit = null;
        let shown = null;
        if (target && Number.isFinite(target.availableSec)) {
          const spoken = mc.speakable(tts.personalized ? String(d.fallback).trim() : previewLine(d, services.resolveTokens));
          const speedMax = PROVIDER_SETTINGS[d.provider].speed[1];
          fit = planSpeechFit({ audioSec: place.duration, timing, target, speed: d.speed, speedMax, allowExtendSec: ui.allowExtend, manualRate: ui.manualRate });
          if (fit.rate > 1.001) {
            // speak it again, faster: the voice models speed up natively, so the pitch is kept
            ui.busy = true; draw();
            try {
              const faster = await services.generate(speechRequest({ ...d, speed: Math.min(speedMax, d.speed * fit.rate) }, spoken));
              place = { ...faster };
              timing = await buildTtsTiming({ url: place.url, ...timingOpts2 });
              const after = planSpeechFit({ audioSec: place.duration, timing, target, speed: speedMax, speedMax, maxSpeedUp: 1, allowExtendSec: ui.allowExtend });
              fit = { ...after, rate: fit.rate, steps: [...fit.steps.filter((x) => !/^Scene extended|^Narration is/.test(x)), ...after.steps] };
            } catch (err) {
              ui.errors = [err?.message || 'Could not speak the line faster']; return;
            } finally { ui.busy = false; draw(); }
            if (closed) return;
          }
          // names, prices, URLs and the call to action are never cut: with measured timing, check that they all stay inside what will be heard
          const phrases = protectedPhrases(spoken, brandNow());
          const cut = timing?.verified ? protectedCut({ words: timing.words, phrases, trimStartSec: fit.trimStartSec || 0, lengthSec: fit.lengthSec, audioSec: place.duration }) : [];
          shown = describeFit(fit, { audioSec: place.duration, target, protectedProblems: cut, manualRate: ui.manualRate });
          ui.timing = timing; ui.timingKey = last.key; ui.timingIssues = issues;
          if (cut.length && ui.cutAckKey !== last.key) {
            ui.cutAckKey = last.key;
            ui.errors = [`${cut.join(' ')} Nothing was changed. Press Add again to add the line anyway.`];
            draw();
            return;
          }
          if (!fit.fits && ui.fitAckKey !== last.key) {
            ui.fitAckKey = last.key;
            ui.errors = [`${fit.warning} Press Add again to add it anyway; nothing is cut off.`];
            draw();
            return;
          }
        }
        if (fit?.trimStartSec) timing = shiftTiming(timing, fit.trimStartSec);
        await runQa({ url: place.url, script: tts.personalized ? String(d.fallback).trim() : tts.text, timing, fit });
        if (closed) return;
        if (ui.qa?.summary.fail && ui.qaAckKey !== last.key) {
          ui.qaAckKey = last.key;
          ui.errors = ['The quality check found something to fix (below). Fix it, or press Add again to add the line anyway.'];
          draw();
          return;
        }
        if (timing) tts.timing = timing;
        if (fit) tts.fit = { rate: fit.rate, extendSec: fit.extendSec, fits: fit.fits, steps: fit.steps };
        const timingWarnings = [...issues, ...(timing && !timing.verified ? ['The word timing is an estimate, so it is not shown as verified.'] : [])];
        noteUsed(voiceKey(d.provider, d.voice), d.language, storage);
        services.add?.({ url: place.url, duration: fit?.lengthSec ?? place.duration, tts, fit, target, cueSec: ui.cueSec || undefined, review: shown?.status === 'needs-review', fitSummary: shown?.headline, timingWarnings, name: `Speech: ${label.slice(0, 40)}${label.length > 40 ? '…' : ''}` });
        mc.afterTextAdd();
        close();
      }
    }
  });

  draw();
  setTimeout(() => backdrop.querySelector('[data-k="text"]')?.focus({ preventScroll: true }), 0);
  return { el: backdrop, close, draft: d };
}
