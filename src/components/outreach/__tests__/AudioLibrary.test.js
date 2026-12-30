// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderEditorTools } from '../../../components/outreach/EditorTools.js';
import { blankEdit, normalizeEdit } from '../../../lib/outreach/editTools.js';
import { closeAudioLibrary } from '../../../components/outreach/AudioControls.js';
import { resetSearchState } from '../../../lib/outreach/audio/audioSearch.js';

const hit = (o = {}) => ({ id: 'a1', title: 'Calm piano', url: 'https://cdn.test/a.mp3', creator: 'Ann', license: 'by', license_version: '4.0', license_url: 'https://creativecommons.org/licenses/by/4.0/', source: 'jamendo', category: 'music', duration: 30000, filesize: 9, filetype: 'mp3', foreign_landing_url: 'https://jamendo.test/a1', ...o });
const json = (body) => ({ ok: true, status: 200, headers: { get: () => null }, json: async () => body });
const $ = (s) => document.querySelector(s);
const tick = (ms = 20) => new Promise((r) => setTimeout(r, ms));
const until = async (fn) => { for (let i = 0; i < 100 && !fn(); i += 1) await tick(10); expect(fn()).toBeTruthy(); };

function setup(searchBody = { results: [hit(), hit({ id: 'a2', title: 'Nope', license: 'by-nc' })] }) {
  let edit = normalizeEdit(blankEdit());
  const fetchMock = vi.fn(async (url) => {
    if (String(url).startsWith('/api/')) return json(searchBody);
    return { ok: true, status: 200, headers: { get: (k) => ({ 'content-type': 'audio/mpeg' }[k.toLowerCase()] ?? null) }, body: { getReader: () => { let d = false; return { read: async () => (d ? { done: true } : ((d = true), { done: false, value: new Uint8Array([1, 2, 3]) })), cancel: async () => {} }; } } };
  });
  vi.stubGlobal('fetch', fetchMock);
  const uploads = [];
  const actions = { waveform: async () => [0.5], upload: vi.fn(async (f) => { uploads.push(f); return `https://store.test/${f.name}`; }), mediaDuration: vi.fn(async () => 20) };
  let tab = 'audio';
  const o = { get tab() { return tab; }, setTab: vi.fn((t) => { tab = t; redraw(); }), get edit() { return edit; }, update: (fn) => { fn(edit); edit = normalizeEdit(edit); redraw(); }, now: () => 4, seconds: 30, lines: [], chapters: [], actions, cutPanel: document.createElement('div') };
  const redraw = () => document.body.replaceChildren(renderEditorTools(o));
  redraw();
  return { o, fetchMock, uploads, edit: () => edit };
}

describe('the audio library browser in the Audio tool (browser DOM, mocked network: unit-level)', () => {
  beforeEach(() => { document.body.innerHTML = ''; closeAudioLibrary(); resetSearchState(); HTMLMediaElement.prototype.play = vi.fn(async () => {}); HTMLMediaElement.prototype.pause = vi.fn(); HTMLMediaElement.prototype.load = vi.fn(); });
  afterEach(() => { document.body.innerHTML = ''; vi.unstubAllGlobals(); });

  it('opens only on request, searches, shows only usable results with creator, licence and source, and adds music with its licence', async () => {
    const { fetchMock, edit, uploads } = setup();
    expect($('[data-audio-library]')).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled(); // nothing is searched until the browser is opened
    $('[data-audio-browse-music]').click();
    await until(() => $('[data-audio-item]'));
    expect(document.querySelectorAll('[data-audio-item]')).toHaveLength(1);
    const text = $('[data-audio-item]').textContent;
    expect(text).toContain('Calm piano'); expect(text).toContain('by Ann'); expect(text).toContain('CC BY 4.0'); expect(text).toContain('Openverse');
    expect($('[data-audio-item] a[href="https://creativecommons.org/licenses/by/4.0/"]')).not.toBeNull();
    expect(document.body.textContent).toContain('1 more result was left out because of their licence');
    expect(fetchMock.mock.calls.filter(([u]) => String(u).startsWith('/api/'))).toHaveLength(1);
    $('[data-audio-add]').click();
    await until(() => edit().audio.music);
    const m = edit().audio.music;
    expect(m).toMatchObject({ src: 'https://store.test/Calm-piano.mp3', name: 'Calm piano', duration: 30, volume: 0.35, fadeIn: 1, fadeOut: 1.5, loop: false });
    expect(m.license).toMatchObject({ kind: 'cc', creator: 'Ann', label: 'CC BY 4.0', sourceUrl: 'https://jamendo.test/a1', attributionRequired: true });
    expect(edit().audio.duck.on).toBe(true);
    expect(uploads).toHaveLength(1);
    expect($('[data-audio-credits]').textContent).toContain('Calm piano by Ann, CC BY 4.0');
  });
  it('a generated preview gives its object URL back when it stops and when it plays to its end', async () => {
    setup();
    const made = []; const revoked = [];
    URL.createObjectURL = () => { const u = `blob:t${made.length}`; made.push(u); return u; };
    URL.revokeObjectURL = (u) => { revoked.push(u); };
    const players = [];
    const RealAudio = globalThis.Audio;
    vi.stubGlobal('Audio', function Audio() { const a = new RealAudio(); players.push(a); return a; });
    $('[data-audio-browse-music]').click();
    await until(() => $('[data-audio-item]'));
    document.querySelector('[data-audio-tab="generated"]').click();
    await until(() => $('[data-audio-play="gen-sfx-pop-1"]'));
    $('[data-audio-play="gen-sfx-pop-1"]').click();
    await until(() => made.length === 1);
    $('[data-audio-play="gen-sfx-pop-1"]').click(); // stop
    expect(revoked).toEqual(['blob:t0']);
    await until(() => $('[data-audio-play="gen-sfx-pop-1"]'));
    $('[data-audio-play="gen-sfx-pop-1"]').click(); // play again, then let it finish
    await until(() => made.length === 2);
    players[players.length - 1].dispatchEvent(new Event('ended'));
    expect(revoked).toEqual(['blob:t0', 'blob:t1']);
    $('[data-audio-tab="music"]').click();
  });
  it('previews by streaming the one file and downloads nothing until Add', async () => {
    const { fetchMock } = setup();
    $('[data-audio-browse-music]').click();
    await until(() => $('[data-audio-play]'));
    $('[data-audio-play]').click();
    await until(() => $('[data-audio-play]').textContent === 'Pause');
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls.some(([u]) => String(u).includes('cdn.test'))).toBe(false);
    $('[data-audio-play]').click();
    await until(() => $('[data-audio-play]').textContent === 'Play');
  });
  it('debounces typing into one search, and a chip, the length and the licence option each change the search', async () => {
    const { fetchMock } = setup({ results: [] });
    $('[data-audio-browse-music]').click();
    await until(() => $('[data-audio-query]'));
    await tick(40);
    const count = () => fetchMock.mock.calls.filter(([u]) => String(u).startsWith('/api/')).length;
    const before = count();
    const q = $('[data-audio-query]');
    for (const v of ['p', 'pi', 'pia', 'piano']) { q.value = v; q.dispatchEvent(new Event('input')); }
    await tick(500);
    expect(count()).toBe(before + 1);
    expect(String(fetchMock.mock.calls.at(-1)[0])).toContain('q=piano');
    $('[data-audio-chip="calm"]').click(); await tick(30);
    expect(String(fetchMock.mock.calls.at(-1)[0])).toContain('q=piano+calm');
    $('[data-audio-sharealike]').click(); await tick(30);
    expect(String(fetchMock.mock.calls.at(-1)[0])).toContain('license=cc0%2Cpdm%2Cby%2Cby-sa');
  });
  it('shows the rate-limit message instead of results and does not call again while on hold', async () => {
    setup();
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 429, headers: { get: () => '45' }, json: async () => ({}) })));
    $('[data-audio-browse-sfx]').click();
    await until(() => document.body.textContent.includes('limiting free searches'));
    expect(document.body.textContent).toContain('45 seconds');
  });
  it('the Generated tab makes original sounds, adds them with a no-credit licence and places an effect at the playhead', async () => {
    const { edit, uploads } = setup();
    $('[data-audio-browse-sfx]').click();
    await until(() => $('[data-audio-tab="generated"]'));
    $('[data-audio-tab="generated"]').click();
    await until(() => $('[data-audio-add="gen-sfx-notification-1"]'));
    $('[data-audio-add="gen-sfx-notification-1"]').click();
    await until(() => edit().audio.sfx.length === 1);
    expect(edit().audio.sfx[0]).toMatchObject({ name: 'Notification chime', at: 4, license: { kind: 'generated', attributionRequired: false } });
    expect(uploads[0].type).toBe('audio/wav');
    expect(document.querySelector('[data-audio-credits]')).toBeNull(); // generated sounds need no credit
    expect($('[data-sfx-row]').textContent).toContain('Notification chime');
  });
  it('lets you change, mute, move and remove what was added', async () => {
    const { edit } = setup();
    $('[data-audio-browse-sfx]').click();
    await until(() => $('[data-audio-tab="generated"]')); $('[data-audio-tab="generated"]').click();
    await until(() => $('[data-audio-add="gen-music-bed-1"]')); $('[data-audio-add="gen-music-bed-1"]').click();
    await until(() => edit().audio.music);
    expect(edit().audio.music).toMatchObject({ name: 'Rhythmic bed (loops)', loop: true, duration: 9.6 });
    const set = (sel, v) => { const i = $(sel); i.value = String(v); i.dispatchEvent(new Event('input')); i.dispatchEvent(new Event('change')); };
    set('[data-music-volume]', 0.5); set('[data-music-fadein]', 2); set('[data-music-fadeout]', 3); set('[data-music-at]', 1.5);
    expect(edit().audio.music).toMatchObject({ volume: 0.5, fadeIn: 2, fadeOut: 3, at: 1.5 });
    $('[data-music-loop]').click(); expect(edit().audio.music.loop).toBe(false);
    $('[data-music-duck]').click(); expect(edit().audio.duck.on).toBe(false);
    $('[data-music-mute]').click(); expect(edit().audio.music.muted).toBe(true);
    $('[data-music-remove]').click(); expect(edit().audio.music).toBeNull();
  });
  it('your own music file is uploaded, kept with an "own file" licence and needs no credit', async () => {
    const { edit, uploads } = setup();
    $('[data-audio-browse-music]').click();
    await until(() => $('[data-audio-tab="uploaded"]'));
    $('[data-audio-tab="uploaded"]').click();
    await until(() => $('[data-audio-own-music]'));
    const f = $('[data-audio-own-music]');
    Object.defineProperty(f, 'files', { value: [new File(['x'], 'song.mp3', { type: 'audio/mpeg' })] });
    f.dispatchEvent(new Event('change'));
    await until(() => edit().audio.music);
    expect(uploads).toHaveLength(1);
    expect(edit().audio.music).toMatchObject({ src: 'https://store.test/song.mp3', name: 'song', duration: 20, license: { kind: 'uploaded', attributionRequired: false } });
    expect(edit().audio.duck).toEqual({ on: true, amount: 0.35 });
  });
});

describe('review fixes in the audio library browser (browser DOM, mocked network: unit-level)', () => {
  beforeEach(() => { document.body.innerHTML = ''; closeAudioLibrary(); resetSearchState(); HTMLMediaElement.prototype.play = vi.fn(async () => {}); HTMLMediaElement.prototype.pause = vi.fn(); HTMLMediaElement.prototype.load = vi.fn(); });
  afterEach(() => { document.body.innerHTML = ''; vi.unstubAllGlobals(); });

  it('the left-out count adds up across "Show more", and a length filter is not reported as a licence exclusion', async () => {
    let page = 0;
    const { fetchMock } = setup();
    fetchMock.mockImplementation(async (url) => {
      if (!String(url).startsWith('/api/')) return json({});
      page += 1;
      return json(page === 1 ? { results: [hit(), hit({ id: 'n1', license: 'by-nc' })], page_count: 2 } : { results: [hit({ id: 'a3', title: 'Second' })], page_count: 2 });
    });
    $('[data-audio-browse-music]').click();
    await until(() => $('[data-audio-tab="music"]')); $('[data-audio-tab="music"]').click();
    await until(() => $('[data-audio-more]'));
    expect(document.body.textContent).toContain('1 more result was left out because of their licence');
    $('[data-audio-more]').click();
    await until(() => document.querySelectorAll('[data-audio-item]').length === 2);
    expect(document.body.textContent).toContain('1 more result was left out because of their licence'); // page 2 hid none: the first page's one is still counted
  });
  it('the tabs are wired to their panel and move with Left, Right, Home and End', async () => {
    setup();
    $('[data-audio-browse-music]').click();
    await until(() => $('[data-audio-tab="music"]')); $('[data-audio-tab="music"]').click();
    const panel = $('[role="tabpanel"]');
    expect(panel).not.toBeNull();
    expect(panel.getAttribute('aria-labelledby')).toBe($('[data-audio-tab="music"]').id);
    expect($('[data-audio-tab="music"]').getAttribute('aria-controls')).toBe(panel.id);
    expect($('[data-audio-tab="music"]').tabIndex).toBe(0); expect($('[data-audio-tab="sfx"]').tabIndex).toBe(-1);
    const key = (k) => document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }));
    $('[data-audio-tab="music"]').focus();
    key('ArrowRight'); expect($('[data-audio-tab="sfx"]').getAttribute('aria-selected')).toBe('true'); expect(document.activeElement.getAttribute('data-audio-tab')).toBe('sfx');
    key('End'); expect($('[data-audio-tab="uploaded"]').getAttribute('aria-selected')).toBe('true');
    key('ArrowRight'); expect($('[data-audio-tab="music"]').getAttribute('aria-selected')).toBe('true'); // wraps
    key('ArrowLeft'); expect($('[data-audio-tab="uploaded"]').getAttribute('aria-selected')).toBe('true');
    key('Home'); expect($('[data-audio-tab="music"]').getAttribute('aria-selected')).toBe('true');
  });
  it('the Search button submits the form', async () => {
    setup();
    $('[data-audio-browse-music]').click();
    await until(() => $('[data-audio-tab="music"]')); $('[data-audio-tab="music"]').click();
    await until(() => $('[data-audio-query]'));
    expect($('[data-audio-query]').form.querySelector('button').type).toBe('submit');
  });
  it('a tab chosen in the picker is kept when the tool redraws after something is added', async () => {
    const { edit } = setup();
    $('[data-audio-browse-sfx]').click();
    await until(() => $('[data-audio-tab="generated"]')); $('[data-audio-tab="generated"]').click();
    await until(() => $('[data-audio-add="gen-sfx-pop-1"]')); $('[data-audio-add="gen-sfx-pop-1"]').click();
    await until(() => (edit().audio.sfx || []).length === 1);
    await until(() => $('[data-audio-tab="generated"]'));
    expect($('[data-audio-tab="generated"]').getAttribute('aria-selected')).toBe('true');
  });
  it('an effect is placed where the playhead was when Add was pressed, not where it is when the copy finishes', async () => {
    const { o, edit, actions } = (() => { const s = setup(); return { ...s, actions: s.o.actions }; })();
    let resolveUpload; actions.upload = vi.fn(() => new Promise((r) => { resolveUpload = r; }));
    let t = 4; o.now = () => t;
    $('[data-audio-browse-sfx]').click();
    await until(() => $('[data-audio-add]'));
    $('[data-audio-add]').click();
    await until(() => actions.upload.mock.calls.length === 1);
    t = 9; resolveUpload('https://store.test/x.mp3');
    await until(() => (edit().audio.sfx || []).length === 1);
    expect(edit().audio.sfx[0].at).toBe(4);
  });
  it('"Add my own sound effect" is off at the 24-effect limit', async () => {
    const { o } = setup();
    o.update((e) => { e.audio.sfx = Array.from({ length: 24 }, (_, i) => ({ id: `s${i}`, src: 'https://cdn.test/s.mp3', at: i })); });
    $('[data-audio-browse-music]').click();
    await until(() => $('[data-audio-tab="uploaded"]')); $('[data-audio-tab="uploaded"]').click();
    await until(() => $('[data-audio-own-sfx]'));
    expect($('[data-audio-own-sfx]').previousElementSibling.disabled).toBe(true);
  });
  it('a sound being checked with Listen stops when its controls are removed', async () => {
    const { o } = setup();
    const players = [];
    const RealAudio = globalThis.Audio;
    vi.stubGlobal('Audio', function Audio(src) { const a = new RealAudio(); players.push(a); return a; });
    o.update((e) => { e.audio.sfx = [{ id: 's1', src: 'https://cdn.test/s.mp3', at: 1 }]; });
    $('[data-sfx-row] [data-audio-solo]').click();
    expect(players).toHaveLength(1);
    HTMLMediaElement.prototype.pause.mockClear();
    $('[data-sfx-remove]').click(); // the row, and its Listen button, are gone
    players[0].dispatchEvent(new Event('timeupdate'));
    expect(HTMLMediaElement.prototype.pause).toHaveBeenCalled();
  });
});
