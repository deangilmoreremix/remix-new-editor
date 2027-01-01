/**
 * The mode selector and script panel INSIDE the Smart Speech window (smartSpeechModal.js). One window, one set of voice controls: this
 * module only adds the "what to say" part for each mode, the script tools (history, compare, resolved preview, pronunciation) and the
 * run loop that voices a list of lines and adds them to the timeline.
 *
 * `api` is what the window shares: { d, ui, services, draw, esc, voices, storage, close, setErrors }.
 */
import {
  availableModes, MODES, makeSegment, scenesToSegments, websiteSegments, regenerateSegment, regenerateUnapproved, canRegenerate, needsApproval,
  parseSpeakerScript, speakersIn, clearOfVoiceovers, placeBookend, bookendSegments, cueTriggers, factProblem, isVerifiedFact, newSegmentId,
} from './speechModes.js';
import {
  hasToken, resolveScript, resolveVisual, missingTokens, toSpoken, parsePronunciations, splitSentences, createHistory, pushVersion, versionById, diffWords,
  tokenSuggestions, applyTokenSuggestion, assertNoTokens, sanitizeUntrusted,
} from './speechScript.js';
import { speechRequest, ttsMeta, limitsFor, PROVIDER_SETTINGS } from './smartSpeech.js';
import { listVoices, languageList, languageName, providerLabel, voiceKey, parseVoiceKey, checkChoice, isFreeProvider, providerLanguages } from './speechRegistry.js';
import { buildTtsTiming, transcribeAudioUrl } from './speechTiming.js';
import { planSpeechFit } from './speechFit.js';
import { visualCues } from '../../../features/personalization/shared/personalization/localAI/alignment/alignNarration';
import { resolveLineFor } from '../personalize/perContact.js';
import { planBusinessCues, pictureChoices } from './speechBusinessCues.js';
import { createWriteUi } from './speechWriteUi.js';

const PRON_KEY = 'remix.smartSpeech.pronunciations';
const SEG_MODES = ['replace', 'video', 'scenes', 'speakers', 'bookends', 'website', 'write'];
const TEXT_MODES = ['add', 'hybrid'];
const fmt = (s) => `${Number(s).toFixed(1)}s`;
const safeHttp = (u) => { try { const x = new URL(String(u)); return x.protocol === 'https:' || x.protocol === 'http:' ? x.href : ''; } catch { return ''; } };

export function createModeController(api) {
  const { d, ui, services, esc, draw, storage } = api;
  ui.mode = ui.mode || 'add';
  ui.segs = ui.segs || [];
  ui.history = ui.history || createHistory();
  ui.pron = ui.pron ?? '';
  ui.speakerVoices = ui.speakerVoices || {};
  ui.approvedFacts = ui.approvedFacts || new Set();
  ui.replacePicture = ui.replacePicture || {};
  ui.semanticPhrase = ui.semanticPhrase || {};
  ui.pic = ui.pic || {};
  ui.footage = ui.footage || {};
  ui.hybridVolume = ui.hybridVolume ?? 0.25;
  ui.human = ui.human || null;
  ui.note = ui.note || '';
  ui.sug = null;
  ui.compare = ui.compare || { a: '', b: '' };
  let globalPron = '';
  try { globalPron = storage?.getItem(PRON_KEY) || ''; } catch { /* storage blocked */ }

  const modes = () => availableModes(services);
  const mode = () => ui.mode;
  const isText = () => TEXT_MODES.includes(ui.mode);
  const resolver = (t) => (services.resolveTokens ? services.resolveTokens(t) : t);
  const pairs = () => [...parsePronunciations(globalPron), ...parsePronunciations(ui.pron)];
  const language = () => d.language || 'en';
  const limits = () => limitsFor(d.provider);
  const writeUi = createWriteUi({ ui, esc, draw, language }, { makeSegment, version: (l) => version(l), seg: (id) => ui.segs.find((x) => x.id === id) });

  /** The lines the window will voice right now. In the text modes this is the one line in the Text box. */
  function lines() {
    if (isText()) return [{ id: 'main', text: d.text, fallback: d.fallback, origin: 'typed', approved: true }];
    return ui.segs;
  }
  const snapshot = () => ({ mode: ui.mode, text: d.text, fallback: d.fallback, segs: ui.segs.map((s) => ({ ...s, cue: s.cue ? { ...s.cue } : undefined })) });
  const joined = (snap) => (TEXT_MODES.includes(snap.mode) ? [snap.text, snap.fallback && `(fallback: ${snap.fallback})`] : snap.segs.map((s) => (s.speaker && ui.mode === 'speakers' ? `${s.speaker}: ${s.text}` : s.text))).flat().filter(Boolean).join('\n');
  function version(label) { pushVersion(ui.history, snapshot(), label); }

  // ---- mode switching --------------------------------------------------------------------------------------------------------------

  function enter(id) {
    if (id === ui.mode || !modes().some((m) => m.id === id)) return;
    version(`Before ${MODES.find((m) => m.id === ui.mode)?.label || 'change'}`);
    ui.mode = id;
    ui.errors = [];
    ui.note = '';
    ui.queue = null;
    if (id === 'video' || id === 'scenes') loadScenes();
    else if (id === 'speakers') ui.segs = [makeSegment({ speaker: 'Speaker 1' }), makeSegment({ speaker: 'Speaker 2' })];
    else if (id === 'bookends') ui.segs = bookendSegments();
    else if (id === 'website') loadFacts();
    else if (id === 'words') {
      // hand over to the Personalize window's transcript editor (it rebuilds the video's own soundtrack with the changed words)
      const ok = services.personalizeWords?.();
      if (ok !== false) { api.close?.(); return; }
      ui.segs = []; ui.note = 'The word editor is not open in this window.';
    }
    else if (id === 'dub' || id === 'multilingual') {
      ui.segs = [];
      const ok = id === 'dub' ? services.openDub?.() : services.openBatch?.();
      ui.note = ok === false ? (id === 'dub' ? 'The Dub panel is not open in this window.' : 'Turn on "Batch personalized MP4 videos" in step 3 first; its panel then opens here.') : '';
      if (ok !== false) { api.close?.(); return; }
    } else ui.segs = [];
    draw();
  }

  function loadScenes() {
    const r = services.sceneLines?.() || { scenes: [] };
    ui.sceneInfo = { note: r.note || '', source: r.source || '', rewrite: r.rewrite };
    ui.llm = null;
    ui.segs = scenesToSegments(r.scenes || []).map((s) => ({ ...s, place: ui.mode === 'scenes' ? 'scene' : 'sequence' }));
    if (!ui.segs.length) ui.note = r.note || 'No scenes were found. Analyze the video first.';
    version(`Script from ${r.source || 'the video'}`);
  }

  function loadFacts() {
    const r = services.profileFacts?.() || { facts: [], typed: {} };
    ui.facts = r.facts || [];
    ui.typed = r.typed || {};
    ui.segs = [];
    rebuildWebsite(false);
  }
  /** Plays one name (the recipient's first name or the business name) as it will be spoken: resolved from the same details, with the pronunciation rules. */
  async function hearName(token) {
    if (ui.hearBusy || !token) return;
    const written = resolver(`{{${token}}}`);
    if (!written || /\{\{/.test(written)) { ui.hearNote = `There is no value for {{${token}}} yet, so there is nothing to play.`; ui.toolsOpen = true; draw(); return; }
    ui.hearBusy = true; ui.hearNote = 'Preparing the name…'; ui.toolsOpen = true; draw();
    try {
      const spoken = toSpoken(written, { pronunciations: pairs(), language: language() });
      const audio = await services.generate(requestFor(makeSegment({ text: written }), assertNoTokens(spoken, 'This name')), {});
      ui.hearNote = `Playing “${written}” spoken as “${spoken}”.`;
      ui.hearSpoken = spoken;
      const a = new Audio(audio.url); a.play?.().catch(() => {});
    } catch (e) { ui.hearNote = `The name could not be played: ${e instanceof Error ? e.message : String(e)}`; }
    ui.hearBusy = false; ui.toolsOpen = true; draw();
  }
  /** The website's home page as a picture (the studio's existing site-shot service). It is a fact like any other: unticked until the person ticks it. */
  async function siteShot() {
    if (ui.shotBusy || !services.siteShot) return;
    ui.shotBusy = true; ui.shotError = ''; draw();
    try {
      const r = await services.siteShot(ui.typed?.website);
      const url = safeHttp(r?.imageUrl);
      if (!url) throw new Error('The screenshot service did not return a picture.');
      ui.facts = [...(ui.facts || []).filter((f) => f.kind !== 'screenshot'), { key: `screenshot:${url.slice(-24).replace(/[^a-z0-9]+/gi, '-')}`, kind: 'screenshot', name: 'Website screenshot', imageUrl: url, sourceUrl: safeHttp(r.pageUrl) || safeHttp(/^https?:/i.test(ui.typed?.website) ? ui.typed.website : `https://${ui.typed?.website}`), method: 'site-shot', phrase: 'our website' }];
    } catch (e) { ui.shotError = e instanceof Error ? e.message : String(e); }
    ui.shotBusy = false; draw();
  }
  function rebuildWebsite(record = true) {
    const keep = new Map(ui.segs.filter((s) => s.approved || s.origin === 'edited').map((s) => [s.gen?.args?.name || s.gen?.args?.text || s.kind, s]));
    const out = websiteSegments(ui.facts || [], [...ui.approvedFacts], ui.typed || {});
    ui.skipped = out.skipped;
    ui.segs = out.segments.map((s) => keep.get(s.gen?.args?.name || s.gen?.args?.text || s.kind) || s);
    if (record) version('Website script');
  }

  // ---- HTML --------------------------------------------------------------------------------------------------------------------------

  function modeBarHtml() {
    const list = modes();
    if (list.length < 2) return '';
    const cur = MODES.find((m) => m.id === ui.mode);
    return `<div class="speech-modal__modes" data-modes>
      <div class="speech-modal__seg speech-modal__seg--wrap" role="radiogroup" aria-label="What do you want to do?">
        ${list.map((m) => `<button type="button" role="radio" aria-checked="${m.id === ui.mode}" class="speech-modal__seg-btn${m.id === ui.mode ? ' is-on' : ''}" data-mode="${m.id}" title="${esc(m.hint)}">${esc(m.label)}</button>`).join('')}
      </div>
      <small class="speech-modal__hint" data-mode-hint>${esc(cur?.hint || '')}</small></div>`;
  }

  const stateBadge = (s) => (s.approved ? '<em class="speech-seg__badge is-ok">Approved</em>' : s.origin === 'generated' ? '<em class="speech-seg__badge">Written for you: check, then approve</em>' : s.origin === 'edited' ? '<em class="speech-seg__badge">Edited by you</em>' : '');

  /** Voice and language for one line (mixed-language speech: each line carries its own language + voice; "Same as the window" keeps the window's). */
  const VOICE_MODES = ['scenes', 'video', 'bookends', 'replace', 'website', 'write'];
  function segVoiceHtml(s) {
    if (!VOICE_MODES.includes(ui.mode)) return '';
    const L = s.language || d.language;
    const langs = languageList({ kinds: ['free'] });
    const here = listVoices().filter((v) => v.languages.includes(L) && (isFreeProvider(v.provider) || v.provider === d.provider));
    const byProv = new Map();
    for (const v of here) { if (!byProv.has(v.provider)) byProv.set(v.provider, []); byProv.get(v.provider).push(v); }
    const winKey = voiceKey(d.provider, d.voice);
    return `<div class="speech-seg__voice" data-seg-voice-row="${s.id}">
      <label>Language <select data-seg-lang="${s.id}" aria-label="Language of this line"><option value=""${!s.language ? ' selected' : ''}>Same as the window (${esc(languageName(d.language))})</option>${langs.map((l) => `<option value="${esc(l.code)}"${s.language === l.code ? ' selected' : ''}>${esc(l.name)}</option>`).join('')}</select></label>
      <label>Voice <select data-seg-voice="${s.id}" aria-label="Voice of this line"><option value=""${!s.voiceKey ? ' selected' : ''}>Same as the window (${esc(voiceInfoName(d.provider, d.voice))})</option>${[...byProv].map(([p, vs]) => `<optgroup label="${esc(providerLabel(p))}">${vs.map((v) => `<option value="${esc(v.key)}"${s.voiceKey === v.key ? ' selected' : ''}>${esc(v.name)}${v.accent ? ` · ${esc(v.accent)}` : ''}</option>`).join('')}</optgroup>`).join('')}</select></label>
      ${s.voiceKey && s.voiceKey !== winKey ? `<small data-seg-voice-note>${esc(providerLabel(parseVoiceKey(s.voiceKey).provider))} voice for this line only</small>` : ''}</div>`;
  }
  const voiceInfoName = (provider, id) => { const e = (PROVIDER_SETTINGS[provider]?.voices || []).find(([v]) => v === id); const label = e?.[1] || id; return String(label).split(' — ')[0]; };

  function segHtml(s, i) {
    const L = limits();
    const personal = hasToken(s.text);
    const limit = personal ? L.personalLimit : L.limit;
    const miss = personal ? missingTokens(s.text, resolver) : [];
    const when = s.startSec !== undefined && ui.mode !== 'bookends' ? ` · ${fmt(s.startSec)}${s.endSec !== undefined ? `–${fmt(s.endSec)}` : ''}` : s.place === 'start' ? ' · at the start' : s.place === 'end' ? ' · at the end' : '';
    const label = ui.mode === 'scenes' || ui.mode === 'video' ? `Scene ${(s.sceneIndex ?? i) + 1}` : ui.mode === 'bookends' ? (s.kind === 'intro' ? 'Introduction' : 'Closing') : ui.mode === 'replace' ? `Line ${i + 1}` : ui.mode === 'speakers' ? '' : `Line ${i + 1}`;
    const prov = (s.provenance || []).filter((p) => p.sourceUrl).map((p) => safeHttp(p.sourceUrl)).filter(Boolean);
    const speakerSel = ui.mode === 'speakers' ? `<input class="speech-seg__speaker" data-seg-speaker="${s.id}" value="${esc(s.speaker)}" maxlength="24" aria-label="Speaker name"/>` : '';
    return `<li class="speech-seg" data-seg="${s.id}">
      <div class="speech-seg__head"><b>${esc(label)}${esc(when)}</b>${speakerSel}${stateBadge(s)}</div>
      <textarea data-seg-text="${s.id}" rows="2" aria-label="${esc(label || 'Line')}" placeholder="${ui.mode === 'speakers' ? 'What this speaker says' : 'What the voice says'}">${esc(s.text)}</textarea>
      <div class="speech-modal__tokens" data-sug="${s.id}" hidden></div>
      ${segVoiceHtml(s)}
      ${personal ? `<input type="text" class="speech-seg__fallback" data-seg-fallback="${s.id}" value="${esc(s.fallback || '')}" placeholder="Fallback line for viewers without these details" aria-label="Fallback line"/>` : ''}
      ${miss.length && !personal ? '' : ''}
      <div class="speech-seg__meta"><span data-seg-count="${s.id}" class="${s.text.length > limit ? 'is-over' : ''}">${s.text.length}/${limit}</span>
        ${s.basis ? `<span>${esc(s.basis)}</span>` : ''}
        ${s.writtenBy === 'model' && s.templateText ? `<span data-llm-template>Template line: “${esc(s.templateText)}”</span>` : ''}
        ${s.rejected?.length ? `<span class="is-warn" data-llm-rejected>The model’s line was not used (${esc(s.rejected[0])}); the template line stays.</span>` : ''}
        ${s.needsConfirmation?.length ? `<span class="is-warn">Read from the picture, not added: ${esc(s.needsConfirmation.join(' / '))}. Add it yourself if it is true.</span>` : ''}
        ${s.cue?.imageUrl ? `<span>Shows a picture of “${esc(s.cue.phrase)}” when it is spoken${s.cue.imageFrom ? '' : ''}</span>` : ''}
        ${prov.length ? `<span>Source: ${prov.map((u) => `<a href="${esc(u)}" target="_blank" rel="noopener noreferrer">${esc(u.replace(/^https?:\/\//, '').slice(0, 48))}</a>`).join(', ')}</span>` : s.provenance?.some((p) => p.kind === 'typed') ? '<span>Source: what you typed</span>' : ''}
      </div>
      ${meaningHtml(s)}
      <div class="speech-seg__actions">
        ${s.origin === 'generated' || s.approved ? `<label><input type="checkbox" data-seg-approve="${s.id}" ${s.approved ? 'checked' : ''}/> Approve</label>` : ''}
        ${canRegenerate(s) ? `<button type="button" class="speech-modal__ghost" data-act="seg-regen" data-id="${s.id}">↻ Write again</button>` : ''}
        ${['speakers', 'replace'].includes(ui.mode) ? `<button type="button" class="speech-modal__ghost" data-act="seg-remove" data-id="${s.id}" aria-label="Remove this line">✕</button>` : ''}
      </div></li>`;
  }

  function segListHtml(extra = '') {
    const speakers = ui.mode === 'speakers' ? speakersIn(ui.segs.map((s) => ({ speaker: s.speaker }))) : [];
    return `<div class="speech-modal__script" data-script>
      ${ui.note ? `<p class="speech-modal__note" role="status">${esc(ui.note)}</p>` : ''}
      ${extra}
      ${speakers.length ? `<div class="speech-modal__speakers">${speakers.map((n, k) => `<label class="speech-modal__field"><span>${esc(n)}</span><select data-speaker-voice="${esc(n)}">${api.voices().map(([id, label]) => `<option value="${esc(id)}"${(ui.speakerVoices[n] || defaultSpeakerVoice(k)) === id ? ' selected' : ''}>${esc(label)}</option>`).join('')}</select></label>`).join('')}</div>` : ''}
      <ul class="speech-seg-list">${ui.segs.map(segHtml).join('')}</ul>
      <div class="speech-seg__bar">
        ${['speakers'].includes(ui.mode) ? '<button type="button" class="speech-modal__ghost" data-act="seg-add">＋ Add a line</button>' : ''}
        ${ui.segs.some(canRegenerate) ? '<button type="button" class="speech-modal__ghost" data-act="seg-regen-all" title="Writes every line that is not approved again; approved lines stay exactly as they are">↻ Write all unapproved again</button>' : ''}
        ${ui.segs.some((s) => s.origin === 'generated' && !s.approved) ? '<button type="button" class="speech-modal__ghost" data-act="seg-approve-all">✓ Approve all</button>' : ''}
      </div></div>`;
  }
  function defaultSpeakerVoice(k) { const v = api.voices(); return v.length ? v[(k * 3) % v.length][0] : d.voice; }

  /** The picture a segment's cue shows: the recommended one, or the verified website picture the person chose instead. */
  function swapped(seg) {
    const fk = (seg.provenance || []).map((p) => p.key).find((k) => ui.replacePicture[k]);
    const pick = fk ? pictureChoices(fk, ui.facts || []).find((c) => c.key === ui.replacePicture[fk]) : undefined;
    return pick ? pick.imageUrl : seg.cue.imageUrl;
  }
  /** Offers the other verified pictures of this website in place of the recommended one (only for a ticked fact that has a picture). */
  function swapHtml(f, problem) {
    if (problem || !f.imageUrl || !ui.approvedFacts.has(f.key)) return '';
    const choices = pictureChoices(f.key, ui.facts || []);
    if (!choices.length) return '';
    const cur = ui.replacePicture[f.key] || '';
    const shown = choices.find((c) => c.key === cur);
    return `<div class="speech-facts__swap"><label>Picture shown <select data-replace-picture="${esc(f.key)}"><option value="">Recommended: this fact’s own picture</option>${choices.map((c) => `<option value="${esc(c.key)}"${c.key === cur ? ' selected' : ''}>Use the picture of: ${esc(c.label)} (${esc(c.kind)})</option>`).join('')}</select></label>${shown ? `<small data-replaced-from>Replaced by a picture read from <a href="${esc(safeHttp(shown.sourceUrl))}" target="_blank" rel="noopener noreferrer">${esc(shown.sourceUrl.replace(/^https?:\/\//, '').slice(0, 40))}</a></small>` : ''}</div>`;
  }


  // ---- meaning, not exact words: which picture and which scene fit a line ---------------------------------------------------------------

  const factKeyOf = (s) => (s.provenance || []).find((p) => (p.kind === 'product' || p.kind === 'service') && p.key)?.key;
  const sceneNo = (id) => String(id).replace(/^scene-/, '');
  /** The pictures a product or service line can show: its own and the other verified pictures of the same website. */
  function pictureItems(fk) {
    const own = (ui.facts || []).find((f) => f.key === fk);
    if (!own) return [];
    return [{ id: fk, label: `${sanitizeUntrusted(own.name || own.kind, 60)}${own.text ? ` ${sanitizeUntrusted(own.text, 80)}` : ''}`, imageUrl: own.imageUrl },
      ...pictureChoices(fk, ui.facts || []).map((c) => ({ id: c.key, label: c.label, imageUrl: c.imageUrl }))].filter((i) => i.imageUrl);
  }
  const nameOf = (items, id) => String(items.find((i) => i.id === id)?.label || id).split(' ').slice(0, 4).join(' ');
  function meaningHtml(s) {
    const parts = [];
    const fk = factKeyOf(s);
    if (ui.mode === 'website' && services.rankPictures && fk && s.cue?.imageUrl && ui.approvedFacts.has(fk)) {
      const p = ui.pic[s.id];
      const items = pictureItems(fk);
      const cur = ui.semanticPhrase[fk] ? (ui.replacePicture[fk] || fk) : null;
      let res = '';
      if (p?.result) {
        const r = p.result;
        res = `<div data-picture-match="${s.id}" data-method="${r.method}"><p class="speech-modal__note" data-picture-summary>${r.best ? `The picture that fits this sentence best: ${esc(nameOf(items, r.best.id))} (${esc(r.best.band)} fit, ${esc(String(r.best.score))}, compared by ${r.best.method === 'picture' ? 'what the pictures show' : 'their names'}).` : esc(r.reason || 'No picture fits this sentence.')}${r.best && r.reason ? ` ${esc(r.reason)}` : ''}</p>
          <ol class="speech-seg__fits">${r.rows.map((x) => `<li data-pic-row="${esc(x.id)}" data-rank="${x.rank}" data-band="${x.band}" data-method="${x.method}">${esc(nameOf(items, x.id))} · ${esc(x.band)} fit (${esc(String(x.score))}) · by ${x.method === 'picture' ? 'picture' : 'name'}${x.id === cur ? ' · shown from the start of this sentence' : ` <button type="button" class="speech-modal__ghost" data-act="use-picture" data-id="${s.id}" data-pick="${esc(x.id)}">Show this picture when the sentence starts</button>`}</li>`).join('')}</ol></div>`;
      }
      parts.push(`<div class="speech-seg__meaning"><button type="button" class="speech-modal__ghost" data-act="match-picture" data-id="${s.id}"${p?.busy ? ' disabled' : ''}>${p?.busy ? 'Comparing…' : 'Which picture fits this sentence?'}</button>${res}</div>`);
    }
    const fo = footageHtml(s.id);
    if (fo) parts.push(fo);
    return parts.join('');
  }
  /** Which scene of the video the person analysed fits a line (advice: the line is not moved). */
  function footageHtml(id) {
    if (!services.recommendFootage) return '';
    const f = ui.footage[id];
    let res = '';
    if (f?.result) {
      const r = f.result;
      const scn = (sid) => r.scenes?.find((x) => x.id === sid);
      const when = (sid) => { const x = scn(sid); return x ? `${Number(x.startSec).toFixed(1)}–${Number(x.endSec).toFixed(1)} s` : ''; };
      res = `<div data-footage-result="${id}" data-method="${r.method}"><p class="speech-modal__note" data-footage-summary>${r.best ? `Footage that fits this line best: scene ${esc(sceneNo(r.best.id))} (${esc(when(r.best.id))}), ${esc(r.best.band)} fit, compared by ${r.best.method === 'picture' ? 'what the scene shows' : 'what the scene is about'}.` : esc(r.reason || 'No scene fits this line.')}${r.best && r.reason ? ` ${esc(r.reason)}` : ''} <small>From ${esc(r.source || 'the analysed video')}. Advice only: nothing was moved.</small></p>
        <ol class="speech-seg__fits">${r.rows.map((x) => `<li data-scene="${esc(x.id)}" data-rank="${x.rank}" data-band="${x.band}" data-method="${x.method}">Scene ${esc(sceneNo(x.id))} · ${esc(when(x.id))} · ${esc(x.band)} fit (${esc(String(x.score))}) · by ${x.method === 'picture' ? 'picture' : 'words'}</li>`).join('')}</ol></div>`;
    }
    return `<div class="speech-seg__footage" data-footage="${id}"><button type="button" class="speech-modal__ghost" data-act="footage" data-id="${id}"${f?.busy ? ' disabled' : ''}>${f?.busy ? 'Looking…' : 'Which scene of the video fits this line?'}</button>${res}</div>`;
  }
  async function matchPicture(id) {
    const s = seg(id); const fk = s && factKeyOf(s);
    if (!s || !fk || ui.pic[id]?.busy) return;
    ui.pic[id] = { busy: true }; draw();
    try { ui.pic[id] = { result: await services.rankPictures(s.text, pictureItems(fk)) }; }
    catch (e) { ui.pic[id] = { result: { method: 'none', rows: [], best: null, reason: `The pictures could not be compared: ${e instanceof Error ? e.message : String(e)}` } }; }
    draw();
  }
  function pickPicture(id, pick) {
    const s = seg(id); const fk = s && factKeyOf(s);
    if (!s || !fk) return;
    if (pick === fk) delete ui.replacePicture[fk]; else ui.replacePicture[fk] = pick;
    // the picture appears when this sentence starts: its first words are what the plan waits for
    ui.semanticPhrase[fk] = s.text;
    draw();
  }
  async function recommendFootage(id) {
    const text = id === 'main' ? d.text : seg(id)?.text;
    if (!text || ui.footage[id]?.busy) return;
    ui.footage[id] = { busy: true }; draw();
    try { ui.footage[id] = { result: await services.recommendFootage(text) }; }
    catch (e) { ui.footage[id] = { result: { method: 'none', rows: [], best: null, reason: `The scenes could not be compared: ${e instanceof Error ? e.message : String(e)}`, scenes: [] } }; }
    draw();
  }

  function factsHtml() {
    const facts = ui.facts || [];
    const shotBtn = services.siteShot && ui.typed?.website && !facts.some((f) => f.kind === 'screenshot') ? `<div class="speech-modal__row"><button type="button" class="speech-modal__ghost" data-act="site-shot"${ui.shotBusy ? ' disabled' : ''}>${ui.shotBusy ? 'Taking the screenshot…' : 'Take a screenshot of the website'}</button>${ui.shotError ? `<span class="speech-modal__note" data-shot-error>${esc(ui.shotError)}</span>` : ''}</div>` : '';
    if (!facts.length) return `${shotBtn}<p class="speech-modal__empty">No website facts yet. Find a business in the Personalize window; what the website published (products, services, offers, reviews) appears here to approve.</p>`;
    const kinds = [['logo', 'Logo'], ['screenshot', 'Website screenshot'], ['product', 'Products'], ['service', 'Services'], ['offer', 'Offers'], ['testimonial', 'Reviews'], ['owner', 'Owner named on the website'], ['cta', 'Calls to action']];
    return `<div class="speech-facts" data-facts>${shotBtn}<p class="speech-modal__hint">Tick what may be said. Nothing is used until you tick it, and only facts with a page address. The website’s words are shown as plain text and are never treated as instructions.</p>
      ${kinds.map(([k, title]) => { const list = facts.filter((f) => f.kind === k); return list.length ? `<fieldset class="speech-facts__group"><legend>${title}</legend>${list.map((f) => {
        const problem = factProblem(f); const url = safeHttp(f.sourceUrl);
        const shown = sanitizeUntrusted(f.name || f.text, 120);
        const personNote = f.kind === 'owner' ? '<small data-owner-note>A person the website names. Tick only if they agree to be named in this video: nothing is said about them until you do.</small>' : '';
        return `${personNote}<label class="speech-facts__row${problem ? ' is-blocked' : ''}"><input type="checkbox" data-fact="${esc(f.key)}" ${ui.approvedFacts.has(f.key) ? 'checked' : ''} ${problem ? 'disabled' : ''}/> <span>${esc(shown)}${f.author ? ` — ${esc(sanitizeUntrusted(f.author, 40))}` : ''}</span>
          <small>${problem ? esc(problem) : url ? `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(url.replace(/^https?:\/\//, '').slice(0, 40))}</a>` : ''}${f.imageUrl ? ` · picture ${f.imageFrom === 'discovered-photo' ? 'matched by name' : 'from the page'}` : ''}</small></label>${swapHtml(f, problem)}`; }).join('')}</fieldset>` : ''; }).join('')}
      ${ui.skipped?.length ? `<p class="speech-modal__note">Left out: ${ui.skipped.map((s) => esc(`${s.key} (${s.reason})`)).join('; ')}.</p>` : ''}</div>`;
  }

  function replaceHtml() {
    const busy = ui.transcribing;
    return `<div class="speech-modal__replace">
      <p class="speech-modal__hint">Reads what is said in the video’s sound, so you can change the words and speak them with another voice. About 80 MB is downloaded once, after you say yes.</p>
      <div class="speech-modal__row"><button type="button" class="speech-modal__btn" data-act="transcribe"${busy ? ' disabled' : ''}>${busy ? 'Transcribing…' : ui.segs.length ? 'Transcribe again' : 'Transcribe the narration'}</button>
      ${busy ? '<button type="button" class="speech-modal__ghost" data-act="stop-transcribe">Cancel</button>' : ''}</div>
      ${ui.segs.length ? `<label class="speech-modal__field"><span>When you add it</span><select data-k="replaceOriginal"><option value="mute"${ui.replaceOriginal !== 'keep' ? ' selected' : ''}>Mute the original sound</option><option value="keep"${ui.replaceOriginal === 'keep' ? ' selected' : ''}>Keep the original sound</option></select></label>` : ''}</div>`;
  }

  function humanHtml() {
    const h = ui.human;
    const canRecord = typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== 'undefined';
    return `<div class="speech-modal__human">
      <p class="speech-modal__hint">Your own voice, or a file from someone else. It is added as it is: no voice is generated. After you choose it, it is timed word by word so captions and on-screen text follow what is said.</p>
      <div class="speech-modal__row">
        ${canRecord ? `<button type="button" class="speech-modal__btn" data-act="${ui.recording ? 'rec-stop' : 'rec-start'}">${ui.recording ? '■ Stop recording' : '● Record with the microphone'}</button>` : ''}
        <label class="speech-modal__btn">Choose an audio file<input type="file" accept="audio/*,video/*" data-human-file hidden/></label>
      </div>
      <label class="speech-modal__check"><input type="checkbox" data-k="humanDenoise"${ui.humanDenoise ? ' checked' : ''}/> Reduce background noise when it is added <small>(RNNoise, BSD-3-Clause, on this device: hiss, hum and room noise; not other voices or music. <a href="/licenses/third-party-audio.txt" target="_blank" rel="noreferrer">Licences</a>)</small></label>
      ${h ? `<p class="speech-modal__note" data-human-info>${esc(h.name)} · ${fmt(h.duration || 0)}</p><audio controls src="${esc(h.url)}" class="speech-modal__audio"></audio>` : '<p class="speech-modal__empty">Nothing recorded or chosen yet.</p>'}
      <label class="speech-modal__field speech-modal__field--text"><span>What it says (optional: leave empty to have it transcribed)</span>
        <textarea data-k="humanScript" rows="2">${esc(ui.humanScript || '')}</textarea></label></div>`;
  }

  function hybridHtml() {
    return `<label class="speech-modal__field"><span>Original sound under the new voice <output data-out="hybrid">${Math.round(ui.hybridVolume * 100)}%</output></span>
      <input type="range" data-k="hybridVolume" min="0" max="1" step="0.05" value="${ui.hybridVolume}"/>
      <small>The video’s own sound stays, lowered to this level. Change it later in the audio mix.</small></label>`;
  }

  /** The "what to say" area of the window for this mode. In the text modes the window's own Text box is used (this adds only extras). */
  function panelHtml() {
    switch (ui.mode) {
      case 'replace': return replaceHtml() + (ui.segs.length ? segListHtml() : '');
      case 'video': case 'scenes': return analyzeHtml() + llmHtml() + segListHtml(ui.sceneInfo?.source ? `<p class="speech-modal__hint">From ${esc(ui.sceneInfo.source)}. ${ui.mode === 'scenes' ? 'Each line starts where its scene starts.' : 'The lines play one after another.'} <button type="button" class="speech-modal__ghost" data-act="reload-scenes">Read the scenes again</button></p>` : '') + writeUi.fitHtml();
      case 'speakers': return `<p class="speech-modal__hint">Give each line a speaker name and pick a voice for each speaker. Every line is voiced separately and they play one after another.</p>${segListHtml()}`;
      case 'bookends': return `<p class="speech-modal__hint">The introduction plays at the start and the closing ends the video. Use {{tokens}}; each needs a fallback line.</p>${segListHtml()}`;
      case 'website': return factsHtml() + segListHtml();
      case 'write': return writeUi.html() + (ui.segs.length ? segListHtml() + writeUi.fitHtml() : '');
      case 'dub': case 'multilingual': return ui.note ? `<p class="speech-modal__note" role="status">${esc(ui.note)}</p>` : '';
      case 'human': return humanHtml();
      default: return '';
    }
  }
  /**
   * The Timeline Editor has no analyzer panel: this reads the uploaded clip itself (scene detection, and the text on screen when the person agrees
   * to the reader's download) and replaces the clip-and-title scenes with what the picture shows. Nothing runs, and nothing downloads, until the click.
   */
  function analyzeHtml() {
    if (!services.analyzeScenes) return '';
    const a = ui.analyze;
    const busy = a?.state === 'running';
    return `<div class="speech-modal__hint" data-analyze>
      <label><input type="checkbox" data-analyze-ocr ${ui.analyzeOcr ? 'checked' : ''} ${busy ? 'disabled' : ''}/> Also read the text on screen (about 7 MB, downloaded once, asked first)</label>
      <button type="button" class="speech-modal__ghost" data-act="analyze-scenes" ${busy ? 'disabled' : ''}>${busy ? 'Looking at the video…' : 'Look at the video to find its scenes'}</button>
      ${busy ? '<button type="button" class="speech-modal__ghost" data-act="analyze-stop">Stop</button>' : ''}
      <small data-analyze-status>${esc(a?.status || 'Finds the scenes in your uploaded video from its pictures, on this device. No model is needed for scenes; the lines below come from the clips and titles until you do.')}</small></div>`;
  }
  async function analyzeScenes() {
    if (!services.analyzeScenes || ui.analyze?.state === 'running') return;
    const ctl = new AbortController();
    ui.analyze = { state: 'running', status: 'Starting…', ctl };
    draw();
    let last = 0;
    const status = (text) => { if (ui.analyze) { ui.analyze.status = text; const now = Date.now(); if (now - last > 400) { last = now; draw(); } } };
    try {
      let ocr = !!ui.analyzeOcr;
      if (ocr) {
        const message = 'Reading the text on screen downloads a text reader (about 7 MB) once to this browser. The video stays on this device. Download it now? If not, only the scenes are found.';
        const yes = services.confirmModelDownload ? await services.confirmModelDownload({ sizeMB: 7, label: 'On-screen text reader (Tesseract)', message }) : !!globalThis.confirm?.(message);
        if (!yes) { ocr = false; ui.analyzeOcr = false; }
      }
      const r = await services.analyzeScenes({ ocr, signal: ctl.signal, onStatus: status });
      if (!r.scenes?.length) { ui.analyze = { state: 'done', status: r.note || 'No scenes were found.' }; draw(); return; }
      version('Before the scenes read from the video');
      ui.sceneInfo = { note: '', source: r.source || '', rewrite: r.rewrite };
      ui.segs = scenesToSegments(r.scenes).map((s) => ({ ...s, place: ui.mode === 'scenes' ? 'scene' : 'sequence' }));
      version('Script from the video\'s own pictures');
      ui.analyze = { state: 'done', status: `${r.scenes.length} scene${r.scenes.length === 1 ? '' : 's'} found${r.textRead ? ', on-screen text read' : ''}${r.reused ? ' (reused: this video was analysed before)' : ''}. Check each line, then approve.`, report: r.report };
      ui.note = ui.analyze.status;
    } catch (e) {
      ui.analyze = { state: 'done', status: e?.name === 'AbortError' ? 'Stopped. The clip and title lines stay.' : `The video could not be analysed (${String(e?.message || e).slice(0, 140)}). The clip and title lines stay.` };
    }
    draw();
  }
  /** "From the video" only: the optional local model. The template lines are already there; this asks first, then offers its lines as suggestions. */
  function llmHtml() {
    if (ui.mode !== 'video' || !ui.sceneInfo?.rewrite) return '';
    const l = ui.llm;
    const busy = l?.state === 'running';
    return `<div class="speech-modal__hint" data-llm>
      <button type="button" class="speech-modal__ghost" data-act="llm-write" ${busy ? 'disabled' : ''}>Write the lines with a small AI model on this device</button>
      ${busy ? `<button type="button" class="speech-modal__ghost" data-act="llm-stop">Stop</button>` : ''}
      <small data-llm-status>${esc(l?.status || 'Optional. The template lines below are the default. The model is downloaded once, only if you say yes, and every line it writes is checked against what was read from the scene.')}</small></div>`;
  }
  async function llmWrite() {
    const rewrite = ui.sceneInfo?.rewrite;
    if (!rewrite || ui.llm?.state === 'running') return;
    const ctl = new AbortController();
    ui.llm = { state: 'running', status: 'Waiting for your answer…', ctl };
    draw();
    let last = 0;
    const status = (text) => { if (ui.llm) { ui.llm.status = text; const now = Date.now(); if (now - last > 400) { last = now; draw(); } } };
    try {
      const r = await rewrite({ signal: ctl.signal, onStatus: status, confirm: (message, info) => (services.confirmModelDownload ? services.confirmModelDownload({ ...info, message }) : !!globalThis.confirm?.(message)) });
      if (!r.scenes) { ui.llm = { state: 'done', status: r.declined ? 'Not downloaded: the template lines stay.' : (r.error || 'The template lines stay.') }; draw(); return; }
      version('Before the model lines');
      const byIndex = new Map(r.scenes.map((s) => [s.sceneIndex, s]));
      ui.segs = scenesToSegments(r.scenes).map((s) => { const m = byIndex.get(s.sceneIndex); return { ...s, place: 'sequence', writtenBy: m?.writtenBy, templateText: m?.templateText, rejected: m?.rejected }; });
      version('Lines written by the local model');
      ui.llm = { state: 'done', status: `${r.accepted} of ${r.asked} lines written by ${r.modelId} (${r.downloadMB} MB, ${r.secondsPerLine ? r.secondsPerLine.toFixed(1) : '?'} s per line); the others keep the template line. Check each one, then approve.`, report: r };
      ui.note = ui.llm.status;
    } catch (e) { ui.llm = { state: 'done', status: `The model did not run (${String(e?.message || e).slice(0, 120)}): the template lines stay.` }; }
    draw();
  }
  /** Extras that sit under the Text box in the text modes. */
  function textExtraHtml() { return (ui.mode === 'hybrid' ? hybridHtml() : '') + (services.recommendFootage ? footageHtml('main') : ''); }

  const showsTextBox = () => isText();
  const showsVoiceSettings = () => ui.mode !== 'human';

  function resolvedRowsHtml() {
    const ls = lines().filter((l) => String(l.text || '').trim());
    const rows = ls.map((l, i) => {
      const r = resolveScript(l.text, { resolve: resolver, fallback: l.fallback });
      const vis = resolveVisual(l.text, { resolve: resolver, fallback: l.fallback });
      const spoken = toSpoken(r.text, { pronunciations: pairs(), language: language() });
      const miss = missingTokens(l.text, resolver);
      return `<li data-resolved="${i}">${miss.length ? `<span class="is-warn">No value for ${miss.map((m) => `{{${esc(m)}}}`).join(', ')}: ${l.fallback ? 'the fallback line is used.' : 'add a fallback line.'}</span><br/>` : ''}
        <b>Spoken:</b> ${esc(spoken) || '<i>nothing yet</i>'}<br/><b>On screen:</b> ${esc(vis.text) || '<i>nothing yet</i>'}</li>`;
    });
    return rows.join('') || '<li><i>Nothing to preview yet.</i></li>';
  }

  function toolsHtml() {
    if (ui.mode === 'human') return '';
    const vs = ui.history.versions;
    const a = ui.compare.a || (vs.length > 1 ? String(vs[vs.length - 2].id) : '');
    const b = ui.compare.b || (vs.length ? String(vs[vs.length - 1].id) : '');
    const va = versionById(ui.history, a), vb = versionById(ui.history, b);
    const diff = va && vb && va !== vb ? diffWords(joined(va.snapshot), joined(vb.snapshot)) : null;
    return `<details class="speech-modal__tools" data-tools ${ui.toolsOpen ? 'open' : ''}><summary>Script tools</summary>
      <div class="speech-tools__block"><h4>What will be said and shown</h4>
        <ul class="speech-tools__resolved">${resolvedRowsHtml()}</ul>
        <small>Spoken text has links, phone numbers and prices read out and your pronunciation rules applied. On-screen text keeps the written form. Both use the same details.</small></div>
      <div class="speech-tools__block" data-name-preview><h4>Hear a name</h4>
        <div class="speech-modal__row"><button type="button" class="speech-modal__ghost" data-act="hear-name" data-name-token="firstName"${ui.hearBusy ? ' disabled' : ''}>▶ Hear the first name</button><button type="button" class="speech-modal__ghost" data-act="hear-name" data-name-token="businessName"${ui.hearBusy ? ' disabled' : ''}>▶ Hear the business name</button></div>
        <small data-hear-status>${esc(ui.hearNote || 'Plays just the name with your pronunciation rules applied, so you can check it before the whole line is voiced.')}</small></div>
      <label class="speech-modal__field speech-modal__field--text"><span>Pronunciation (one per line: Nguyen = win)</span>
        <textarea data-k="pron" rows="2" maxlength="1000">${esc(ui.pron)}</textarea></label>
      <div class="speech-modal__row"><button type="button" class="speech-modal__ghost" data-act="pron-save">Keep these for every line</button>${globalPron ? '<button type="button" class="speech-modal__ghost" data-act="pron-clear">Forget the saved ones</button>' : ''}</div>
      <div class="speech-tools__block"><h4>Versions</h4>
        <div class="speech-modal__row"><button type="button" class="speech-modal__ghost" data-act="ver-save">Save this version</button>
        ${vs.length ? `<select data-k="verA" aria-label="Compare from">${vs.map((v) => `<option value="${v.id}"${String(v.id) === a ? ' selected' : ''}>${v.id}. ${esc(v.label)}</option>`).join('')}</select> → <select data-k="verB" aria-label="Compare to">${vs.map((v) => `<option value="${v.id}"${String(v.id) === b ? ' selected' : ''}>${v.id}. ${esc(v.label)}</option>`).join('')}</select>
        <button type="button" class="speech-modal__ghost" data-act="ver-restore" title="Put version “from” back">Restore “from”</button>` : '<small>Versions are saved as you generate, switch mode and write lines again.</small>'}</div>
        ${diff ? `<p class="speech-tools__diff" data-diff>${diff.map((x) => (x.op === 'same' ? esc(x.text) : x.op === 'add' ? `<ins>${esc(x.text)}</ins>` : `<del>${esc(x.text)}</del>`)).join(' ')}</p>` : ''}</div></details>`;
  }

  // ---- validation ---------------------------------------------------------------------------------------------------------------------

  function validateLines() {
    const errors = [];
    const L = limits();
    const ls = lines();
    if (ui.mode === 'human') return errors;
    if (!ls.length || !ls.some((l) => String(l.text || '').trim())) errors.push(ui.mode === 'replace' ? 'Transcribe the narration first, then edit the words.' : ui.mode === 'website' ? 'Tick at least one fact to build a script from.' : 'There is nothing to say yet.');
    if (isText()) return errors; // the text modes are checked by the window itself
    ls.forEach((l, i) => {
      const t = String(l.text || '').trim();
      if (!t) return;
      const tag = `Line ${i + 1}`;
      const personal = hasToken(t);
      if (t.length > (personal ? L.personalLimit : L.limit)) errors.push(`${tag} is over ${personal ? L.personalLimit : L.limit} characters. Split it into two lines.`);
      if (personal) {
        const fb = String(l.fallback || '').trim();
        if (!fb) errors.push(`${tag} uses {{tokens}}: add a fallback line.`);
        else if (hasToken(fb)) errors.push(`${tag}: the fallback line can’t contain {{tokens}}.`);
      }
    });
    ls.forEach((l, i) => {
      if (!String(l.text || '').trim()) return;
      const b = draftFor(l);
      const c = checkChoice({ provider: b.provider, voice: b.voice, language: PROVIDER_SETTINGS[b.provider].languages ? b.language : undefined });
      if (!c.ok) errors.push(`Line ${i + 1}: ${c.reason}`);
      else if (l.language && !providerLanguages(b.provider).includes(l.language)) errors.push(`Line ${i + 1}: ${providerLabel(b.provider)} does not speak ${languageName(l.language)}. Pick a voice that does.`);
    });
    const pending = needsApproval(ls);
    if (pending.length) errors.push(`Approve the ${pending.length} line${pending.length === 1 ? '' : 's'} written for you (tick Approve, or Approve all) before they are voiced.`);
    return errors;
  }

  // ---- running: voice every line, then play or add ----------------------------------------------------------------------------------------

  const voiceFor = (seg) => (ui.mode === 'speakers' ? (ui.speakerVoices[seg.speaker] || defaultSpeakerVoice(speakersIn(ui.segs.map((s) => ({ speaker: s.speaker }))).indexOf(seg.speaker))) : d.voice);

  /** The exact words a voice will read for one line, for a recipient (or the fallback). Never contains a token. */
  function spokenFor(seg, { recipient = true } = {}) {
    const r = recipient ? resolveScript(seg.text, { resolve: resolver, fallback: seg.fallback }) : { text: hasToken(seg.text) ? String(seg.fallback || '') : seg.text };
    const text = toSpoken(r.text, { pronunciations: pairs(), language: draftFor(seg).language || language() });
    return assertNoTokens(text, 'This line');
  }
  /** Written → spoken for one string: pronunciation rules, URL/phone/price wording, and a guard that no {{token}} is left. */
  const speakable = (text) => assertNoTokens(toSpoken(text, { pronunciations: pairs(), language: language() }), 'This line');
  /** The draft one line is voiced with: the window's, with this line's own voice and language when it has them (never mixed up with another line's). */
  function draftFor(seg) {
    const base = { ...d, voice: voiceFor(seg) };
    if (seg.voiceKey) { const p = parseVoiceKey(seg.voiceKey); if (p) { base.provider = p.provider; base.voice = p.voice; base.exec = 'auto'; } }
    if (seg.language) base.language = seg.language;
    else if (seg.voiceKey && !PROVIDER_SETTINGS[base.provider].languages) base.language = providerLanguages(base.provider)[0];
    return base;
  }
  const requestFor = (seg, text, speed, recipientId) => { const b = { ...draftFor(seg), ...(recipientId ? { recipientId: String(recipientId) } : {}) }; return speechRequest({ ...b, ...(speed ? { speed: Math.max(PROVIDER_SETTINGS[b.provider].speed[0], Math.min(PROVIDER_SETTINGS[b.provider].speed[1], speed)) } : {}) }, text); };

  async function voiceLines({ forTimeline, signal, onProgress }) {
    const out = [];
    let i = 0;
    for (const seg of ui.segs.filter((s) => String(s.text).trim())) {
      if (signal?.aborted) throw Object.assign(new Error('Stopped'), { name: 'AbortError' });
      onProgress?.({ done: i, total: ui.segs.length, name: seg.speaker || '' });
      const text = spokenFor(seg, { recipient: !forTimeline });
      const audio = await services.generate(requestFor(seg, text), { signal });
      out.push({ seg, text, audio });
      i += 1;
    }
    return out;
  }

  async function run(kind) {
    const errors = validateLines();
    if (errors.length) { api.setErrors(errors); return; }
    ui.busy = true; ui.errors = []; ui.genController = new AbortController(); draw();
    const { signal } = ui.genController;
    try {
      if (kind === 'preview') {
        const voiced = await voiceLines({ forTimeline: false, signal });
        ui.queue = voiced.map((v) => v.audio.url);
        ui.note = `Playing ${voiced.length} line${voiced.length === 1 ? '' : 's'} one after another.`;
        version('Previewed');
        ui.busy = false; draw(); playQueue();
      } else {
        await addAll(signal);
      }
    } catch (err) {
      ui.errors = [err?.name === 'AbortError' ? 'Stopped. Nothing was added.' : (err?.message || 'Voice generation failed')];
    } finally {
      ui.busy = false;
      if (!api.isClosed()) draw();
    }
  }

  function playQueue() {
    const el = api.root().querySelector('.speech-modal__audio');
    if (!el || !ui.queue?.length) return;
    let n = 0;
    el.hidden = false;
    const next = () => { if (n >= ui.queue.length) return; el.src = ui.queue[n++]; Promise.resolve(el.play?.()).catch(() => {}); };
    el.onended = next;
    next();
  }

  /** Voice each line for this video (fallback audio + one variant per contact for personalized lines) and add them. */
  async function addAll(signal) {
    const contacts = (ui.contactsForRun || []).filter(Boolean);
    const target = services.getTarget?.() ?? null;
    const videoSec = target?.videoSec;
    let cursor = Number.isFinite(target?.startSec) ? target.startSec : 0;
    const added = [];
    const warnings = [];
    const cueRows = [];
    const takenLayers = []; // picture / text layers an earlier line of this Add already uses
    const lines = ui.segs.filter((s) => String(s.text).trim());
    for (let i = 0; i < lines.length; i++) {
      const seg = lines[i];
      if (signal.aborted) throw Object.assign(new Error('Stopped'), { name: 'AbortError' });
      ui.progress = { done: i, total: lines.length, name: seg.speaker || '' }; paintProgress();
      const personal = hasToken(seg.text);
      const fbText = spokenFor(seg, { recipient: false });
      let audio = await services.generate(requestFor(seg, fbText), { signal });
      let timing = await buildTtsTiming({ url: audio.url, script: fbText, language: draftFor(seg).language || language(), confirmDownload: services.confirmTimingDownload });
      const windowSec = seg.endSec !== undefined && seg.startSec !== undefined && (ui.mode === 'scenes' || ui.mode === 'replace') ? seg.endSec - seg.startSec : null;
      let fit = null;
      if (windowSec) {
        const speedMax = PROVIDER_SETTINGS[draftFor(seg).provider].speed[1];
        fit = planSpeechFit({ audioSec: audio.duration, timing, target: { availableSec: windowSec, canTrim: false, canExtend: false }, speed: d.speed, speedMax, allowExtendSec: 0 });
        if (fit.rate > 1.001) {
          const faster = await services.generate(requestFor(seg, fbText, Math.min(speedMax, d.speed * fit.rate)), { signal });
          audio = faster;
          timing = await buildTtsTiming({ url: audio.url, script: fbText, language: language(), confirmDownload: services.confirmTimingDownload });
          fit = planSpeechFit({ audioSec: audio.duration, timing, target: { availableSec: windowSec, canTrim: false, canExtend: false }, speed: speedMax, speedMax, maxSpeedUp: 1, allowExtendSec: 0 });
        }
        if (!fit.fits) warnings.push(`Line ${i + 1} is ${(audio.duration - windowSec).toFixed(1)} s longer than its slot; nothing was cut off.`);
      }
      let variants;
      if (personal && contacts.length) {
        variants = {};
        for (const c of contacts) {
          const line = resolveLineFor(seg.text, c, seg.language || d.language);
          if (!line) continue;
          const key = String(c.id);
          const spoken = assertNoTokens(toSpoken(line, { pronunciations: pairs(), language: language() }), 'This line');
          variants[key] = await services.generate(requestFor(seg, spoken, undefined, c.id), { signal });
        }
      }
      const taken = [...(target?.otherWindows ?? []), ...added.map((a) => ({ startSec: a.startSec, endSec: a.startSec + a.duration }))];
      let startSec;
      if (seg.place === 'start' || seg.place === 'end') {
        // the introduction wants the start and the closing wants the end, but never on top of a voiceover that is already there
        const b = placeBookend(seg.place, audio.duration, videoSec, taken);
        startSec = b.startSec;
        if (b.note) warnings.push(b.note);
      } else startSec = (ui.mode === 'scenes' || ui.mode === 'replace') && Number.isFinite(seg.startSec) ? seg.startSec : clearOfVoiceovers(cursor, audio.duration, taken);
      const tts = { ...ttsMeta({ ...draftFor(seg), text: seg.text, fallback: seg.fallback }), ...(timing ? { timing } : {}), mode: ui.mode, ...(seg.speaker ? { speaker: seg.speaker } : {}), ...(seg.provenance ? { sources: seg.provenance.map((p) => p.sourceUrl).filter(Boolean) } : {}) };
      if (variants && Object.keys(variants).length) tts.variants = variants;
      // From the website: the approved facts this line speaks are drawn on the video's own layers at the spoken words (picture, logo, offer, call to action)
      if (ui.mode === 'website' && services.cueLayers) {
        const keys = new Set((seg.provenance || []).map((p) => p.key).filter(Boolean));
        const cl = services.cueLayers();
        const plan = planBusinessCues({ facts: (ui.facts || []).filter((f) => keys.has(f.key)), approved: [...keys].filter((k) => ui.approvedFacts.has(k)), replace: ui.replacePicture, phraseFor: ui.semanticPhrase, pool: ui.facts || [], typed: ui.typed || {}, layers: cl.layers, takenLayers, timing, language: language(), fps: cl.fps, trackStartSec: startSec, totalFrames: 0 })  // the video length is checked once every line is added (the timeline may grow to hold them): see addCues;
        for (const c of plan.cues) takenLayers.push(c.layerId);
        for (const c of plan.cues) cueRows.push({ planned: true, kind: c.kind, layerId: c.layerId, apply: c.apply, startFrame: c.startFrame, endFrame: c.endFrame, startSec: c.startSec, endSec: c.endSec, source: c.timingSource, provenance: c.provenance, alt: c.phrase });
        if (plan.skipped) warnings.push(plan.skipped);
        for (const r of plan.rejected) if (r.reason !== 'Not approved.') warnings.push(`${r.kind}: ${r.reason}`);
      } else if (seg.cue?.imageUrl) {
        const r = visualCues(timing?.words || [], cueTriggers([seg]), language(), timing?.source ?? null, audio.duration);
        if (r.cues[0]) cueRows.push({ imageUrl: swapped(seg),  alt: seg.cue.alt || seg.cue.phrase, kind: seg.cue.kind, startSec: startSec + r.cues[0].startSec, endSec: startSec + audio.duration, source: r.cues[0].source });
        else warnings.push(`“${seg.cue.phrase}” was not heard in the line, so its picture was not placed.`);
      }
      const label = String(personal ? seg.fallback : seg.text);
      await services.add?.({ url: audio.url, duration: fit?.lengthSec ?? audio.duration, tts, fit, startSec, name: `${seg.speaker ? `${seg.speaker}: ` : ''}${label.slice(0, 36)}${label.length > 36 ? '…' : ''}` });
      added.push({ startSec, duration: audio.duration });
      cursor = startSec + audio.duration + 0.15;
    }
    if (cueRows.length && services.cueLayers) {
      // the timeline may have grown to hold the lines: an open-ended cue lasts to the end of the video as it now is
      const cl = services.cueLayers();
      const fps = cl.fps > 0 ? cl.fps : 30;
      const endFrame = Math.max(cl.totalFrames || 0, ...added.map((a) => Math.ceil((a.startSec + a.duration) * fps)));
      for (const r of cueRows) if (r.planned && r.endFrame === undefined && endFrame > r.startFrame) { r.endFrame = endFrame; r.endSec = Number((endFrame / fps).toFixed(3)); }
    }
    if (cueRows.length) {
      if (services.addCues) { const r = await services.addCues(cueRows); if (r?.note) warnings.push(r.note); } else warnings.push('This editor cannot place pictures at spoken words.');
    }
    if ((ui.mode === 'replace') && ui.replaceOriginal !== 'keep') services.setOriginalVolume?.(0);
    version('Added to the timeline');
    services.afterAdd?.({ warnings });
    services.toast?.(`${added.length} line${added.length === 1 ? '' : 's'} added${warnings.length ? `. ${warnings.join(' ')}` : ''}`, warnings.length ? 'warning' : 'success');
    api.close();
  }
  function paintProgress() {
    const li = api.root().querySelector('.is-busy');
    if (li && ui.progress) li.textContent = `Voicing ${ui.progress.done + 1} of ${ui.progress.total}${ui.progress.name ? ` · ${ui.progress.name}` : ''}…`;
  }

  // ---- human narration ------------------------------------------------------------------------------------------------------------------

  async function setHuman(blob, name) {
    if (ui.human?.url) URL.revokeObjectURL(ui.human.url);
    const url = URL.createObjectURL(blob);
    const duration = await new Promise((res) => { const a = new Audio(); a.preload = 'metadata'; a.onloadedmetadata = () => res(Number.isFinite(a.duration) ? a.duration : 0); a.onerror = () => res(0); a.src = url; });
    ui.human = { blob, url, name, duration };
    ui.errors = duration ? [] : ['That file could not be read as audio.'];
    draw();
  }
  async function startRecording() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      const chunks = [];
      rec.ondataavailable = (e) => { if (e.data?.size) chunks.push(e.data); };
      rec.onstop = async () => { stream.getTracks().forEach((t) => t.stop()); ui.recording = null; await setHuman(new Blob(chunks, { type: rec.mimeType || 'audio/webm' }), 'Recorded narration'); };
      rec.start();
      ui.recording = rec;
      draw();
    } catch (err) { ui.errors = [`The microphone could not be used: ${err?.message || err}`]; draw(); }
  }
  async function addHuman() {
    const h = ui.human;
    if (!h) { api.setErrors(['Record or choose an audio file first.']); return; }
    ui.busy = true; ui.errors = []; ui.genController = new AbortController(); draw();
    try {
      const { signal } = ui.genController;
      // Noise reduction first, so the words are timed on (and the timeline plays) the same cleaned file that the export uses.
      let blob = h.blob; let src = h.url; let cleaned = false;
      if (ui.humanDenoise) {
        const { denoiseAudio } = await import('../../audio/noiseReduce.js');
        const out = await denoiseAudio(h.blob, { signal });
        blob = out.blob; src = URL.createObjectURL(out.blob); cleaned = true;
      }
      let script = String(ui.humanScript || '').trim();
      let words = null;
      if (!script) {
        const t = await transcribeAudioUrl(src, { language: language(), signal, confirmDownload: services.confirmTimingDownload }).catch(() => null);
        if (t?.text) { script = t.text; words = t.words; }
      }
      const timing = script ? await buildTtsTiming({ url: src, script, language: language(), confirmDownload: services.confirmTimingDownload }) : null;
      const url = await services.persistAudio(blob, cleaned ? `${h.name} (cleaned)` : h.name);
      const tts = { provider: 'human', voice: 'recorded', speed: 1, text: script, fallback: '', personalized: false, human: true, mode: 'human', ...(cleaned ? { denoised: true } : {}), ...(timing ? { timing } : {}), ...(words && !timing ? { timing: { source: 'transcribed', verified: true, confidence: 0.8, words, captions: [] } } : {}) };
      services.add?.({ url, duration: h.duration || 3, tts, name: `${h.name}${script ? `: ${script.slice(0, 30)}` : ''}` });
      services.toast?.(timing ? 'Narration added, with word timing for captions.' : 'Narration added. It was not timed, so captions need the words typed in.', timing ? 'success' : 'warning');
      api.close();
    } catch (err) {
      ui.errors = [err?.name === 'AbortError' ? 'Stopped. Nothing was added.' : (err?.message || 'Could not add the narration')];
    } finally { ui.busy = false; if (!api.isClosed()) draw(); }
  }

  async function transcribe() {
    const src = services.transcribeSource?.();
    if (!src?.url) { ui.errors = [src?.reason || 'There is no video with sound to transcribe.']; draw(); return; }
    ui.transcribing = true; ui.errors = []; ui.trCtl = new AbortController(); draw();
    try {
      const t = await transcribeAudioUrl(src.url, { language: language(), signal: ui.trCtl.signal, confirmDownload: services.confirmTimingDownload });
      if (!t) { ui.errors = ['Not transcribed: the speech recognizer was not downloaded.']; return; }
      if (!t.words.length) { ui.errors = ['No speech was heard in this video.']; return; }
      version('Before transcript');
      const sentences = splitSentences(t.text);
      // each sentence starts where its first word was heard; the slot ends where the next one starts
      let w = 0;
      const segs = sentences.map((s) => {
        const n = s.text.split(/\s+/).filter(Boolean).length;
        const first = t.words[w]; const last = t.words[Math.min(t.words.length - 1, w + n - 1)];
        w += n;
        return makeSegment({ text: s.text, origin: 'edited', startSec: first?.startSec ?? 0, endSec: last?.endSec ?? 0, place: 'at', basis: 'Transcribed from the video’s sound. Check the words.' });
      });
      segs.forEach((s, i) => { if (segs[i + 1]) s.endSec = Math.max(s.endSec, segs[i + 1].startSec); });
      ui.segs = segs;
      version('Transcript');
    } catch (err) { ui.errors = [err?.name === 'AbortError' ? 'Transcription cancelled.' : (err?.message || 'Could not transcribe')]; } finally { ui.transcribing = false; draw(); }
  }

  // ---- events ------------------------------------------------------------------------------------------------------------------------------

  const seg = (id) => ui.segs.find((s) => s.id === id);

  function updateSug(box, text, caret, owner) {
    const s = tokenSuggestions(text, caret, services.tokens);
    ui.sug = s ? { ...s, owner } : null;
    if (!box) return;
    if (!s) { box.hidden = true; box.innerHTML = ''; return; }
    box.hidden = false;
    box.innerHTML = s.matches.map(([k, l]) => `<button type="button" role="menuitem" data-sug-pick="${esc(k)}" data-sug-owner="${esc(owner)}">${esc(l)} <code>{{${esc(k)}}}</code></button>`).join('');
  }

  /** Re-reads what will be spoken and shown after typing, without redrawing the window (the cursor stays where it is). */
  function refreshSoon() {
    globalThis.queueMicrotask(() => {
      const ul = api.root().querySelector('.speech-tools__resolved');
      if (ul) ul.innerHTML = resolvedRowsHtml();
    });
  }

  function onInput(e) {
    const t = e.target;
    if (writeUi.onInput(t)) return true;
    const id = t.dataset?.segText;
    if (id) {
      const s = seg(id); if (!s) return true;
      s.text = t.value; if (s.origin === 'generated') { s.origin = 'edited'; s.approved = false; }
      const personal = hasToken(s.text); const limit = personal ? limits().personalLimit : limits().limit;
      const c = api.root().querySelector(`[data-seg-count="${id}"]`); if (c) { c.textContent = `${s.text.length}/${limit}`; c.classList.toggle('is-over', s.text.length > limit); }
      const hadFb = !!api.root().querySelector(`[data-seg-fallback="${id}"]`);
      if (hadFb !== personal) { ui.caretSeg = { id, pos: t.selectionStart }; draw(); const ta = api.root().querySelector(`[data-seg-text="${id}"]`); ta?.focus(); ta?.setSelectionRange(ui.caretSeg.pos, ui.caretSeg.pos); return true; }
      updateSug(api.root().querySelector(`[data-sug="${id}"]`), s.text, t.selectionStart, id);
      refreshSoon();
      return true;
    }
    if (t.dataset?.segFallback) { const s = seg(t.dataset.segFallback); if (s) s.fallback = t.value; refreshSoon(); return true; }
    if (t.dataset?.segSpeaker) { const s = seg(t.dataset.segSpeaker); if (s) s.speaker = t.value; return true; }
    if (t.dataset?.k === 'text') { updateSug(api.root().querySelector('[data-sug="main"]'), t.value, t.selectionStart, 'main'); refreshSoon(); return false; }
    if (t.dataset?.k === 'fallback') { refreshSoon(); return false; }
    if (t.dataset?.k === 'pron') { ui.pron = t.value; refreshSoon(); return true; }
    if (t.dataset?.k === 'humanScript') { ui.humanScript = t.value; return true; }
    if (t.dataset?.k === 'hybridVolume') { ui.hybridVolume = Number(t.value); const o = api.root().querySelector('[data-out="hybrid"]'); if (o) o.textContent = `${Math.round(ui.hybridVolume * 100)}%`; return true; }
    return false;
  }

  function onChange(e) {
    const t = e.target;
    if (writeUi.onChange(t)) return true;
    if (t.dataset?.segApprove) { const s = seg(t.dataset.segApprove); if (s) { s.approved = t.checked; draw(); } return true; }
    if (t.dataset?.replacePicture) { if (t.value) ui.replacePicture[t.dataset.replacePicture] = t.value; else delete ui.replacePicture[t.dataset.replacePicture]; draw(); return true; }
    if (t.dataset?.fact) { if (t.checked) ui.approvedFacts.add(t.dataset.fact); else ui.approvedFacts.delete(t.dataset.fact); rebuildWebsite(); draw(); return true; }
    if (t.dataset?.speakerVoice) { ui.speakerVoices[t.dataset.speakerVoice] = t.value; return true; }
    if (t.dataset?.analyzeOcr !== undefined) { ui.analyzeOcr = t.checked; return true; }
    if (t.dataset?.segLang !== undefined) {
      const sg = seg(t.dataset.segLang);
      if (sg) {
        sg.language = t.value || undefined;
        // the line's own voice must speak its language; if it does not, the first voice that does is shown (the person sees it change)
        const L = sg.language || d.language;
        const cur = sg.voiceKey && listVoices().find((v) => v.key === sg.voiceKey);
        if (sg.language && (!cur || !cur.languages.includes(L))) {
          const pick = listVoices().find((v) => v.languages.includes(L) && (isFreeProvider(v.provider)) && v.provider === (cur?.provider || d.provider)) || listVoices().find((v) => v.languages.includes(L) && isFreeProvider(v.provider));
          sg.voiceKey = pick ? pick.key : undefined;
          ui.note = pick ? `Line voice set to ${pick.name} (${providerLabel(pick.provider)}) because it speaks ${languageName(L)}.` : `No free voice speaks ${languageName(L)}.`;
        }
      }
      draw(); return true;
    }
    if (t.dataset?.segVoice !== undefined) { const sg = seg(t.dataset.segVoice); if (sg) { sg.voiceKey = t.value || undefined; if (t.value) { const v = listVoices().find((x) => x.key === t.value); if (v && !(sg.language || d.language) ) sg.language = v.languages[0]; if (v && !v.languages.includes(sg.language || d.language)) sg.language = v.languages[0]; } } draw(); return true; }
    if (t.dataset?.k === 'replaceOriginal') { ui.replaceOriginal = t.value; return true; }
    if (t.dataset?.k === 'humanDenoise') { ui.humanDenoise = !!t.checked; return true; }
    if (t.dataset?.k === 'verA') { ui.compare.a = t.value; draw(); return true; }
    if (t.dataset?.k === 'verB') { ui.compare.b = t.value; draw(); return true; }
    if (t.dataset?.humanFile !== undefined && t.files?.[0]) { setHuman(t.files[0], t.files[0].name.replace(/\.[^.]+$/, '') || 'Uploaded narration'); return true; }
    if (t.dataset?.segSpeaker) { draw(); return true; }
    return false;
  }

  /** @returns {boolean} true when the click was for the mode controller */
  function onClick(e) {
    const t = e.target;
    const m = t.closest('[data-mode]')?.dataset.mode;
    if (m) { enter(m); return true; }
    const pick = t.closest('[data-sug-pick]');
    if (pick) {
      const owner = pick.dataset.sugOwner; const s = ui.sug;
      if (!s) return true;
      const text = owner === 'main' ? d.text : seg(owner)?.text ?? '';
      const r = applyTokenSuggestion(text, s.range, pick.dataset.sugPick);
      if (owner === 'main') { d.text = r.text; ui.caret = r.caret; } else { const sg = seg(owner); sg.text = r.text; if (sg.origin === 'generated') sg.origin = 'edited'; }
      ui.sug = null; draw();
      const ta = owner === 'main' ? api.root().querySelector('[data-k="text"]') : api.root().querySelector(`[data-seg-text="${owner}"]`);
      if (ta) { ta.focus(); ta.setSelectionRange(r.caret, r.caret); }
      return true;
    }
    const act = t.closest('[data-act]')?.dataset.act;
    const id = t.closest('[data-act]')?.dataset.id;
    if (writeUi.onClick(act, id)) return true;
    switch (act) {
      case 'seg-regen': { const s = seg(id); if (s) { version('Before writing again'); ui.segs = ui.segs.map((x) => (x.id === id ? regenerateSegment(x) : x)); version('Written again'); draw(); } return true; }
      case 'seg-regen-all': version('Before writing again'); ui.segs = regenerateUnapproved(ui.segs); version('Written again'); draw(); return true;
      case 'seg-approve-all': ui.segs.forEach((s) => { if (s.origin === 'generated' || s.text) s.approved = true; }); draw(); return true;
      case 'seg-remove': ui.segs = ui.segs.filter((s) => s.id !== id); draw(); return true;
      case 'seg-add': ui.segs.push(makeSegment({ speaker: ui.segs.at(-1)?.speaker || 'Speaker 1' })); draw(); return true;
      case 'site-shot': siteShot(); return true;
      case 'match-picture': matchPicture(id); return true;
      case 'use-picture': pickPicture(id, t.closest('[data-pick]')?.dataset.pick); return true;
      case 'footage': recommendFootage(id); return true;
      case 'hear-name': hearName(t.closest('[data-name-token]')?.dataset.nameToken); return true;
      case 'llm-write': llmWrite(); return true;
      case 'llm-stop': ui.llm?.ctl?.abort(); return true;
      case 'reload-scenes': loadScenes(); draw(); return true;
      case 'analyze-scenes': analyzeScenes(); return true;
      case 'analyze-stop': ui.analyze?.ctl?.abort(); return true;
      case 'transcribe': transcribe(); return true;
      case 'stop-transcribe': ui.trCtl?.abort(); return true;
      case 'rec-start': startRecording(); return true;
      case 'rec-stop': ui.recording?.stop(); return true;
      case 'pron-save': globalPron = ui.pron; try { storage?.setItem(PRON_KEY, globalPron); } catch { /* blocked */ } ui.toolsOpen = true; draw(); return true;
      case 'pron-clear': globalPron = ''; try { storage?.removeItem?.(PRON_KEY); } catch { /* blocked */ } ui.toolsOpen = true; draw(); return true;
      case 'ver-save': version('Saved by you'); ui.toolsOpen = true; draw(); return true;
      case 'ver-restore': {
        const v = versionById(ui.history, ui.compare.a || ui.history.versions.at(-2)?.id);
        if (v) { version('Before restore'); const s = v.snapshot; ui.mode = s.mode; d.text = s.text; d.fallback = s.fallback; ui.segs = s.segs.map((x) => ({ ...x })); version(`Restored ${v.id}`); ui.toolsOpen = true; draw(); }
        return true;
      }
      default: return false;
    }
  }

  const bindTools = () => { const el = api.root().querySelector('[data-tools]'); if (el) el.addEventListener('toggle', () => { ui.toolsOpen = el.open; }); };

  return {
    modes, mode, isText, modeBarHtml, panelHtml, textExtraHtml, toolsHtml, showsTextBox, showsVoiceSettings,
    onInput, onChange, onClick, run, addHuman, validate: validateLines, speakable, bindTools, lines, spokenFor, version, enter,
    /** the personalized lines (text modes: the Text box; other modes: each segment) */
    personalLines: () => lines().filter((l) => hasToken(l.text)),
    afterTextAdd: () => { if (ui.mode === 'hybrid') services.setOriginalVolume?.(ui.hybridVolume); },
    runWithContacts: async (contacts) => { ui.contactsForRun = contacts; ui.view = 'form'; await run('add'); },
    newSegmentId,
  };
}
