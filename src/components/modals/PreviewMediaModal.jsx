import { BaseModal } from './BaseModal.jsx';
import {
  PLAYBACK_SPEEDS, ASPECT_OPTIONS, clamp, formatTime, progressPercent, timeFromPointer,
  validateRange, loopSeekTarget, describeMetadata, aspectCss, describeMediaError,
  escapeAttr, isEditableTarget, loadPrefs, savePrefs,
} from '../../lib/playback/playbackCore.js';

const SKIP_SECONDS = 10;
const ARROW_SECONDS = 5;
const clerkUserId = () => { try { return globalThis.window?.Clerk?.user?.id || null; } catch { return null; } };

/**
 * Media preview with custom controls.
 *
 * Rendering contract: renderBody() runs once. Every later state change patches
 * the specific node it affects, so the <video>/<audio> element is never
 * recreated (no reloads, no lost position/speed/volume/fullscreen/PiP) and
 * listeners are registered exactly once per overlay.
 */
export class PreviewMediaModal extends BaseModal {
  constructor(options = {}) {
    super({ title: 'Media Preview', size: 'full', showFooter: false, ...options });

    this.mediaUrl = options.mediaUrl || '';
    this.mediaType = options.mediaType || 'video';
    this.userId = options.userId ?? clerkUserId();

    const prefs = loadPrefs(this.userId);
    this.volume = options.volume ?? prefs.volume ?? 100;
    this.isMuted = options.isMuted ?? prefs.muted ?? false;
    this.playbackSpeed = options.playbackSpeed ?? prefs.speed ?? 1;

    this.isPlaying = false;
    this.currentTime = 0;
    this.duration = 0;
    this.loopEnabled = false;
    this.showWaveform = false;
    this.aspectRatio = 'Auto';
    this.section = { start: null, end: null, enabled: false };

    this._boundOverlay = null; // overlay we already attached listeners to
    this._scrubbing = false;
    this._raf = 0;
    this._wavesurfer = null;
  }

  /* ---------------- markup (rendered once) ---------------- */

  renderBody() {
    const url = escapeAttr(this.mediaUrl);
    const isVideo = this.mediaType === 'video';
    const isAudio = this.mediaType === 'audio';
    const isImage = !isVideo && !isAudio;
    const speeds = PLAYBACK_SPEEDS.map((s) => `<button type="button" class="pm-menu-item" role="menuitemradio" data-speed="${s}" aria-checked="${s === this.playbackSpeed}">${s}x</button>`).join('');
    const aspects = ASPECT_OPTIONS.map((a) => `<button type="button" class="pm-menu-item" role="menuitemradio" data-aspect="${a}" aria-checked="${a === this.aspectRatio}">${a}</button>`).join('');

    return `
      <div class="previewmedia-container pm-root">
        <div class="previewmedia-header">
          <div class="media-info">
            <span class="media-type-badge">${escapeAttr(this.mediaType.toUpperCase())}</span>
            <span class="media-name">${escapeAttr(this.getFileName())}</span>
          </div>
          <div class="header-controls">
            <button type="button" class="control-btn" data-action="loop" aria-label="Loop whole video" aria-pressed="false" title="Loop whole video">🔁</button>
            ${isVideo ? '<button type="button" class="control-btn" data-action="pip" aria-label="Picture in picture" title="Picture in picture">⊟</button>' : ''}
            <button type="button" class="control-btn" data-action="fullscreen" aria-label="Fullscreen" title="Fullscreen (F)">⛶</button>
          </div>
        </div>

        <div class="pm-status" role="status" aria-live="polite" hidden></div>

        <div class="previewmedia-viewport">
          <div class="viewport-wrapper" style="aspect-ratio: ${aspectCss(this.aspectRatio)};">
            ${!this.mediaUrl ? '<div class="media-placeholder"><span>No media loaded</span></div>'
              : isVideo ? `<video class="media-video media-el" src="${url}" playsinline preload="metadata" tabindex="-1">Your browser does not support video playback.</video>`
              : isAudio ? `<div class="audio-visualizer"><div class="audio-icon">🎵</div><audio class="media-el" src="${url}" preload="metadata"></audio></div>`
              : `<img class="media-image" src="${url}" alt="Preview" />`}
          </div>
          ${!isImage && this.mediaUrl ? '<div class="pm-waveform" hidden aria-label="Audio waveform"></div>' : ''}
        </div>

        ${isImage ? '' : `
        <div class="previewmedia-controls">
          <div class="timeline-scrubber">
            <div class="scrubber-track" role="slider" tabindex="0" aria-label="Seek" aria-valuemin="0" aria-valuemax="0" aria-valuenow="0" aria-valuetext="0:00 of 0:00">
              <div class="pm-section" hidden></div>
              <div class="scrubber-progress"></div>
              <div class="scrubber-handle"></div>
            </div>
            <div class="time-display">
              <span class="current-time">0:00</span><span class="time-separator">/</span><span class="total-time">0:00</span>
            </div>
          </div>

          <div class="control-bar">
            <div class="control-group main-controls">
              <button type="button" class="control-btn skip-btn" data-action="skip-back" aria-label="Back ${SKIP_SECONDS} seconds" title="Back ${SKIP_SECONDS}s (J)">⏪</button>
              <button type="button" class="control-btn play-btn" data-action="play-pause" aria-label="Play" title="Play / pause (Space)">▶</button>
              <button type="button" class="control-btn skip-btn" data-action="skip-forward" aria-label="Forward ${SKIP_SECONDS} seconds" title="Forward ${SKIP_SECONDS}s (L)">⏩</button>
            </div>

            <div class="control-group volume-controls">
              <button type="button" class="control-btn volume-btn" data-action="toggle-mute" aria-label="Mute" title="Mute (M)">🔊</button>
              <input type="range" class="volume-input" min="0" max="100" value="${this.isMuted ? 0 : this.volume}" aria-label="Volume" />
              <span class="volume-value">${this.isMuted ? 0 : this.volume}%</span>
            </div>

            <div class="control-group playback-controls">
              <div class="pm-menu-wrap">
                <button type="button" class="speed-btn" data-menu="speed" aria-haspopup="menu" aria-expanded="false" title="Playback speed">${this.playbackSpeed}x</button>
                <div class="pm-menu" data-menu-for="speed" role="menu" hidden>${speeds}</div>
              </div>
              <div class="pm-menu-wrap">
                <button type="button" class="aspect-btn" data-menu="aspect" aria-haspopup="menu" aria-expanded="false" title="Change frame shape">${this.aspectRatio}</button>
                <div class="pm-menu" data-menu-for="aspect" role="menu" hidden>${aspects}</div>
              </div>
              <button type="button" class="control-btn" data-action="toggle-waveform" aria-label="Show waveform" aria-pressed="false" title="Show waveform">∿</button>
            </div>
          </div>

          <div class="pm-section-bar">
            <span class="pm-section-label">Loop section</span>
            <button type="button" class="modal-btn modal-btn-secondary" data-action="section-start">Set start</button>
            <button type="button" class="modal-btn modal-btn-secondary" data-action="section-end">Set end</button>
            <button type="button" class="modal-btn modal-btn-secondary" data-action="section-toggle" aria-pressed="false" disabled>Loop section</button>
            <button type="button" class="modal-btn modal-btn-secondary" data-action="section-clear" disabled>Clear</button>
            <span class="pm-section-readout" aria-live="polite"></span>
          </div>
        </div>`}

        <div class="previewmedia-info">
          <div class="info-section"><span class="info-label">Duration</span><span class="info-value" data-info="duration">Not Available</span></div>
          <div class="info-section"><span class="info-label">Resolution</span><span class="info-value" data-info="resolution">Not Available</span></div>
          <div class="info-section"><span class="info-label">Frame Rate</span><span class="info-value" data-info="frameRate">Not Available</span></div>
        </div>
      </div>

      <div class="modal-footer previewmedia-footer">
        <div class="footer-left">
          <button type="button" class="modal-btn modal-btn-secondary" data-action="add-to-timeline">Add to Timeline</button>
        </div>
        <div class="footer-right">
          <button type="button" class="modal-btn modal-btn-secondary modal-cancel">Close</button>
          <button type="button" class="modal-btn modal-btn-primary" data-action="use-media">Use Media</button>
        </div>
      </div>
    `;
  }

  getFileName() {
    if (!this.mediaUrl) return 'No file selected';
    try {
      const parts = new URL(this.mediaUrl, globalThis.location?.href).pathname.split('/');
      return decodeURIComponent(parts[parts.length - 1]) || 'Untitled';
    } catch {
      return 'Preview';
    }
  }

  /* ---------------- lifecycle ---------------- */

  // BaseModal calls this on open and again after every updateBody(). It is
  // idempotent: listeners attach once per overlay element.
  setupEventListeners() {
    super.setupEventListeners();
    if (!this.overlay || this._boundOverlay === this.overlay) return;
    this._boundOverlay = this.overlay;

    this.media = this.overlay.querySelector('.media-el');
    const root = this.overlay.querySelector('.pm-root');
    if (!root) return;

    root.addEventListener('click', (e) => this.onClick(e));
    root.addEventListener('input', (e) => { if (e.target.classList.contains('volume-input')) this.setVolume(parseInt(e.target.value, 10)); });
    this.overlay.addEventListener('keydown', (e) => this.onKeyDown(e));
    this.bindScrubber();
    this.bindMedia();

    this._onFsChange = () => this.syncFullscreen();
    document.addEventListener('fullscreenchange', this._onFsChange);
    document.addEventListener('webkitfullscreenchange', this._onFsChange);
    this._onDocClick = (e) => { if (!e.target.closest?.('.pm-menu-wrap')) this.closeMenus(); };
    document.addEventListener('pointerdown', this._onDocClick);

    this.applyInitialState();
  }

  destroy() {
    cancelAnimationFrame(this._raf);
    try { this._wavesurfer?.destroy(); } catch { /* already gone */ }
    this._wavesurfer = null;
    try { this.media?.pause(); } catch { /* ignore */ }
    document.removeEventListener('fullscreenchange', this._onFsChange);
    document.removeEventListener('webkitfullscreenchange', this._onFsChange);
    document.removeEventListener('pointerdown', this._onDocClick);
    if (this._pipActive) { try { document.exitPictureInPicture?.(); } catch { /* ignore */ } }
    this._boundOverlay = null;
    super.destroy();
  }

  applyInitialState() {
    const m = this.media;
    if (m) {
      m.volume = this.volume / 100;
      m.muted = this.isMuted;
      m.playbackRate = this.playbackSpeed;
      // Keep pitch natural when speed changes (default in modern browsers; explicit for older ones).
      if ('preservesPitch' in m) m.preservesPitch = true;
    }
    this.syncVolumeUi();
    this.syncMetadata();
    this.syncTransport();
    this.syncSection();
    this.syncPip();
  }

  /* ---------------- media events ---------------- */

  bindMedia() {
    const m = this.media;
    if (!m) return;
    m.addEventListener('loadedmetadata', () => { this.duration = m.duration; this.syncMetadata(); this.syncProgress(); this.syncAspect(); });
    m.addEventListener('durationchange', () => { this.duration = m.duration; this.syncMetadata(); });
    m.addEventListener('timeupdate', () => { this.currentTime = m.currentTime; this.syncProgress(); });
    m.addEventListener('play', () => { this.isPlaying = true; this.syncTransport(); this.startSectionWatch(); });
    m.addEventListener('pause', () => { this.isPlaying = false; this.syncTransport(); });
    m.addEventListener('ended', () => { this.isPlaying = false; this.syncTransport(); });
    m.addEventListener('error', () => this.showStatus(describeMediaError(m.error), 'error'));
    m.addEventListener('enterpictureinpicture', () => { this._pipActive = true; this.syncPip(); });
    m.addEventListener('leavepictureinpicture', () => { this._pipActive = false; this.syncPip(); });
  }

  /** Loop Section is enforced from the same media clock, checked every frame while playing. */
  startSectionWatch() {
    cancelAnimationFrame(this._raf);
    const tick = () => {
      if (!this.isPlaying || !this.media) return;
      const range = this.activeRange();
      const target = loopSeekTarget(this.media.currentTime, range);
      if (target !== null) this.media.currentTime = target;
      this._raf = requestAnimationFrame(tick);
    };
    this._raf = requestAnimationFrame(tick);
  }

  activeRange() {
    if (!this.section.enabled) return null;
    return validateRange(this.section.start, this.section.end, this.duration);
  }

  /* ---------------- input ---------------- */

  onClick(e) {
    const speedBtn = e.target.closest('[data-speed]');
    if (speedBtn) return this.setSpeed(parseFloat(speedBtn.dataset.speed));
    const aspectBtn = e.target.closest('[data-aspect]');
    if (aspectBtn) return this.setAspect(aspectBtn.dataset.aspect);
    const menuBtn = e.target.closest('[data-menu]');
    if (menuBtn) return this.toggleMenu(menuBtn.dataset.menu);
    const btn = e.target.closest('[data-action]');
    if (!btn || btn.disabled) return;
    this.closeMenus();
    this.handleControlAction(btn.dataset.action);
  }

  handleControlAction(action) {
    const m = this.media;
    switch (action) {
      case 'play-pause': return this.togglePlay();
      case 'skip-back': return this.seekBy(-SKIP_SECONDS);
      case 'skip-forward': return this.seekBy(SKIP_SECONDS);
      case 'toggle-mute': return this.setMuted(!this.isMuted);
      case 'loop':
        this.loopEnabled = !this.loopEnabled;
        if (m) m.loop = this.loopEnabled; // native looping restarts playback by itself
        this.setPressed('[data-action="loop"]', this.loopEnabled);
        return;
      case 'pip': return this.togglePip();
      case 'fullscreen': return this.toggleFullscreen();
      case 'toggle-waveform': return this.toggleWaveform();
      case 'section-start': this.section.start = m ? m.currentTime : 0; return this.afterSectionEdit();
      case 'section-end': this.section.end = m ? m.currentTime : 0; return this.afterSectionEdit();
      case 'section-toggle': this.section.enabled = !this.section.enabled; return this.afterSectionEdit(true);
      case 'section-clear': this.section = { start: null, end: null, enabled: false }; return this.syncSection();
      case 'add-to-timeline': return this.onConfirm({ action: 'addToTimeline', mediaUrl: this.mediaUrl, mediaType: this.mediaType });
      case 'use-media': return this.onConfirm({ action: 'useMedia', mediaUrl: this.mediaUrl, mediaType: this.mediaType });
    }
  }

  onKeyDown(e) {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
    if (isEditableTarget(e.target)) return;
    if (e.key === 'Escape') { if (this.closeMenus()) e.stopPropagation(); return; }
    // Buttons and the seek slider handle Space/Enter/arrows themselves.
    const onButton = e.target.closest?.('button');
    const onSlider = e.target.classList?.contains('scrubber-track');
    const handled = (() => {
      switch (e.key) {
        case ' ': if (onButton) return false; this.togglePlay(); return true;
        case 'k': case 'K': this.togglePlay(); return true;
        case 'j': case 'J': this.seekBy(-SKIP_SECONDS); return true;
        case 'l': case 'L': this.seekBy(SKIP_SECONDS); return true;
        case 'ArrowLeft': if (onSlider || e.target.type === 'range') return false; this.seekBy(-ARROW_SECONDS); return true;
        case 'ArrowRight': if (onSlider || e.target.type === 'range') return false; this.seekBy(ARROW_SECONDS); return true;
        case 'ArrowUp': if (e.target.classList?.contains('volume-input')) return false; this.setVolume(this.volume + 5); return true;
        case 'ArrowDown': if (e.target.classList?.contains('volume-input')) return false; this.setVolume(this.volume - 5); return true;
        case 'm': case 'M': this.setMuted(!this.isMuted); return true;
        case 'f': case 'F': this.toggleFullscreen(); return true;
        default: return false;
      }
    })();
    if (handled && this.media) e.preventDefault();
  }

  bindScrubber() {
    const track = this.overlay.querySelector('.scrubber-track');
    if (!track) return;
    const seekFromEvent = (e) => this.seekTo(timeFromPointer(e.clientX, track.getBoundingClientRect(), this.duration));
    track.addEventListener('pointerdown', (e) => {
      if (e.button > 0) return;
      this._scrubbing = true;
      try { track.setPointerCapture(e.pointerId); } catch { /* synthetic events */ }
      track.classList.add('scrubbing');
      seekFromEvent(e);
    });
    track.addEventListener('pointermove', (e) => { if (this._scrubbing) seekFromEvent(e); });
    const end = (e) => {
      if (!this._scrubbing) return;
      this._scrubbing = false;
      track.classList.remove('scrubbing');
      try { track.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
    };
    track.addEventListener('pointerup', end);
    track.addEventListener('pointercancel', end);
    track.addEventListener('keydown', (e) => {
      const step = e.shiftKey ? SKIP_SECONDS : ARROW_SECONDS;
      const next = {
        ArrowLeft: this.currentTime - step, ArrowDown: this.currentTime - step,
        ArrowRight: this.currentTime + step, ArrowUp: this.currentTime + step,
        Home: 0, End: this.duration, PageDown: this.currentTime - SKIP_SECONDS, PageUp: this.currentTime + SKIP_SECONDS,
      }[e.key];
      if (next === undefined) return;
      e.preventDefault();
      this.seekTo(next);
    });
  }

  /* ---------------- actions ---------------- */

  togglePlay() {
    const m = this.media;
    if (!m) return;
    if (!m.paused && !m.ended) { m.pause(); return; }
    // Autoplay/permission rules can reject play(): tell the user instead of failing silently.
    Promise.resolve(m.play()).catch((err) => {
      if (err?.name === 'NotAllowedError') this.showStatus('Your browser blocked playback. Press play again to start.', 'warn');
      else if (err?.name === 'NotSupportedError') this.showStatus(describeMediaError({ code: 4 }), 'error');
      else if (err?.name !== 'AbortError') this.showStatus(describeMediaError(m.error), 'error');
    });
  }

  seekTo(time) {
    if (!this.media || !(this.duration > 0)) return;
    const t = clamp(time, 0, this.duration);
    this.media.currentTime = t;
    this.currentTime = t;
    this.syncProgress();
  }

  seekBy(delta) { this.seekTo((this.media ? this.media.currentTime : 0) + delta); }

  setVolume(value) {
    this.volume = clamp(Math.round(value) || 0, 0, 100);
    this.isMuted = this.volume === 0;
    if (this.media) { this.media.volume = this.volume / 100; this.media.muted = this.isMuted; }
    this.syncVolumeUi();
    savePrefs(this.userId, { volume: this.volume, muted: this.isMuted });
  }

  setMuted(muted) {
    this.isMuted = muted;
    if (!muted && this.volume === 0) this.volume = 50;
    if (this.media) { this.media.muted = muted; this.media.volume = this.volume / 100; }
    this.syncVolumeUi();
    savePrefs(this.userId, { volume: this.volume, muted });
  }

  setSpeed(speed) {
    if (!PLAYBACK_SPEEDS.includes(speed)) return;
    this.playbackSpeed = speed;
    if (this.media) this.media.playbackRate = speed;
    this.overlay.querySelector('.speed-btn').textContent = `${speed}x`;
    this.overlay.querySelectorAll('[data-speed]').forEach((b) => b.setAttribute('aria-checked', String(parseFloat(b.dataset.speed) === speed)));
    this.closeMenus();
    savePrefs(this.userId, { speed });
  }

  setAspect(option) {
    if (!ASPECT_OPTIONS.includes(option)) return;
    this.aspectRatio = option;
    this.overlay.querySelector('.aspect-btn').textContent = option;
    this.overlay.querySelectorAll('[data-aspect]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.aspect === option)));
    this.syncAspect();
    this.closeMenus();
  }

  toggleMenu(name) {
    const menu = this.overlay.querySelector(`[data-menu-for="${name}"]`);
    if (!menu) return;
    const open = menu.hidden;
    this.closeMenus();
    menu.hidden = !open;
    this.overlay.querySelector(`[data-menu="${name}"]`)?.setAttribute('aria-expanded', String(open));
  }

  /** @returns {boolean} true if a menu was open */
  closeMenus() {
    let was = false;
    this.overlay?.querySelectorAll('.pm-menu').forEach((menu) => { if (!menu.hidden) was = true; menu.hidden = true; });
    this.overlay?.querySelectorAll('[data-menu]').forEach((b) => b.setAttribute('aria-expanded', 'false'));
    return was;
  }

  fullscreenTarget() { return this.overlay?.querySelector('.previewmedia-container'); }

  toggleFullscreen() {
    const el = this.fullscreenTarget();
    const request = el?.requestFullscreen || el?.webkitRequestFullscreen;
    const exit = document.exitFullscreen || document.webkitExitFullscreen;
    const current = document.fullscreenElement || document.webkitFullscreenElement;
    if (!request) {
      // iOS Safari only fullscreens the video element itself.
      if (this.media?.webkitEnterFullscreen) { try { this.media.webkitEnterFullscreen(); return; } catch { /* fall through */ } }
      this.showStatus("Fullscreen isn't available in this browser.", 'warn');
      return;
    }
    const result = current ? exit.call(document) : request.call(el);
    Promise.resolve(result).catch(() => this.showStatus('Fullscreen was blocked by the browser.', 'warn'));
  }

  syncFullscreen() {
    const on = !!(document.fullscreenElement || document.webkitFullscreenElement);
    this.isFullscreen = on;
    this.setPressed('[data-action="fullscreen"]', on);
  }

  async togglePip() {
    const m = this.media;
    if (!m || !document.pictureInPictureEnabled || m.disablePictureInPicture) {
      this.showStatus("Picture-in-picture isn't available for this video in your browser.", 'warn');
      return;
    }
    try {
      if (document.pictureInPictureElement) await document.exitPictureInPicture();
      else await m.requestPictureInPicture();
    } catch (err) {
      this.showStatus(err?.name === 'InvalidStateError' ? 'Wait for the video to load, then try picture-in-picture again.' : "Picture-in-picture couldn't start.", 'warn');
    }
  }

  syncPip() {
    const btn = this.overlay?.querySelector('[data-action="pip"]');
    if (!btn) return;
    const supported = !!document.pictureInPictureEnabled && !this.media?.disablePictureInPicture;
    btn.classList.toggle('is-unsupported', !supported);
    btn.title = supported ? 'Picture in picture' : "Picture-in-picture isn't supported here";
    btn.setAttribute('aria-pressed', String(!!this._pipActive));
  }

  /** Waveform is drawn from the real audio only when asked for; WaveSurfer shares our media element, so nothing plays twice. */
  async toggleWaveform() {
    const host = this.overlay.querySelector('.pm-waveform');
    if (!host || !this.media) return;
    this.showWaveform = !this.showWaveform;
    host.hidden = !this.showWaveform;
    this.setPressed('[data-action="toggle-waveform"]', this.showWaveform);
    if (!this.showWaveform || this._wavesurfer || this._waveLoading) return;

    this._waveLoading = true;
    host.dataset.state = 'loading';
    host.textContent = 'Reading audio…';
    try {
      const { default: WaveSurfer } = await import('wavesurfer.js');
      host.textContent = '';
      const ws = WaveSurfer.create({
        container: host, media: this.media, height: 56, normalize: true,
        waveColor: 'rgba(255,255,255,0.35)', progressColor: '#d9ff00', cursorColor: '#d9ff00', barWidth: 2, barGap: 1, barRadius: 2,
      });
      this._wavesurfer = ws;
      await ws.load(this.media.currentSrc || this.media.src);
      host.dataset.state = 'ready';
    } catch (err) {
      try { this._wavesurfer?.destroy(); } catch { /* ignore */ }
      this._wavesurfer = null;
      host.dataset.state = 'error';
      host.textContent = '';
      this.showWaveform = false;
      host.hidden = true;
      this.setPressed('[data-action="toggle-waveform"]', false);
      this.showStatus(
        err?.name === 'EncodingError' || /decode/i.test(err?.message || '')
          ? "This file's audio couldn't be read for a waveform."
          : "The waveform couldn't be loaded. The video host may not allow it.",
        'warn');
    } finally {
      this._waveLoading = false;
    }
  }

  afterSectionEdit(toggled = false) {
    const { start, end } = this.section;
    if (start !== null && end !== null) {
      const check = validateRange(start, end, this.duration);
      if (!check.ok) {
        this.section.enabled = false;
        this.showStatus(check.error, 'warn');
      } else if (!toggled) {
        this.section.enabled = true; // setting both ends turns the section on
      }
    } else if (toggled) {
      this.section.enabled = false;
    }
    if (this.section.enabled && this.media) {
      const r = this.activeRange();
      if (r?.ok && (this.media.currentTime < r.start || this.media.currentTime > r.end)) this.media.currentTime = r.start;
    }
    this.syncSection();
  }

  /* ---------------- DOM patches (never re-render) ---------------- */

  q(sel) { return this.overlay?.querySelector(sel); }

  setPressed(sel, on) {
    const el = this.q(sel);
    if (!el) return;
    el.setAttribute('aria-pressed', String(on));
    el.classList.toggle('active', on);
  }

  syncTransport() {
    const btn = this.q('.play-btn');
    if (!btn) return;
    btn.textContent = this.isPlaying ? '⏸' : '▶';
    btn.setAttribute('aria-label', this.isPlaying ? 'Pause' : 'Play');
    btn.classList.toggle('playing', this.isPlaying);
  }

  syncProgress() {
    const pct = progressPercent(this.currentTime, this.duration);
    const progress = this.q('.scrubber-progress');
    const handle = this.q('.scrubber-handle');
    const track = this.q('.scrubber-track');
    if (progress) progress.style.width = `${pct}%`;
    if (handle) handle.style.left = `${pct}%`;
    const cur = this.q('.current-time');
    if (cur) cur.textContent = formatTime(this.currentTime);
    const total = this.q('.total-time');
    if (total) total.textContent = formatTime(this.duration);
    if (track) {
      track.setAttribute('aria-valuemax', String(Math.floor(this.duration || 0)));
      track.setAttribute('aria-valuenow', String(Math.floor(this.currentTime || 0)));
      track.setAttribute('aria-valuetext', `${formatTime(this.currentTime)} of ${formatTime(this.duration)}`);
    }
  }

  syncVolumeUi() {
    const shown = this.isMuted ? 0 : this.volume;
    const input = this.q('.volume-input');
    if (input && String(input.value) !== String(shown)) input.value = String(shown);
    const label = this.q('.volume-value');
    if (label) label.textContent = `${shown}%`;
    const btn = this.q('.volume-btn');
    if (btn) {
      btn.textContent = shown === 0 ? '🔇' : shown < 33 ? '🔈' : shown < 66 ? '🔉' : '🔊';
      btn.setAttribute('aria-label', this.isMuted ? 'Unmute' : 'Mute');
      btn.classList.toggle('muted', this.isMuted);
    }
  }

  syncMetadata() {
    const info = describeMetadata({
      videoWidth: this.media?.videoWidth, videoHeight: this.media?.videoHeight, duration: this.duration,
    });
    Object.entries(info).forEach(([key, value]) => {
      const el = this.q(`[data-info="${key}"]`);
      if (el) el.textContent = value;
    });
    // Audio and images have no frame rate or picture size.
    if (this.mediaType !== 'video') {
      this.q('[data-info="resolution"]')?.closest('.info-section')?.setAttribute('hidden', '');
      this.q('[data-info="frameRate"]')?.closest('.info-section')?.setAttribute('hidden', '');
    }
  }

  syncAspect() {
    const wrapper = this.q('.viewport-wrapper');
    if (wrapper) wrapper.style.aspectRatio = aspectCss(this.aspectRatio, this.media?.videoWidth, this.media?.videoHeight);
  }

  syncSection() {
    const { start, end, enabled } = this.section;
    const bar = this.q('.pm-section');
    const both = start !== null && end !== null && validateRange(start, end, this.duration).ok;
    if (bar) {
      bar.hidden = !both || !(this.duration > 0);
      if (!bar.hidden) {
        bar.style.left = `${progressPercent(start, this.duration)}%`;
        bar.style.width = `${progressPercent(end, this.duration) - progressPercent(start, this.duration)}%`;
      }
      bar.classList.toggle('active', enabled);
    }
    const toggle = this.q('[data-action="section-toggle"]');
    if (toggle) { toggle.disabled = !both; toggle.setAttribute('aria-pressed', String(enabled && both)); toggle.classList.toggle('active', enabled && both); }
    const clear = this.q('[data-action="section-clear"]');
    if (clear) clear.disabled = start === null && end === null;
    const readout = this.q('.pm-section-readout');
    if (readout) {
      readout.textContent = both
        ? `${formatTime(start)} – ${formatTime(end)} (${formatTime(end - start)})${enabled ? ' · looping' : ''}`
        : start !== null ? `Start ${formatTime(start)} — now set an end` : end !== null ? `End ${formatTime(end)} — now set a start` : '';
    }
  }

  showStatus(message, tone = 'info') {
    const el = this.q('.pm-status');
    if (!el) return;
    el.textContent = message;
    el.dataset.tone = tone;
    el.hidden = !message;
    clearTimeout(this._statusTimer);
    if (tone !== 'error') this._statusTimer = setTimeout(() => { el.hidden = true; }, 6000);
  }

  /* Back-compat for callers of the old API. */
  getProgressPercent() { return progressPercent(this.currentTime, this.duration); }
  formatTime(seconds) { return formatTime(seconds); }
  updateProgress() { this.syncProgress(); }
}

export default PreviewMediaModal;
