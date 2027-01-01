/**
 * "Worker voices" section of the Smart Speech window: where the person turns on (default: off) and points Smart Speech at the
 * Chatterbox / Qwen3-TTS GPU workers they deployed on their own Beam account (backend/beam/speech_worker).
 */
import { WORKER_ENGINES, checkWorker, loadWorkerConfig, normalizeWorkerUrl, saveWorkerConfig } from './workerSpeech.js';

const state = { open: false, status: '', checking: false, draft: null }; // draft: what was typed when a save failed, so it is not lost

export function workerPanelHtml(storage, esc) {
  const c = state.draft ?? loadWorkerConfig(storage);
  if (!state.open) {
    return `<button type="button" class="speech-modal__ghost" data-act="worker-toggle">${c.enabled ? 'Worker voices: on' : 'Advanced: your own GPU worker (not included): off'}</button>`;
  }
  return `<section class="speech-modal__worker" aria-label="Worker voices">
    <p class="speech-modal__note">Not part of free Smart Speech and not verified. Kokoro, Piper, Supertonic and HeadTTS are the free voices and run in your browser. Chatterbox and Qwen3-TTS cannot run in a browser: they need a paid GPU worker that you deploy and pay for yourself (see backend/beam/speech_worker). It is off until you turn it on. Every line asks you first and shows an estimated cost; it never switches to another voice on its own.</p>
    ${Object.entries(WORKER_ENGINES).map(([id, name]) => `<label class="speech-modal__field"><span>${esc(name)} worker URL</span>
      <input type="url" data-w="url-${id}" placeholder="https://…" value="${esc(c.urls[id])}" autocomplete="off"/></label>`).join('')}
    <label class="speech-modal__field"><span>Worker token</span><input type="password" data-w="token" value="${esc(c.token)}" autocomplete="off"/></label>
    <label class="speech-modal__field"><span><input type="checkbox" data-w="enabled"${c.enabled ? ' checked' : ''}/> Turn worker voices on</span></label>
    <div class="speech-modal__row">
      <button type="button" class="speech-modal__btn" data-act="worker-save">Save</button>
      <button type="button" class="speech-modal__btn" data-act="worker-check"${state.checking ? ' disabled' : ''}>Check workers</button>
      <button type="button" class="speech-modal__ghost" data-act="worker-toggle">Close</button>
    </div>
    <small role="status" data-worker-status>${esc(state.status)}</small>
  </section>`;
}

function readForm(root, storage) {
  const v = (k) => root.querySelector(`[data-w="${k}"]`);
  const typed = { enabled: v('enabled').checked, token: v('token').value.trim(), urls: Object.fromEntries(Object.keys(WORKER_ENGINES).map((id) => [id, v(`url-${id}`).value.trim()])) };
  state.draft = typed;
  const urls = {};
  for (const id of Object.keys(WORKER_ENGINES)) {
    urls[id] = typed.urls[id] ? normalizeWorkerUrl(typed.urls[id]) : '';
    if (typed.urls[id] && !urls[id]) throw new Error(`${WORKER_ENGINES[id]}: the URL must start with https://`);
  }
  const saved = saveWorkerConfig({ ...typed, urls }, storage);
  state.draft = null;
  return saved;
}

/** Handles the panel's buttons; returns true when it handled `act`. */
export async function workerPanelAction(act, root, { storage, redraw, fetchImpl } = {}) {
  if (!act?.startsWith('worker-')) return false;
  if (act === 'worker-toggle') { state.open = !state.open; state.status = ''; redraw(); return true; }
  try {
    const cfg = readForm(root, storage);
    if (act === 'worker-save') state.status = cfg.enabled && cfg.token && Object.values(cfg.urls).some(Boolean) ? 'Saved. Worker voices now appear in the provider list.' : 'Saved. Worker voices stay hidden until it is on and has a token and a URL.';
    if (act === 'worker-check') {
      state.checking = true; state.status = 'Checking…'; redraw();
      const out = [];
      for (const [id, name] of Object.entries(WORKER_ENGINES)) {
        if (!cfg.urls[id]) continue;
        try {
          const h = await checkWorker(id, { storage, fetchImpl });
          out.push(`${name}: ready${h.gpu ? ` on ${h.gpu}` : ''}, up to ${h.maxChars} characters${h.usdPerHour ? `, about $${h.usdPerHour}/hour` : ', no price reported'}.`);
        } catch (err) { out.push(`${name}: ${err.message}`); }
      }
      state.checking = false;
      state.status = out.join(' ') || 'Set at least one worker URL first.';
    }
  } catch (err) { state.status = err.message; }
  redraw();
  return true;
}
