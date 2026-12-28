/**
 * Batches viewer interaction events (visit, play, milestones, button / booking / purchase clicks, cue shown / clicked, seek, form step) for record_page_interaction.
 * Only allow-listed, bounded fields are kept: ids made of [A-Za-z0-9_-], numbers, and never any typed value.
 */
export const INTERACTION_KINDS = Object.freeze(['cue_shown', 'cue_click', 'seek', 'form_start', 'watch', 'view', 'play', 'progress_25', 'progress_50', 'progress_75', 'complete', 'cta_click', 'booking_click']);
const ID = /^[A-Za-z0-9_-]{1,60}$/;
const num = (v) => { const n = Number(v); return Number.isFinite(n) && n >= 0 && n <= 86400 ? Math.round(n * 10) / 10 : undefined; };
const rid = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`.slice(0, 30);

/** One clean event, or null when it is not an allowed kind. */
export function cleanInteraction(ev) {
  if (!ev || !INTERACTION_KINDS.includes(ev.kind)) return null;
  const out = { kind: ev.kind, eventId: rid() };
  if (ID.test(String(ev.componentId || ''))) out.componentId = String(ev.componentId);
  for (const k of ['value', 'from', 'to']) { const n = num(ev[k]); if (n !== undefined) out[k] = n; }
  const w = Number(globalThis.innerWidth);
  if (Number.isFinite(w) && w > 0) out.device = w < 640 ? 'mobile' : w < 1024 ? 'tablet' : 'desktop';
  return out;
}

/**
 * @param {{ send:(events:object[])=>any, flushMs?:number, max?:number, setTimer?:Function, clearTimer?:Function }} o
 */
export function createInteractionQueue({ send, flushMs = 2000, max = 20, setTimer = setTimeout, clearTimer = clearTimeout } = {}) {
  let buf = [];
  let timer = null;
  const flush = () => {
    if (timer) { clearTimer(timer); timer = null; }
    if (!buf.length) return;
    const batch = buf.slice(0, max); buf = buf.slice(max);
    try { send?.(batch); } catch { /* analytics never breaks the page */ }
    if (buf.length) flush();
  };
  return {
    push(ev, { now = false } = {}) {
      const c = cleanInteraction(ev);
      if (!c) return;
      buf.push(c);
      if (now || buf.length >= max) flush(); else if (!timer) timer = setTimer(flush, flushMs);
    },
    flush,
    size: () => buf.length,
  };
}
