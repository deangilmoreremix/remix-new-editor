/**
 * The "Write a script" mode of the Smart Speech window: pick a kind of script, type the facts, get one approved-before-voiced line per sentence.
 * Also the scene-aware "Shorten to the scene" / "Expand to the scene" buttons, which work in every mode that knows how long a scene is
 * (here from the "Length of each scene" box, in the scene modes from the scene's own start and end).
 * Pure templates (speechScriptTypes.js): nothing is invented, and nothing is voiced until each written line is approved.
 */
import { SCRIPT_TYPES, FACT_FIELDS, writeScript, autoScript, shortenToScene, expandToScene, wordCount, wordBudgetFor } from './speechScriptTypes.js';

const AREA = new Set(['steps', 'testimonial']);

/** @param {{ ui: any, esc: (s: string) => string, draw: () => void, language: () => string }} api @param {{ makeSegment: Function, version: (l: string) => void, seg: (id: string) => any }} ctl */
export function createWriteUi(api, ctl) {
  const { ui, esc, draw } = api;
  ui.write = ui.write || { type: 'marketing', facts: {}, sceneSec: '', note: '' };
  const w = () => ui.write;
  const sceneSecOf = (s) => (s.startSec !== undefined && s.endSec !== undefined && s.endSec > s.startSec ? s.endSec - s.startSec : Number(w().sceneSec) > 0 ? Number(w().sceneSec) : 0);

  /** New lines for the plan; a line the person already approved stays exactly as it is, in its place. */
  function merge(next) {
    const old = ui.segs || [];
    let kept = 0;
    const out = next.map((n, i) => { const o = old[i]; if (o && o.approved && o.origin !== 'generated-stale') { kept += 1; return o; } return n; });
    return { out, kept };
  }
  function apply(res, label) {
    if (!res.segments.length) { w().note = `Nothing to write yet. Type ${res.missing.slice(0, 3).join(', ') || 'a few facts'}.`; draw(); return; }
    ctl.version(`Before: ${label}`);
    const { out, kept } = merge(res.segments);
    ui.segs = out.map((s) => ({ ...s, place: 'sequence' }));
    w().note = `${label}: ${ui.segs.length} line${ui.segs.length === 1 ? '' : 's'} written from what you typed${kept ? `; ${kept} approved line${kept === 1 ? ' was' : 's were'} kept as written` : ''}.${res.missing.length ? ` Not written, nothing typed for: ${res.missing.join(', ')}.` : ''} Check each line, then approve it.`;
    ctl.version(label);
    draw();
  }

  function html() {
    const cur = SCRIPT_TYPES.find((t) => t.id === w().type) || SCRIPT_TYPES[0];
    return `<section class="speech-modal__write" data-write aria-label="Write a script">
      <label class="speech-modal__field"><span>Kind of script</span><select data-write-type aria-label="Kind of script">${SCRIPT_TYPES.map((t) => `<option value="${t.id}"${t.id === cur.id ? ' selected' : ''}>${esc(t.label)}</option>`).join('')}</select></label>
      <small class="speech-modal__hint" data-write-hint>${esc(cur.hint)} Only what you type below is used; no price, claim or review is added.</small>
      <div class="speech-modal__write-facts">${FACT_FIELDS.map(([k, label]) => `<label class="speech-modal__field"><span>${esc(label)}</span>${AREA.has(k)
        ? `<textarea data-write-fact="${k}" rows="2" aria-label="${esc(label)}">${esc(w().facts[k] || '')}</textarea>`
        : `<input type="text" data-write-fact="${k}" value="${esc(w().facts[k] || '')}" aria-label="${esc(label)}"/>`}</label>`).join('')}</div>
      <label class="speech-modal__field"><span>Length of each scene in seconds (optional, for Shorten and Expand)</span><input type="number" min="0.5" step="0.5" data-write-scene value="${esc(w().sceneSec)}" aria-label="Length of each scene in seconds"/></label>
      <div class="speech-modal__row">
        <button type="button" class="speech-modal__btn" data-act="write-make">Write the script</button>
        <button type="button" class="speech-modal__ghost" data-act="write-auto" title="Picks the kind of script that fits what you typed">Create a script for me</button>
        <button type="button" class="speech-modal__ghost" data-act="write-cta">Write call-to-action lines</button>
      </div>
      ${w().note ? `<p class="speech-modal__note" role="status" data-write-note>${esc(w().note)}</p>` : ''}
    </section>`;
  }

  /** One row per line that has a scene length: its words against the room, and the two scene-aware buttons. */
  function fitHtml() {
    const rows = (ui.segs || []).map((s, i) => ({ s, i, sec: sceneSecOf(s) })).filter((r) => r.sec > 0 && String(r.s.text || '').trim());
    if (!rows.length) return '';
    return `<div class="speech-modal__write-fit" data-write-fit aria-label="Fit each line to its scene">${rows.map(({ s, i, sec }) => {
      const words = wordCount(s.text), budget = wordBudgetFor(sec);
      return `<div class="speech-seg__fit" data-fit-row="${s.id}"><span data-fit-count="${s.id}" class="${words > budget ? 'is-over' : ''}">Line ${i + 1}: ${words} words, room for about ${budget} in ${sec.toFixed(1)} s</span>
        <button type="button" class="speech-modal__ghost" data-act="write-shorten" data-id="${s.id}">Shorten to the scene</button>
        <button type="button" class="speech-modal__ghost" data-act="write-expand" data-id="${s.id}">Expand to the scene</button>
        ${s.fitNote ? `<small data-fit-note="${s.id}">${esc(s.fitNote)}</small>` : ''}</div>`;
    }).join('')}</div>`;
  }

  function setText(s, text, note) {
    ctl.version('Before fitting a line to its scene');
    s.text = text; s.origin = 'edited'; s.approved = false; s.fitNote = note;
    ctl.version('Fitted a line to its scene');
    draw();
  }

  function onClick(act, id) {
    switch (act) {
      case 'write-make': apply(writeScript(w().type, w().facts, ctl.makeSegment), SCRIPT_TYPES.find((t) => t.id === w().type)?.label || 'Script'); return true;
      case 'write-auto': { const r = autoScript(w().facts, ctl.makeSegment); w().type = r.type; apply(r, `Script for you (${SCRIPT_TYPES.find((t) => t.id === r.type)?.label.toLowerCase()})`); return true; }
      case 'write-cta': w().type = 'cta'; apply(writeScript('cta', w().facts, ctl.makeSegment), 'Call to action'); return true;
      case 'write-shorten': {
        const s = ctl.seg(id); if (!s) return true;
        const r = shortenToScene(s.text, sceneSecOf(s), { language: api.language(), facts: w().facts });
        if (!r.changed) { s.fitNote = r.fits ? `Already fits: ${r.words} words, room for ${r.budget}.` : r.why; draw(); return true; }
        setText(s, r.text, `Shortened from ${wordCount(s.text)} to ${r.words} words (removed: ${r.removed.join(', ') || 'low-value words'}); room for ${r.budget}.${r.fits ? '' : ` ${r.why}`} Approve it again.`);
        return true;
      }
      case 'write-expand': {
        const s = ctl.seg(id); if (!s) return true;
        const r = expandToScene(s.text, sceneSecOf(s), w().facts);
        if (!r.changed) { s.fitNote = r.why || `Already long enough: ${r.words} words for about ${r.budget}.`; draw(); return true; }
        setText(s, r.text, `Expanded from ${wordCount(s.text)} to ${r.words} words using only what you typed (${r.added.join(', ')}); room for ${r.budget}. Approve it again.`);
        return true;
      }
      default: return false;
    }
  }
  function onInput(t) {
    const k = t.dataset?.writeFact;
    if (k) { w().facts[k] = t.value; return true; }
    return false;
  }
  function onChange(t) {
    if (t.dataset?.writeType !== undefined) { w().type = t.value; draw(); return true; }
    if (t.dataset?.writeScene !== undefined) { w().sceneSec = t.value; draw(); return true; }
    return false;
  }
  return { html, fitHtml, onClick, onInput, onChange };
}
