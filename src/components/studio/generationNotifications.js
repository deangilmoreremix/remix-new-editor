// Generation notification stack, ported from upstream Open-Generative-AI's
// shell (components/StandaloneShell.js): a top-right stack showing one
// "running" card while generations are in flight, and success / error cards
// with an "Open" link back to the studio. At most 3 cards, 12s each, kept
// across reloads.
//
// Studios report progress with notifyGeneration({ phase, studio, label, url, message }).

import { WORKBENCH_GENERATION_EVENT, isWorkbenchEligible, openInWorkbench } from '../../lib/workbench.js';

const STORAGE_KEY = 'smartvideo_generation_notifications';
const EVENT = 'studio:generation';
const MAX_CARDS = 3;
const TTL_MS = 12000;

let running = new Map(); // id -> { studio, label }
let cards = [];          // { id, type, studio, label, url, message, expiresAt }
let host = null;
let timer = null;
let navigateFn = null;

function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
    const now = Date.now();
    cards = Array.isArray(saved) ? saved.filter((c) => c.expiresAt > now).slice(0, MAX_CARDS) : [];
  } catch { cards = []; }
}

function save() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(cards)); } catch { /* ignore */ }
}

function render() {
  if (!host) return;
  host.innerHTML = '';
  if (running.size) {
    const first = running.values().next().value;
    const el = card({ type: 'running', label: first.label, message: running.size > 1 ? `${running.size} generations running` : 'Generating…' });
    host.appendChild(el);
  }
  cards.forEach((c) => host.appendChild(card(c)));
}

function card(c) {
  const el = document.createElement('div');
  el.dataset.notification = c.type;
  el.className = 'w-full rounded-xl border border-primary/40 bg-white text-black shadow-2xl p-3 flex flex-wrap items-start gap-x-3 gap-y-2 pointer-events-auto animate-slide-in-right';
  const icon = document.createElement('div');
  icon.className = `w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${c.type === 'error' ? 'bg-red-100 text-red-600' : 'bg-black text-primary'}`;
  icon.innerHTML = c.type === 'running'
    ? '<span class="w-4 h-4 rounded-full border-2 border-primary/30 border-t-primary animate-spin"></span>'
    : c.type === 'error'
      ? '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><path d="M18 6L6 18M6 6l12 12"/></svg>'
      : '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><polyline points="20 6 9 17 4 12"/></svg>';
  const body = document.createElement('div');
  body.className = 'min-w-0 flex-1 basis-32';
  const title = document.createElement('div');
  title.className = 'text-sm font-bold truncate';
  title.textContent = c.label || 'Generation';
  const msg = document.createElement('div');
  msg.className = 'text-xs text-black/60 line-clamp-2';
  msg.textContent = c.message || (c.type === 'error' ? 'Generation failed' : 'Ready');
  body.append(title, msg);
  el.append(icon, body);
  if (c.type === 'success' && c.workbench) {
    const edit = document.createElement('button');
    edit.type = 'button';
    edit.dataset.action = 'edit-in-workbench';
    edit.className = 'text-xs font-bold shrink-0 self-center rounded-lg bg-transparent text-black border border-black/60 hover:bg-black/10 px-2 py-1 transition-colors';
    edit.textContent = 'Edit in Workbench';
    // A global !important button rule otherwise tints these lime on the white card.
    edit.style.setProperty('color', '#000', 'important');
    edit.style.setProperty('border-color', 'rgba(0,0,0,.6)', 'important');
    edit.onclick = () => { dismiss(c.id); openInWorkbench([c.workbench], { navigate: navigateFn || undefined }); };
    el.appendChild(edit);
  }
  if (c.type === 'success' && c.landing) {
    const lp = document.createElement('button');
    lp.type = 'button';
    lp.dataset.action = 'create-landing-page';
    lp.className = 'text-xs font-bold shrink-0 self-center rounded-lg bg-transparent text-black border border-black/30 hover:bg-black/10 px-2 py-1 transition-colors';
    lp.textContent = 'Create landing page';
    lp.style.setProperty('color', '#000', 'important');
    lp.style.setProperty('border-color', 'rgba(0,0,0,.3)', 'important');
    lp.onclick = async () => {
      // The same design picker as the library's "Create landing page": every design, the editor, then "Save as my page".
      const { openLandingPagePicker, toPickerVideo } = await import('../../lib/landingPages/pickerModal.js');
      if (!toPickerVideo(c.landing)) return;
      openLandingPagePicker({ video: c.landing });
      dismiss(c.id);
    };
    el.appendChild(lp);
  }
  if (c.type !== 'running' && c.studio) {
    const open = document.createElement('button');
    open.type = 'button';
    open.className = 'text-xs font-bold underline shrink-0 self-center';
    open.textContent = 'Open';
    open.onclick = () => { dismiss(c.id); navigateFn?.(c.studio); };
    el.appendChild(open);
  }
  return el;
}

function schedule() {
  clearTimeout(timer);
  if (!cards.length) return;
  const next = Math.min(...cards.map((c) => c.expiresAt));
  timer = setTimeout(() => {
    const now = Date.now();
    cards = cards.filter((c) => c.expiresAt > now);
    save(); render(); schedule();
  }, Math.max(0, next - Date.now()));
}

function dismiss(id) {
  cards = cards.filter((c) => c.id !== id);
  save(); render(); schedule();
}

function handle({ phase, id, studio, label, url, message }) {
  const key = id || `${studio}:${label}`;
  if (phase === 'start') {
    running.set(key, { studio, label });
  } else {
    running.delete(key);
    // saveGeneration() may already have added a card for this output: merge into it.
    const saved = phase !== 'error' && url ? cards.find((c) => c.type === 'success' && c.url === url && !c.studio) : null;
    if (saved) cards = cards.filter((c) => c !== saved);
    cards = [{ id: `${key}:${Date.now()}`, type: phase === 'error' ? 'error' : 'success', studio, label, url, message, ...(saved?.workbench ? { workbench: saved.workbench } : {}), ...(saved?.landing ? { landing: saved.landing } : {}), expiresAt: Date.now() + TTL_MS }, ...cards].slice(0, MAX_CARDS);
    save(); schedule();
  }
  render();
}

/** saveGeneration() fired: attach "Edit in Workbench" to the matching success card,
 *  or add one. Director / Timeline / Video Agent keep their own editors. */
function handleSaved({ entry, studio } = {}) {
  if (!entry?.url) return;
  // Any studio's finished video or picture can become a landing page (the studios all save through saveGeneration()).
  const landing = (entry.type === 'video' || entry.type === 'image') && /^https:\/\//i.test(entry.url) ? { url: entry.url, type: entry.type, prompt: entry.prompt || '', studio: entry.studio || '', thumbnail_url: entry.thumbnail_url || '' } : null;
  const eligible = isWorkbenchEligible(studio);
  if (!eligible && !landing) return;
  const workbench = eligible ? { url: entry.url, type: entry.type, prompt: entry.prompt || '', parameters: entry.parameters || {} } : null;
  const existing = cards.find((c) => c.type === 'success' && c.url === entry.url);
  if (existing) {
    if (workbench) existing.workbench = workbench;
    if (landing) existing.landing = landing;
  } else {
    const label = `${entry.type === 'video' ? 'Video' : entry.type === 'audio' ? 'Audio' : 'Image'} ready`;
    cards = [{ id: `saved:${entry.id || entry.url}:${Date.now()}`, type: 'success', label, url: entry.url, message: entry.prompt ? String(entry.prompt).slice(0, 120) : 'Saved to your library', ...(workbench ? { workbench } : {}), ...(landing ? { landing } : {}), expiresAt: Date.now() + TTL_MS }, ...cards].slice(0, MAX_CARDS);
    schedule();
  }
  save(); render();
}

/** Report a generation lifecycle event from a studio. */
export function notifyGeneration(detail) {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(EVENT, { detail }));
}

/** Mount once from main.js. `navigate(route)` powers the Open links. */
export function mountGenerationNotifications(navigate) {
  if (host || typeof document === 'undefined') return host;
  navigateFn = navigate;
  host = document.createElement('div');
  host.className = 'fixed top-16 right-5 z-[120] w-[340px] max-w-[calc(100vw-2.5rem)] flex flex-col gap-2 pointer-events-none';
  host.setAttribute('aria-live', 'polite');
  host.dataset.generationNotifications = '';
  document.body.appendChild(host);
  load();
  window.addEventListener(EVENT, (e) => handle(e.detail || {}));
  window.addEventListener(WORKBENCH_GENERATION_EVENT, (e) => handleSaved(e.detail || {}));
  render(); schedule();
  return host;
}

// Test hook
export function __resetGenerationNotifications() {
  host?.remove(); host = null; running = new Map(); cards = []; clearTimeout(timer);
}
