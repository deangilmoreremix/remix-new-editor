// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderEditorTools, TABS } from '../EditorTools.js';
import { blankEdit, normalizeEdit } from '../../../lib/outreach/editTools.js';

function mount(tab, extra = {}) {
  let edit = normalizeEdit(blankEdit());
  const calls = [];
  const actions = {
    removeSilences: vi.fn(), frameFace: vi.fn(), applyBackground: vi.fn(), upload: vi.fn(async () => 'https://cdn.x/music.mp3'), picture: vi.fn(async () => 'https://cdn.x/logo.png'),
    waveform: vi.fn(async () => [0.2, 1, 0.5]), makeCaptions: vi.fn(), captionsFile: vi.fn(), makeChapters: vi.fn(), mediaDuration: vi.fn(async () => 42),
  };
  const o = {
    tab, setTab: vi.fn(), get edit() { return edit; },
    update: (fn, opts) => { fn(edit); edit = normalizeEdit(edit); calls.push(opts || {}); },
    now: () => 3, seconds: 20, lines: [], chapters: [], setChapters: vi.fn(), actions, cutPanel: document.createElement('div'), ...extra,
  };
  const node = renderEditorTools(o);
  document.body.replaceChildren(node);
  return { o, actions, calls, edit: () => edit };
}
const $ = (s) => document.querySelector(s);
const redraw = (o) => document.body.replaceChildren(renderEditorTools(o));

describe('Video Outreach editor tools', () => {
  beforeEach(() => { document.body.innerHTML = ''; });

  it('shows every tab and switches', () => {
    const { o } = mount('cut');
    expect([...document.querySelectorAll('[data-tools-tab]')].map((b) => b.dataset.toolsTab)).toEqual(TABS.map(([k]) => k));
    $('[data-tools-tab="look"]').click();
    expect(o.setTab).toHaveBeenCalledWith('look');
  });

  it('cut: remove silences and transitions', () => {
    const { actions, edit } = mount('cut');
    $('[data-silence="normal"]').click();
    expect(actions.removeSilences).toHaveBeenCalledWith('normal');
    $('[data-transition="fade"]').click();
    expect(edit().transition).toBe('fade');
  });

  it('look: keep my face in the frame is for a cropped shape, and says what it does', () => {
    const { actions, o } = mount('look');
    // "Same as recording" crops nothing, so there is nothing to frame.
    expect($('[data-look-face]').disabled).toBe(true);
    expect(document.body.textContent).toMatch(/Choose another shape above first/);
    $('[data-look-aspect="9:16"]').click();
    document.body.replaceChildren(renderEditorTools(o));
    expect($('[data-look-face]').disabled).toBe(false);
    expect($('[data-look-face]').textContent).toBe('Keep my face in the frame');
    expect(document.body.textContent).toMatch(/face model of about 4 MB/);
    expect($('[data-look-face-off]')).toBeNull(); // nothing to turn off yet
    $('[data-look-face]').click();
    expect(actions.frameFace).toHaveBeenCalledTimes(1);
  });

  it('look: once the face is found it says so, offers to find it again, and can go back to the centre crop', () => {
    const { o, edit } = mount('look');
    o.update((e) => { e.look.aspect = '1:1'; e.look.faceFrame = true; e.look.focal = { x: 0.3, y: 0.4 }; });
    document.body.replaceChildren(renderEditorTools(o));
    expect($('[data-look-face]').textContent).toBe('Find my face again');
    expect(document.body.textContent).toMatch(/not a moving track/);
    $('[data-look-face-off]').click();
    expect(edit().look.faceFrame).toBe(false);
    expect(edit().look.focal).toBeNull();
    expect(edit().look.aspect).toBe('1:1'); // only the framing goes back, not the shape
  });

  it('look: shape, rotate, flip and colour sliders (dragging only refreshes the preview)', () => {
    const { edit, calls } = mount('look');
    $('[data-look-aspect="9:16"]').click();
    $('[data-look-rotate]').click();
    $('[data-look-fliph]').click();
    const sat = $('[data-look-saturation]');
    sat.value = '1.4'; sat.dispatchEvent(new Event('input'));
    expect(calls[calls.length - 1]).toEqual({ soft: true });
    sat.dispatchEvent(new Event('change'));
    expect(edit().look).toMatchObject({ aspect: '9:16', rotate: 90, flipH: true, saturation: 1.4 });
  });

  it('background: pick a mode; it is applied with Apply edits (no separate button)', () => {
    const { edit } = mount('background');
    expect($('[data-bg-apply]')).toBeNull();
    $('[data-bg-mode="blur"]').click();
    expect(edit().background.mode).toBe('blur');
  });

  it('audio: waveform, volume, louder, music', async () => {
    const { edit, actions } = mount('audio');
    await Promise.resolve(); await Promise.resolve();
    expect(document.querySelectorAll('[data-waveform] span').length).toBe(3);
    $('[data-audio-louder]').click();
    expect(edit().audio.louder).toBe(true);
    // Music and effects are chosen in the audio library now (VO-07): the old single "Add music" file picker is the "Add my own music" button there
    // (its upload path is tested in AudioLibrary.test.js).
    expect($('[data-audio-browse-music]')).not.toBeNull();
    expect($('[data-audio-browse-sfx]')).not.toBeNull();
    expect($('[data-music-file]')).toBeNull();
    expect(edit().audio.music).toBeNull();
    expect(actions.upload).not.toHaveBeenCalled();
  });

  it('captions: asks for captions first, then style, burn-in and files', () => {
    const first = mount('captions');
    $('[data-tools-make-captions]').click();
    expect(first.actions.makeCaptions).toHaveBeenCalled();
    const { edit, actions } = mount('captions', { lines: [{ startMs: 0, endMs: 1000, text: 'Hi' }] });
    $('[data-captions-burn]').click();
    $('[data-captions-style="tiktok"]').click();
    $('[data-captions-srt]').click();
    expect(edit().captions).toMatchObject({ burn: true, preset: 'tiktok' });
    expect(actions.captionsFile).toHaveBeenCalledWith('srt');
  });

  it('text & graphics: text, name and title, sticker at the current time; logos go through the picture tools', async () => {
    const { edit, actions } = mount('add');
    $('[data-add-text]').click();
    $('[data-add-lower]').click();
    $('[data-add-sticker="rocket"]').click();
    expect(edit().overlays.map((x) => [x.kind, x.start])).toEqual([['text', 3], ['lower', 3], ['sticker', 3]]);
    $('[data-add-remove-bg]').click();
    const f = $('[data-add-logo]');
    Object.defineProperty(f, 'files', { value: [new File(['x'], 'logo.png', { type: 'image/png' })] });
    f.dispatchEvent(new Event('change'));
    await new Promise((r) => setTimeout(r, 0));
    expect(actions.picture).toHaveBeenCalledWith(expect.any(File), expect.objectContaining({ removeBackground: true, maxSize: 600 }));
    expect(edit().overlays[3]).toMatchObject({ kind: 'logo', src: 'https://cdn.x/logo.png', start: 0, end: 20 });
  });

  it('the name strap uses the sender, texts land apart, and an overlap can be fixed', () => {
    const { edit, o } = mount('add', { sender: { name: 'Alex Morgan', title: 'Head of Growth' } });
    $('[data-add-lower]').click();
    expect(edit().overlays[0]).toMatchObject({ kind: 'lower', text: 'Alex Morgan', title: 'Head of Growth' });
    $('[data-add-text]').click();
    $('[data-add-text]').click();
    const [, a, b] = edit().overlays;
    expect(a.top).not.toBe(b.top);
    // Put the second text on the first: the card warns, and Fix position moves it.
    o.update((e) => { e.overlays[2].top = e.overlays[1].top; });
    document.body.replaceChildren(renderEditorTools(o));
    expect(document.querySelector('[data-overlaps]').textContent).toMatch(/Overlaps the text/);
    document.querySelector('[data-fix-position]').click();
    expect(edit().overlays[2].top).not.toBe(edit().overlays[1].top);
    document.body.replaceChildren(renderEditorTools(o));
    const size = document.querySelector('[data-overlay-size]');
    size.value = '7'; size.dispatchEvent(new Event('change'));
    expect(edit().overlays.find((x) => x.kind === 'text').size).toBe(7);
  });

  it('B-roll: their website, full screen or in a corner', () => {
    const { edit } = mount('broll');
    $('[data-broll-website]').click();
    expect(edit().broll[0]).toMatchObject({ kind: 'website', start: 3, mode: 'full' });
  });

  it('chapters and export', () => {
    const ch = mount('chapters', { lines: [{ startMs: 0, endMs: 1000, text: 'Hi' }], chapters: [{ startMs: 0, title: 'Intro' }, { startMs: 9000, title: 'Demo' }] });
    expect(document.querySelectorAll('[data-chapter]').length).toBe(2);
    $('[data-chapters-make]').click();
    expect(ch.actions.makeChapters).toHaveBeenCalled();
    const ex = mount('export');
    $('[data-export-quality="small"]').click();
    expect(ex.edit().quality).toBe('small');
  });

  describe('saved overlay presets', () => {
    beforeEach(() => { localStorage.clear(); });
    it('saves what is on the video, then adds it to another one, and deletes it', () => {
      const first = mount('add');
      expect($('[data-preset-save]').disabled).toBe(true); // nothing to save yet
      $('[data-add-text]').click();
      first.o.update(() => {});
      document.body.replaceChildren(renderEditorTools(first.o));
      expect($('[data-preset-save]').disabled).toBe(false);
      const prompt = vi.spyOn(window, 'prompt').mockReturnValue('My intro kit');
      $('[data-preset-save]').click();
      expect(document.querySelector('[data-overlay-presets] [role="status"]').textContent).toContain('Saved “My intro kit”');
      prompt.mockRestore();
      // a different video
      const second = mount('add');
      expect(second.edit().overlays).toHaveLength(0);
      expect($('[data-preset-use]').textContent).toContain('My intro kit');
      $('[data-preset-use]').click();
      expect(second.edit().overlays.map((x) => x.kind)).toEqual(['text']);
      expect(second.edit().overlays[0].start).toBe(3); // where the preview is now
      $('[data-preset-delete]').click();
      expect(JSON.parse(localStorage.getItem('outreach-overlay-presets-v1'))).toEqual([]);
    });
    it('does not claim a preset was deleted when the browser would not save the change', () => {
      const { o } = mount('add');
      $('[data-add-text]').click();
      document.body.replaceChildren(renderEditorTools(o));
      const prompt = vi.spyOn(window, 'prompt').mockReturnValue('Kit');
      $('[data-preset-save]').click();
      prompt.mockRestore();
      document.body.replaceChildren(renderEditorTools(o));
      const set = vi.spyOn(window.localStorage, 'setItem').mockImplementation(() => { throw new Error('full'); });
      try {
        $('[data-preset-delete]').click();
        expect(document.querySelector('[data-overlay-presets] [role="status"]').textContent).toMatch(/Could not delete/);
        expect(document.querySelector('[data-preset-use]')).not.toBeNull(); // still there, so it can be tried again
      } finally { set.mockRestore(); }
    });
    it('says why a preset could not be saved', () => {
      const { o } = mount('add');
      $('[data-add-text]').click();
      document.body.replaceChildren(renderEditorTools(o));
      const prompt = vi.spyOn(window, 'prompt').mockReturnValue('   ');
      $('[data-preset-save]').click();
      expect(document.querySelector('[data-overlay-presets] [role="status"]').textContent).toMatch(/name/);
      prompt.mockRestore();
    });
  });

  describe('device presets and shapes', () => {
    beforeEach(() => { localStorage.clear(); });
    it('offers 4:5 as a shape', () => {
      const { edit } = mount('look');
      expect([...document.querySelectorAll('[data-look-aspect]')].map((b) => b.dataset.lookAspect)).toContain('4:5');
      $('[data-look-aspect="4:5"]').click();
      expect(edit().look.aspect).toBe('4:5');
    });
    it('a device preset sets the file size and is remembered', () => {
      const { edit } = mount('export');
      expect($('[data-device-presets]').textContent).toMatch(/Suggested for this device/);
      $('[data-device-preset="light"]').click();
      expect(edit().quality).toBe('small');
      expect(localStorage.getItem('outreach-perf-preset')).toBe('light');
      $('[data-device-preset="best"]').click();
      expect(edit().quality).toBe('high');
    });
  });

  it('audio: noise model is off by default, has a strength, a size note, and a before/after listen', async () => {
    const { edit, actions } = mount('audio', {});
    actions.denoisePreview = vi.fn(async () => ({ before: 'blob:before', after: 'blob:after', seconds: 12 }));
    expect(edit().finish.rnnoise).toBe(0);
    expect($('[data-finish-rnnoise-box]').textContent).toMatch(/149 KB/);
    expect($('[data-finish-rnnoise-box]').textContent).toMatch(/Off/);
    const r = $('[data-finish-rnnoise]'); r.value = '0.6'; r.dispatchEvent(new Event('change'));
    expect(edit().finish.rnnoise).toBe(0.6);
    $('[data-finish-rnnoise-preview]').click();
    await Promise.resolve(); await Promise.resolve();
    expect(actions.denoisePreview).toHaveBeenCalledWith(0.6);
  });

  describe('undo / redo, voiceovers and video details', () => {
    it('shows Undo and Redo and calls the history', () => {
      const history = { canUndo: () => true, canRedo: () => false, undo: vi.fn(), redo: vi.fn() };
      mount('cut', { history });
      expect($('[data-edit-undo]').disabled).toBe(false); expect($('[data-edit-redo]').disabled).toBe(true);
      $('[data-edit-undo]').click(); expect(history.undo).toHaveBeenCalled();
    });

    it('audio: adds a voiceover from a file at the playhead, sets its volume and removes it', async () => {
      const { o, actions, edit } = mount('audio', { now: () => 4.5 });
      actions.upload.mockResolvedValue('https://cdn.x/vo.wav'); actions.mediaDuration.mockResolvedValue(6);
      const input = $('[data-voiceover-file]');
      Object.defineProperty(input, 'files', { value: [new File(['x'], 'Intro line.wav', { type: 'audio/wav' })] });
      input.dispatchEvent(new Event('change'));
      await new Promise((r) => setTimeout(r, 0));
      expect(edit().audio.voiceovers).toHaveLength(1);
      expect(edit().audio.voiceovers[0]).toMatchObject({ src: 'https://cdn.x/vo.wav', name: 'Intro line', at: 4.5, duration: 6, volume: 1 });
      redraw(o);
      expect(document.querySelectorAll('[data-voiceover-row]')).toHaveLength(1);
      const v = $('[data-voiceover-volume]'); v.value = '0.7'; v.dispatchEvent(new Event('change'));
      expect(edit().audio.voiceovers[0].volume).toBe(0.7);
      redraw(o); $('[data-voiceover-remove]').click();
      expect(edit().audio.voiceovers).toEqual([]);
    });

    it('audio: speaks typed text with the local voice and inserts it', async () => {
      const { actions, edit } = mount('audio', { now: () => 1 });
      actions.speakVoiceover = vi.fn(async () => ({ src: 'https://cdn.x/spoken.wav', duration: 2.2 }));
      document.body.replaceChildren(renderEditorTools({ ...{ tab: 'audio', setTab() {}, get edit() { return edit(); }, update: (fn) => fn(edit()), now: () => 1, seconds: 20, lines: [], chapters: [], setChapters() {}, cutPanel: document.createElement('div') }, actions }));
      $('[data-voiceover-text]').value = 'Hello Sam';
      $('[data-voiceover-speak]').click();
      await new Promise((r) => setTimeout(r, 0));
      expect(actions.speakVoiceover).toHaveBeenCalledWith('Hello Sam');
      expect(edit().audio.voiceovers[0]).toMatchObject({ src: 'https://cdn.x/spoken.wav', at: 1, duration: 2.2 });
    });

    it('cut: shows the MediaInfo details when asked', async () => {
      const { actions } = mount('cut', { sourceUrl: 'blob:a' });
      expect($('[data-video-details]')).toBeNull(); // only when the studio supplies the action
      actions.mediaDetails = vi.fn(async () => ({ src: 'blob:a', rows: [['Resolution', '1280 x 720'], ['Audio codec', 'Opus']] }));
      document.body.replaceChildren(renderEditorTools({ tab: 'cut', setTab() {}, edit: normalizeEdit(blankEdit()), update() {}, now: () => 0, seconds: 5, lines: [], chapters: [], setChapters() {}, actions, cutPanel: document.createElement('div'), sourceUrl: 'blob:a' }));
      $('[data-video-details-read]').click();
      await new Promise((r) => setTimeout(r, 0));
      expect($('[data-detail="Resolution"]').textContent).toBe('1280 x 720');
      expect($('[data-detail="Audio codec"]').textContent).toBe('Opus');
    });
  });

  describe('export choices', () => {
    it('export: shows format, resolution and frame rate with an estimate, and saves a choice into the recipe', () => {
      const info = () => ({ output: { format: 'mp4', resolution: '1080p', fps: 30 }, size: { width: 1920, height: 1080 }, seconds: 20, support: { formats: { mp4: { ok: true, reason: '' }, webm: { ok: false, reason: 'No WebM here.' } } }, format: 'mp4', estimate: { bytes: 15e6, videoBps: 6.2e6 }, warnings: [{ severity: 'blocker', id: 'storage-full', message: 'Free some space first.' }] });
      const { edit } = mount('export', { exportInfo: info });
      expect($('[data-export-output]')).not.toBeNull();
      expect($('[data-export-estimate]').textContent).toContain('1920×1080');
      expect($('[data-export-warning="storage-full"]').textContent).toContain('Free some space');
      expect($('[data-export-format="webm"]')).toBeNull(); // a format this browser cannot make is not offered
      $('[data-export-resolution="720p"]').click();
      expect(edit().output.resolution).toBe('720p');
      $('[data-export-fps="60"]').click();
      expect(edit().output.fps).toBe(60);
    });
  });
});
