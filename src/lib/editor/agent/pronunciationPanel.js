/**
 * The pronunciation panel in the Smart Speech window: shows how the line will be SAID (the written text is never changed), keeps the person's
 * dictionary entries (everyone / this language / this voice engine), imports and exports them, and offers "hear it as written" next to Preview
 * so the two can be compared by ear. Spelling only: these voices take no IPA, and an entry written as /ipa/ is refused with that reason.
 */
import { spokenFor, loadEntries, saveEntries, parseEntries, exportEntries, importEntries } from './pronunciationDictionary.js';

const SCOPES = [['global', 'Everyone, every voice'], ['language', 'This language only'], ['provider', 'This voice engine only'], ['project', 'This project only'], ['business', 'One business'], ['recipient', 'One recipient']];
const contactLabel = (c) => String(c.name || c.fullName || c.firstName || c.variables?.fullName || c.variables?.firstName || c.id);
const LAYER_LABEL = { builtin: 'built in', global: 'everyone', language: 'this language', provider: 'this engine', project: 'this line', business: 'this business', recipient: 'this recipient' };

const state = (ui) => (ui.dict ||= { open: false, scope: 'global', draft: '', problems: [], business: '', recipient: '' });
const ctxOf = (d, extra = {}) => ({ provider: d.provider, language: d.language, voice: d.voice, ...extra });

export function pronunciationPanelHtml({ d, ui, text, esc, storage, context = {}, contacts = [], projectId }) {
  const st = state(ui);
  context = { projectId, recipientId: st.recipient || undefined, businessName: st.business || undefined, ...context };
  const entries = loadEntries(storage);
  const project = parseEntries(d.pronunciation, { layer: 'project' }).entries;
  const { spoken, applied } = spokenFor(String(text ?? ''), ctxOf(d, context), [...entries, ...project]);
  const changes = applied.length
    ? `<div class="speech-modal__hint" data-spoken-as>The voice will say: <b>${esc(spoken)}</b><br/>${applied.map((a) => `${esc(a.written)} → ${esc(a.spoken)} (${LAYER_LABEL[a.layer] || a.layer})`).join(' · ')}. Captions and on-screen text keep your wording.</div>`
    : '<div class="speech-modal__hint" data-spoken-as>The voice will say your text as written.</div>';
  const list = entries.map((e, i) => `<li><span>${esc(e.written)} → ${esc(e.spoken)} <small>(${LAYER_LABEL[e.layer] || e.layer}${e.language ? ` · ${esc(e.language)}` : ''})</small></span> <button type="button" class="speech-modal__ghost" data-act="dict-remove" data-i="${i}" aria-label="Remove ${esc(e.written)}">✕</button></li>`).join('');
  return `<div class="speech-modal__dict" data-dict>
    ${changes}
    <button type="button" class="speech-modal__ghost" data-act="dict-toggle" aria-expanded="${st.open}">${st.open ? 'Hide' : 'Edit'} pronunciation dictionary${entries.length ? ` (${entries.length})` : ''}</button>
    <button type="button" class="speech-modal__ghost" data-act="preview-raw" title="Speak the text exactly as written, without any pronunciation changes, to compare by ear">▶ Hear it as written</button>
    ${st.open ? `<div class="speech-modal__dictbody">
      <label class="speech-modal__field"><span>Applies to</span><select data-dict-scope>${SCOPES.map(([v, l]) => `<option value="${v}"${st.scope === v ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
      <label class="speech-modal__field speech-modal__field--text"><span>New entries</span><textarea data-dict-draft rows="3" maxlength="2000" placeholder="One per line: Nguyen = win">${esc(st.draft)}</textarea></label>
      ${st.problems.length ? `<ul class="speech-modal__errors" data-dict-problems>${st.problems.map((p) => `<li>${p.line ? `Line ${p.line}: ` : ''}${esc(p.reason)}</li>`).join('')}</ul>` : ''}
      <div class="speech-modal__row"><button type="button" class="speech-modal__btn" data-act="dict-save">Save entries</button>
        <button type="button" class="speech-modal__ghost" data-act="dict-export"${entries.length ? '' : ' disabled'}>Export</button>
        <button type="button" class="speech-modal__ghost" data-act="dict-import">Import</button>
        <input type="file" accept="application/json" data-dict-file hidden/></div>
      <small>Spelling only: write how it sounds in letters. IPA and phonemes are not supported by these voices.</small>
      ${st.scope === 'business' ? `<label class="speech-modal__field"><span>Business name</span><input type="text" data-dict-business value="${esc(st.business)}" maxlength="80" placeholder="Acme Dental"/></label>` : ''}
      ${st.scope === 'recipient' || st.recipient ? `<label class="speech-modal__field"><span>Recipient</span><select data-dict-recipient><option value="">None</option>${contacts.map((c) => `<option value="${esc(String(c.id))}"${String(c.id) === st.recipient ? ' selected' : ''}>${esc(contactLabel(c))}</option>`).join('')}</select></label><small>The line above is shown as it will be said for this recipient.</small>` : ''}
      ${list ? `<ul class="speech-modal__dictlist" data-dict-list>${list}</ul>` : ''}
    </div>` : ''}
  </div>`;
}

/** @returns {boolean} true when the click was ours */
export function pronunciationPanelAction(act, el, { d, ui, storage, redraw, download, projectId }) {
  const st = state(ui);
  if (act === 'dict-toggle') { st.open = !st.open; redraw(); return true; }
  if (act === 'dict-save') {
    const layer = st.scope;
    if (layer === 'business' && !String(st.business).trim()) { st.problems = [{ reason: 'Type the business name these entries are for.' }]; redraw(); return true; }
    if (layer === 'recipient' && !st.recipient) { st.problems = [{ reason: 'Choose the recipient these entries are for.' }]; redraw(); return true; }
    const base = layer === 'language' ? { layer, language: d.language } : layer === 'provider' ? { layer, provider: d.provider } : layer === 'project' ? { layer, projectId: projectId } : layer === 'business' ? { layer, business: String(st.business).trim() } : layer === 'recipient' ? { layer, recipientId: st.recipient } : { layer: 'global' };
    const { entries, problems } = parseEntries(st.draft, base);
    st.problems = problems;
    if (entries.length) { saveEntries([...loadEntries(storage), ...entries], storage); st.draft = problems.length ? st.draft : ''; }
    redraw(); return true;
  }
  if (act === 'dict-remove') {
    const i = Number(el.dataset.i);
    const all = loadEntries(storage); all.splice(i, 1); saveEntries(all, storage); redraw(); return true;
  }
  if (act === 'dict-export') { download?.('pronunciation-dictionary.json', exportEntries(loadEntries(storage))); return true; }
  if (act === 'dict-import') { el.closest('[data-dict]')?.querySelector('[data-dict-file]')?.click(); return true; }
  return false;
}

/** Input/change events of the panel. @returns {boolean} true when handled */
export function pronunciationPanelInput(e, { ui, storage, redraw }) {
  const st = state(ui);
  if (e.target?.dataset?.dictDraft !== undefined) { st.draft = e.target.value; return true; }
  if (e.target?.dataset?.dictScope !== undefined) { st.scope = e.target.value; redraw(); return true; }
  if (e.target?.dataset?.dictBusiness !== undefined) { st.business = e.target.value; return true; }
  if (e.target?.dataset?.dictRecipient !== undefined) { st.recipient = e.target.value; redraw(); return true; }
  if (e.target?.dataset?.dictFile !== undefined) {
    const file = e.target.files?.[0];
    if (!file) return true;
    file.text().then((json) => {
      const { entries, problems } = importEntries(json);
      st.problems = problems;
      if (entries.length) saveEntries([...loadEntries(storage), ...entries], storage);
      redraw();
    }).catch(() => { st.problems = [{ reason: 'That file could not be read.' }]; redraw(); });
    return true;
  }
  return false;
}
