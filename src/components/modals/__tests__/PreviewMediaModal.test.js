import { describe, test, expect, beforeEach, afterEach, vi } from 'vitest';
import { PreviewMediaModal } from '../PreviewMediaModal.jsx';

const open = (opts = {}) => {
  const modal = new PreviewMediaModal({ mediaUrl: 'https://example.com/clip.mp4', mediaType: 'video', ...opts });
  modal.open();
  return modal;
};
const media = (m) => m.overlay.querySelector('.media-el');

describe('PreviewMediaModal playback surface', () => {
  beforeEach(() => { localStorage.clear(); });
  afterEach(() => { document.body.innerHTML = ''; });

  test('video element is created once and survives every control change', () => {
    const m = open();
    const el = media(m);
    expect(el).toBeTruthy();

    m.handleControlAction('toggle-mute');
    m.setVolume(40);
    m.setSpeed(1.5);
    m.setAspect('9:16');
    m.handleControlAction('loop');
    m.handleControlAction('toggle-waveform');
    el.dispatchEvent(new Event('play'));
    el.dispatchEvent(new Event('pause'));
    el.dispatchEvent(new Event('loadedmetadata'));

    expect(media(m)).toBe(el); // same node: no reload, no lost state
    expect(el.playbackRate).toBe(1.5);
    expect(el.loop).toBe(true);
    expect(el.volume).toBeCloseTo(0.4);
  });

  test('listeners attach once even if setupEventListeners is called repeatedly', () => {
    const m = open();
    const el = media(m);
    const spy = vi.spyOn(el, 'addEventListener');
    m.setupEventListeners();
    m.setupEventListeners();
    expect(spy).not.toHaveBeenCalled();

    const toggle = vi.spyOn(m, 'togglePlay').mockImplementation(() => {});
    m.overlay.querySelector('[data-action="play-pause"]').click();
    expect(toggle).toHaveBeenCalledTimes(1);
  });

  test('shows real metadata or Not Available, never hardcoded 1920x1080 / 30fps', () => {
    const m = open();
    const info = (k) => m.overlay.querySelector(`[data-info="${k}"]`).textContent;
    expect(info('resolution')).toBe('Not Available');
    expect(info('frameRate')).toBe('Not Available');
    expect(m.overlay.innerHTML).not.toContain('1920 × 1080');

    const el = media(m);
    Object.defineProperty(el, 'videoWidth', { value: 1280, configurable: true });
    Object.defineProperty(el, 'videoHeight', { value: 720, configurable: true });
    Object.defineProperty(el, 'duration', { value: 90, configurable: true });
    el.dispatchEvent(new Event('loadedmetadata'));
    expect(info('resolution')).toBe('1280 × 720');
    expect(info('duration')).toBe('1:30');
  });

  test('aspect ratio selection is wired to the viewport', () => {
    const m = open();
    m.setAspect('1:1');
    expect(m.overlay.querySelector('.viewport-wrapper').style.aspectRatio).toBe('1 / 1');
  });

  test('loop toggle uses native looping', () => {
    const m = open();
    m.handleControlAction('loop');
    expect(media(m).loop).toBe(true);
    m.handleControlAction('loop');
    expect(media(m).loop).toBe(false);
  });

  test('scrubber is a keyboard-accessible slider', () => {
    const m = open();
    const el = media(m);
    Object.defineProperty(el, 'duration', { value: 100, configurable: true });
    el.dispatchEvent(new Event('loadedmetadata'));
    const track = m.overlay.querySelector('.scrubber-track');
    expect(track.getAttribute('role')).toBe('slider');
    track.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    expect(el.currentTime).toBe(5);
    track.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
    expect(el.currentTime).toBe(100);
  });

  test('Loop Section needs a valid start and end', () => {
    const m = open();
    const el = media(m);
    Object.defineProperty(el, 'duration', { value: 60, configurable: true });
    el.dispatchEvent(new Event('loadedmetadata'));
    el.currentTime = 10; m.handleControlAction('section-start');
    expect(m.overlay.querySelector('[data-action="section-toggle"]').disabled).toBe(true);
    el.currentTime = 20; m.handleControlAction('section-end');
    expect(m.section).toMatchObject({ start: 10, end: 20, enabled: true });
    expect(m.overlay.querySelector('.pm-section').hidden).toBe(false);
    el.currentTime = 5; m.handleControlAction('section-end'); // end before start
    expect(m.section.enabled).toBe(false);
    m.handleControlAction('section-clear');
    expect(m.section).toEqual({ start: null, end: null, enabled: false });
  });

  test('typing in a field does not trigger shortcuts; Escape closes menus first', () => {
    const m = open();
    const toggle = vi.spyOn(m, 'togglePlay').mockImplementation(() => {});
    const input = document.createElement('input'); input.type = 'text';
    m.overlay.appendChild(input);
    input.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
    expect(toggle).not.toHaveBeenCalled();
    m.overlay.querySelector('.pm-root').dispatchEvent(new KeyboardEvent('keydown', { key: 'k', bubbles: true }));
    expect(toggle).toHaveBeenCalledTimes(1);

    m.toggleMenu('speed');
    expect(m.overlay.querySelector('[data-menu-for="speed"]').hidden).toBe(false);
    m.overlay.querySelector('.pm-root').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(m.overlay.querySelector('[data-menu-for="speed"]').hidden).toBe(true);
  });

  test('volume, mute and speed persist per user and restore', () => {
    const a = open({ userId: 'user_a' });
    a.setVolume(25); a.setSpeed(2);
    const reopened = open({ userId: 'user_a' });
    expect(reopened.volume).toBe(25);
    expect(reopened.playbackSpeed).toBe(2);
    const other = open({ userId: 'user_b' });
    expect(other.volume).toBe(100);
  });

  test('unsupported features report instead of failing silently', () => {
    const m = open();
    m.toggleFullscreen();
    expect(m.overlay.querySelector('.pm-status').hidden).toBe(false);
  });

  test('media errors surface a plain-language message', () => {
    const m = open();
    const el = media(m);
    Object.defineProperty(el, 'error', { value: { code: 4 }, configurable: true });
    el.dispatchEvent(new Event('error'));
    expect(m.overlay.querySelector('.pm-status').textContent).toMatch(/supported|format/i);
  });

  test('media URL cannot break out of the attribute', () => {
    const m = open({ mediaUrl: 'x.mp4" onerror="window.__pwn=1' });
    expect(media(m).getAttribute('onerror')).toBeNull();
  });

  test('destroy cleans up document listeners', () => {
    const m = open();
    const remove = vi.spyOn(document, 'removeEventListener');
    m.destroy();
    const names = remove.mock.calls.map((c) => c[0]);
    expect(names).toEqual(expect.arrayContaining(['fullscreenchange', 'pointerdown']));
  });

  describe('Improve Picture and Zoom & View', () => {
    const click = (m, sel) => m.overlay.querySelector(sel).click();

    test('panels are closed by default, open on demand and close with Escape', () => {
      const m = open();
      expect(m.overlay.querySelector('[data-panel-body="picture"]').hidden).toBe(true);
      click(m, '[data-panel="picture"]');
      expect(m.overlay.querySelector('[data-panel-body="picture"]').hidden).toBe(false);
      click(m, '[data-panel="view"]'); // only one panel at a time
      expect(m.overlay.querySelector('[data-panel-body="picture"]').hidden).toBe(true);
      m.overlay.querySelector('.pm-root').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      expect(m.overlay.querySelector('[data-panel-body="view"]').hidden).toBe(true);
    });

    test('picture filter goes on the video only, never the controls, and keeps the same element', () => {
      const m = open();
      const el = media(m);
      click(m, '[data-picture-preset="blackWhite"]');
      expect(el.style.filter).toContain('grayscale(100%)');
      expect(m.overlay.querySelector('.previewmedia-controls').style.filter).toBe('');
      expect(m.overlay.querySelector('.pm-root').style.filter).toBe('');
      expect(media(m)).toBe(el);
      expect(m.overlay.querySelector('[data-panel="picture"] .pm-badge').hidden).toBe(false);
    });

    test('compare shows the original, single reset and reset-all restore defaults', () => {
      const m = open();
      const el = media(m);
      const slider = m.overlay.querySelector('[data-picture-key="brightness"]');
      slider.value = '130'; slider.dispatchEvent(new Event('input', { bubbles: true }));
      expect(el.style.filter).toContain('brightness(130%)');
      click(m, '[data-picture-compare]');
      expect(el.style.filter).toBe('none');
      click(m, '[data-picture-compare]');
      expect(el.style.filter).toContain('brightness(130%)');
      click(m, '[data-picture-reset="brightness"]');
      expect(el.style.filter).toBe('none');
      click(m, '[data-picture-preset="vivid"]');
      click(m, '[data-picture-reset-all]');
      expect(el.style.filter).toBe('none');
      expect(m.overlay.querySelector('[data-panel="picture"] .pm-badge').hidden).toBe(true);
    });

    test('picture settings persist only when the user opts in', () => {
      const a = open({ userId: 'pic_user' });
      click(a, '[data-picture-preset="warm"]');
      expect(open({ userId: 'pic_user' }).picture.warmth).toBe(0);
      const cb = a.overlay.querySelector('[data-picture-remember]');
      cb.checked = true; cb.dispatchEvent(new Event('change', { bubbles: true }));
      expect(open({ userId: 'pic_user' }).picture.warmth).toBe(45);
      expect(open({ userId: 'someone_else' }).picture.warmth).toBe(0);
    });

    test('zoom, rotate and flip change only the video transform', () => {
      const m = open();
      const el = media(m);
      click(m, '[data-zoom="2"]');
      expect(el.style.transform).toContain('scale(2)');
      click(m, '[data-view="flip-h"]');
      click(m, '[data-view="rotate-cw"]');
      expect(el.style.transform).toContain('rotate(90deg)');
      expect(el.style.transform).toContain('scaleX(-1)');
      click(m, '[data-view="reset"]');
      expect(el.style.transform).toBe('none');
      expect(m.overlay.querySelector('.previewmedia-controls').style.transform).toBe('');
    });

    test('dragging pans only while zoomed', () => {
      const m = open();
      m.box = { width: 800, height: 450 };
      const wrap = m.overlay.querySelector('.viewport-wrapper');
      const ptr = (type, x, id = 1) => { const e = new Event(type, { bubbles: true }); Object.assign(e, { pointerId: id, clientX: x, clientY: 0, button: 0, pointerType: 'mouse' }); wrap.dispatchEvent(e); };
      ptr('pointerdown', 100); ptr('pointermove', 160);
      expect(m.view.panX).toBe(0); // at 1x nothing to pan
      ptr('pointerup', 160);
      click(m, '[data-zoom="2"]');
      ptr('pointerdown', 100); ptr('pointermove', 160); ptr('pointerup', 160);
      expect(m.view.panX).toBe(60);
      click(m, '[data-view="center"]');
      expect(m.view.panX).toBe(0);
    });

    test('cinema and distraction-free modes toggle and Escape leaves them', () => {
      const m = open();
      click(m, '[data-mode="focus"]');
      expect(m.overlay.querySelector('.pm-root').classList.contains('pm-focus')).toBe(true);
      m.overlay.querySelector('.pm-root').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      expect(m.overlay.querySelector('.pm-root').classList.contains('pm-focus')).toBe(false);
    });

    test('audio has no picture or zoom tools', () => {
      const m = open({ mediaType: 'audio' });
      expect(m.overlay.querySelector('[data-panel]')).toBeNull();
    });
  });

  describe('Navigate and Capture & Share', () => {
    const click = (m, sel) => m.overlay.querySelector(sel).click();
    const ready = (m, duration = 100) => {
      const el = media(m);
      Object.defineProperty(el, 'duration', { value: duration, configurable: true });
      el.dispatchEvent(new Event('loadedmetadata'));
      return el;
    };

    test('B bookmarks the current moment, shows a timeline marker, and jumps back to it', () => {
      const m = open({ userId: 'nav_user' });
      const el = ready(m);
      el.currentTime = 30;
      m.overlay.querySelector('.pm-root').dispatchEvent(new KeyboardEvent('keydown', { key: 'b', bubbles: true }));
      expect(m.overlay.querySelectorAll('.pm-marker')).toHaveLength(1);
      expect(m.overlay.querySelector('.pm-marker').style.left).toBe('30%');
      el.currentTime = 80;
      click(m, '[data-bm-jump]');
      expect(el.currentTime).toBe(30);
    });

    test('rename and delete bookmarks', () => {
      const m = open({ userId: 'nav_user2' });
      const el = ready(m); el.currentTime = 12; click(m, '[data-nav="add-bookmark"]');
      click(m, '[data-bm-edit]');
      const input = m.overlay.querySelector('[data-bm-input]');
      input.value = 'Pricing'; input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      expect(m.overlay.querySelector('.pm-bm-label').textContent).toBe('Pricing');
      click(m, '[data-bm-delete]');
      expect(m.overlay.querySelectorAll('.pm-bookmark [data-bm-jump]')).toHaveLength(0);
    });

    test('offers to continue from where the viewer stopped, and honours the choice', () => {
      const a = open({ userId: 'resume_user', mediaKey: 'vidR' });
      const el = ready(a, 300); el.currentTime = 154; el.dispatchEvent(new Event('timeupdate'));
      a.destroy();
      const b = open({ userId: 'resume_user', mediaKey: 'vidR' });
      const el2 = ready(b, 300);
      const box = b.overlay.querySelector('.pm-resume');
      expect(box.hidden).toBe(false);
      expect(box.textContent).toContain('Continue watching from 2:34?');
      click(b, '[data-resume="continue"]');
      expect(el2.currentTime).toBe(154);
      expect(box.hidden).toBe(true);
      const c = open({ userId: 'other_user', mediaKey: 'vidR' });
      ready(c, 300);
      expect(c.overlay.querySelector('.pm-resume').hidden).toBe(true);
    });

    test('frame stepping is disabled until the file reports a frame rate', () => {
      const m = open();
      expect(m.overlay.querySelector('[data-nav="next-frame"]').disabled).toBe(true);
      m.frameRate = 25; const el = ready(m); el.currentTime = 1;
      m.overlay.querySelector('.pm-root').dispatchEvent(new KeyboardEvent('keydown', { key: '.', bubbles: true }));
      expect(el.currentTime).toBeCloseTo(1.04);
    });

    test('timestamp link is disabled unless the destination supports it, and keeps other parameters', async () => {
      const writeText = vi.fn().mockResolvedValue();
      Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
      const none = open();
      expect(none.overlay.querySelector('[data-share="link"]').disabled).toBe(true);
      const m = open({ shareUrl: 'https://go.example.com/watch/abc?cr=tok&utm_source=mail' });
      const el = ready(m); el.currentTime = 75.6;
      await m.onShare('link');
      const link = new URL(writeText.mock.calls[0][0]);
      expect(link.searchParams.get('t')).toBe('75');
      expect(link.searchParams.get('cr')).toBe('tok');
      await m.onShare('time');
      expect(writeText).toHaveBeenLastCalledWith('1:15');
    });

    test('capture explains why it cannot save a cross-origin frame', async () => {
      const m = open();
      await m.onCapture('png'); // video has no frame yet in jsdom
      expect(m.overlay.querySelector('.pm-status').textContent).toMatch(/load a frame/i);
      expect(m.overlay.querySelector('[data-capture="use"]')).toBeNull(); // only when the host app provides a handler
      const used = open({ onUseFrame: () => {} });
      expect(used.overlay.querySelector('[data-capture="use"]')).toBeTruthy();
    });

    test('thumbnail provider is created only on hover and disposed with the modal', () => {
      const m = open();
      expect(m._thumbs).toBeUndefined();
      const p = m.thumbs();
      const spy = vi.spyOn(p, 'dispose');
      m.destroy();
      expect(spy).toHaveBeenCalled();
    });
  });

  describe('Captions and touch gestures', () => {
    const SRT = '1\n00:00:01,000 --> 00:00:03,000\nHello <b>world</b>\n\n2\n00:00:05,000 --> 00:00:07,000\nSecond';
    const file = (text, name = 'talk.en.srt') => new File([text], name, { type: 'text/plain' });
    const click = (m, sel) => m.overlay.querySelector(sel).click();
    const loaded = (m, d = 100) => { const el = media(m); Object.defineProperty(el, 'duration', { value: d, configurable: true }); el.dispatchEvent(new Event('loadedmetadata')); return el; };
    const caption = (m) => m.overlay.querySelector('.pm-caption');

    test('no captions by default: no CC button, and nothing to turn on', () => {
      const m = open();
      expect(m.overlay.querySelector('[data-action="toggle-captions"]').hidden).toBe(true);
      m.overlay.querySelector('.pm-root').dispatchEvent(new KeyboardEvent('keydown', { key: 'c', bubbles: true }));
      expect(caption(m).hidden).toBe(true);
    });

    test('an optional subtitle file shows the right cue as the video moves, as plain text', async () => {
      const m = open();
      const el = loaded(m);
      await m.importSubtitles(file(SRT));
      expect(m.overlay.querySelector('[data-action="toggle-captions"]').hidden).toBe(false);
      el.currentTime = 2; el.dispatchEvent(new Event('seeked'));
      expect(caption(m).textContent).toBe('Hello world');
      expect(caption(m).innerHTML).not.toContain('<b>');
      el.currentTime = 4; el.dispatchEvent(new Event('seeked'));
      expect(caption(m).hidden).toBe(true);
      el.currentTime = 6; el.dispatchEvent(new Event('timeupdate'));
      expect(caption(m).textContent).toBe('Second');
    });

    test('C toggles captions; the overlay is outside the filtered video element', async () => {
      const m = open(); const el = loaded(m);
      await m.importSubtitles(file(SRT));
      click(m, '[data-picture-preset="blackWhite"]');
      el.currentTime = 2; el.dispatchEvent(new Event('seeked'));
      expect(el.contains(caption(m))).toBe(false);
      expect(caption(m).style.filter).toBe('');
      m.overlay.querySelector('.pm-root').dispatchEvent(new KeyboardEvent('keydown', { key: 'c', bubbles: true }));
      expect(caption(m).hidden).toBe(true);
      m.overlay.querySelector('.pm-root').dispatchEvent(new KeyboardEvent('keydown', { key: 'c', bubbles: true }));
      expect(caption(m).hidden).toBe(false);
    });

    test('appearance controls change the overlay, persist per user, and reset', async () => {
      const m = open({ userId: 'cap_user' });
      await m.importSubtitles(file(SRT));
      const wrap = m.overlay.querySelector('.viewport-wrapper');
      const size = m.overlay.querySelector('[data-cap-size]');
      size.value = '160'; size.dispatchEvent(new Event('input', { bubbles: true }));
      expect(wrap.style.getPropertyValue('--pm-cap-size')).toBe('1.76em');
      click(m, '[data-cap-pos="top"]');
      expect(wrap.dataset.capPos).toBe('top');
      const hc = m.overlay.querySelector('[data-cap-hc]'); hc.checked = true; hc.dispatchEvent(new Event('change', { bubbles: true }));
      expect(wrap.style.getPropertyValue('--pm-cap-color')).toBe('#ffe14d');
      expect(open({ userId: 'cap_user' }).captionStyle).toMatchObject({ size: 160, position: 'top', highContrast: true });
      expect(open({ userId: 'someone' }).captionStyle.size).toBe(100);
      click(m, '[data-cap-reset]');
      expect(m.captionStyle.size).toBe(100);
    });

    test('rejects empty, oversized and wrong-type files with a message', async () => {
      const m = open();
      await m.importSubtitles(file('not subtitles'));
      expect(m.overlay.querySelector('.pm-status').textContent).toMatch(/No captions/);
      await m.importSubtitles(file(SRT, 'notes.txt'));
      expect(m.overlay.querySelector('.pm-status').textContent).toMatch(/\.srt or \.vtt/);
      await m.importSubtitles({ name: 'big.srt', size: 3 * 1024 * 1024, text: async () => '' });
      expect(m.overlay.querySelector('.pm-status').textContent).toMatch(/too large/);
      expect(m.tracks).toHaveLength(0);
    });

    test('several subtitle files appear as a language picker', async () => {
      const m = open(); const el = loaded(m);
      await m.importSubtitles(file(SRT, 'talk.en.srt'));
      await m.importSubtitles(file(SRT.replace('Hello', 'Hola'), 'talk.es.srt'));
      const select = m.overlay.querySelector('[data-cap-track]');
      expect(select.hidden).toBe(false);
      el.currentTime = 2; el.dispatchEvent(new Event('seeked'));
      expect(caption(m).textContent).toContain('Hola');
      select.value = 't1'; select.dispatchEvent(new Event('change', { bubbles: true }));
      expect(caption(m).textContent).toContain('Hello');
    });

    describe('touch', () => {
      const wrapTouch = (m) => {
        const wrap = m.overlay.querySelector('.viewport-wrapper');
        wrap.getBoundingClientRect = () => ({ left: 0, width: 300, top: 0, height: 200 });
        const fire = (type, x, id = 1) => { const e = new Event(type, { bubbles: true }); Object.assign(e, { pointerId: id, clientX: x, clientY: 10, pointerType: 'touch', button: 0 }); wrap.dispatchEvent(e); };
        return { tap: (x) => { fire('pointerdown', x); fire('pointerup', x); } };
      };
      test('double-tap right/left skips 10s with on-screen feedback; one tap does nothing to playback', () => {
        const m = open(); const el = loaded(m); el.currentTime = 50;
        const { tap } = wrapTouch(m);
        tap(280); expect(el.currentTime).toBe(50);
        tap(280); expect(el.currentTime).toBe(60);
        expect(m.overlay.querySelector('.pm-ripple').hidden).toBe(false);
        tap(20); tap(20); expect(el.currentTime).toBe(50);
      });
      test('no gesture seeking while zoomed (that drag/tap belongs to panning)', () => {
        const m = open(); const el = loaded(m); el.currentTime = 50;
        click(m, '[data-zoom="2"]');
        const { tap } = wrapTouch(m); tap(280); tap(280);
        expect(el.currentTime).toBe(50);
      });
      test('controls fade after stillness in distraction-free mode while playing and return on touch', () => {
        vi.useFakeTimers();
        try {
          const m = open(); const el = loaded(m);
          click(m, '[data-mode="focus"]');
          el.dispatchEvent(new Event('play'));
          const root = m.overlay.querySelector('.pm-root');
          vi.advanceTimersByTime(3100);
          expect(root.classList.contains('pm-idle')).toBe(true);
          root.dispatchEvent(new Event('pointermove', { bubbles: true }));
          expect(root.classList.contains('pm-idle')).toBe(false);
          el.dispatchEvent(new Event('pause'));
          vi.advanceTimersByTime(5000);
          expect(root.classList.contains('pm-idle')).toBe(false); // never hide while paused
        } finally { vi.useRealTimers(); }
      });
    });
  });

  describe('Info, chapters/transcript, sound and mini-player', () => {
    const click = (m, sel) => m.overlay.querySelector(sel).click();
    const TRANSCRIPT = { lang: 'en', lines: [{ startMs: 0, endMs: 4000, text: 'Welcome to the demo' }, { startMs: 5000, endMs: 9000, text: 'Pricing is simple' }], translations: { es: [{ startMs: 0, endMs: 4000, text: 'Bienvenido a la demostración' }] } };
    const CHAPTERS = [{ startMs: 0, title: 'Intro' }, { startMs: 30000, title: 'Pricing' }];
    const loaded = (m, d = 100) => { const el = media(m); Object.defineProperty(el, 'duration', { value: d, configurable: true }); el.dispatchEvent(new Event('loadedmetadata')); return el; };

    test('shortcut reference is searchable', () => {
      const m = open();
      click(m, '[data-panel="info"]');
      expect(m.overlay.querySelectorAll('.pm-shortcuts li').length).toBeGreaterThan(10);
      const q = m.overlay.querySelector('[data-shortcut-q]'); q.value = 'fullscreen'; q.dispatchEvent(new Event('input', { bubbles: true }));
      expect(m.overlay.querySelectorAll('.pm-shortcuts li')).toHaveLength(1);
    });

    test('reset buttons clear saved preferences', () => {
      const a = open({ userId: 'reset_user', mediaKey: 'rv' });
      a.setVolume(20); a.setSpeed(2); a.setPicture({ brightness: 120 }); a.setRemember(true);
      media(a).currentTime = 10; a.onNav('add-bookmark');
      click(a, '[data-reset="playback"]');
      expect(a.volume).toBe(100); expect(a.playbackSpeed).toBe(1);
      expect(open({ userId: 'reset_user' }).volume).toBe(100);
      click(a, '[data-reset="picture"]');
      expect(open({ userId: 'reset_user' }).picture.brightness).toBe(100);
      click(a, '[data-reset="history"]');
      expect(open({ userId: 'reset_user', mediaKey: 'rv' }).overlay.querySelectorAll('.pm-marker')).toHaveLength(0);
    });

    test('chapters and transcript only appear when the host provides them', () => {
      expect(open().overlay.querySelector('[data-panel="contents"]')).toBeNull();
      const m = open({ chapters: CHAPTERS, transcript: TRANSCRIPT });
      expect(m.overlay.querySelector('[data-panel="contents"]')).toBeTruthy();
    });

    test('chapter list, jump, previous/next, and active highlight', () => {
      const m = open({ chapters: CHAPTERS, transcript: TRANSCRIPT }); const el = loaded(m);
      click(m, '[data-panel="contents"]');
      expect(m.overlay.querySelectorAll('[data-chapter-jump]')).toHaveLength(2);
      click(m, '[data-chapter-jump="30000"]');
      expect(el.currentTime).toBe(30);
      el.dispatchEvent(new Event('seeked'));
      expect(m.overlay.querySelector('.pm-chapters li.active').textContent).toContain('Pricing');
      click(m, '[data-chapter-step="-1"]'); // within 3s of the start of Pricing -> previous chapter (Intro)
      el.currentTime = 31; click(m, '[data-chapter-step="-1"]');
      expect(el.currentTime).toBe(0);
      click(m, '[data-chapter-step="1"]');
      expect(el.currentTime).toBe(30);
    });

    test('transcript search highlights, click seeks, language switches, copy works', async () => {
      const m = open({ chapters: CHAPTERS, transcript: TRANSCRIPT }); const el = loaded(m);
      click(m, '[data-panel="contents"]');
      const q = m.overlay.querySelector('[data-transcript-q]'); q.value = 'pricing'; q.dispatchEvent(new Event('input', { bubbles: true }));
      expect(m.overlay.querySelectorAll('.pm-transcript li')).toHaveLength(1);
      expect(m.overlay.querySelector('.pm-transcript mark').textContent.toLowerCase()).toBe('pricing');
      click(m, '[data-transcript-jump]');
      expect(el.currentTime).toBe(5);
      q.value = ''; q.dispatchEvent(new Event('input', { bubbles: true }));
      el.currentTime = 6; el.dispatchEvent(new Event('timeupdate'));
      expect(m.overlay.querySelector('.pm-transcript li.active').textContent).toContain('Pricing is simple');
      const sel = m.overlay.querySelector('[data-transcript-lang]'); expect(sel.hidden).toBe(false);
      sel.value = 'es'; sel.dispatchEvent(new Event('change', { bubbles: true }));
      expect(m.overlay.querySelector('.pm-transcript').textContent).toContain('Bienvenido');
      const writeText = vi.fn().mockResolvedValue(); Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
      await m.copyTranscript();
      expect(writeText.mock.calls[0][0]).toContain('[0:00] Bienvenido');
    });

    test('missing transcript explains itself; transcript text is escaped', () => {
      const m = open({ chapters: CHAPTERS });
      click(m, '[data-panel="contents"]');
      expect(m.overlay.querySelector('.pm-transcript').textContent).toMatch(/No transcript has been added/);
      const x = open({ transcript: { lang: 'en', lines: [{ startMs: 0, endMs: 1000, text: '<img src=x onerror=alert(1)>' }], translations: {} } });
      click(x, '[data-panel="contents"]');
      expect(x.overlay.querySelector('.pm-transcript img')).toBeNull();
    });

    test('sound adjustments refuse cross-origin media instead of silencing it', () => {
      const m = open({ mediaUrl: 'https://cdn.other.example/v.mp4' });
      click(m, '[data-panel="audio"]');
      click(m, '[data-audio-preset="bass"]');
      expect(m._audio).toBeFalsy();
      expect(m.audioPreset).toBe('off');
      expect(m.overlay.querySelector('.pm-status').textContent).toMatch(/another site/);
    });

    test('volume presets set the volume', () => {
      const m = open();
      click(m, '[data-panel="audio"]'); click(m, '[data-volume-preset="25"]');
      expect(m.volume).toBe(25);
      expect(media(m).volume).toBeCloseTo(0.25);
    });

    test('mini player moves the same element, restores it, and Escape no longer closes the hidden viewer', () => {
      const m = open();
      const el = media(m);
      click(m, '[data-action="mini"]');
      expect(m.minimized).toBe(true);
      const mini = document.querySelector('.pm-mini');
      expect(mini.contains(el)).toBe(true);
      expect(m.overlay.style.display).toBe('none');
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      expect(m.state).toBe('open');
      mini.querySelector('[data-mini="larger"]').click();
      expect(m.miniWidth).toBeGreaterThan(320);
      mini.querySelector('[data-mini="restore"]').click();
      expect(document.querySelector('.pm-mini')).toBeNull();
      expect(m.overlay.querySelector('.previewmedia-viewport').contains(el)).toBe(true);
      expect(media(m)).toBe(el);
    });

    test('Escape inside the mini player returns to the viewer and does not also close it', () => {
      const m = open();
      m.overlay.querySelector('[data-action="mini"]').click();
      document.querySelector('.pm-mini [data-mini="play"]').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      expect(m.minimized).toBe(false);
      expect(m.state).toBe('open');
      expect(m.overlay.style.display).toBe('');
    });

    test('closing the modal removes a floating mini player', () => {
      const m = open();
      click(m, '[data-action="mini"]');
      m.destroy();
      expect(document.querySelector('.pm-mini')).toBeNull();
    });
  });

  describe('nothing from the original viewer was lost', () => {
    test('every original control is still present', () => {
      const m = open();
      ['play-pause', 'skip-back', 'skip-forward', 'toggle-mute', 'loop', 'pip', 'fullscreen', 'toggle-waveform', 'add-to-timeline', 'use-media'].forEach((a) =>
        expect(m.overlay.querySelector(`[data-action="${a}"]`), a).toBeTruthy());
      expect(m.overlay.querySelector('.volume-input')).toBeTruthy();
      expect(m.overlay.querySelector('.speed-btn')).toBeTruthy();
      expect(m.overlay.querySelector('.aspect-btn')).toBeTruthy();
      expect(m.overlay.querySelectorAll('[data-speed]')).toHaveLength(7);
      ['duration', 'resolution', 'frameRate'].forEach((k) => expect(m.overlay.querySelector(`[data-info="${k}"]`)).toBeTruthy());
      expect(m.overlay.querySelector('.modal-cancel')).toBeTruthy();
    });

    test('image and audio media still preview', () => {
      expect(open({ mediaType: 'image' }).overlay.querySelector('img.media-image')).toBeTruthy();
      expect(open({ mediaType: 'audio' }).overlay.querySelector('audio.media-el')).toBeTruthy();
      expect(open({ mediaUrl: '' }).overlay.textContent).toMatch(/No media loaded/);
    });

    test('Add to Timeline and Use Media still report the same payload', () => {
      const calls = [];
      const m = open({ onConfirm: (r) => calls.push(r) });
      m.overlay.querySelector('[data-action="add-to-timeline"]').click();
      m.overlay.querySelector('[data-action="use-media"]').click();
      expect(calls).toEqual([
        { action: 'addToTimeline', mediaUrl: 'https://example.com/clip.mp4', mediaType: 'video' },
        { action: 'useMedia', mediaUrl: 'https://example.com/clip.mp4', mediaType: 'video' },
      ]);
    });

    test('hover tips use the app\'s data-tooltip convention, with no duplicate native titles', () => {
      const m = open();
      const controls = [...m.overlay.querySelectorAll('button[aria-label], .pm-tool, [data-action]')];
      expect(controls.length).toBeGreaterThan(10);
      controls.forEach((el) => expect(el.getAttribute('title'), el.outerHTML.slice(0, 60)).toBeNull());
      expect(m.overlay.querySelector('[data-action="fullscreen"]').dataset.tooltip).toMatch(/Fullscreen/);
      expect(m.overlay.querySelector('[data-panel="picture"]').dataset.tooltip).toBe('Improve Picture');
    });

    test('download link keeps the native control\'s Download option', () => {
      const m = open();
      expect(m.overlay.querySelector('a[data-download]').getAttribute('href')).toBe('https://example.com/clip.mp4');
    });
  });

  describe('Simple/Advanced view, section extras, ticks, session, share, ambient', () => {
    const click = (m, sel) => m.overlay.querySelector(sel).click();
    const loaded = (m, d = 100) => { const el = media(m); Object.defineProperty(el, 'duration', { value: d, configurable: true }); el.dispatchEvent(new Event('loadedmetadata')); return el; };
    const root = (m) => m.overlay.querySelector('.pm-root');
    const CH = [{ startMs: 0, title: 'Intro' }, { startMs: 40000, title: 'Pricing' }];

    test('Simple is the default; Advanced reveals extra tools and is remembered per user', () => {
      const m = open({ userId: 'mode_user' });
      expect(root(m).classList.contains('pm-simple')).toBe(true);
      ['navigate', 'capture', 'audio'].forEach((n) => expect(m.overlay.querySelector(`[data-panel="${n}"]`).hasAttribute('data-adv')).toBe(true));
      expect(m.overlay.querySelector('.pm-section-bar').hasAttribute('data-adv')).toBe(true);
      expect(m.overlay.querySelector('[data-panel="picture"]').hasAttribute('data-adv')).toBe(false);
      click(m, '[data-action="ui-mode"]');
      expect(root(m).classList.contains('pm-simple')).toBe(false);
      expect(open({ userId: 'mode_user' }).overlay.querySelector('.pm-root').classList.contains('pm-simple')).toBe(false);
      expect(open({ userId: 'other_user' }).overlay.querySelector('.pm-root').classList.contains('pm-simple')).toBe(true);
    });

    test('switching back to Simple closes an open advanced panel', () => {
      const m = open({ userId: 'mode2' });
      click(m, '[data-action="ui-mode"]'); click(m, '[data-panel="navigate"]');
      expect(m.overlay.querySelector('[data-panel-body="navigate"]').hidden).toBe(false);
      click(m, '[data-action="ui-mode"]');
      expect(m.overlay.querySelector('[data-panel-body="navigate"]').hidden).toBe(true);
    });

    test('chapter ticks sit on the timeline (not at 0) and the hover label names the chapter', () => {
      const m = open({ chapters: CH }); loaded(m);
      const ticks = m.overlay.querySelectorAll('[data-chapter-tick]');
      expect(ticks).toHaveLength(1);
      expect(ticks[0].style.left).toBe('40%');
      const track = m.overlay.querySelector('.scrubber-track');
      track.getBoundingClientRect = () => ({ left: 0, width: 100, top: 0, height: 10 });
      const e = new Event('pointermove', { bubbles: true }); Object.assign(e, { clientX: 60, pointerType: 'mouse' }); track.dispatchEvent(e);
      expect(m.overlay.querySelector('.pm-hover-time').textContent).toBe('1:00 · Pricing');
    });

    test('typed start/end times validate, enable the section, and replay jumps to the start', () => {
      const m = open(); const el = loaded(m);
      const input = (edge, v) => { const i = m.overlay.querySelector(`[data-section-input="${edge}"]`); i.value = v; i.dispatchEvent(new Event('change', { bubbles: true })); };
      input('start', '0:10'); input('end', '0:20');
      expect(m.section).toMatchObject({ start: 10, end: 20, enabled: true });
      input('end', '0:05'); // before start
      expect(m.section.end).toBe(20);
      expect(m.overlay.querySelector('.pm-status').textContent).toMatch(/after the start/);
      input('end', 'banana');
      expect(m.section.end).toBe(20);
      input('end', '9:00'); // past the end of the video
      expect(m.section.end).toBe(20);
      el.currentTime = 50; el.play = vi.fn().mockResolvedValue();
      click(m, '[data-action="section-replay"]');
      expect(el.currentTime).toBe(10);
    });

    test('range handles can be moved from the keyboard without crossing each other', () => {
      const m = open(); loaded(m);
      m.section = { start: 10, end: 12, enabled: true }; m.syncSection();
      const startH = m.overlay.querySelector('[data-handle="start"]');
      startH.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', shiftKey: true, bubbles: true }));
      expect(m.section.start).toBeCloseTo(11.8, 1); // clamped 0.2s before the end
      startH.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
      expect(m.section.start).toBeCloseTo(11.3, 1);
    });

    test('handle drag does not also seek the video', () => {
      const m = open(); const el = loaded(m); el.currentTime = 1;
      m.section = { start: 10, end: 20, enabled: true }; m.syncSection();
      const track = m.overlay.querySelector('.scrubber-track'); track.getBoundingClientRect = () => ({ left: 0, width: 100, top: 0, height: 10 });
      const h = m.overlay.querySelector('[data-handle="end"]');
      const ptr = (type, x) => { const e = new Event(type, { bubbles: true }); Object.assign(e, { pointerId: 1, clientX: x, button: 0 }); h.dispatchEvent(e); };
      ptr('pointerdown', 20); ptr('pointermove', 50); ptr('pointerup', 50);
      expect(m.section.end).toBe(50);
      expect(el.currentTime).toBe(1);
    });

    test('media keys attach when playback starts and release on close', () => {
      const handlers = {};
      Object.defineProperty(navigator, 'mediaSession', { configurable: true, value: { setActionHandler: (a, f) => { handlers[a] = f; }, metadata: null } });
      try {
        const m = open();
        expect(handlers.play).toBeUndefined();
        media(m).dispatchEvent(new Event('play'));
        expect(handlers.play).toBeTypeOf('function');
        m.destroy();
        expect(handlers.play).toBeNull();
      } finally { delete navigator.mediaSession; }
    });

    test('native share works without a destination page by sharing the moment as text', async () => {
      const share = vi.fn().mockResolvedValue(); Object.defineProperty(navigator, 'share', { configurable: true, value: share });
      try {
        const m = open();
        expect(m.overlay.querySelector('[data-share="native"]')).toBeTruthy();
        const el = loaded(m); el.currentTime = 75; await m.onShare('native');
        expect(share).toHaveBeenCalledWith({ title: 'clip.mp4', text: 'clip.mp4 at 1:15' });
        const linked = open({ shareUrl: 'https://x.example/w/a?cr=1' }); loaded(linked); await linked.onShare('native');
        expect(share.mock.calls.at(-1)[0].url).toContain('t=');
      } finally { delete navigator.share; }
    });

    test('chapter links are offered only when the destination supports timestamps', async () => {
      const writeText = vi.fn().mockResolvedValue(); Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
      const none = open({ chapters: CH }); click(none, '[data-panel="contents"]');
      expect(none.overlay.querySelector('[data-chapter-link]')).toBeNull();
      const m = open({ chapters: CH, shareUrl: 'https://x.example/w/a?cr=9' }); click(m, '[data-panel="contents"]');
      m.overlay.querySelectorAll('[data-chapter-link]')[1].click();
      await Promise.resolve();
      expect(new URL(writeText.mock.calls[0][0]).searchParams.get('t')).toBe('40');
    });

    test('ambient background is off by default, toggles, and stops its timer on close', () => {
      vi.useFakeTimers();
      try {
        const m = open();
        const canvas = m.overlay.querySelector('.pm-ambient');
        expect(canvas.hidden).toBe(true);
        const spy = vi.spyOn(m, 'drawAmbient').mockImplementation(() => {});
        click(m, '[data-ambient]');
        expect(canvas.hidden).toBe(false);
        vi.advanceTimersByTime(1100);
        expect(spy.mock.calls.length).toBeGreaterThanOrEqual(3);
        m.destroy();
        const n = spy.mock.calls.length; vi.advanceTimersByTime(2000);
        expect(spy.mock.calls.length).toBe(n);
      } finally { vi.useRealTimers(); }
    });

    test('uses requestVideoFrameCallback when available and cancels it', () => {
      const m = open(); const el = media(m);
      el.requestVideoFrameCallback = vi.fn(() => 7); el.cancelVideoFrameCallback = vi.fn();
      el.dispatchEvent(new Event('play'));
      expect(el.requestVideoFrameCallback).toHaveBeenCalled();
      m.stopWatch();
      expect(el.cancelVideoFrameCallback).toHaveBeenCalledWith(7);
    });

    test('fullscreen locks landscape on touch devices for landscape video, and unlocks on exit', async () => {
      const lock = vi.fn().mockResolvedValue(); const unlock = vi.fn();
      Object.defineProperty(globalThis.screen, 'orientation', { configurable: true, value: { lock, unlock } });
      const mm = globalThis.matchMedia; globalThis.matchMedia = () => ({ matches: true });
      try {
        const m = open(); const el = media(m);
        Object.defineProperty(el, 'videoWidth', { value: 1280, configurable: true }); Object.defineProperty(el, 'videoHeight', { value: 720, configurable: true });
        Object.defineProperty(document, 'fullscreenElement', { configurable: true, get: () => m.overlay });
        m.syncFullscreen(); await Promise.resolve(); await Promise.resolve();
        expect(lock).toHaveBeenCalledWith('landscape');
        Object.defineProperty(document, 'fullscreenElement', { configurable: true, get: () => null });
        m.syncFullscreen();
        expect(unlock).toHaveBeenCalled();
      } finally { globalThis.matchMedia = mm; delete document.fullscreenElement; delete globalThis.screen.orientation; }
    });
  });
});
