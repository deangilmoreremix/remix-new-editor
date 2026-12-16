// src/components/outreach/ThumbnailDesigner.js
//
// The thumbnail designer (Sendspark's thumbnail tool, in SmartVideo's style): a full-screen page opened from the
// video editor's toolbar and from Generate & share. On the left the live picture for one prospect (the GIF plays
// its 3 seconds in a loop); on the right Sendspark's three tabs: Thumbnail (the words with their name, company and
// job title, the fallbacks, and the logo: each prospect's, one you search or upload, or none), Edit Preview (animated
// GIF or still, the moment from your video, what is behind your camera bubble) and Edit Styles (text and banner
// colours, the play button, the duration badge). Settings are saved on the dynamic video (draft.email.thumb / thumbText);
// "Make thumbnails" renders every prospect's picture (src/lib/outreach/thumbnail.js).
import * as T from '../../lib/outreach/thumbnail.js';
import { LAYOUTS, NEED_LABEL } from '../../lib/outreach/thumbnailLayouts.js';
import { newItem, updateItem, overlayMissing, IMAGE_SOURCES, IMAGE_SOURCE_LABEL, OVERLAY_MAX } from '../../lib/outreach/thumbnailOverlay.js';
import { rankFrames, sampleTimes } from '../../lib/outreach/thumbnailPick.js';
import { PERF_PRESETS, chosenPreset } from '../../lib/outreach/perfPresets.js';
import { trapFocus } from '../../lib/outreach/focusTrap.js';

const el = (tag, cls = '', txt) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (txt !== undefined) n.textContent = txt;
  return n;
};
// Outlined, never filled: chosen options get the light lime tint, the main action a lime left edge.
const PILL = (on) => `rounded-[10px] border px-3 py-1.5 text-xs font-bold transition-colors ${on ? 'border-primary/45 bg-primary/[0.08] text-white' : 'border-white/10 text-white/70 hover:border-white/20 hover:text-white'}`;
const MAIN = 'rounded-[10px] border border-white/[0.14] border-l-2 border-l-primary bg-transparent px-4 py-2 text-sm font-bold text-white hover:bg-white/[0.05] disabled:cursor-not-allowed disabled:opacity-40';
const PLAIN = 'rounded-[10px] border border-white/10 bg-transparent px-4 py-2 text-sm font-bold text-white/80 hover:border-white/20 hover:text-white disabled:opacity-40';
const SAMPLE = Object.freeze({ id: 'sample', firstName: 'Mike', lastName: 'Ross', company: 'Acme', jobTitle: 'Head of Sales', website: '' });
const VARS = [['First name', '{{firstname}}'], ['Company', '{{company}}'], ['Job title', '{{jobtitle}}']];

/**
 * openThumbnailDesigner({ draft, save(), websiteFor(contact), logoFor(contact), upload(file) -> url,
 *   pictureFor(contact) (their business picture you chose), linkFor(contact) (their own link, for the QR),
 *   onMake() | null, makeLabel, onClose() }) -> { close }
 */
export function openThumbnailDesigner({ draft, save = () => {}, websiteFor = () => '', logoFor = () => '', pictureFor = () => '', linkFor = () => '', findLogo = null, upload = null, onMake = null, makeLabel = 'Make thumbnails', onClose = () => {} } = {}) {
  const t = () => draft.email?.thumb || {};
  const setThumb = (patch) => { draft.email = { ...draft.email, thumb: { ...t(), ...patch } }; save(); };
  const contacts = (draft.contacts || []).length ? draft.contacts : [SAMPLE];
  let who = contacts[0];

  const overlay = el('div', 'fixed inset-0 z-[1000] flex justify-center overflow-y-auto bg-black/70 p-3 text-white sm:p-4');
  const modal = el('div', 'my-auto flex w-full max-w-[480px] flex-col rounded-3xl border border-white/10 bg-[#0b0c10] p-4 shadow-2xl sm:p-6');
  overlay.setAttribute('data-thumb-designer', '');
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-label', 'Edit Thumbnail');
  const head = el('div', 'relative mb-4 flex items-center justify-center');
  const closeX = el('button', 'absolute right-0 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full text-xl leading-none text-white/60 hover:bg-white/10 hover:text-white', '×');
  closeX.type = 'button'; closeX.setAttribute('aria-label', 'Close'); closeX.setAttribute('data-thumb-close', '');
  head.append(el('h2', 'text-base font-extrabold', 'Edit Thumbnail'), closeX);
  const done = el('button', 'rounded-full bg-primary px-5 py-2 text-sm font-bold text-black hover:brightness-110', 'Done');
  done.type = 'button';
  done.setAttribute('data-thumb-done', '');
  let make = null;
  if (onMake) {
    make = el('button', `${MAIN} rounded-full`, makeLabel);
    make.type = 'button';
    make.setAttribute('data-thumb-make', '');
  }

  const body = el('div', 'flex min-w-0 flex-col gap-5');
  // ---- The live picture, with the logo's remove badge on its corner.
  const stage = el('div', 'relative');
  const canvas = el('canvas', 'block w-full rounded-2xl border border-white/10 bg-black');
  canvas.width = T.THUMB_W; canvas.height = T.THUMB_H;
  canvas.setAttribute('data-thumb-canvas', '');
  const removeLogo = el('button', 'absolute right-[2%] top-[3%] flex h-5 w-5 items-center justify-center rounded-full bg-black text-[11px] font-bold leading-none text-white ring-1 ring-white/60 hover:bg-neutral-800', '×');
  removeLogo.type = 'button'; removeLogo.hidden = true;
  removeLogo.setAttribute('aria-label', 'Remove the logo'); removeLogo.setAttribute('data-thumb-logo-remove', '');
  removeLogo.addEventListener('click', () => { setThumb({ logoMode: 'none' }); paintControls(); loadImages(); });
  stage.append(canvas, removeLogo);
  const note = el('p', 'text-[11px] text-white/45', contacts[0] === SAMPLE ? 'This preview uses a sample prospect (Mike at Acme). Add your prospects to see theirs.' : 'GIFs play 3 seconds of your video in a loop. Most email apps show them; Outlook on Windows shows the first frame.');

  const section = (label, ...kids) => { const s = el('div', 'flex flex-col gap-2'); s.appendChild(el('div', 'text-xs font-bold uppercase tracking-wider text-white/50', label)); s.append(...kids); return s; };
  const row = () => el('div', 'flex flex-wrap items-center gap-2');
  const LINE = 'w-full border-0 border-b border-white/25 bg-transparent px-0 py-2 text-sm text-white outline-none placeholder:text-white/35 focus:border-primary';
  const field = (label, ...kids) => { const f = el('div', 'flex flex-col'); f.appendChild(el('span', 'text-[11px] text-white/50', label)); f.append(...kids); return f; };

  const typeRow = row();
  const types = [['gif', 'Animated GIF'], ['static', 'Still image']].map(([type, label]) => {
    const b = el('button', '', label); b.type = 'button'; b.setAttribute('data-thumb-type', type);
    b.addEventListener('click', () => { setThumb({ type }); paintControls(); seekPreview(); });
    typeRow.appendChild(b); return [type, b];
  });

  // Select preview: the scrubber under the picture.
  const start = el('input', 'min-w-0 flex-1 accent-[#d9ff00]');
  start.type = 'range'; start.min = '0'; start.step = '0.1';
  start.setAttribute('aria-label', 'Select preview: the moment from your video');
  start.setAttribute('data-thumb-start', '');
  const startLabel = el('span', 'w-12 text-right text-xs tabular-nums text-white/60');
  const applyStart = () => { setThumb({ start: Number(start.value) }); startLabel.textContent = `${Number(start.value).toFixed(1)}s`; seekPreview(); };
  start.addEventListener('input', applyStart);
  const startRow = el('div', 'flex items-center gap-3'); startRow.append(start, startLabel);
  // Suggest best moments: samples 8 frames in the browser (no network), ranks them by sharpness, lighting and contrast.
  const suggest = el('button', `${PLAIN} rounded-full !px-3 !py-1 !text-xs`, 'Suggest best moments');
  suggest.type = 'button'; suggest.setAttribute('data-thumb-suggest', '');
  const cancelSuggest = el('button', 'text-xs font-semibold text-white/70 hover:text-white hover:underline', 'Cancel');
  cancelSuggest.type = 'button'; cancelSuggest.hidden = true; cancelSuggest.setAttribute('data-thumb-suggest-cancel', '');
  const suggestStatus = el('span', 'text-[11px] text-white/60'); suggestStatus.setAttribute('data-thumb-suggest-status', '');
  suggestStatus.setAttribute('role', 'status');
  const suggestHead = el('div', 'flex flex-wrap items-center gap-2'); suggestHead.append(suggest, suggestStatus, cancelSuggest);
  const suggestList = el('div', 'flex flex-wrap gap-2'); suggestList.setAttribute('data-thumb-suggestions', '');
  const suggestNote = el('p', 'text-[11px] text-white/45', 'Ranked by sharpness, lighting and contrast.'); suggestNote.hidden = true;
  const scrub = el('div', 'flex flex-col gap-1');
  scrub.append(el('span', 'text-[11px] text-white/50', 'Select preview'), startRow, suggestHead, suggestList, suggestNote);
  const mss = (sec) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;
  let suggestRun = null; // { aborted } while a run is going
  let suggestedFor = null; // the latest selectable start these suggestions were made for
  const pickMoment = (time) => {
    start.value = String(Math.max(0, Math.min(Number(start.max), Math.round(time * 10) / 10)));
    applyStart();
  };
  const runSuggest = async () => {
    if (suggestRun || !draft.video?.url) { if (!draft.video?.url) suggestStatus.textContent = 'Add your video first.'; return; }
    const run = { aborted: false }; suggestRun = run;
    suggest.disabled = true; cancelSuggest.hidden = false; suggestList.replaceChildren(); suggestNote.hidden = true;
    // Only moments the scrubber can really select (a GIF needs room after its start), so a suggestion and the saved start match.
    const latest = Number(start.max);
    suggestedFor = Number.isFinite(latest) ? latest : null;
    const frames = [];
    let times = [];
    try {
      times = [...new Set(sampleTimes(draft.video.duration || video?.duration || 0, PERF_PRESETS[chosenPreset()].suggestFrames).map((t) => (Number.isFinite(latest) ? Math.floor(Math.min(t, latest) * 10 + 1e-9) / 10 : t)))];
      for (let i = 0; i < times.length; i += 1) {
        if (run.aborted) break;
        suggestStatus.textContent = `Looking at frame ${i + 1} of ${times.length}…`;
        const [c] = await T.grabFrames(draft.video.url, [times[i]], { width: 160, height: 90 });
        if (run.aborted) break;
        const image = c.getContext('2d').getImageData(0, 0, 160, 90); // throws when the canvas is tainted (no CORS)
        frames.push({ time: times[i], image });
      }
      if (run.aborted) { suggestStatus.textContent = 'Stopped.'; }
      else {
        suggestStatus.textContent = '';
        rankFrames(frames).slice(0, 3).forEach((r) => {
          const chip = el('button', `${PILL(false)} flex flex-col items-start gap-1 !p-1.5`);
          chip.type = 'button'; chip.setAttribute('data-thumb-suggestion', String(r.time));
          const pic = el('canvas', 'h-[45px] w-20 rounded bg-black'); pic.width = 160; pic.height = 90;
          const f = frames.find((x) => x.time === r.time);
          try { pic.getContext('2d')?.putImageData(f.image, 0, 0); } catch { /* no canvas here */ }
          chip.append(pic, el('span', 'text-xs font-bold text-white', mss(r.time)), el('span', 'text-[10px] font-normal text-white/60', r.reasons.join(', ')));
          chip.addEventListener('click', () => pickMoment(r.time));
          suggestList.appendChild(chip);
        });
        suggestNote.hidden = !suggestList.childElementCount;
      }
    } catch (err) {
      suggestStatus.textContent = run.aborted ? 'Stopped.' : 'This video cannot be analysed here. Pick a moment with the scrubber.';
    } finally {
      // Always release the button, whatever failed, so Suggest can be tried again.
      suggest.disabled = false; cancelSuggest.hidden = true; suggestRun = null;
    }
  };
  suggest.addEventListener('click', runSuggest);
  cancelSuggest.addEventListener('click', () => { if (suggestRun) suggestRun.aborted = true; });

  const bgRow = row();
  const bgs = [['auto', 'As in the video'], ['video', 'Just my video'], ['image', 'An image']].map(([bg, label]) => {
    const b = el('button', '', label); b.type = 'button'; b.setAttribute('data-thumb-bg', bg);
    b.addEventListener('click', () => { if (bg === 'image' && !t().image) { file.click(); return; } setThumb({ background: bg }); paintControls(); loadImages(); });
    bgRow.appendChild(b); return [bg, b];
  });
  const file = el('input'); file.type = 'file'; file.accept = 'image/*'; file.hidden = true;
  file.setAttribute('data-thumb-image-file', '');
  const imageNote = el('p', 'text-[11px] text-white/45');
  file.addEventListener('change', async () => {
    const f = file.files?.[0]; file.value = '';
    if (!f || !upload) return;
    imageNote.textContent = 'Uploading your image…';
    try { const url = await upload(f); setThumb({ background: 'image', image: url }); imageNote.textContent = ''; paintControls(); loadImages(); }
    catch (err) { imageNote.textContent = err?.message || 'The image could not be uploaded.'; }
  });
  const changeImg = el('button', 'self-start text-xs font-semibold text-primary hover:underline', 'Choose another image');
  changeImg.type = 'button'; changeImg.addEventListener('click', () => file.click());
  const bgHelp = el('p', 'text-[11px] text-white/45');

  // Show Timestamp: an on/off switch on the duration badge.
  const durOn = el('input', 'peer sr-only'); durOn.type = 'checkbox'; durOn.setAttribute('data-thumb-duration', '');
  const durLbl = el('label', 'flex cursor-pointer items-center justify-between gap-3 text-sm');
  const track = el('span', 'relative h-6 w-11 rounded-full bg-white/20 transition-colors after:absolute after:left-0.5 after:top-0.5 after:h-5 after:w-5 after:rounded-full after:bg-white after:transition-transform peer-checked:bg-primary peer-checked:after:translate-x-5 peer-checked:after:bg-black peer-focus-visible:ring-2 peer-focus-visible:ring-primary/60');
  const trackBox = el('span', 'flex items-center'); trackBox.append(durOn, track);
  durLbl.append(el('span', '', 'Show Timestamp'), trackBox);
  const durColor = el('input', 'h-7 w-10 rounded border border-white/10 bg-transparent'); durColor.type = 'color'; durColor.setAttribute('aria-label', 'Duration badge colour');
  const durOpacity = el('input', 'w-24 accent-[#d9ff00]'); durOpacity.type = 'range'; durOpacity.min = '0.2'; durOpacity.max = '1'; durOpacity.step = '0.05';
  durOpacity.setAttribute('aria-label', 'Duration badge opacity');
  const syncDur = () => { setThumb({ duration: { show: durOn.checked, color: durColor.value, opacity: Number(durOpacity.value) } }); draw(); };
  [durColor, durOpacity].forEach((i) => i.addEventListener('input', syncDur));
  durOn.addEventListener('change', syncDur);
  const durRow = row(); durRow.append(durColor, el('span', 'text-xs text-white/50', 'Opacity'), durOpacity);

  // Caption: the words, with variables and fallbacks.
  const text = el('input', LINE);
  text.value = draft.email?.thumbText ?? 'Hi {{firstname}}, this is for you';
  text.placeholder = 'Hi {{firstname}}, this is for you';
  text.maxLength = 80;
  text.setAttribute('aria-label', 'Caption: the words on the picture');
  text.setAttribute('data-thumb-text', '');
  text.addEventListener('input', () => { draft.email = { ...draft.email, thumbText: text.value }; save(); draw(); });
  const chips = row();
  VARS.forEach(([label, token]) => {
    const c = el('button', 'rounded-full border border-primary/40 bg-primary/10 px-2 py-0.5 text-[11px] font-bold text-primary hover:bg-primary/20', label);
    c.type = 'button';
    c.addEventListener('click', () => {
      const at = text.selectionStart ?? text.value.length;
      text.value = `${text.value.slice(0, at)}${token}${text.value.slice(text.selectionEnd ?? at)}`.slice(0, 80);
      text.dispatchEvent(new Event('input')); text.focus();
    });
    chips.appendChild(c);
  });

  const playOn = el('input'); playOn.type = 'checkbox'; playOn.setAttribute('data-thumb-play', '');
  const playStyle = el('select', 'rounded-lg border border-white/10 bg-white/[0.04] px-2 py-1 text-xs text-white');
  playStyle.setAttribute('aria-label', 'Play button style');
  [['solid', 'Solid'], ['outline', 'Outline'], ['glass', 'Glass']].forEach(([v, l]) => { const o = el('option', 'bg-neutral-900', l); o.value = v; playStyle.appendChild(o); });
  const playColor = el('input', 'h-7 w-10 rounded border border-white/10 bg-transparent'); playColor.type = 'color'; playColor.setAttribute('aria-label', 'Play button colour');
  const playOpacity = el('input', 'w-24 accent-[#d9ff00]'); playOpacity.type = 'range'; playOpacity.min = '0.2'; playOpacity.max = '1'; playOpacity.step = '0.05';
  playOpacity.setAttribute('aria-label', 'Play button opacity');
  const syncPlay = () => { setThumb({ play: { show: playOn.checked, style: playStyle.value, color: playColor.value, opacity: Number(playOpacity.value) } }); draw(); };
  [playStyle, playColor, playOpacity].forEach((i) => i.addEventListener('input', syncPlay));
  playOn.addEventListener('change', syncPlay);
  const playLbl = el('label', 'flex items-center gap-1.5 text-xs'); playLbl.append(playOn, el('span', '', 'Show'));
  const playRow = row(); playRow.append(playLbl, playStyle, playColor, el('span', 'text-xs text-white/50', 'Opacity'), playOpacity);

  // Fallbacks: what the words say when a prospect has no first name, company or job title.
  const fallbacks = el('div', 'grid gap-2 sm:grid-cols-3');
  [['firstname', 'First name', 'there'], ['company', 'Company', 'your company'], ['jobtitle', 'Job title', 'your team']].forEach(([key, label, ph]) => {
    const w = el('label', 'flex flex-col gap-1 text-[11px] text-white/50');
    const i = el('input', 'border-0 border-b border-white/25 bg-transparent px-0 py-1.5 text-xs text-white outline-none focus:border-primary');
    i.value = draft.fallbacks?.[key] ?? ''; i.placeholder = ph; i.maxLength = 40;
    i.setAttribute('data-thumb-fallback', key);
    i.addEventListener('input', () => { draft.fallbacks = { ...(draft.fallbacks || {}), [key]: i.value }; save(); draw(); });
    w.append(el('span', '', `If no ${label.toLowerCase()}`), i);
    fallbacks.appendChild(w);
  });

  // Logo: search a company, upload one, or pick each prospect's / one / none.
  const logoRow = row();
  const oneBox = el('div', 'flex flex-col gap-2');
  oneBox.setAttribute('data-thumb-one-logo', '');
  const paintLogo = (mode) => logos.forEach(([m, b]) => { b.className = PILL(m === mode); b.setAttribute('aria-pressed', String(m === mode)); });
  const logos = [['prospect', 'Each prospect’s logo'], ['one', 'One logo'], ['none', 'No logo']].map(([mode, label]) => {
    const b = el('button', '', label); b.type = 'button'; b.setAttribute('data-thumb-logo-mode', mode);
    b.addEventListener('click', () => {
      if (mode === 'one' && !t().logoUrl) { oneBox.hidden = false; paintLogo(mode); return; }
      setThumb({ logoMode: mode }); paintControls(); loadImages();
    });
    logoRow.appendChild(b); return [mode, b];
  });
  const domain = el('input', 'min-w-0 flex-1 border-0 border-b border-white/25 bg-transparent px-0 py-2 text-sm text-white outline-none placeholder:text-white/35 focus:border-primary');
  domain.placeholder = 'Search a company, e.g. acme.com'; domain.setAttribute('aria-label', 'Logo Search');
  domain.setAttribute('data-thumb-logo-domain', '');
  const find = el('button', 'rounded-full border border-white/15 bg-transparent px-3 py-1 text-xs font-bold text-white/80 hover:border-white/30 hover:text-white disabled:opacity-40', 'Find logo');
  find.type = 'button'; find.setAttribute('data-thumb-logo-find', '');
  const findRow = el('div', 'flex items-end gap-2'); findRow.append(domain, find);
  const logoFile = el('input'); logoFile.type = 'file'; logoFile.accept = 'image/*'; logoFile.hidden = true;
  logoFile.setAttribute('data-thumb-logo-file', '');
  const uploadLogo = el('button', 'self-start text-xs font-semibold text-primary hover:underline', 'Upload a logo');
  uploadLogo.type = 'button'; uploadLogo.addEventListener('click', () => logoFile.click());
  const logoNote = el('p', 'text-[11px] text-white/50');
  logoNote.setAttribute('data-thumb-logo-note', '');
  // The result row: the logo in use, its name and domain; click to use it again.
  let foundDomain = '';
  const result = el('button', 'flex w-full items-center gap-3 rounded-xl border border-white/10 px-3 py-2 text-left hover:border-primary/40 hover:bg-white/[0.04]');
  result.type = 'button'; result.hidden = true; result.setAttribute('data-thumb-logo-result', '');
  const resultImg = el('img', 'h-7 w-7 rounded bg-white object-contain p-0.5'); resultImg.alt = '';
  const resultName = el('span', 'text-sm font-semibold');
  const resultDomain = el('span', 'ml-auto truncate text-xs text-white/50');
  result.append(resultImg, resultName, resultDomain);
  result.addEventListener('click', () => { if (t().logoUrl) useLogo(t().logoUrl); });
  oneBox.append(result, el('p', 'text-[11px] text-white/45', 'This one logo goes on every prospect’s thumbnail. Search above or upload your own.'));
  const prettyName = (d) => { const h = d.replace(/^https?:\/\//i, '').replace(/^www\./i, '').split('/')[0]; const n = h.split('.')[0] || h; return n.charAt(0).toUpperCase() + n.slice(1); };
  const useLogo = (url) => { setThumb({ logoMode: 'one', logoUrl: url }); logoNote.textContent = 'This logo goes on every prospect’s thumbnail.'; paintControls(); loadImages(); };
  let searching = false; // one lookup at a time, for the Find button and the Enter key
  const searchLogo = async () => {
    if (searching) return;
    const d = domain.value.trim();
    if (!d) { domain.focus(); return; }
    if (!findLogo) { logoNote.textContent = 'Search is not available here. Upload a logo instead.'; return; }
    searching = true; find.disabled = true; logoNote.textContent = 'Looking for the logo on that website…';
    try { const url = await findLogo(d); if (url) { foundDomain = d.replace(/^https?:\/\//i, '').replace(/^www\./i, '').split('/')[0]; useLogo(url); } else logoNote.textContent = 'No logo found on that website. Upload one instead.'; }
    catch (err) { logoNote.textContent = err?.message || 'The website could not be checked. Upload a logo instead.'; }
    searching = false; find.disabled = false;
  };
  find.addEventListener('click', searchLogo);
  domain.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); searchLogo(); } });
  logoFile.addEventListener('change', async () => {
    const f = logoFile.files?.[0]; logoFile.value = '';
    if (!f || !upload) return;
    logoNote.textContent = 'Uploading your logo…';
    try { foundDomain = ''; useLogo(await upload(f)); } catch (err) { logoNote.textContent = err?.message || 'The logo could not be uploaded.'; }
  });

  // Edit Styles: colours.
  const colour = (label, key) => {
    const w = el('label', 'flex items-center gap-2 text-xs text-white/75');
    const i = el('input', 'h-7 w-10 rounded border border-white/10 bg-transparent'); i.type = 'color';
    i.setAttribute('data-thumb-color', key);
    i.addEventListener('input', () => { setThumb({ [key]: i.value }); draw(); });
    w.append(i, el('span', '', label));
    return { w, i };
  };
  const textColor = colour('Text colour', 'textColor');
  const bannerColor = colour('Banner colour', 'bannerColor');
  const colourRow = row(); colourRow.append(textColor.w, bannerColor.w);

  // Layouts: 30 designs for the picture. A layout is drawn only when the prospect has what it needs (their website picture, a picture of their business, the words you typed, their QR);
  // otherwise that prospect gets the classic design, and this tab says why.
  const layoutStatus = el('p', 'text-xs text-white/70');
  layoutStatus.setAttribute('data-thumb-layout-status', ''); layoutStatus.setAttribute('role', 'status');
  const layoutBtns = [];
  // Who a pick applies to: everyone (the campaign's layout) or only the prospect shown under "Preview for".
  let layoutScope = 'all';
  const effectiveLayout = (s) => T.layoutFor(s, draft.email, who.id);
  const layoutPick = (id) => {
    // A template look is drawn first, so choosing a layout turns the template look off (one design at a time).
    if (id && T.thumbSettings(t()).template) { setThumb({ template: '' }); lookSel.value = ''; lockStyles(); }
    if (layoutScope === 'one') draft.email = { ...draft.email, thumbLayouts: { ...(draft.email?.thumbLayouts || {}), [who.id]: id || 'classic' } };
    else setThumb({ layout: id });
    save(); paintControls(); draw();
  };
  const scopeRow = row();
  const scopeBtns = [['all', 'Everyone'], ['one', 'Only the prospect shown']].map(([k, label]) => {
    const b = el('button', PILL(false), label); b.type = 'button'; b.setAttribute('data-thumb-layout-scope', k);
    b.addEventListener('click', () => { layoutScope = k; paintControls(); draw(); });
    scopeRow.appendChild(b); return [k, b];
  });
  const ownReset = el('button', PLAIN, 'Use the campaign\'s layout for this prospect'); ownReset.type = 'button'; ownReset.hidden = true; ownReset.setAttribute('data-thumb-layout-own-reset', '');
  ownReset.addEventListener('click', () => {
    const next = { ...(draft.email?.thumbLayouts || {}) }; delete next[who.id];
    draft.email = { ...draft.email, thumbLayouts: next }; save(); paintControls(); draw();
  });
  const classicBtn = el('button', PILL(false), 'Classic design'); classicBtn.type = 'button'; classicBtn.setAttribute('data-thumb-layout', 'classic');
  classicBtn.addEventListener('click', () => layoutPick(''));
  layoutBtns.push(['', classicBtn, null]);
  const layoutGroups = el('div', 'flex flex-col gap-3');
  const byGroup = new Map();
  LAYOUTS.forEach((l) => { if (!byGroup.has(l.group)) byGroup.set(l.group, []); byGroup.get(l.group).push(l); });
  byGroup.forEach((list, group) => {
    const g = row();
    list.forEach((l) => {
      const b = el('button', PILL(false), l.name); b.type = 'button'; b.setAttribute('data-thumb-layout', l.id);
      b.addEventListener('click', () => layoutPick(l.id));
      layoutBtns.push([l.id, b, l]); g.appendChild(b);
    });
    layoutGroups.append(section(group, g));
  });

  // Edit on the picture: your own text, shapes and pictures on top of the layout (thumbnailOverlay.js). Drag them on the picture (Konva, loaded when you
  // turn this on) or use the list and the boxes here, which do the same with the keyboard.
  const items = () => T.thumbSettings(t()).overlay;
  let editor = null; let selectedItem = null; let editing = false;
  const STICKY = ['sticky', 'top-0', 'z-10', 'bg-[#0b0c10]', 'pb-2'];
  const liveItems = (list) => { draft.email = { ...draft.email, thumb: { ...t(), overlay: list } }; draw(); paintOverlayPanel(false); };
  const commitItems = (list) => { setThumb({ overlay: list }); if (selectedItem && !list.some((i) => i.id === selectedItem)) selectedItem = null; editor?.sync(); paintOverlayPanel(true); draw(); };
  const editToggle = el('button', PILL(false), 'Edit on the picture'); editToggle.type = 'button'; editToggle.setAttribute('data-thumb-overlay-toggle', '');
  const overlayNote = el('p', 'text-[11px] text-white/55', 'Add text, shapes and pictures on top of the picture, then drag them into place. Words can use {{firstname}} and {{company}}; a picture item shows that prospect\'s own logo, business picture or website, and is left out for a prospect who has none.');
  const sourceSel = el('select', 'rounded-lg border border-white/10 bg-white/[0.04] px-2 py-1.5 text-xs text-white'); sourceSel.setAttribute('aria-label', 'Picture to add'); sourceSel.setAttribute('data-thumb-overlay-source', '');
  IMAGE_SOURCES.forEach((k) => { const o = el('option', 'bg-neutral-900', IMAGE_SOURCE_LABEL[k]); o.value = k; sourceSel.appendChild(o); });
  const addRow = row();
  [['text', 'Add text'], ['shape', 'Add shape'], ['image', 'Add picture']].forEach(([type, label]) => {
    const b = el('button', PLAIN, label); b.type = 'button'; b.setAttribute('data-thumb-overlay-add', type);
    b.addEventListener('click', () => {
      if (items().length >= OVERLAY_MAX) { overlayStatus.textContent = `That is the most (${OVERLAY_MAX}). Delete one to add another.`; return; }
      const it = newItem(type, type === 'image' ? { source: sourceSel.value } : {});
      selectedItem = it.id; commitItems([...items(), it]); editor?.select(it.id);
    });
    addRow.appendChild(b);
  });
  addRow.appendChild(sourceSel);
  const overlayStatus = el('p', 'text-xs text-white/70'); overlayStatus.setAttribute('data-thumb-overlay-status', ''); overlayStatus.setAttribute('role', 'status');
  const itemList = el('div', 'flex flex-wrap gap-2'); itemList.setAttribute('data-thumb-overlay-list', '');
  const panel = el('div', 'flex flex-col gap-3 rounded-xl border border-white/10 p-3'); panel.hidden = true; panel.setAttribute('data-thumb-overlay-panel', '');
  const pf = {}; // the panel's inputs, by field
  const mk = (key, label, input) => { pf[key] = input; input.setAttribute('data-thumb-overlay-field', key); input.setAttribute('aria-label', label); return field(label, input); };
  const num = (key, label, min, max, step = 1) => { const i = el('input', LINE); i.type = 'number'; i.min = String(min); i.max = String(max); i.step = String(step); return mk(key, label, i); };
  const patchSel = (patch) => { if (selectedItem) commitItems(updateItem(items(), selectedItem, patch)); };
  const textIn = el('input', LINE); textIn.maxLength = 80;
  const colorIn = el('input', 'h-7 w-10 rounded border border-white/10 bg-transparent'); colorIn.type = 'color';
  const fillIn = el('input', 'h-7 w-10 rounded border border-white/10 bg-transparent'); fillIn.type = 'color';
  const noFill = el('input'); noFill.type = 'checkbox';
  const sizeIn = el('input'); sizeIn.type = 'range'; sizeIn.min = '3'; sizeIn.max = '30'; sizeIn.step = '1';
  const opacityIn = el('input'); opacityIn.type = 'range'; opacityIn.min = '10'; opacityIn.max = '100'; opacityIn.step = '5';
  const weightSel = el('select', 'rounded-lg border border-white/10 bg-white/[0.04] px-2 py-1.5 text-xs text-white'); [['700', 'Bold'], ['800', 'Extra bold']].forEach(([v, l]) => { const o = el('option', 'bg-neutral-900', l); o.value = v; weightSel.appendChild(o); });
  const alignSel = el('select', 'rounded-lg border border-white/10 bg-white/[0.04] px-2 py-1.5 text-xs text-white'); [['left', 'Left'], ['center', 'Centre'], ['right', 'Right']].forEach(([v, l]) => { const o = el('option', 'bg-neutral-900', l); o.value = v; alignSel.appendChild(o); });
  const fTextWrap = mk('text', 'Words', textIn); const fColor = mk('color', 'Text colour', colorIn); const fFill = mk('fill', 'Fill colour', fillIn);
  noFill.setAttribute('data-thumb-overlay-field', 'nofill'); noFill.setAttribute('aria-label', 'No fill');
  const fNoFill = field('No fill', noFill);
  const fSize = mk('size', 'Text size', sizeIn); const fOpacity = mk('opacity', 'Opacity', opacityIn); const fWeight = mk('weight', 'Weight', weightSel); const fAlign = mk('align', 'Align', alignSel);
  const fX = num('x', 'Left (%)', 0, 100); const fY = num('y', 'Top (%)', 0, 100); const fW = num('w', 'Width (%)', 3, 100); const fH = num('h', 'Height (%)', 3, 100); const fRot = num('rotation', 'Rotate (degrees)', -180, 180);
  textIn.addEventListener('input', () => patchSel({ text: textIn.value }));
  colorIn.addEventListener('input', () => patchSel({ color: colorIn.value }));
  fillIn.addEventListener('input', () => patchSel({ fill: fillIn.value }));
  noFill.addEventListener('change', () => patchSel({ fill: noFill.checked ? '' : fillIn.value }));
  sizeIn.addEventListener('input', () => patchSel({ size: Number(sizeIn.value) / 100 }));
  opacityIn.addEventListener('input', () => patchSel({ opacity: Number(opacityIn.value) / 100 }));
  weightSel.addEventListener('change', () => patchSel({ weight: Number(weightSel.value) }));
  alignSel.addEventListener('change', () => patchSel({ align: alignSel.value }));
  [['x', fX], ['y', fY], ['w', fW], ['h', fH]].forEach(([k]) => pf[k].addEventListener('change', () => patchSel({ [k]: Number(pf[k].value) / 100 })));
  pf.rotation.addEventListener('change', () => patchSel({ rotation: Number(pf.rotation.value) }));
  const actRow = row();
  const act = (label, key, fn) => { const b = el('button', PLAIN, label); b.type = 'button'; b.setAttribute('data-thumb-overlay-action', key); b.addEventListener('click', fn); actRow.appendChild(b); };
  act('Duplicate', 'duplicate', () => { const it = items().find((i) => i.id === selectedItem); if (!it || items().length >= OVERLAY_MAX) return; const c = newItem(it.type, { ...it, id: undefined, x: Math.min(0.95 - it.w, it.x + 0.04), y: Math.min(0.95 - it.h, it.y + 0.04) }); selectedItem = c.id; commitItems([...items(), c]); editor?.select(c.id); });
  act('Bring forward', 'forward', () => { const list = items(); const i = list.findIndex((x) => x.id === selectedItem); if (i < 0 || i === list.length - 1) return; const next = list.slice(); [next[i], next[i + 1]] = [next[i + 1], next[i]]; commitItems(next); });
  act('Send back', 'back', () => { const list = items(); const i = list.findIndex((x) => x.id === selectedItem); if (i <= 0) return; const next = list.slice(); [next[i], next[i - 1]] = [next[i - 1], next[i]]; commitItems(next); });
  act('Delete', 'delete', () => removeItem(selectedItem));
  function removeItem(id) { if (!id) return; selectedItem = null; commitItems(items().filter((i) => i.id !== id)); editor?.select(null); }
  panel.append(fTextWrap, row(), actRow);
  const grid = el('div', 'grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-3'); grid.append(fColor, fFill, fNoFill, fSize, fWeight, fAlign, fOpacity, fX, fY, fW, fH, fRot);
  panel.insertBefore(grid, actRow);
  const selectItem = (id) => { selectedItem = id; if (editor && editor.selected() !== id) editor.select(id); paintOverlayPanel(true); };
  function paintOverlayPanel(rebuildList) {
    const list = items();
    const images = { logo: logoImg, picture: pictureImg, site: shotImg || siteImg, presenter: video };
    if (rebuildList) {
      itemList.replaceChildren();
      list.forEach((it) => {
        const missing = overlayMissing(it, images);
        const label = it.type === 'text' ? `Text: ${it.text || '(empty)'}` : it.type === 'shape' ? 'Shape' : `Picture: ${IMAGE_SOURCE_LABEL[it.source]}`;
        const b = el('button', PILL(it.id === selectedItem), label.length > 34 ? `${label.slice(0, 33)}…` : label); b.type = 'button'; b.setAttribute('data-thumb-overlay-item', it.id); b.setAttribute('aria-pressed', String(it.id === selectedItem));
        if (missing.length) b.title = `This prospect has no ${IMAGE_SOURCE_LABEL[it.source]}, so this picture is left out for them.`;
        b.addEventListener('click', () => selectItem(it.id));
        itemList.appendChild(b);
      });
    }
    const it = list.find((i) => i.id === selectedItem);
    panel.hidden = !it;
    overlayStatus.textContent = list.length ? `${list.length} item${list.length === 1 ? '' : 's'} on the picture.${list.some((i) => overlayMissing(i, images).length) ? ' A picture item is left out for a prospect who has no such picture.' : ''}` : 'Nothing added yet.';
    if (!it) return;
    const text = it.type === 'text';
    [fTextWrap, fColor, fSize, fWeight, fAlign].forEach((f) => { f.hidden = !text; });
    [fFill, fNoFill].forEach((f) => { f.hidden = it.type === 'image'; });
    if (document.activeElement !== textIn) textIn.value = it.text || '';
    colorIn.value = it.color || '#ffffff'; fillIn.value = it.fill || '#c6ff2e'; noFill.checked = !it.fill;
    sizeIn.value = String(Math.round((it.size || 0.09) * 100)); opacityIn.value = String(Math.round(it.opacity * 100)); weightSel.value = String(it.weight || 700); alignSel.value = it.align || 'left';
    [['x', it.x], ['y', it.y], ['w', it.w], ['h', it.h]].forEach(([k, v]) => { if (document.activeElement !== pf[k]) pf[k].value = String(Math.round(v * 1000) / 10); });
    if (document.activeElement !== pf.rotation) pf.rotation.value = String(Math.round(it.rotation));
  }
  editToggle.addEventListener('click', async () => {
    editing = !editing;
    editToggle.className = PILL(editing); editToggle.setAttribute('aria-pressed', String(editing));
    // While editing, the picture stays at the top of the window as you scroll the controls, so you can always see and drag what you are editing.
    STICKY.forEach((c) => stage.classList.toggle(c, editing));
    if (!editing) { editor?.destroy(); editor = null; return; }
    stage.scrollIntoView?.({ block: 'nearest' });
    try {
      const { createOverlayEditor } = await import('./ThumbnailOverlayEditor.js');
      if (!editing || gone) return;
      editor = await createOverlayEditor({ host: stage, canvas, getItems: items, onLive: liveItems, onCommit: commitItems, onSelect: (id) => { selectedItem = id; paintOverlayPanel(true); }, onRemove: removeItem });
      if (!editing || gone) { editor.destroy(); editor = null; return; }
      if (selectedItem) editor.select(selectedItem);
    } catch (err) { editing = false; editToggle.className = PILL(false); overlayStatus.textContent = 'The picture editor could not load. You can still use the list and boxes below.'; }
  });
  const LAYOUT_FIELDS = [
    ['offer', 'Offer', 'New patient exam, $99', 60], ['quote', 'A quote you may use', 'Only words you have permission to show', 140], ['event', 'Event line', 'Open day this Saturday', 60],
    ['cta', 'Call to action', 'Book a call', 28], ['city', 'City', 'Portland', 40], ['services', 'Services (up to 4, separated by commas)', 'Cleanings, Implants, Whitening', 140], ['rating', 'Star rating (0 to 5)', '', 3],
  ];
  const layoutInputsEls = LAYOUT_FIELDS.map(([key, label, ph, max]) => {
    const i = el('input', LINE); i.placeholder = ph; i.maxLength = max; i.setAttribute('data-thumb-layout-text', key); i.setAttribute('aria-label', label);
    if (key === 'rating') { i.type = 'number'; i.min = '0'; i.max = '5'; i.step = '0.5'; }
    i.addEventListener('input', () => { setThumb({ layoutText: { ...T.thumbSettings(t()).layoutText, [key]: i.value } }); draw(); });
    return [key, i, field(label, i)];
  });

  // Prospect preview + download.
  const whoSel = el('select', 'min-w-0 rounded-lg border border-white/10 bg-white/[0.04] px-2 py-1.5 text-xs text-white');
  whoSel.setAttribute('aria-label', 'Preview for');
  whoSel.setAttribute('data-thumb-who', '');
  contacts.slice(0, 200).forEach((c) => { const o = el('option', 'bg-neutral-900', [c.firstName, c.lastName].filter(Boolean).join(' ') || c.email || 'Prospect'); o.value = c.id; whoSel.appendChild(o); });
  const download = el('button', `${PLAIN} rounded-full`, 'Download this picture');
  download.type = 'button';
  download.setAttribute('data-thumb-download', '');
  const under = el('div', 'flex flex-wrap items-center gap-2 text-xs text-white/60');
  under.append(el('span', '', 'Preview for'), whoSel, el('span', 'flex-1'), download);

  // More thumbnail options: Sendspark's tabs. "Thumbnail" is the main pane above; Edit Preview and Edit Styles hold the rest.
  const tabs = el('div', 'flex gap-1 rounded-full border border-white/10 p-1');
  tabs.setAttribute('role', 'tablist');
  const panes = { main: el('div', 'flex flex-col gap-5'), preview: el('div', 'flex flex-col gap-5'), styles: el('div', 'flex flex-col gap-5'), layouts: el('div', 'flex flex-col gap-5') };
  const tabButtons = [['main', 'Thumbnail'], ['preview', 'Edit Preview'], ['styles', 'Edit Styles'], ['layouts', 'Layouts']].map(([key, label]) => {
    const b = el('button', '', label); b.type = 'button'; b.setAttribute('role', 'tab'); b.setAttribute('data-thumb-tab', key);
    b.addEventListener('click', () => showTab(key));
    tabs.appendChild(b); return [key, b];
  });
  function showTab(key) {
    tabButtons.forEach(([k, b]) => { const on = k === key; b.className = `flex-1 rounded-full px-2 py-1.5 text-xs font-bold transition-colors ${on ? 'bg-primary/[0.12] text-white ring-1 ring-primary/40' : 'text-white/60 hover:text-white'}`; b.setAttribute('aria-selected', String(on)); });
    Object.entries(panes).forEach(([k, pane]) => { pane.hidden = k !== key; });
  }
  // The look: the classic picture, or one of the 29 templates that need no QR link (src/features/personalization/.../personalized).
  const lookSel = el('select', 'min-w-0 rounded-lg border border-white/10 bg-white/[0.04] px-2 py-1.5 text-xs text-white');
  lookSel.setAttribute('aria-label', 'Thumbnail look'); lookSel.setAttribute('data-thumb-look', '');
  const classic = el('option', 'bg-neutral-900', 'Classic (your video, bubble and banner)'); classic.value = ''; lookSel.appendChild(classic);
  // A picture of every style, drawn for the prospect you are previewing with the same engine as the export. Choose one by clicking it.
  const gallery = el('details', 'rounded-lg border border-white/10 bg-white/[0.03] p-2'); gallery.setAttribute('data-thumb-gallery', '');
  const gSum = el('summary', 'cursor-pointer text-xs font-bold text-white/70', 'See every style'); const gGrid = el('div', 'mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3'); gGrid.setAttribute('data-thumb-gallery-grid', '');
  gallery.append(gSum, gGrid);
  let galleryBuilt = false;
  const drawCards = () => {
    if (!bridge || !galleryBuilt) return;
    const s = T.thumbSettings(t());
    const link = linkFor(who);
    gGrid.querySelectorAll('[data-thumb-card]').forEach((card) => {
      const id = card.getAttribute('data-thumb-card'); const cv = card.querySelector('canvas'); const cx = cv.getContext('2d');
      try {
        if (bridge.templateNeedsQr(id) && !(qrCanvas && link)) { cx.clearRect(0, 0, cv.width, cv.height); cx.fillStyle = '#1f2937'; cx.fillRect(0, 0, cv.width, cv.height); cx.fillStyle = '#e5e7eb'; cx.font = '12px sans-serif'; cx.textAlign = 'center'; cx.fillText('Needs the personal link', cv.width / 2, cv.height / 2); return; }
        bridge.drawOutreachTemplate(cx, { templateId: id, contact: who, headline: T.thumbnailText(draft.email?.thumbText, who, draft.fallbacks || {}), frame: video && video.readyState >= 2 ? video : null, site: siteImg, logo: s.logo ? logoImg : null, qr: qrCanvas, width: cv.width, height: cv.height, durationSeconds: 0, showPlay: s.play.show }, 0);
        card.removeAttribute('data-thumb-failed');
      } catch (err) { card.setAttribute('data-thumb-failed', String(err?.message || err)); }
    });
  };
  const buildGallery = () => {
    if (galleryBuilt || !bridge) return;
    galleryBuilt = true;
    bridge.outreachTemplates({ qr: true }).forEach((tp) => {
      const b = el('button', 'flex min-w-0 flex-col gap-1 rounded-lg border border-white/10 bg-black/30 p-1 text-left hover:border-primary/60'); b.type = 'button'; b.setAttribute('data-thumb-card', tp.id); b.title = tp.description;
      const cv = document.createElement('canvas'); cv.width = 240; cv.height = 135; cv.className = 'w-full rounded';
      b.append(cv, el('span', 'truncate text-[10px] font-semibold text-white/80', `${tp.number}. ${tp.name}`));
      b.addEventListener('click', () => { if (bridge.templateNeedsQr(tp.id) && !hasLinks()) { say('The QR code style needs each prospect’s personal link. Generate the links first.'); return; } lookSel.value = tp.id; setThumb({ template: tp.id }); lockStyles(); say(''); draw(); });
      gGrid.appendChild(b);
    });
    drawCards();
  };
  gallery.addEventListener('toggle', () => { if (gallery.open) { buildGallery(); drawCards(); } });

  // All 30 styles. The QR code style is drawn with a QR of the prospect's own link, so it is offered once the links exist (after Generate).
  const lookNote = el('p', 'hidden text-[11px] text-amber-300'); lookNote.setAttribute('data-thumb-look-note', ''); lookNote.setAttribute('role', 'status');
  const say = (msg) => { lookNote.textContent = msg || ''; lookNote.classList.toggle('hidden', !msg); };
  const hasLinks = () => contacts.some((c) => !!linkFor(c));
  const fillLooks = () => {
    if (!bridge) return;
    const list = bridge.outreachTemplates({ qr: hasLinks() });
    const keep = { look: T.thumbSettings(t()).template, ab: T.thumbSettings(t()).abTemplate };
    [lookSel, abSel].forEach((sel) => { while (sel.options.length > 1) sel.remove(1); });
    list.forEach((tp) => { for (const sel of [lookSel, abSel]) { const o = el('option', 'bg-neutral-900', `${tp.number}. ${tp.name}`); o.value = tp.id; sel.appendChild(o); } });
    lookSel.value = keep.look; abSel.value = keep.ab;
    lookSel.setAttribute('data-look-count', String(list.length));
  };
  const lookFailed = (err) => { lookSel.disabled = true; abSel.disabled = true; say(`The thumbnail styles could not load: ${err?.message || err}. The classic look still works.`); };
  T.templateBridge().then((B) => {
    bridge = B;
    if (gone) return;
    // the display fonts load once; repaint when they arrive so the preview matches the export
    if (B.whenTemplateFontsReady) fontsOff = B.whenTemplateFontsReady(() => { if (!gone) draw(); }) || null;
    fillLooks();
    buildGallery();
    draw();
  }).catch(lookFailed);
  lookSel.addEventListener('change', () => { setThumb({ template: lookSel.value }); lockStyles(); draw(); });
  // A/B: a second look; half of the prospects (chosen by a fixed rule from their id) get it, and the Generated videos list compares the two.
  const abSel = el('select', 'min-w-0 rounded-lg border border-white/10 bg-white/[0.04] px-2 py-1.5 text-xs text-white');
  abSel.setAttribute('aria-label', 'Compare against another look'); abSel.setAttribute('data-thumb-ab', '');
  const noAb = el('option', 'bg-neutral-900', 'No comparison'); noAb.value = ''; abSel.appendChild(noAb);
  abSel.addEventListener('change', () => setThumb({ abTemplate: abSel.value }));
  panes.main.append(
    section('Look', lookSel, lookNote, el('p', 'text-[11px] text-white/45', 'Free: drawn in your browser. A template uses your caption, their website, their logo and your video.'), gallery),
    section('Compare two looks (optional)', abSel, el('p', 'text-[11px] text-white/45', 'Each prospect gets one of the two looks. Afterwards the list shows how many opened their page for each, with the sample size. It does not predict results.')),
    durLbl,
    field('Caption', text),
    chips,
    fallbacks,
    field('Logo Search', findRow),
    logoNote,
    oneBox,
    uploadLogo,
    logoFile,
    section('Logo on the thumbnail', logoRow),
  );
  panes.preview.append(
    section('Thumbnail type', typeRow, el('p', 'text-[11px] text-white/45', 'An animated GIF plays 3 seconds from the moment you picked.')),
    section('Behind your camera bubble', bgRow, changeImg, imageNote, bgHelp, file),
  );
  // A template look draws its own colours, play button and badge, so these controls are switched off while one is chosen.
  const styleNote = el('p', 'rounded-lg border border-amber-300/20 bg-amber-300/5 p-2 text-[11px] text-amber-200/90', 'This template look sets its own colours, play-button style and badge colour. Choose the Classic look to edit them. Showing or hiding the play button and timestamp still works.');
  styleNote.hidden = true;
  const lockStyles = () => {
    const on = !!T.thumbSettings(t()).template;
    [textColor.i, bannerColor.i, playStyle, playColor, playOpacity, durColor, durOpacity].forEach((i) => { i.disabled = on; });
    styleNote.hidden = !on;
  };
  panes.styles.append(
    styleNote,
    section('Text and banner colours', colourRow),
    section('Play button', playRow),
    section('Timestamp badge', durRow),
  );
  panes.layouts.append(
    el('p', 'text-[11px] text-white/55', 'Thirty ready-made designs for the picture. Each one uses only what is real: your presenter, their logo and website picture, a picture of their business you chose, the words you type below and the QR of their own link. A design that is missing something is not drawn; that prospect gets the classic design.'),
    section('A pick applies to', scopeRow, ownReset),
    section('Design', classicBtn),
    layoutGroups,
    section('Words the designs can show', ...layoutInputsEls.map((x) => x[2])),
    layoutStatus,
    section('Your own text, shapes and pictures', overlayNote, row().appendChild(editToggle).parentNode, addRow, overlayStatus, itemList, panel),
  );
  const more = el('div', 'flex flex-col gap-4');
  more.setAttribute('data-thumb-more', '');
  more.append(el('div', 'text-xs font-bold uppercase tracking-wider text-white/50', 'More thumbnail options'), tabs, panes.main, panes.preview, panes.styles, panes.layouts);
  const foot = el('div', 'flex flex-wrap items-center justify-end gap-2 border-t border-white/10 pt-4');
  if (make) foot.appendChild(make);
  foot.appendChild(done);
  body.append(stage, scrub, more, under, note, foot);
  modal.append(head, body);
  overlay.appendChild(modal);
  overlay.addEventListener('mousedown', (e) => { if (e.target === overlay) close(); });

  function paintControls() {
    const s = T.thumbSettings(t());
    scopeBtns.forEach(([k, b]) => { b.className = PILL(layoutScope === k); b.setAttribute('aria-pressed', String(layoutScope === k)); });
    ownReset.hidden = !(draft.email?.thumbLayouts && Object.prototype.hasOwnProperty.call(draft.email.thumbLayouts, who.id));
    types.forEach(([type, b]) => { b.className = PILL(s.type === type); b.setAttribute('aria-pressed', String(s.type === type)); });
    bgs.forEach(([bg, b]) => { b.className = PILL(s.background === bg); b.setAttribute('aria-pressed', String(s.background === bg)); });
    changeImg.hidden = s.background !== 'image';
    bgHelp.textContent = s.background === 'auto' ? 'Their website behind you when your video uses it, otherwise your video.' : s.background === 'video' ? 'Your recording fills the picture.' : 'Your image behind your camera bubble, for every prospect.';
    const dur = draft.video?.duration || 3;
    start.max = String(Math.max(0, dur - (s.type === 'gif' ? T.GIF_SECONDS : 0.1)));
    // A GIF needs room after its start, a still does not: suggestions made for the other type could be out of range.
    if (suggestedFor !== null && Number(start.max) !== suggestedFor) {
      if (suggestRun) suggestRun.aborted = true;
      suggestList.replaceChildren(); suggestNote.hidden = true; suggestedFor = null;
    }
    start.value = String(Math.min(s.start, Number(start.max)));
    startLabel.textContent = `${Number(start.value).toFixed(1)}s`;
    const p = s.play;
    playOn.checked = p.show; playStyle.value = p.style; playColor.value = p.color; playOpacity.value = String(p.opacity);
    paintLogo(s.logoMode);
    lockStyles();
    oneBox.hidden = s.logoMode !== 'one';
    result.hidden = !s.logoUrl;
    if (s.logoUrl) { resultImg.src = s.logoUrl; resultName.textContent = prettyName(foundDomain || domain.value.trim() || 'your logo'); resultDomain.textContent = foundDomain || ''; }
    textColor.i.value = s.textColor; bannerColor.i.value = s.bannerColor;
    durOn.checked = s.duration.show; durColor.value = s.duration.color; durOpacity.value = String(s.duration.opacity);
    paintOverlayPanel(true);
  }

  // ---- The live picture: the video plays behind it (a GIF loops its 3 seconds), redrawn on every frame.
  let bridge = null; let fontsOff = null; let video = null; let siteImg = null; let logoImg = null; let shotImg = null; let pictureImg = null; let qrCanvas = null; let loopStart = 0; let gone = false;
  const layoutData = (s) => T.layoutInputs({ contact: who, settings: s, picture: pictureImg, site: shotImg, qr: qrCanvas });
  // Which layout is chosen, and what each one still needs for the prospect shown.
  function paintLayouts(s) {
    const data = layoutData(s);
    layoutBtns.forEach(([id, b, l]) => {
      const on = effectiveLayout(s) === id;
      const needs = l ? T.layoutNeeds(id, data) : [];
      b.className = `${PILL(on)}${needs.length ? ' opacity-60' : ''}`; b.setAttribute('aria-pressed', String(on));
      b.title = needs.length ? `Needs ${needs.map((n) => NEED_LABEL[n] || n).join(', ')}` : '';
    });
    layoutInputsEls.forEach(([key, i]) => {
      if (document.activeElement === i) return;
      const v = s.layoutText[key];
      i.value = Array.isArray(v) ? v.join(', ') : key === 'rating' ? (v ? String(v) : '') : String(v || '');
    });
    const l = LAYOUTS.find((x) => x.id === effectiveLayout(s));
    const needs = l ? T.layoutNeeds(l.id, data) : [];
    const name = [who.firstName, who.lastName].filter(Boolean).join(' ') || 'this prospect';
    const own = !!(draft.email?.thumbLayouts && Object.prototype.hasOwnProperty.call(draft.email.thumbLayouts, who.id));
    layoutStatus.textContent = (own ? `Chosen for ${name} alone. ` : '') + (!l ? 'The classic design is used.' : needs.length ? `${l.name} needs ${needs.map((n) => NEED_LABEL[n] || n).join(', ')}. Until it has them, ${name} gets the classic design.` : `${l.name} is used for ${name}.`);
  }
  const draw = () => {
    if (gone) return;
    const s = T.thumbSettings(t());
    removeLogo.hidden = !(s.logo && logoImg);
    paintLayouts(s);
    const progress = s.type === 'gif' && video ? Math.max(0, Math.min(1, (video.currentTime - loopStart) / T.GIF_SECONDS)) : 0;
    if (s.template) {
      if (bridge) {
        if (bridge.templateNeedsQr(s.template) && !(qrCanvas && linkFor(who))) say(`${[who.firstName, who.company].filter(Boolean).join(' at ') || 'This prospect'} has no personal link yet, so the QR code style cannot be drawn. Showing the classic look. Generate the links first.`);
        else {
          try {
            bridge.drawOutreachTemplate(canvas.getContext('2d'), { templateId: s.template, contact: who, headline: T.thumbnailText(draft.email?.thumbText, who, draft.fallbacks || {}), frame: video && video.readyState >= 2 ? video : null, site: siteImg, logo: s.logo ? logoImg : null, qr: qrCanvas, width: canvas.width, height: canvas.height, durationSeconds: s.duration.show ? (draft.video?.duration || 0) : 0, showPlay: s.play.show }, progress);
            say(''); return;
          } catch (err) { say(`This style could not be drawn: ${err?.message || err}. Showing the classic look.`); }
        }
      } else { T.templateBridge().then((b) => { bridge = b; draw(); }).catch(lookFailed); }
    } else say('');
    T.drawThumbnail(canvas.getContext('2d'), { frame: video && video.readyState >= 2 ? video : null, site: siteImg, logo: s.logo ? logoImg : null, text: T.thumbnailText(draft.email?.thumbText, who, draft.fallbacks || {}), play: s.play, progress, textColor: s.textColor, bannerColor: s.bannerColor, duration: s.duration, seconds: draft.video?.duration || 0, focal: s.focal, layout: effectiveLayout(s), layoutData: effectiveLayout(s) ? layoutData(s) : null, overlay: s.overlay, overlayImages: { logo: logoImg, picture: pictureImg, site: shotImg || siteImg }, resolveText: (x) => T.thumbnailText(x, who, draft.fallbacks || {}) });
  };
  const loadImg = (src, set) => { if (!src) { set(null); draw(); return; } const img = new Image(); img.crossOrigin = 'anonymous'; img.onload = () => { set(img); draw(); if (gallery.open) drawCards(); }; img.onerror = () => { set(null); draw(); }; img.src = src; };
  function loadImages() {
    const s = T.thumbSettings(t());
    loadImg(T.thumbBackground(s, websiteFor(who)), (v) => { siteImg = v; });
    loadImg(T.thumbLogo(s, logoFor(who)), (v) => { logoImg = v; });
    loadImg(websiteFor(who), (v) => { shotImg = v; });
    loadImg(pictureFor(who), (v) => { pictureImg = v; });
    const link = linkFor(who);
    qrCanvas = link ? T.qrCanvasFor(link) : null;
    drawCards();
  }
  function seekPreview() {
    if (!video) { draw(); return; }
    const s = T.thumbSettings(t());
    const dur = video.duration || draft.video?.duration || 0;
    loopStart = s.type === 'gif' ? Math.max(0, Math.min(s.start, dur - T.GIF_SECONDS)) : Math.min(s.start, Math.max(0, dur - 0.05));
    try { video.currentTime = loopStart; } catch { /* not loaded yet */ }
    if (s.type === 'gif') video.play()?.catch(() => {}); else video.pause();
  }
  if (draft.video?.url) {
    video = el('video'); video.muted = true; video.playsInline = true; video.preload = 'auto';
    video.addEventListener('loadedmetadata', seekPreview, { once: true });
    video.addEventListener('seeked', draw);
    video.addEventListener('timeupdate', () => { draw(); if (T.thumbSettings(t()).type === 'gif' && video.currentTime >= loopStart + T.GIF_SECONDS) video.currentTime = loopStart; });
    video.src = draft.video.url;
  }
  whoSel.addEventListener('change', () => { who = contacts.find((c) => c.id === whoSel.value) || who; loadImages(); paintControls(); });

  // ---- Download the picture for the prospect shown (the same render the campaign uses).
  download.addEventListener('click', async () => {
    if (!draft.video?.url) { note.textContent = 'Add your video first.'; return; }
    download.disabled = true; download.textContent = 'Making it…';
    try {
      const s = T.thumbSettings(t());
      const still = s.type === 'static';
      const frames = await T.grabFrames(draft.video.url, T.frameTimes(s, draft.video.duration || Infinity), still ? { width: T.THUMB_W, height: T.THUMB_H } : {});
      const blob = await T.renderThumbnail({ frames, siteUrl: T.thumbBackground(s, websiteFor(who)), logoUrl: T.thumbLogo(s, logoFor(who)), text: T.thumbnailText(draft.email?.thumbText, who, draft.fallbacks || {}), settings: s, seconds: draft.video?.duration || 0, contact: who });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `thumbnail-${String(who.firstName || 'prospect').replace(/[^\w-]+/g, '_')}.${still ? 'jpg' : 'gif'}`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    } catch (err) { note.textContent = err?.message || 'The picture could not be made.'; }
    download.disabled = false; download.textContent = 'Download this picture';
  });

  let releaseFocus = null;
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  function close() {
    if (gone) return;
    gone = true;
    editor?.destroy(); editor = null;
    try { fontsOff?.(); } catch { /* already released */ }
    if (suggestRun) suggestRun.aborted = true;
    document.removeEventListener('keydown', onKey, true);
    releaseFocus?.();
    try { video?.pause(); video?.removeAttribute('src'); video?.load?.(); } catch { /* gone */ }
    overlay.remove();
    onClose();
  }
  done.addEventListener('click', close);
  closeX.addEventListener('click', close);
  make?.addEventListener('click', () => { close(); onMake(); });
  document.addEventListener('keydown', onKey, true);
  document.body.appendChild(overlay);
  paintControls();
  showTab('main');
  loadImages();
  releaseFocus = trapFocus(overlay);
  draw();
  return { close };
}
